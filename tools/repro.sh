#!/bin/sh
# Fail-closed reproducibility, hygiene, sanitizer, WASM, and E2E Agentic/Red-Team smoke gate for alien-pit.
# POSIX sh only. Zero Python. Zero hardcoded host user paths.
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
REPO_ROOT=$(CDPATH= cd -- "$SCRIPT_DIR/.." && pwd)
cd "$REPO_ROOT"

if [ -d "$HOME/.cache/alien-src/build" ]; then
  PATH="$HOME/.cache/alien-src/build:$PATH"
  export PATH
fi

PASSED=0
FAILED=0

pass() {
  PASSED=$((PASSED + 1))
  printf '[PASS] %s\n' "$1"
}

fail() {
  FAILED=$((FAILED + 1))
  printf '[FAIL] %s\n' "$1" >&2
  printf '=== ALIEN-PIT REPRO FAILED: %d passed, %d failed ===\n' "$PASSED" "$FAILED" >&2
  exit 1
}

run_expect_rc() {
  expected_rc=$1
  label=$2
  shift 2
  set +e
  "$@" >/dev/null 2>&1
  actual_rc=$?
  set -e
  if [ "$actual_rc" -eq "$expected_rc" ]; then
    pass "$label (rc=$actual_rc)"
  else
    fail "$label: expected rc=$expected_rc, got rc=$actual_rc"
  fi
}

# ---------------------------------------------------------------------------
# 1. Shell syntax & repo hygiene gates
# ---------------------------------------------------------------------------
if sh -n "$REPO_ROOT/tools/repro.sh"; then
  pass "sh -n tools/repro.sh"
else
  fail "sh -n tools/repro.sh"
fi

PY_FILES=$(find . \( -path './.git' -o -path './build' -o -path './dist' \) -prune -o -type f -name '*.py' -print)
if [ -z "$PY_FILES" ]; then
  pass "Hygiene: 0 Python (.py) files in repository"
else
  printf '%s\n' "$PY_FILES" >&2
  fail "Hygiene: found forbidden .py files in repository"
fi

# Construct host-path needle dynamically so this script itself never contains the literal substring.
LEAK_NEEDLE=$(printf '/%s/' 'Users')
set +e
LEAK_HITS=$(grep -rnI --exclude-dir=.git --exclude-dir=build --exclude-dir=dist "$LEAK_NEEDLE" . 2>/dev/null)
LEAK_RC=$?
set -e
if [ "$LEAK_RC" -eq 1 ] && [ -z "$LEAK_HITS" ]; then
  pass "Hygiene: 0 host home path leaks in repository"
else
  printf '%s\n' "$LEAK_HITS" >&2
  fail "Hygiene: found hardcoded host home path leaks"
fi

# ---------------------------------------------------------------------------
# 2. Format, standalone pure-core check, build, and test suites
# ---------------------------------------------------------------------------
ALIEN_BIN=${ALIEN:-$(command -v alien 2>/dev/null || printf '%s' "$HOME/.cache/alien-src/build/alien")}
ALIEN_FMT_BIN=${ALIEN_FMT:-$(command -v alien-fmt 2>/dev/null || printf '%s' "$HOME/.cache/alien-src/build/alien-fmt")}

if "$ALIEN_FMT_BIN" --check lib/pit_core.aln src/pit_cli.aln src/pit_cabi.aln src/pit_wasm.aln; then
  pass "alien-fmt --check (core, cli, cabi, wasm)"
else
  fail "alien-fmt --check"
fi

if "$ALIEN_BIN" --check-only --caps none --strict-types --file lib/pit_core.aln; then
  pass "Standalone pure core: alien --check-only --caps none --strict-types --file lib/pit_core.aln (0 --lib-dir)"
else
  fail "Standalone pure core check failed"
fi

if make check; then
  pass "make check"
else
  fail "make check"
fi

if make all; then
  pass "make all (CLI, libpit.a/dylib|so, alien-pit.wasm, test_cabi, test_cabi_asan)"
else
  fail "make all"
fi

if make test; then
  pass "make test (unit, aggressive, test_cabi, test_cabi_asan, test_wasm.mjs, test_mcp.mjs)"
else
  fail "make test"
fi

CLI_VER=$(./build/alien-pit version)
CLI_HELP=$(./build/alien-pit --help)
case "$CLI_VER" in
  "alien-pit 1.1.0")
    case "$CLI_HELP" in
      *"alien-pit v1.1.0"*)
        pass "CLI version & --help bumped to 1.1.0 ($CLI_VER)"
        ;;
      *)
        fail "CLI --help missing v1.1.0: $CLI_HELP"
        ;;
    esac
    ;;
  *)
    fail "CLI version mismatch: got '$CLI_VER', want 'alien-pit 1.1.0'"
    ;;
esac

WASM_BYTES=$(wc -c < build/alien-pit.wasm | tr -d ' ')
if [ "$WASM_BYTES" -gt 0 ] && [ "$WASM_BYTES" -lt 131072 ]; then
  pass "WASM binary budget: ${WASM_BYTES} B (< 131072 B / 128 KiB)"
else
  fail "WASM binary budget violated: ${WASM_BYTES} B"
fi

WASM_OUT=$(node tests/test_wasm.mjs)
case "$WASM_OUT" in
  *"0 imports"*)
    pass "WASM zero-import check verified ($WASM_OUT)"
    ;;
  *)
    fail "WASM output missing '0 imports': $WASM_OUT"
    ;;
esac

MCP_OUT=$(node tests/test_mcp.mjs)
case "$MCP_OUT" in
  *"ALIEN_PIT_MCP PASS:"*"native-cli=live"*"native-mcp=live"*)
    pass "MCP stdio JSON-RPC 2.0 suite verified ($MCP_OUT)"
    ;;
  *)
    fail "MCP suite did not report full native-cli=live + native-mcp=live pass: $MCP_OUT"
    ;;
esac

# ---------------------------------------------------------------------------
# 3. Agentic documentation, JSON/SARIF validity & site/ mirror parity
# ---------------------------------------------------------------------------
for req_doc in VERSION CLAUDE.md AGENTS.md llms.txt llms-full.txt skills/alien-pit/SKILL.md package.json docs/COMPETITOR_24AXIS_REPORT.md benchmarks/mutation_matrix_24axes.json site/index.html site/robots.txt site/.well-known/agent.json; do
  if [ ! -s "$req_doc" ]; then
    fail "Required agentic/site file missing or empty: $req_doc"
  fi
done
pass "Agentic docs & site files present (VERSION, CLAUDE.md, AGENTS.md, llms.txt, llms-full.txt, SKILL.md, package.json, 24-axis matrix, site/*)"

if node -e '
  const fs = require("node:fs");
  const files = [
    "package.json",
    "docs/mcp-configs.json",
    "docs/schema/report-v2.schema.json",
    "site/.well-known/agent.json",
    ...fs.readdirSync("benchmarks")
      .filter((f) => f.endsWith(".json") || f.endsWith(".sarif"))
      .sort()
      .map((f) => "benchmarks/" + f),
  ];
  for (const f of files) {
    JSON.parse(fs.readFileSync(f, "utf8"));
  }
  const ver = fs.readFileSync("VERSION", "utf8").trim();
  if (ver !== "1.1.0") process.exit(2);
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  if (pkg.version !== "1.1.0") process.exit(3);
  if (Object.keys(pkg.dependencies || {}).length !== 0) process.exit(4);
  const card = JSON.parse(fs.readFileSync("site/.well-known/agent.json", "utf8"));
  if (card.version !== "1.1.0") process.exit(5);
'; then
  pass "JSON/SARIF validity verified (VERSION & package.json & agent.json v1.1.0 0-deps, mcp-configs, schema, benchmarks/*)"
else
  fail "JSON/SARIF validity check failed"
fi

if node tools/compare_mutation_frameworks.mjs --check; then
  pass "24-axis multi-level benchmark matrix verified (compare_mutation_frameworks.mjs --check)"
else
  fail "24-axis benchmark matrix drift or provenance check failed"
fi

if cmp -s build/alien-pit.wasm site/alien-pit.wasm && \
   cmp -s llms.txt site/llms.txt && \
   cmp -s llms-full.txt site/llms-full.txt && \
   cmp -s AGENTS.md site/AGENTS.md && \
   cmp -s skills/alien-pit/SKILL.md site/SKILL.md && \
   cmp -s docs/schema/report-v2.schema.json site/schema/report-v2.schema.json && \
   cmp -s benchmarks/redteam_hardening_vitals.json site/benchmarks/redteam_hardening_vitals.json && \
   cmp -s benchmarks/mutation_matrix_24axes.json site/benchmarks/mutation_matrix_24axes.json; then
  pass "site/ mirror byte-identity verified (alien-pit.wasm + 7 docs/schemas/benchmarks)"
else
  fail "site/ mirror mismatch (run 'make sync-site')"
fi

if grep -q 'User-agent: GPTBot' site/robots.txt && \
   grep -q 'User-agent: ClaudeBot' site/robots.txt && \
   grep -q 'User-agent: PerplexityBot' site/robots.txt; then
  pass "site/robots.txt allows GPTBot, ClaudeBot, and PerplexityBot"
else
  fail "site/robots.txt missing required AI crawler policies"
fi

if grep -nEi 'cdn\.|unpkg\.com|jsdelivr|fonts\.googleapis|cdnjs\.cloudflare|esm\.sh|skypack' site/index.html >/dev/null 2>&1; then
  fail "site/index.html contains forbidden external CDN URL"
else
  pass "site/index.html: 0 external CDN URLs"
fi

# ---------------------------------------------------------------------------
# 4. Live temp-dir E2E Agentic & Red-Team smoke gate
# ---------------------------------------------------------------------------
TMP_DIR=$(mktemp -d "${TMPDIR:-/tmp}/alien_pit_repro.XXXXXX")
cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT INT TERM

PIT="$REPO_ROOT/build/alien-pit"

# 4a. Directory hotspot scan (descending order + default build/ skip) & nonexistent scan rc=1
mkdir -p "$TMP_DIR/scandir/build"
cat <<'EOF' > "$TMP_DIR/scandir/small.aln"
(export f)
(def f ((x i64)) -> bool (fx< x 10))
EOF

cat <<'EOF' > "$TMP_DIR/scandir/large.aln"
(export g)
(def g ((x i64) (y i64)) -> i64
  (if (and (fx< x y) (fx> y 0))
    (fx+ (fx* x 2) (fx- y 1))
    (fx- x y)))
EOF

cat <<'EOF' > "$TMP_DIR/scandir/medium.aln"
(export h)
(def h ((x i64)) -> i64
  (if (fx<= x 5) (fx+ x 1) 0))
EOF

cat <<'EOF' > "$TMP_DIR/scandir/build/ignored.aln"
(export z)
(def z ((x i64)) -> i64 (fx+ (fx+ (fx+ x 1) 2) 3))
EOF

SCAN_JSON=$("$PIT" scan "$TMP_DIR/scandir" --json --top 5)
if printf '%s' "$SCAN_JSON" | node -e '
  const d = JSON.parse(require("fs").readFileSync(0, "utf8"));
  if (!Array.isArray(d.files) || d.files.length !== 3) process.exit(1);
  for (let i = 1; i < d.files.length; i++) {
    if (d.files[i - 1].total < d.files[i].total) process.exit(2);
  }
  if (d.files[0].path !== "large.aln") process.exit(3);
  if (d.files.some(f => f.path.includes("ignored.aln"))) process.exit(4);
'; then
  pass "E2E scan <dir> --json --top 5 ranks descending and skips build/"
else
  fail "E2E scan <dir> --json --top 5 failed: $SCAN_JSON"
fi

run_expect_rc 1 "E2E scan /nonexistent fails closed" "$PIT" scan "$TMP_DIR/does_not_exist_repro"

# 4b. Security & validation rejections (fail closed rc=1, zero side-effect files)
cat <<'EOF' > "$TMP_DIR/sec.aln"
(export f)
(def f ((x i64)) -> bool (fx< x 10))
EOF

PWN_ENV="$TMP_DIR/pwn_env_should_not_exist"
run_expect_rc 1 "Security: --env-var injection rejected" \
  "$PIT" run --target "$TMP_DIR/sec.aln" --schemata --env-var "X=0; touch $PWN_ENV" --test-cmd "true"
if [ ! -e "$PWN_ENV" ]; then
  pass "Security: --env-var injection produced 0 side-effect files"
else
  fail "Security: --env-var injection created $PWN_ENV"
fi

PWN_GIT="$TMP_DIR/pwn_git_should_not_exist"
run_expect_rc 1 "Security: --diff-base git flag injection rejected" \
  "$PIT" scan "$TMP_DIR/sec.aln" "--diff-base=--output=$PWN_GIT"
if [ ! -e "$PWN_GIT" ]; then
  pass "Security: --diff-base flag injection produced 0 side-effect files"
else
  fail "Security: --diff-base flag injection created $PWN_GIT"
fi

run_expect_rc 1 "Validation: --min-score 9000% rejected" \
  "$PIT" run --target "$TMP_DIR/sec.aln" --min-score "9000%" --test-cmd "true"

run_expect_rc 1 "Validation: --kinds bogus rejected" \
  "$PIT" run --target "$TMP_DIR/sec.aln" --kinds bogus --test-cmd "true"

# 4c. Noisy stdout isolation in --schemata AND --jobs 2 --stage-dir (0 outcome flips)
mkdir -p "$TMP_DIR/noisy_schemata"
cat <<'EOF' > "$TMP_DIR/noisy_schemata/m.aln"
(export check-val)
(def check-val ((x i64)) -> bool
  (fx< x 10))
EOF
cp "$TMP_DIR/noisy_schemata/m.aln" "$TMP_DIR/noisy_schemata/m.aln.orig"

NOISY_SCHEMATA_JSON=$(cd "$TMP_DIR/noisy_schemata" && "$PIT" run \
  --target m.aln \
  --schemata --id-expr "0" --jobs 2 \
  --test-cmd 'if [ "$ALIEN_PIT_ID" = "0" ]; then exit 0; else printf "1:0\n2:0\nNO_NEWLINE"; exit 1; fi' \
  --json-stdout)
if printf '%s' "$NOISY_SCHEMATA_JSON" | node -e '
  const d = JSON.parse(require("fs").readFileSync(0, "utf8"));
  if (d.total < 2 || d.killed !== d.total || d.survived !== 0 || d.unviable !== 0 || d.score_bps !== 10000) process.exit(1);
'; then
  pass "Red-Team CRIT-1: noisy stdout in --schemata stays 100% KILLED (0 flips)"
else
  fail "Red-Team CRIT-1: noisy stdout in --schemata corrupted outcomes: $NOISY_SCHEMATA_JSON"
fi

if cmp -s "$TMP_DIR/noisy_schemata/m.aln" "$TMP_DIR/noisy_schemata/m.aln.orig"; then
  pass "Auto-restore: --schemata restored target byte-for-byte"
else
  fail "Auto-restore: --schemata modified target file"
fi

mkdir -p "$TMP_DIR/noisy_stage"
cp "$TMP_DIR/noisy_schemata/m.aln.orig" "$TMP_DIR/noisy_stage/m.aln"
cp "$TMP_DIR/noisy_schemata/m.aln.orig" "$TMP_DIR/noisy_stage/m.orig"

NOISY_STAGE_JSON=$(cd "$TMP_DIR/noisy_stage" && "$PIT" run \
  --target m.aln \
  --jobs 2 --stage-dir . \
  --test-cmd 'if cmp -s m.aln m.orig; then exit 0; else printf "1:0\n2:0\nNO_NEWLINE"; exit 1; fi' \
  --json-stdout)
if printf '%s' "$NOISY_STAGE_JSON" | node -e '
  const d = JSON.parse(require("fs").readFileSync(0, "utf8"));
  if (d.total < 2 || d.killed !== d.total || d.survived !== 0 || d.unviable !== 0 || d.score_bps !== 10000) process.exit(1);
'; then
  pass "Red-Team CRIT-1: noisy stdout in --jobs 2 --stage-dir stays 100% KILLED (0 flips)"
else
  fail "Red-Team CRIT-1: noisy stdout in --stage-dir corrupted outcomes: $NOISY_STAGE_JSON"
fi

# 4d. Parallel-stage timeout reported as TIMEOUT, 0 UNVIABLE, 0 [UNKNOWN]
TIMEOUT_TXT="$TMP_DIR/timeout.txt"
TIMEOUT_JSON="$TMP_DIR/timeout.json"
(cd "$TMP_DIR/noisy_stage" && "$PIT" run \
  --target m.aln \
  --jobs 2 --stage-dir . --timeout 1 --max 2 \
  --test-cmd 'if cmp -s m.aln m.orig; then exit 0; else sleep 10; fi' \
  --json "$TIMEOUT_JSON" > "$TIMEOUT_TXT" 2>&1)

if grep -q '\[UNKNOWN\]' "$TIMEOUT_TXT"; then
  fail "Red-Team HIGH-4: parallel-stage timeout emitted [UNKNOWN]"
fi
if node -e '
  const d = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
  if (d.total !== 2 || d.timeout !== 2 || d.unviable !== 0 || d.killed !== 0 || d.survived !== 0) process.exit(1);
' "$TIMEOUT_JSON"; then
  pass "Red-Team HIGH-4: parallel-stage timeout classified as 2/2 TIMEOUT, 0 UNVIABLE, 0 [UNKNOWN]"
else
  fail "Red-Team HIGH-4: parallel-stage timeout misclassification: $(cat "$TIMEOUT_JSON")"
fi

# 4e. Real compiled Alien module: --json-stdout (JSON v2) + --sarif (SARIF 2.1.0) + --baseline ratchet + restore
mkdir -p "$TMP_DIR/real_e2e"
cat <<'EOF' > "$TMP_DIR/real_e2e/clamp.aln"
(module clamp
  (export clamp-pos)
  (def clamp-pos ((x i64) (hi i64)) -> i64
    (if (fx< x 0)
      0
      (if (fx> x hi) hi x))))
EOF
cp "$TMP_DIR/real_e2e/clamp.aln" "$TMP_DIR/real_e2e/clamp.aln.orig"

cat <<'EOF' > "$TMP_DIR/real_e2e/test_clamp.aln"
(import clamp :as c)
(def main () -> i64 (!io)
  ;; Deliberately tests strict interior/exterior values, leaving boundary fx< -> fx<= at 0 surviving
  (if (and (fx= (c/clamp-pos -5 10) 0)
           (fx= (c/clamp-pos 5 10) 5)
           (fx= (c/clamp-pos 15 10) 10))
    0
    1))
EOF

E2E_JSON="$TMP_DIR/real_e2e/report.json"
E2E_SARIF="$TMP_DIR/real_e2e/report.sarif"
(cd "$TMP_DIR/real_e2e" && "$PIT" run \
  --target clamp.aln \
  --build-cmd "$ALIEN_BIN -O1 --lib-dir . --file test_clamp.aln --link-exe test_clamp" \
  --test-cmd "./test_clamp" \
  --kinds boundary,cond_neg \
  --json-stdout --sarif "$E2E_SARIF" > "$E2E_JSON")

if node -e '
  const d = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
  if (typeof d.elapsed_ms !== "number" || d.elapsed_ms <= 0) process.exit(1);
  if (typeof d.score_bps !== "number" || typeof d.unviable_rate_bps !== "number") process.exit(2);
  if (!d.by_kind || !d.by_kind.boundary || !d.by_kind.cond_neg) process.exit(3);
  if (!Array.isArray(d.survived_mutants) || d.survived_mutants.length < 1) process.exit(4);
  const s = d.survived_mutants[0];
  if (typeof s.source_line !== "string" || s.source_line.length === 0) process.exit(5);
  if (typeof s.repro_hint !== "string" || !s.repro_hint.includes("--lines") || !s.repro_hint.includes("--kinds")) process.exit(6);
' "$E2E_JSON"; then
  pass "E2E JSON v2 (--json-stdout): elapsed_ms>0, source_line, by_kind, repro_hint, score_bps, unviable_rate_bps"
else
  fail "E2E JSON v2 validation failed: $(cat "$E2E_JSON")"
fi

if node -e '
  const s = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
  if (s.version !== "2.1.0") process.exit(1);
  const run = s.runs && s.runs[0];
  if (!run || !run.tool || !run.tool.driver || run.tool.driver.version !== "1.1.0" || !Array.isArray(run.tool.driver.rules) || run.tool.driver.rules.length !== 9) process.exit(2);
  if (!Array.isArray(run.results) || run.results.length < 1) process.exit(3);
  const r = run.results[0];
  const snip = r.locations && r.locations[0] && r.locations[0].physicalLocation && r.locations[0].physicalLocation.region && r.locations[0].physicalLocation.region.snippet;
  if (!snip || typeof snip.text !== "string" || snip.text.length === 0) process.exit(4);
' "$E2E_SARIF"; then
  pass "E2E SARIF 2.1.0 (--sarif): driver v1.1.0, 9 tool.driver.rules and region.snippet.text valid"
else
  fail "E2E SARIF 2.1.0 validation failed: $(cat "$E2E_SARIF")"
fi

if cmp -s "$TMP_DIR/real_e2e/clamp.aln" "$TMP_DIR/real_e2e/clamp.aln.orig"; then
  pass "Auto-restore: sequential run restored target byte-for-byte"
else
  fail "Auto-restore: sequential run left target modified"
fi

# 4f. --baseline ratchet: pass (exit 0), regression (exit 2), invalid baseline (exit 1)
run_expect_rc 0 "E2E --baseline ratchet pass" \
  sh -c 'cd "$1" && "$2" run --target clamp.aln --build-cmd "$3 -O1 --lib-dir . --file test_clamp.aln --link-exe test_clamp" --test-cmd "./test_clamp" --kinds boundary,cond_neg --baseline "$4" --max-drop-bps 0 --quiet' \
  _ "$TMP_DIR/real_e2e" "$PIT" "$ALIEN_BIN" "$E2E_JSON"

HIGH_BASE="$TMP_DIR/real_e2e/baseline_100.json"
printf '{"score_bps":10000,"mutation_score_pct":100.00,"survived":0,"suppressed":0}\n' > "$HIGH_BASE"
run_expect_rc 2 "E2E --baseline ratchet regression" \
  sh -c 'cd "$1" && "$2" run --target clamp.aln --build-cmd "$3 -O1 --lib-dir . --file test_clamp.aln --link-exe test_clamp" --test-cmd "./test_clamp" --kinds boundary,cond_neg --baseline "$4" --max-drop-bps 0 --quiet' \
  _ "$TMP_DIR/real_e2e" "$PIT" "$ALIEN_BIN" "$HIGH_BASE"

BAD_BASE="$TMP_DIR/real_e2e/baseline_bad.json"
printf 'NOT_VALID_JSON{{{\n' > "$BAD_BASE"
run_expect_rc 1 "E2E --baseline invalid JSON rejected" \
  sh -c 'cd "$1" && "$2" run --target clamp.aln --build-cmd "$3 -O1 --lib-dir . --file test_clamp.aln --link-exe test_clamp" --test-cmd "./test_clamp" --kinds boundary,cond_neg --baseline "$4" --quiet' \
  _ "$TMP_DIR/real_e2e" "$PIT" "$ALIEN_BIN" "$BAD_BASE"

# 4g. 100% unviable run exits 2 with all_unviable: true
UNVIABLE_JSON="$TMP_DIR/unviable.json"
set +e
(cd "$TMP_DIR/noisy_stage" && "$PIT" run \
  --target m.aln \
  --build-cmd 'if cmp -s m.aln m.orig; then exit 0; else exit 1; fi' \
  --test-cmd 'true' \
  --json-stdout > "$UNVIABLE_JSON")
UNVIABLE_RC=$?
set -e
if [ "$UNVIABLE_RC" -eq 2 ] && node -e '
  const d = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
  if (d.all_unviable !== true || d.total < 1 || d.unviable !== d.total || d.score_bps !== 0 || d.meets_threshold !== false) process.exit(1);
' "$UNVIABLE_JSON"; then
  pass "E2E 100%-unviable fail-closed guard (rc=2, all_unviable=true)"
else
  fail "E2E 100%-unviable guard failed (rc=$UNVIABLE_RC): $(cat "$UNVIABLE_JSON")"
fi

if cmp -s "$TMP_DIR/noisy_stage/m.aln" "$TMP_DIR/noisy_stage/m.orig"; then
  pass "Auto-restore: 100%-unviable run restored target byte-for-byte"
else
  fail "Auto-restore: 100%-unviable run left target modified"
fi

# 4h. v1.1.0 live E2E: --history-file warm cache + --html XSS-safe line-by-line report
mkdir -p "$TMP_DIR/hist_html"
cat <<'EOF' > "$TMP_DIR/hist_html/xss_mod.aln"
;; XSS probe comment: <script>alert("xss")</script> & 'quote'
(module xss_mod
  (export clamp-pos is-pos?)
  (def clamp-pos ((x i64) (hi i64)) -> i64
    (if (fx< x 0)
      0
      (if (fx> x hi) hi x)))
  (def is-pos? ((x i64)) -> bool
    (fx> x 0)))
EOF
cp "$TMP_DIR/hist_html/xss_mod.aln" "$TMP_DIR/hist_html/xss_mod.aln.orig"

cat <<'EOF' > "$TMP_DIR/hist_html/test_xss_mod.aln"
(import xss_mod :as m)
(def main () -> i64 (!io)
  (if (and (fx= (m/clamp-pos -5 10) 0)
           (fx= (m/clamp-pos 5 10) 5)
           (fx= (m/clamp-pos 15 10) 10)
           (m/is-pos? 1)
           (not (m/is-pos? 0))
           (not (m/is-pos? -1)))
    0
    1))
EOF

HIST_FILE="$TMP_DIR/hist_html/pit-history.json"
COLD_JSON="$TMP_DIR/hist_html/cold.json"
WARM_JSON="$TMP_DIR/hist_html/warm.json"
WARM_HTML="$TMP_DIR/hist_html/report.html"

(cd "$TMP_DIR/hist_html" && "$PIT" run \
  --target xss_mod.aln \
  --build-cmd "$ALIEN_BIN -O1 --lib-dir . --file test_xss_mod.aln --link-exe test_xss_mod" \
  --test-cmd "./test_xss_mod" \
  --kinds boundary,cond_neg \
  --history-file "$HIST_FILE" --test-file test_xss_mod.aln \
  --json-stdout > "$COLD_JSON")

(cd "$TMP_DIR/hist_html" && "$PIT" run \
  --target xss_mod.aln \
  --build-cmd "$ALIEN_BIN -O1 --lib-dir . --file test_xss_mod.aln --link-exe test_xss_mod" \
  --test-cmd "./test_xss_mod" \
  --kinds boundary,cond_neg \
  --history-file "$HIST_FILE" --test-file test_xss_mod.aln \
  --html "$WARM_HTML" \
  --json-stdout > "$WARM_JSON")

if node -e '
  const fs = require("node:fs");
  const cold = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  const warm = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
  const hist = JSON.parse(fs.readFileSync(process.argv[3], "utf8"));
  const html = fs.readFileSync(process.argv[4], "utf8");
  if (cold.total < 4 || cold.elapsed_ms <= 0) process.exit(1);
  if (!Array.isArray(hist.entries) || hist.entries.length !== cold.total) process.exit(2);
  if (warm.total !== cold.total || warm.killed !== cold.killed || warm.survived !== cold.survived || warm.score_bps !== cold.score_bps) process.exit(3);
  if (warm.elapsed_ms >= cold.elapsed_ms) process.exit(4);
  if (!html.includes(`<div class="l">Cache Hits</div><div class="v">${warm.total}</div>`)) process.exit(5);
' "$COLD_JSON" "$WARM_JSON" "$HIST_FILE" "$WARM_HTML"; then
  pass "E2E v1.1.0 --history-file + --test-file warm cache (100% cache_hits & exact parity)"
else
  fail "E2E v1.1.0 --history-file warm cache check failed"
fi

if node -e '
  const fs = require("node:fs");
  const html = fs.readFileSync(process.argv[1], "utf8");
  if (!html.startsWith("<!DOCTYPE html>")) process.exit(1);
  if (!html.includes("<tr class=\"ln-kill\">") || !html.includes("<tr class=\"ln-surv\">")) process.exit(2);
  if (!html.includes("Cache Hits")) process.exit(3);
  if (html.includes("<script>alert")) process.exit(4);
  if (!html.includes("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;quote&#39;")) process.exit(5);
  if (/cdn\.|unpkg\.com|jsdelivr|fonts\.googleapis|cdnjs\.cloudflare/i.test(html)) process.exit(6);
' "$WARM_HTML"; then
  pass "E2E v1.1.0 --html XSS-safe zero-CDN line-by-line report (ln-kill/ln-surv, Cache Hits, escaped <script>)"
else
  fail "E2E v1.1.0 --html XSS-safe report check failed"
fi

# 4i. v1.1.0 live E2E: Pure-Alien Native Binary MCP (`./build/alien-pit mcp`) stdio JSON-RPC 2.0
NATIVE_MCP_OUT="$TMP_DIR/native_mcp_out.ndjson"
printf '%s\n%s\n%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"repro","version":"1.1.0"}}}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}' \
  '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"pit_scan","arguments":{"source":"(def f ((x i64)) -> i64 (if (fx= x 0) 1 x))","kinds":"all"}}}' \
  | "$PIT" mcp > "$NATIVE_MCP_OUT"

if node -e '
  const fs = require("node:fs");
  const lines = fs.readFileSync(process.argv[1], "utf8").trim().split(/\r?\n/);
  if (lines.length !== 3) process.exit(1);
  const r1 = JSON.parse(lines[0]);
  const r2 = JSON.parse(lines[1]);
  const r3 = JSON.parse(lines[2]);
  if (r1.id !== 1 || !r1.result || r1.result.serverInfo?.name !== "alien-pit-native-mcp" || r1.result.serverInfo?.version !== "1.1.0") process.exit(2);
  if (r2.id !== 2 || !Array.isArray(r2.result?.tools) || r2.result.tools.length !== 7) process.exit(3);
  const txt = r3.result?.content?.[0]?.text || "";
  const scan = JSON.parse(txt);
  const kinds = new Set((scan.mutants || []).map((m) => m.kind));
  if (scan.total < 3 || !kinds.has("eq_neg") || !kinds.has("const_num") || !kinds.has("return_val")) process.exit(4);
' "$NATIVE_MCP_OUT"; then
  pass "E2E v1.1.0 native ./build/alien-pit mcp stdio JSON-RPC 2.0 (7 tools, 9-family pit_scan)"
else
  fail "E2E v1.1.0 native ./build/alien-pit mcp check failed: $(cat "$NATIVE_MCP_OUT")"
fi

printf '=== ALIEN-PIT REPRO COMPLETE: %d passed, %d failed ===\n' "$PASSED" "$FAILED"
exit 0
