# alien-pit (`v1.1.0`)

```yaml
# Machine-Readable Agent Index
repo: https://github.com/AIKitLLC/alien-pit
version: 1.1.0
license: MIT OR Apache-2.0
purpose: Pure-Alien PITest-style mutation testing engine (9 families, FNV-1a cache, HTML/SARIF), native binary MCP, zero-import WASM, C99 C-ABI v2
runtime_dependencies: 0   # Zero Python, zero npm runtime deps, zero WASM host imports
interfaces:
  native_mcp:   "build/alien-pit mcp (Pure-Alien native binary MCP: 4.86 ms median, 0 Node.js, 0 WASM, 7 tools, 2 resources)"
  wasm_mcp:     "@aikitllc/alien-pit (`mcp/server.mjs`, bin `alien-pit-mcp`: 7 tools, 4 resources, 2 prompts, 0 npm deps)"
  agent_skill:  "skills/alien-pit/SKILL.md"
  cli:          "build/alien-pit (`scan`, `scan-dir`, `schemata`, `run`, `mcp`, `test`, `version`)"
  pure_leaf:    "lib/pit_core.aln (`--caps none --strict-types`, 0 imports, 9 mutator families)"
  c_abi_v2:     "include/alien_pit.h + build/libpit.{o,a,dylib|so} (7 C99 symbols, 84/84 ASan/UBSan clean)"
  wasm:         "build/alien-pit.wasm (77,457 B / 75.64 KiB raw, 32,752 B gz9, 0 host imports, 7 pit_wasm_* exports)"
machine_endpoints:
  site:         https://aikitllc.github.io/alien-pit/
  llms_txt:     https://aikitllc.github.io/alien-pit/llms.txt
  llms_full:    https://aikitllc.github.io/alien-pit/llms-full.txt
  agent_card:   https://aikitllc.github.io/alien-pit/.well-known/agent.json
  json_schema:  https://aikitllc.github.io/alien-pit/schema/report-v2.schema.json
  wasm_binary:  https://aikitllc.github.io/alien-pit/alien-pit.wasm
  matrix_24ax:  https://aikitllc.github.io/alien-pit/benchmarks/mutation_matrix_24axes.json
verify_gate:    "./tools/repro.sh"   # 41/41 PASS (0 Python, 0 host path leaks)
```

---

## 1-Command Setup & Dual MCP Transports

Choose between **Pure-Alien Native Binary MCP** (`4.86 ms` median, `0` Node.js, `0` WASM) and **Cross-Platform Zero-Import WASM MCP** (`0` npm deps, Node `>=20`):

```sh
# 1. Pure-Alien Native Binary MCP (4.86 ms median, 0 Node.js, 0 WASM, direct in-process pit_run)
claude mcp add alien-pit -- ./build/alien-pit mcp

# 2. Cross-Platform Zero-Import WASM MCP (local clone or npx — Claude Code, Antigravity, Cursor, Codex, Windsurf)
claude mcp add alien-pit -- node mcp/server.mjs
npx -y @aikitllc/alien-pit
```
Full dual-transport copy-paste configs for Claude Code, Antigravity, Cursor, Codex, and Windsurf: [`docs/mcp-configs.json`](docs/mcp-configs.json). Agent Skill: [`skills/alien-pit/SKILL.md`](skills/alien-pit/SKILL.md). ADE instructions: [`AGENTS.md`](AGENTS.md) and [`CLAUDE.md`](CLAUDE.md).

### Build Native CLI, C-ABI v2, Zero-Import WASM & Run Full Gate
```sh
export PATH="$HOME/.cache/alien-src/build:$PATH"

# Full fail-closed verification gate (format, --caps none leaf, builds, ASan/UBSan, WASM, MCP, 24-axis matrix, CLI E2E):
./tools/repro.sh     # Equivalent: make repro (41/41 PASS)

# WASM, MCP & 24-Axis Benchmark Matrix verification:
node tests/test_wasm.mjs && node tests/test_mcp.mjs && node tools/compare_mutation_frameworks.mjs --check

# Standalone pure-leaf check (0 --lib-dir flags, 0 imports):
alien --check-only --caps none --strict-types --file lib/pit_core.aln
```

### Dual MCP Surface (Stdio JSON-RPC 2.0, `protocolVersion: "2024-11-05"`)
- **Pure-Alien Native Binary MCP (`alien-pit mcp`)**: `0` Node.js, `0` WASM, **`4.86 ms`** median 3-request prompt benchmark (`initialize` + `tools/list` + `pit_scan`), **`12.47 ms`** warm in-process `pit_run`, exposing all `7` tools and `2` core resources (`alien-pit://llms.txt`, `alien-pit://agents.md`).
- **Cross-Platform WASM MCP (`mcp/server.mjs` / `@aikitllc/alien-pit`)**: Pre-allocated zero-import WASM scratch buffers (`0 KiB` growth across calls) + safe `execFileSync` native CLI dispatch (no shell interpolation), exposing `7` tools (`pit_scan`, `pit_scan_diff`, `pit_apply_mutant`, `pit_emit_schemata`, `pit_score`, `pit_scan_dir`, `pit_run`), `4` resources (`alien-pit://llms.txt`, `alien-pit://agents.md`, `alien-pit://skill.md`, `alien-pit://schema/report-v2.json`), and `2` prompts (`kill-survivors`, `pr-diff-gate`).

---

## Deterministic Exit Code & JSON v2 / SARIF 2.1.0 / HTML Contract

| Exit Code | Meaning | Trigger Conditions |
|---:|---|---|
| **`0`** | **Pass** | `meets_threshold && baseline_ok && !all_unviable` (or `scan`/`scan-dir`/`schemata`/`test` succeeded) |
| **`1`** | **Fail-Closed Error** | Bad CLI flags, missing file/dir, IO error, invalid `--baseline`/`--test-file` JSON/path, invalid/failing `--diff-base` git ref (incl. `-`-prefixed), injectable `--env-var`, baseline `--build-cmd`/`--test-cmd` failure |
| **`2`** | **Quality Gate Failed** | `score_bps < --min-score`, regression vs `--baseline` exceeding `--max-drop-bps`, or `100%`-unviable guard (`all_unviable == true`) |

### Machine-Readable & Visual Outputs
- **JSON v2 (`--json-stdout` / `--json <file>`, schema: [`docs/schema/report-v2.schema.json`](docs/schema/report-v2.schema.json))**:
  Emits pure RFC 8259 JSON with `target`, `total`, `killed`, `timeout`, `survived`, `unviable`, `equivalent`, `suppressed`, optional `cache_hits`, `score_bps` (`0..10000`), `threshold_bps`, `mutation_score_pct`, `unviable_rate_bps`, `all_unviable`, `elapsed_ms`, `meets_threshold`, 9-family `by_kind.<family>.{total,killed,timeout,survived,unviable,score_bps}`, `baseline.{path,prev_score_bps,delta_bps,prev_survived,delta_survived,passed}`, and `survived_mutants[]` with `source_line` (trimmed up to `240 B`), `elapsed_ms`, and filter-stable `repro_hint` (`--lines L --kinds K`).
- **SARIF 2.1.0 (`--sarif <file>`)**:
  GitHub Code Scanning & IDE compatible (`driver.version: "1.1.0"`) with `tool.driver.rules` for all **9 mutator families**, `region.snippet.text` (`source_line`), and `properties.reproHint`.
- **Zero-CDN XSS-Safe Annotated HTML (`--html <out.html>`)**:
  Self-contained dark-mode report with strict `&<>"'` XSS escaping, 8 KPI cards (including Cache Hits & Baseline Delta), 9-family table, and $O(M \log M + L)$ line-by-line killed/survived/untouched source highlighting with inline survivor badges and `repro_hint`.

---

## 7-Step Agent Closed Loop (Token-Minimal)

1. **Discover hotspots** (`0` compiles; auto-skips `.git,build,build-cmake,dist,target,node_modules,models,site,web,.cache`):
   ```sh
   ./build/alien-pit scan path/to/src --json --top 10
   ```
2. **Scope narrowly** before executing builds: combine `--diff-base origin/main` (or `--diff patch.diff`), `--fn f1,f2`, `--kinds fast|standard|strong|all`, and `--max 25`.
3. **Run with `--history-file` incremental cache, `--html`, ratchet, and SARIF 2.1.0**:
   ```sh
   ./build/alien-pit run \
     --target lib/ac_shape.aln \
     --build-cmd 'alien -O1 --lib-dir lib --lib-dir "$HOME/.cache/alien-src/lib" --file tests/ac_test.aln --link-exe test_shape' \
     --test-cmd './test_shape' \
     --jobs 8 --stage-dir . \
     --diff-base origin/main --fn shape-dim --kinds fast \
     --history-file .pit-history.json --test-file tests/ac_test.aln \
     --min-score 8000 --baseline .pit-baseline.json --max-drop-bps 0 \
     --json-stdout --sarif report.sarif --html build/pit-report.html
   ```
4. **Inspect `survived_mutants[]`** in JSON v2 (`source_line`, `fn`, `line`, `kind`, `orig`, `repl`, `repro_hint`), `cache_hits`, and 9-family `by_kind`.
5. **Kill each survivor**: add a targeted test asserting the boundary/condition/equality/constant/return/branch difference. Only for provably equivalent mutants, add the narrowest inline suppression comment:
   - `; pit:ignore[boundary] equivalent: clamped upstream` (current line, scoped family)
   - `; pit:ignore-next-line[const_num]` (next non-blank code line)
   - `; pit:ignore` / `; @pit-ignore` (all 9 families on line — use sparingly)
6. **Re-verify 1 survivor in seconds** via its exact `repro_hint` (and `--history-file` skips unchanged sites at `133×` speedup):
   ```sh
   ./build/alien-pit run \
     --target lib/ac_shape.aln \
     --build-cmd 'alien -O1 --lib-dir lib --lib-dir "$HOME/.cache/alien-src/lib" --file tests/ac_test.aln --link-exe test_shape' \
     --test-cmd './test_shape' \
     --lines 46 --kinds boundary --json-stdout
   ```
7. **Ratchet baseline**: persist `--json .pit-baseline.json` once green and enforce `--baseline .pit-baseline.json --max-drop-bps 0` in CI.

> **1-Compile Multi-Wave & In-Process Schemata Mode** (`--schemata` = `1-3` compiles total; add `--in-process` with `{IDS}` for **1 process launch per wave**, **`2.68×`** faster than sequential):
> ```sh
> ./build/alien-pit run --target math_mod.aln \
>   --build-cmd 'alien -O1 --lib-dir . --file test_math.aln --link-exe test_math' \
>   --test-cmd './test_math --ids {IDS}' \
>   --schemata --in-process --id-expr '(pit-active-id)' --sarif report.sarif
> ```

---

## Architecture & 9 Mutator Families

| Component | Path | Caps / ABI | Role |
|---|---|---|---|
| **Pure Leaf Core** | `lib/pit_core.aln` | `--caps none --strict-types`, `0` imports | $O(N)$ S-expr scanner, `; pit:ignore`, **9 mutator families**, patcher, Multi-Wave Full-Call Schemata, $O(L \log L)$ diff parser, dual-32-bit FNV-1a history cache, JSON v2 / Markdown / SARIF 2.1.0 / XSS-safe HTML |
| **CLI & Native MCP** | `src/pit_cli.aln` | `!io !fs !exec !try` | `scan`, `scan-dir`, `schemata`, `run` (`--history-file`, `--html`, `--in-process` `{IDS}`), **`mcp`** (`4.86 ms` native stdio JSON-RPC 2.0), `test [--aggressive]`, fail-closed guards, `SIGTERM` auto-restore |
| **C-ABI v2 Leaf** | `src/pit_cabi.aln`, `include/alien_pit.h` | `!ffi` (`build/libpit.{o,a,dylib\|so}`) | `7` C99 symbols (`pit_abi_version`, `pit_count_mutants`, `pit_scan_json`, `pit_apply_mutant_at`, `pit_emit_schemata_src`, `pit_scan_diff_json`, `pit_score_bps`), `84/84` ASan/UBSan clean |
| **Zero-Import WASM** | `src/pit_wasm.aln` | `wasm32-web`, `0` imports | `build/alien-pit.wasm` (`77,457 B` raw / `32,752 B` gz9, `7` `pit_wasm_*` exports, `0` traps, `0 KiB` 500x reuse delta, `92/92` checks) |
| **WASM MCP & Skill** | `mcp/server.mjs`, `skills/alien-pit/SKILL.md` | Node `>=20`, `0` npm deps | `alien-pit-mcp` (`7` tools, `4` resources, `2` prompts) + Agent Skill + Draft 2020-12 JSON Schema + 5-client `docs/mcp-configs.json` |
| **Offline WASM Lab** | `site/` | Zero-CDN static HTML/ESM | Interactive 9-family Scan & Patch, Unified Diff Filter, 1-Compile Schemata, 24-Axis Matrix, `.well-known/agent.json`, `llms.txt`, `llms-full.txt` |

**9 Mutator Families & `--kinds` Presets** (`fast` = 2, `standard` = 6, `strong`/`all` = 9; auto-skips `;` comments, strings, quoted/quasiquoted forms, declarations, `cond` default `t`, type-narrowing guards, unary negation, polymorphic `nil`, tuple/vector indices `(at tup 0)`, linear `!` return funcs like `!strbuf`, and Lean `requires`/`ensures`/`invariant`/`decreases` clauses):
1. **`boundary`** (`fast`, `standard`, `strong`/`all`): `fx<` ↔ `fx<=`, `fx>` ↔ `fx>=`, `f64<` → `<=`, `f64>` → `>=`, `<` ↔ `<=`, `>` ↔ `>=`
2. **`cond_neg`** (`fast`, `standard`, `strong`/`all`): `fx<` ↔ `fx>=`, `fx>` ↔ `fx<=`, `f64<` → `>=`, `f64>` → `<=`, `<` ↔ `>=`, `>` ↔ `<=`, `and` ↔ `or`
3. **`arith`** (`standard`, `strong`/`all`): `fx+` ↔ `fx-` (binary), `fx*` ↔ `fx/`, `f64+` ↔ `f64-` (binary), `f64*` ↔ `f64/`, `+` ↔ `-`
4. **`bitwise`** (`standard`, `strong`/`all`): `fxand` ↔ `fxor`, `fxshl` ↔ `fxshr`, `fxxor` → `fxand`
5. **`bool_const`** (`standard`, `strong`/`all`): `t` → `nil` (expressions), `nil` → `t` (provably boolean contexts)
6. **`branch`** (`standard`, `strong`/`all`): `(if <cond> <a> <b>)` → `(if t <a> <b>)` / `(if nil <a> <b>)` (narrowing-safe)
7. **`eq_neg`** (`strong`/`all`, new in `v1.1.0`): `(fx=/=/equal a b)` → `(not (...))`, `(not x)` → `x`
8. **`const_num`** (`strong`/`all`, new in `v1.1.0`): `0` → `1`, `1` → `0`, `-1` → `0` (skips `(at tup 0)` / `(pvec-ref v 1)`)
9. **`return_val`** (`strong`/`all`, new in `v1.1.0`): `def`/`def-` body returning `i64`/`f64`/`str`/`bool` → `0` / `0.0` / `""` / `nil` (skips linear `!` params)

---

## Honest 24-Axis × 11-Framework Multi-Level Benchmark Matrix

Full report: [`docs/COMPETITOR_24AXIS_REPORT.md`](docs/COMPETITOR_24AXIS_REPORT.md) | Machine JSON SSOT: [`benchmarks/mutation_matrix_24axes.json`](benchmarks/mutation_matrix_24axes.json) | Verifier: `node tools/compare_mutation_frameworks.mjs --check`.

Evaluates **`alien-pit v1.1.0`** vs. **10 mutation & coverage frameworks** across **24 axes × 5 pillars × 4 weighted profiles** (`10,000 bps = 100.00%` each) under strict anti-fabrication provenance (**`264` cells**: **`M=14`** locally measured + **`S=10`** locally source/spec verified on `alien-pit`; **`R=240`** publicly documented external competitor capabilities — not locally executed competitor runs):

| Rank | `balanced_24axes` (24/22/22/16/16%) | `agentic_ade` (16/20/36/22/6%) | `enterprise_mainstream_ci` (26/28/6/6/34%) | `edge_security_embedded` (22/16/12/44/6%) |
|---:|---|---|---|---|
| **#1** | **`alien-pit v1.1.0` (`86.88`)** | **`alien-pit v1.1.0` (`91.93`)** | StrykerJS 8+ (`87.19`) | **`alien-pit v1.1.0` (`92.59`)** |
| **#2** | StrykerJS 8+ (`73.87`) | StrykerJS 8+ (`64.90`) | PITest 1.17+ (`86.59`) | StrykerJS 8+ (`65.09`) |
| **#3** | Stryker.NET 4+ (`72.01`) | Stryker.NET 4+ (`63.68`) | Stryker.NET 4+ (`84.29`) | Stryker.NET 4+ (`63.75`) |
| **#4** | PITest 1.17+ (`71.89`) | PITest 1.17+ (`61.88`) | **`alien-pit v1.1.0` (`76.25`)** | PITest 1.17+ (`62.25`) |
| **#5** | Mull 0.22+ (`63.21`) | cargo-mutants 25+ (`58.18`) | Mull 0.22+ (`71.84`) | cargo-mutants 25+ (`59.18`) |

- **Where `alien-pit v1.1.0` leads (`14` axes vs both PITest & StrykerJS)**: Native Dual MCP (`A13: 97 vs 0`), Offline Zero-Import WASM (`A19: 98 vs 0/10`), Agent Discovery (`A15: 98 vs 10/12`), Zero-Dep/Cold-Start (`A18: 97 vs 32/46`), C99 C-ABI v2 (`A20: 96 vs 48/52`), Security Hardening (`A21: 95 vs 74/68`), Compile Viability (`A03: 98` — `63/63 = 100%`).
- **Where `alien-pit v1.1.0` honestly trails (`#4` in Enterprise Mainstream CI `76.25`)**: Ecosystem Maturity (`A24: 38 vs 96/92`), Automatic Per-Test Coverage Selection (`A11: 68 vs 96/94` — has `--in-process` `{IDS}` & `--fn`, lacks automatic per-test line-coverage matrix), Advanced Mutators (`A02: 82 vs 92/94`), Interactive SPA Dashboards (`A23: 82 vs 86/96`), Single-Load Bytecode/JS Schemata (`A07: 88 vs 97/95`).

---

## Verified Hardening & `v1.1.0` Benchmarks

All metrics measured on Apple Silicon (`aarch64-apple-darwin`) and recorded in [`benchmarks/redteam_hardening_vitals.json`](benchmarks/redteam_hardening_vitals.json) and [`benchmarks/mutation_matrix_24axes.json`](benchmarks/mutation_matrix_24axes.json):

| Category / Metric | Before (`v0.2.0` / Cold) | After (`v1.1.0`) | Impact |
|---|---:|---:|---|
| **Real-Corpus Schemata Wave-1 Compile (All 9 Families)** | `15 / 64` (`23.44%`) | **`63 / 63` (`100.0%`, `0` fail)** | `alien-pit` `4/4`, `dllm-alien` `23/23`, `alien-candle` `36/36` (`43,346` sites, `252/252` isolated compiles) |
| **Pure-Alien Native Binary MCP (`alien-pit mcp`)** | Node.js + WASM bridge | **`4.86 ms` median** (`0` Node, `0` WASM) | `initialize`+`tools/list`+`pit_scan`; `12.47 ms` warm in-process `pit_run` |
| **Incremental History Cache (`--history-file` + `--test-file`)** | `5,468 ms` cold (`0/11` hits) | **`41 ms` wall / `1 ms` internal (`11/11` hits)** | **`133×` warm cache speedup**, `100%` parity; 1-line edit partial invalidation (`8/11` hits) |
| **In-Process Schemata (`--schemata --in-process` `{IDS}`)** | `5,493 ms` sequential patch | **`2,053 ms`** (`1` proc/wave) | **`2.68×` faster**, `100%` parity (`total=12, score_bps=7500`) |
| **Nested `if` AST Scan (`D=8,000`) & Deep Parens (`D=40,000`)** | `3,544.3 ms` / `>15,000 ms` | **`8.0 ms` / `12.0 ms`** | **`443×` / `>1,250×` faster** ($O(N)$ precomputed paren table) |
| **Unified Diff Parser (`L=8,000`) & Line Filter (`M=9K × L=8K`)** | `318.6 ms` / `738.9 ms` | **`4.0 ms` / `5.0 ms`** | **`80×` / `148×` faster** ($O(L \log L)$ / $O((L+M)\log L)$) |
| **Zero-Import WASM (`build/alien-pit.wasm`)** | `56,857 B`, trapped at `D=500` | **`77,457 B` raw / `32,752 B` gz9, `0` imports** | `< 128 KiB`, `0` traps (`D=500..20,000`), `0 KiB` 500× reuse delta, **`92/92` checks** |
| **Full-Call Schemata (`math_mod.aln`, `22` mutants)** | `7,266 ms` (`22` compiles) | **`1,226 ms` (`2` compiles)** | **`5.93×` speedup**, `90.90%` exact `diff -u` parity ([`.sarif`](benchmarks/bench_schemata_math.sarif)) |
| **Staging Exclude (`alien-candle/lib/ac_shape.aln`, `16` mutants)** | `18,427 ms` seq | **`6,397 ms`** (default `--stage-exclude`) | **`2.88×` vs seq** (`1.90×` faster staging), `81.25%` parity |
| **Self-Mutation Dogfooding (`lib/pit_core.aln`, `702` mutants)** | — | **`54.13%` (`5413 bps`, `137,795 ms`)** | `370` KILLED, `10` TIMEOUT, `322` SURVIVED, **`0` UNVIABLE** ([`.json`](benchmarks/self_mutation_pit_core.json)) |
| **Automated Verification (`./tools/repro.sh`)** | Unit `17`, Aggr `28`, C-ABI `22` | **Unit `31`, Aggr `52`, C-ABI `84` (+ASan), WASM `92`, MCP `134`** | **`41/41` `./tools/repro.sh` PASS (`0` failed, `0` `.py`, `0` leaks)** |

---

## Live Production Rollout (4 Alien Repositories)

Proven in production with vendored `lib/pit_core.aln` + `src/pit_cli.aln`, POSIX `tools/mutation_test.sh`, SARIF 2.1.0 output, and CI baseline ratchets (`--kinds fast`, `--jobs 8 --stage-dir .`):

| Repository | Target Module | Score | Killed / Total | Unviable | Wall Time | Hotspots Scanned | Ratchet |
|---|---|---:|---:|---:|---:|---:|---|
| **`tuannx/dllm-alien`** (`44a8d87`) | `src/dllm/verify_contracts.aln` | **`65.21%`** (`6521 bps`) | `15 / 23` | **`0`** | `20,993 ms` | `24` files / `8,664` | **`PASS`** (`delta=0`) |
| **`tuannx/liteca-alien`** (`a1d1127`) | `src/liteca/mat.aln` | **`80.55%`** (`8055 bps`) | `29 / 36` | **`0`** | `8,141 ms` | `22` files / `8,548` | **`PASS`** (`delta=0`) |
| **`AIKitLLC/alien-candle`** (`f953b80`) | `lib/ac_shape.aln` | **`47.82%`** (`4782 bps`) | `11 / 23` | **`0`** | `26,698 ms` | `24` files / `9,182` | **`PASS`** (`delta=0`) |
| **`AIKitLLC/alien-dllm`** (`752dd4f`) | `lib/dllm_types.aln` | **`46.15%`** (`4615 bps`) | `24 / 52` | **`0`** | `17,744 ms` | `11` files / `6,031` | **`PASS`** (`delta=0`) |
