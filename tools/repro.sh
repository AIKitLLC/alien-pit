#!/bin/sh
# Fail-closed reproducibility, hygiene, sanitizer, WASM v3, Dual MCP v2, and Round-9 Red-Team smoke gate for alien-pit v2.0.0.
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

PY_FILES=$(find . \( -path './.git' -o -path './build' -o -path './dist' -o -path './bindings/rust/target' \) -prune -o -type f -name '*.py' -print)
if [ -z "$PY_FILES" ]; then
  pass "Hygiene: 0 Python (.py) files in repository"
else
  printf '%s\n' "$PY_FILES" >&2
  fail "Hygiene: found forbidden .py files in repository"
fi

# Construct host-path needle dynamically so this script itself never contains the literal substring.
LEAK_NEEDLE=$(printf '/%s/' 'Users')
set +e
LEAK_HITS=$(grep -rnI --exclude-dir=.git --exclude-dir=build --exclude-dir=dist --exclude-dir=target "$LEAK_NEEDLE" . 2>/dev/null)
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

if "$ALIEN_FMT_BIN" --check lib/pit_core.aln src/pit_html.aln src/pit_cli.aln src/pit_cabi.aln src/pit_wasm.aln tests/test_core_dogfood.aln; then
  pass "alien-fmt --check (core, html, cli, cabi, wasm, dogfood)"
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
  pass "make all (CLI, libpit.a/dylib|so v3, alien-pit.wasm v3, test_cabi, test_cabi_asan)"
else
  fail "make all"
fi

if make test; then
  pass "make test (unit, aggressive, dogfood, test_cabi, test_cabi_asan, test_rust if cargo, test_wasm.mjs, test_mcp.mjs)"
else
  fail "make test"
fi

if make test-dogfood; then
  pass "make test-dogfood (tests/test_core_dogfood.aln)"
else
  fail "make test-dogfood"
fi

if command -v cargo >/dev/null 2>&1; then
  if make test-rust; then
    pass "make test-rust (bindings/rust safe C-ABI v3 wrapper)"
  else
    fail "make test-rust"
  fi
else
  pass "make test-rust skipped (cargo not installed)"
fi

CLI_VER=$(./build/alien-pit version)
CLI_HELP=$(./build/alien-pit --help)
case "$CLI_VER" in
  "alien-pit 2.0.0")
    case "$CLI_HELP" in
      *"alien-pit v2.0.0"*)
        pass "CLI version & --help bumped to 2.0.0 ($CLI_VER)"
        ;;
      *)
        fail "CLI --help missing v2.0.0: $CLI_HELP"
        ;;
    esac
    ;;
  *)
    fail "CLI version mismatch: got '$CLI_VER', want 'alien-pit 2.0.0'"
    ;;
esac

WASM_BYTES=$(wc -c < build/alien-pit.wasm | tr -d ' ')
if [ "$WASM_BYTES" -gt 0 ] && [ "$WASM_BYTES" -lt 131072 ]; then
  pass "WASM v3 binary budget: ${WASM_BYTES} B (< 131072 B / 128 KiB)"
else
  fail "WASM v3 binary budget violated: ${WASM_BYTES} B"
fi

WASM_OUT=$(node tests/test_wasm.mjs)
case "$WASM_OUT" in
  *"0 imports"*)
    pass "WASM v3 zero-import check verified ($WASM_OUT)"
    ;;
  *)
    fail "WASM v3 output missing '0 imports': $WASM_OUT"
    ;;
esac

MCP_OUT=$(node tests/test_mcp.mjs)
case "$MCP_OUT" in
  *"ALIEN_PIT_MCP PASS:"*"native-cli=live"*"native-mcp=live"*)
    pass "MCP v2 stdio JSON-RPC 2.0 suite verified ($MCP_OUT)"
    ;;
  *)
    fail "MCP v2 suite did not report full native-cli=live + native-mcp=live pass: $MCP_OUT"
    ;;
esac

# ---------------------------------------------------------------------------
# 3. Agentic documentation, JSON/YAML/SARIF validity & 9-file site/ mirror parity
# ---------------------------------------------------------------------------
for req_doc in \
  VERSION CLAUDE.md AGENTS.md llms.txt llms-full.txt skills/alien-pit/SKILL.md \
  package.json server.json action.yml site/.well-known/mcp.json \
  docs/schema/report-v2.schema.json docs/schema/report-v3.schema.json \
  benchmarks/rounds_10_log.json benchmarks/self_mutation_pit_core_v2.json \
  docs/COMPETITOR_24AXIS_REPORT.md benchmarks/mutation_matrix_24axes.json \
  site/index.html site/robots.txt site/.well-known/agent.json \
  site/schema/report-v3.schema.json; do
  if [ ! -s "$req_doc" ]; then
    fail "Required v2.0.0 artifact missing or empty: $req_doc"
  fi
done
pass "All required v2.0.0 agentic, ecosystem, schema, benchmark & site files present"

LLMS_LINES=$(wc -l < llms.txt | tr -d ' ')
if [ "$LLMS_LINES" -lt 100 ]; then
  pass "llms.txt compact budget verified (${LLMS_LINES} lines < 100)"
else
  fail "llms.txt exceeded 100-line budget (${LLMS_LINES} lines)"
fi

if node -e '
  const fs = require("node:fs");
  const files = [
    "package.json",
    "server.json",
    "site/.well-known/mcp.json",
    "site/.well-known/agent.json",
    "docs/mcp-configs.json",
    "docs/schema/report-v2.schema.json",
    "docs/schema/report-v3.schema.json",
    "benchmarks/rounds_10_log.json",
    ...fs.readdirSync("benchmarks")
      .filter((f) => f.endsWith(".json") || f.endsWith(".sarif"))
      .sort()
      .map((f) => "benchmarks/" + f),
  ];
  for (const f of new Set(files)) {
    JSON.parse(fs.readFileSync(f, "utf8"));
  }
  const ver = fs.readFileSync("VERSION", "utf8").trim();
  if (ver !== "2.0.0") process.exit(2);
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  if (pkg.version !== "2.0.0" || Object.keys(pkg.dependencies || {}).length !== 0) process.exit(3);
  const srv = JSON.parse(fs.readFileSync("server.json", "utf8"));
  if (srv.version !== "2.0.0" || srv.description.length > 100) process.exit(4);
  const mcp = JSON.parse(fs.readFileSync("site/.well-known/mcp.json", "utf8"));
  if (mcp.version !== "2.0.0" || !Array.isArray(mcp.tools) || mcp.tools.length !== 12) process.exit(5);
  const card = JSON.parse(fs.readFileSync("site/.well-known/agent.json", "utf8"));
  if (card.version !== "2.0.0" || !Array.isArray(card.mutator_families) || card.mutator_families.length !== 15) process.exit(6);
  const log = JSON.parse(fs.readFileSync("benchmarks/rounds_10_log.json", "utf8"));
  if (!Array.isArray(log.rounds) || log.rounds.length !== 11) process.exit(7);
  for (let i = 0; i <= 10; i++) {
    if (log.rounds[i].round !== i || log.rounds[i].status !== "completed") process.exit(8);
  }
'; then
  pass "JSON/SARIF validity verified (v2.0.0: VERSION, package.json 0-deps, server.json, mcp.json 12-tool, agent.json 15-fam, report-v2/v3, rounds_10_log 0..10, benchmarks/*)"
else
  fail "JSON/SARIF validity check failed"
fi

if command -v ruby >/dev/null 2>&1; then
  if ruby -ryaml -e 'doc = YAML.safe_load(File.read("action.yml")); abort("bad action.yml") unless doc.is_a?(Hash) && doc["inputs"].is_a?(Hash) && doc["runs"].is_a?(Hash)'; then
    pass "action.yml valid YAML (ruby -ryaml, zero Python)"
  else
    fail "action.yml YAML validation failed"
  fi
else
  fail "ruby not found for zero-Python action.yml YAML check"
fi

if node tools/compare_mutation_frameworks.mjs --check; then
  pass "24-axis v2.0.0 benchmark matrix verified (compare_mutation_frameworks.mjs --check)"
else
  fail "24-axis benchmark matrix drift or provenance check failed"
fi

if cmp -s build/alien-pit.wasm site/alien-pit.wasm && \
   cmp -s llms.txt site/llms.txt && \
   cmp -s llms-full.txt site/llms-full.txt && \
   cmp -s AGENTS.md site/AGENTS.md && \
   cmp -s skills/alien-pit/SKILL.md site/SKILL.md && \
   cmp -s docs/schema/report-v2.schema.json site/schema/report-v2.schema.json && \
   cmp -s docs/schema/report-v3.schema.json site/schema/report-v3.schema.json && \
   cmp -s benchmarks/redteam_hardening_vitals.json site/benchmarks/redteam_hardening_vitals.json && \
   cmp -s benchmarks/mutation_matrix_24axes.json site/benchmarks/mutation_matrix_24axes.json; then
  pass "site/ mirror byte-identity verified (9/9 mirrors incl. report-v3.schema.json)"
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

if node -e '
  const fs = require("node:fs");
  const html = fs.readFileSync("site/index.html", "utf8");
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  const attrs = [...html.matchAll(/\bon[a-z]+\s*=\s*(?:"([^"]*)"|'\''([^'\'']*)'\'')/gi)].map((m) => m[1] || m[2] || "");
  const sinkRe = /\.(?:innerHTML|outerHTML)\b|\[["'\''](?:innerHTML|outerHTML)["'\'']\]|\binsertAdjacentHTML\s*\(|\bdocument\.write(?:ln)?\s*\(/;
  for (const chunk of [...scripts, ...attrs]) {
    if (sinkRe.test(chunk)) process.exit(1);
  }
  if (scripts.length < 1) process.exit(2);
'; then
  pass "site/index.html: 0 DOM innerHTML/outerHTML/insertAdjacentHTML/document.write sinks"
else
  fail "site/index.html contains forbidden DOM HTML sink"
fi

# ---------------------------------------------------------------------------
# 4. Live temp-dir E2E Agentic, v2.0.0 Features & Round-9 Red-Team smoke gate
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

# 4e. Real compiled Alien module: v2.0.0 Report v3 + all report formats + baseline ratchet + auto-restore
mkdir -p "$TMP_DIR/real_e2e"
cat <<'EOF' > "$TMP_DIR/real_e2e/clamp.aln"
(module clamp
  (export clamp-pos id-zero)
  (def clamp-pos ((x i64) (hi i64)) -> i64
    (if (fx< x 0)
      0
      (if (fx> x hi) hi x)))
  (def id-zero ((x i64)) -> i64
    (fx+ x 0)))
EOF
cp "$TMP_DIR/real_e2e/clamp.aln" "$TMP_DIR/real_e2e/clamp.aln.orig"

cat <<'EOF' > "$TMP_DIR/real_e2e/test_clamp.aln"
(import clamp :as c)
(def main () -> i64 (!io)
  ;; Deliberately leaves boundary fx< -> fx<= at 0 surviving
  (if (and (fx= (c/clamp-pos -5 10) 0)
           (fx= (c/clamp-pos 5 10) 5)
           (fx= (c/clamp-pos 15 10) 10)
           (fx= (c/id-zero 7) 7))
    0
    1))
EOF

E2E_V3="$TMP_DIR/real_e2e/report-v3.json"
E2E_SARIF="$TMP_DIR/real_e2e/report.sarif"
E2E_HTML="$TMP_DIR/real_e2e/report.html"
E2E_JUNIT="$TMP_DIR/real_e2e/junit.xml"
E2E_LCOV="$TMP_DIR/real_e2e/pit.lcov"
E2E_BADGE="$TMP_DIR/real_e2e/badge.svg"
E2E_PR="$TMP_DIR/real_e2e/pr.md"

(cd "$TMP_DIR/real_e2e" && "$PIT" run \
  --target clamp.aln \
  --build-cmd "$ALIEN_BIN -O1 --lib-dir . --file test_clamp.aln --link-exe test_clamp" \
  --test-cmd "./test_clamp" \
  --kinds boundary,cond_neg \
  --schema v3 --json-stdout \
  --sarif "$E2E_SARIF" --html "$E2E_HTML" --junit "$E2E_JUNIT" \
  --lcov "$E2E_LCOV" --badge "$E2E_BADGE" --pr-comment "$E2E_PR" > "$E2E_V3")

if node -e '
  const fs = require("node:fs");
  const d = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  if (typeof d.elapsed_ms !== "number" || d.elapsed_ms <= 0) process.exit(1);
  if (typeof d.score_bps !== "number" || typeof d.test_strength_bps !== "number") process.exit(2);
  if (!d.by_kind || Object.keys(d.by_kind).length !== 15) process.exit(3);
  if (!Array.isArray(d.per_function) || d.per_function.length < 1) process.exit(4);
  if (!d.attestation || d.attestation.tool_version !== "2.0.0" || !/^[0-9a-f]{64}$/.test(d.attestation.sha256)) process.exit(5);
  if (!Array.isArray(d.survived_mutants) || d.survived_mutants.length < 1) process.exit(6);
  const s = d.survived_mutants[0];
  if (typeof s.source_line !== "string" || s.source_line.length === 0) process.exit(7);
  if (typeof s.repro_cmd !== "string" || !s.repro_cmd.includes("--target ") || s.repro_cmd.includes("--file ")) process.exit(8);
  if (typeof s.suggested_assert !== "string" || s.suggested_assert.length === 0) process.exit(9);
' "$E2E_V3"; then
  pass "E2E Report v3 (--schema v3): 15-family by_kind, per_function, SHA-256 attestation, repro_cmd --target, suggested_assert"
else
  fail "E2E Report v3 validation failed: $(cat "$E2E_V3")"
fi

if node -e '
  const fs = require("node:fs");
  const s = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  if (s.version !== "2.1.0") process.exit(1);
  const run = s.runs && s.runs[0];
  if (!run || !run.tool || !run.tool.driver || !Array.isArray(run.tool.driver.rules) || run.tool.driver.rules.length !== 15) process.exit(2);
  if (!Array.isArray(run.results) || run.results.length < 1) process.exit(3);
  const snip = run.results[0].locations?.[0]?.physicalLocation?.region?.snippet?.text;
  if (typeof snip !== "string" || snip.length === 0) process.exit(4);
  const html = fs.readFileSync(process.argv[2], "utf8");
  if (!html.startsWith("<!DOCTYPE html>") || !html.includes("pit-data")) process.exit(5);
  if (/cdn\.|unpkg\.com|jsdelivr|fonts\.googleapis|cdnjs\.cloudflare/i.test(html)) process.exit(6);
  const junit = fs.readFileSync(process.argv[3], "utf8");
  if (!junit.includes("<testsuite") || !junit.includes("</testsuite>")) process.exit(7);
  const lcov = fs.readFileSync(process.argv[4], "utf8");
  if (!lcov.includes("SF:") || !lcov.includes("DA:") || !lcov.includes("end_of_record")) process.exit(8);
  const badge = fs.readFileSync(process.argv[5], "utf8");
  if (!badge.includes("<svg") || !badge.includes("</svg>")) process.exit(9);
  const pr = fs.readFileSync(process.argv[6], "utf8");
  if (!pr.includes("alien-pit Mutation Report")) process.exit(10);
' "$E2E_SARIF" "$E2E_HTML" "$E2E_JUNIT" "$E2E_LCOV" "$E2E_BADGE" "$E2E_PR"; then
  pass "E2E v2.0.0 multi-format reports: SARIF (15 rules), HTML dashboard, JUnit XML, LCOV, SVG badge, PR comment"
else
  fail "E2E v2.0.0 multi-format reports check failed"
fi

if cmp -s "$TMP_DIR/real_e2e/clamp.aln" "$TMP_DIR/real_e2e/clamp.aln.orig"; then
  pass "Auto-restore: sequential run restored target byte-for-byte"
else
  fail "Auto-restore: sequential run left target modified"
fi

# 4f. v2.0.0 subcommands: equivalents, instrument, triage, diff-report, --coverage-map, --shard
EQUIV_JSON=$("$PIT" equivalents "$TMP_DIR/real_e2e/clamp.aln" --json)
if printf '%s' "$EQUIV_JSON" | node -e '
  const d = JSON.parse(require("fs").readFileSync(0, "utf8"));
  if (d.total < 1 || !d.equivalents.some(e => e.reason === "identity-add-sub-zero")) process.exit(1);
'; then
  pass "E2E v2.0.0 equivalents --json detects identity-add-sub-zero"
else
  fail "E2E v2.0.0 equivalents --json failed: $EQUIV_JSON"
fi

INST_OUT="$TMP_DIR/real_e2e/clamp_cov.aln"
INST_FNS="$TMP_DIR/real_e2e/clamp_fns.json"
"$PIT" instrument "$TMP_DIR/real_e2e/clamp.aln" --probe-fn my_hit --out "$INST_OUT" --fns-out "$INST_FNS" >/dev/null
if grep -q 'my_hit' "$INST_OUT" && [ -s "$INST_FNS" ]; then
  pass "E2E v2.0.0 instrument --probe-fn my_hit --fns-out"
else
  fail "E2E v2.0.0 instrument failed"
fi

TRIAGE_JSON=$("$PIT" triage "$E2E_V3" --src "$TMP_DIR/real_e2e/clamp.aln")
if printf '%s' "$TRIAGE_JSON" | node -e '
  const d = JSON.parse(require("fs").readFileSync(0, "utf8"));
  if (!d.items || d.items.length < 1 || !d.items[0].priority || !d.items[0].repro_cmd?.includes("--target ") || !d.items[0].suggested_assert) process.exit(1);
'; then
  pass "E2E v2.0.0 triage emits priority, repro_cmd --target & suggested_assert"
else
  fail "E2E v2.0.0 triage failed: $TRIAGE_JSON"
fi

run_expect_rc 0 "E2E v2.0.0 diff-report identical reports" "$PIT" diff-report "$E2E_V3" "$E2E_V3"
HIGH_BASE="$TMP_DIR/real_e2e/baseline_100.json"
printf '{"score_bps":10000,"mutation_score_pct":100.00,"survived":0,"suppressed":0}\n' > "$HIGH_BASE"
run_expect_rc 2 "E2E v2.0.0 diff-report detects regression" "$PIT" diff-report "$HIGH_BASE" "$E2E_V3"
run_expect_rc 1 "E2E v2.0.0 diff-report rejects invalid JSON" "$PIT" diff-report "$HIGH_BASE" "$TMP_DIR/real_e2e/clamp.aln"

COV_MAP="$TMP_DIR/real_e2e/cov_empty.json"
printf '{"entries":[{"fn":"clamp-pos","line":4,"tests":["t_clamp_1"]}]}\n' > "$COV_MAP"
COV_JSON=$(cd "$TMP_DIR/real_e2e" && "$PIT" run \
  --target clamp.aln \
  --build-cmd "$ALIEN_BIN -O1 --lib-dir . --file test_clamp.aln --link-exe test_clamp" \
  --test-cmd "./test_clamp" \
  --kinds boundary,cond_neg --coverage-map "$COV_MAP" --schema v3 --json-stdout)
if printf '%s' "$COV_JSON" | node -e '
  const d = JSON.parse(require("fs").readFileSync(0, "utf8"));
  if (d.no_coverage < 1 || typeof d.test_strength_bps !== "number") process.exit(1);
'; then
  pass "E2E v2.0.0 --coverage-map classifies uncovered sites as NO_COVERAGE with test_strength_bps"
else
  fail "E2E v2.0.0 --coverage-map check failed: $COV_JSON"
fi

SHARD0=$(cd "$TMP_DIR/real_e2e" && "$PIT" run --target clamp.aln --shard 0/2 --kinds boundary,cond_neg --test-cmd "true" --json-stdout)
SHARD1=$(cd "$TMP_DIR/real_e2e" && "$PIT" run --target clamp.aln --shard 1/2 --kinds boundary,cond_neg --test-cmd "true" --json-stdout)
if node -e '
  const a = JSON.parse(process.argv[1]);
  const b = JSON.parse(process.argv[2]);
  if (a.total < 1 || b.total < 1 || a.total + b.total < 2) process.exit(1);
' "$SHARD0" "$SHARD1"; then
  pass "E2E v2.0.0 --shard 0/2 and 1/2 partition sites"
else
  fail "E2E v2.0.0 --shard check failed"
fi

# 4g. --baseline ratchet & 100%-unviable guard
run_expect_rc 0 "E2E --baseline ratchet pass" \
  sh -c 'cd "$1" && "$2" run --target clamp.aln --build-cmd "$3 -O1 --lib-dir . --file test_clamp.aln --link-exe test_clamp" --test-cmd "./test_clamp" --kinds boundary,cond_neg --baseline "$4" --max-drop-bps 0 --quiet' \
  _ "$TMP_DIR/real_e2e" "$PIT" "$ALIEN_BIN" "$E2E_V3"

run_expect_rc 2 "E2E --baseline ratchet regression" \
  sh -c 'cd "$1" && "$2" run --target clamp.aln --build-cmd "$3 -O1 --lib-dir . --file test_clamp.aln --link-exe test_clamp" --test-cmd "./test_clamp" --kinds boundary,cond_neg --baseline "$4" --max-drop-bps 0 --quiet' \
  _ "$TMP_DIR/real_e2e" "$PIT" "$ALIEN_BIN" "$HIGH_BASE"

BAD_BASE="$TMP_DIR/real_e2e/baseline_bad.json"
printf 'NOT_VALID_JSON{{{\n' > "$BAD_BASE"
run_expect_rc 1 "E2E --baseline invalid JSON rejected" \
  sh -c 'cd "$1" && "$2" run --target clamp.aln --build-cmd "$3 -O1 --lib-dir . --file test_clamp.aln --link-exe test_clamp" --test-cmd "./test_clamp" --kinds boundary,cond_neg --baseline "$4" --quiet' \
  _ "$TMP_DIR/real_e2e" "$PIT" "$ALIEN_BIN" "$BAD_BASE"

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

# 4h. --history-file + --test-file warm cache + XSS-safe --html dashboard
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
  --test-cmd "./test_xss_mod" --kinds boundary,cond_neg \
  --history-file "$HIST_FILE" --history-stats --test-file test_xss_mod.aln \
  --schema v3 --json-stdout > "$COLD_JSON")
(cd "$TMP_DIR/hist_html" && "$PIT" run \
  --target xss_mod.aln \
  --build-cmd "$ALIEN_BIN -O1 --lib-dir . --file test_xss_mod.aln --link-exe test_xss_mod" \
  --test-cmd "./test_xss_mod" --kinds boundary,cond_neg \
  --history-file "$HIST_FILE" --history-stats --test-file test_xss_mod.aln \
  --schema v3 --html "$WARM_HTML" --json-stdout > "$WARM_JSON")
if node -e '
  const fs = require("node:fs");
  const cold = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  const warm = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
  const html = fs.readFileSync(process.argv[3], "utf8");
  if (cold.total < 4 || warm.cache_hits !== cold.total || warm.score_bps !== cold.score_bps) process.exit(1);
  if (warm.elapsed_ms >= cold.elapsed_ms) process.exit(2);
  if (html.includes("<script>alert")) process.exit(3);
  if (/cdn\.|unpkg\.com|jsdelivr|fonts\.googleapis|cdnjs\.cloudflare/i.test(html)) process.exit(4);
' "$COLD_JSON" "$WARM_JSON" "$WARM_HTML"; then
  pass "E2E v2.0.0 --history-file warm cache (100% cache_hits) & XSS-safe interactive --html"
else
  fail "E2E v2.0.0 --history-file warm cache / HTML check failed"
fi

# 4i. Round 9 Red-Team Regression Checks
PWN_TESTS="$TMP_DIR/pwn_tests_marker"
COV_INJ="$TMP_DIR/real_e2e/cov_inj.json"
printf '{"entries":[{"fn":"clamp-pos","line":4,"tests":["t1;touch %s;#"]}]}\n' "$PWN_TESTS" > "$COV_INJ"
run_expect_rc 1 "R9 #1: {TESTS} command injection in --coverage-map blocked" \
  "$PIT" run --target "$TMP_DIR/real_e2e/clamp.aln" --coverage-map "$COV_INJ" --test-cmd "echo {TESTS}"
if [ -e "$PWN_TESTS" ]; then
  fail "R9 #1: {TESTS} command injection created marker file!"
fi

mkdir -p "$TMP_DIR/r9_stage/sub"
printf '(export v)\n(def v ((x i64)) -> i64 (fx+ x 1))\n' > "$TMP_DIR/r9_stage/victim.aln"
cp "$TMP_DIR/r9_stage/victim.aln" "$TMP_DIR/r9_stage/victim.orig"
run_expect_rc 1 "R9 #2: --stage-dir ../../ escape blocked" \
  sh -c 'cd "$1/sub" && "$2" run --target ../victim.aln --stage-dir . --jobs 2 --max 1 --test-cmd "true"' _ "$TMP_DIR/r9_stage" "$PIT"
if ! cmp -s "$TMP_DIR/r9_stage/victim.aln" "$TMP_DIR/r9_stage/victim.orig"; then
  fail "R9 #2: --stage-dir escape modified victim.aln!"
fi

run_expect_rc 1 "R9 #3: probe_fn code injection in instrument blocked" \
  "$PIT" instrument "$TMP_DIR/real_e2e/clamp.aln" --probe-fn 'p 0))) (system "echo PWN") (let ((_x (p'

HIST_VICTIM="$TMP_DIR/r9_hist_victim.txt"
HIST_LINK="$TMP_DIR/r9_hist_link.json"
printf 'KEEP_INTACT\n' > "$HIST_VICTIM"
ln -s "$HIST_VICTIM" "$HIST_LINK"
run_expect_rc 1 "R9 #6: --history-file symlink blocked" \
  "$PIT" run --target "$TMP_DIR/real_e2e/clamp.aln" --history-file "$HIST_LINK" --test-cmd "true"
if [ "$(cat "$HIST_VICTIM")" != "KEEP_INTACT" ]; then
  fail "R9 #6: --history-file symlink overwrote target!"
fi

COV_CORRUPT="$TMP_DIR/real_e2e/cov_corrupt.json"
printf '{CORRUPT\n' > "$COV_CORRUPT"
run_expect_rc 1 "R9 #7: corrupted --coverage-map fails closed" \
  "$PIT" run --target "$TMP_DIR/real_e2e/clamp.aln" --coverage-map "$COV_CORRUPT" --test-cmd "true"

# 4j. Native Pure-Alien MCP v2 (12 tools, 15 families, Content-Length: binary framing)
NATIVE_MCP_IN="$TMP_DIR/native_mcp_in.bin"
NATIVE_MCP_OUT="$TMP_DIR/native_mcp_out.bin"
node -e '
  const fs = require("node:fs");
  const msgs = [
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "repro", version: "2.0.0" } } },
    { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
    { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "pit_scan", arguments: { source: "(def f ((x i64)) -> i64 (if (fx= x 0) (fx+ x 1) x))", kinds: "all" } } },
  ];
  const chunks = msgs.map((m) => {
    const b = Buffer.from(JSON.stringify(m), "utf8");
    return Buffer.concat([Buffer.from(`Content-Length: ${b.length}\r\n\r\n`, "ascii"), b]);
  });
  fs.writeFileSync(process.argv[1], Buffer.concat(chunks));
' "$NATIVE_MCP_IN"

"$PIT" mcp < "$NATIVE_MCP_IN" > "$NATIVE_MCP_OUT"

if node -e '
  const fs = require("node:fs");
  const buf = fs.readFileSync(process.argv[1]);
  const text = buf.toString("utf8");
  const msgs = [];
  if (text.includes("Content-Length:")) {
    let off = 0;
    while (off < buf.length) {
      const sep = buf.indexOf("\r\n\r\n", off);
      if (sep < 0) break;
      const hdr = buf.slice(off, sep).toString("ascii");
      const m = /Content-Length:\s*(\d+)/i.exec(hdr);
      if (!m) process.exit(1);
      const len = Number(m[1]);
      off = sep + 4;
      msgs.push(JSON.parse(buf.slice(off, off + len).toString("utf8")));
      off += len;
    }
  } else {
    for (const line of text.trim().split(/\r?\n/)) msgs.push(JSON.parse(line));
  }
  if (msgs.length !== 3) process.exit(2);
  if (msgs[0].result?.serverInfo?.name !== "alien-pit-native-mcp" || msgs[0].result?.serverInfo?.version !== "2.0.0") process.exit(3);
  if (!Array.isArray(msgs[1].result?.tools) || msgs[1].result.tools.length !== 12) process.exit(4);
  const scan = JSON.parse(msgs[2].result?.content?.[0]?.text || "{}");
  const kinds = new Set((scan.mutants || []).map((m) => m.kind));
  if (scan.total < 4 || !kinds.has("eq_neg") || !kinds.has("const_num") || !kinds.has("incr_decr")) process.exit(5);
' "$NATIVE_MCP_OUT"; then
  pass "E2E v2.0.0 native ./build/alien-pit mcp (Content-Length: framing, 12 tools, 15-family pit_scan)"
else
  fail "E2E v2.0.0 native ./build/alien-pit mcp check failed"
fi

printf '=== ALIEN-PIT REPRO v2.0.0 COMPLETE: %d passed, %d failed ===\n' "$PASSED" "$FAILED"
exit 0
