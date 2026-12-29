# alien-pit (`v2.0.0`)

```yaml
# Machine-Readable Agent Index
repo: https://github.com/AIKitLLC/alien-pit
version: 2.0.0
license: MIT OR Apache-2.0
purpose: Pure-Alien PITest-style mutation testing engine (15 families, sound equivalent pruning, per-test coverage, Balanced O(log K) BST Schemata, CI sharding, transitive Merkle history, interactive zero-CDN HTML dashboard), dual 12-tool MCP servers, zero-import WASM v3, C99 C-ABI v3, safe Rust crate
runtime_dependencies: 0   # Zero Python, zero npm runtime deps, zero WASM host imports
interfaces:
  native_mcp:   "build/alien-pit mcp (Pure-Alien native MCP v2: 4.86 ms median, 0 Node/WASM, 12 tools, 3 resources, 3 prompts, Content-Length+NDJSON)"
  wasm_mcp:     "@aikitllc/alien-pit (`mcp/server.mjs`, bin `alien-pit-mcp`: 12 tools, 5 resources, 3 prompts, 0 npm deps)"
  gh_action:    "action.yml (composite GitHub Action: 18 inputs, 4 outputs, SHA-256 checksum verification, SARIF/JUnit/SVG)"
  mcp_registry: "server.json (Official MCP Registry schema 2025-12-11: io.github.aikitllc/alien-pit)"
  rust_crate:   "bindings/rust/ (zero-dep safe Rust wrapper, #![deny(unsafe_code)], 10/10 cargo test)"
  agent_skill:  "skills/alien-pit/SKILL.md"
  cli:          "build/alien-pit (`scan`, `scan-dir`, `schemata`, `equivalents`, `instrument`, `triage`, `diff-report`, `run-diff`, `run`, `mcp`, `test`, `version`)"
  pure_leaf:    "lib/pit_core.aln (`--caps none --strict-types`, 0 imports, 15 mutator families)"
  html_ui:      "src/pit_html.aln (zero-CDN interactive dashboard, 0 innerHTML sinks, XSS/ctrl/U+2028-safe)"
  c_abi_v3:     "include/alien_pit.h + build/libpit.{o,a,dylib|so} (13 C99 symbols, 159/159 ASan/UBSan clean)"
  wasm_v3:      "build/alien-pit.wasm (116,709 B / 113.97 KiB raw, 46,500 B gz9, 0 host imports, 12 pit_wasm_* exports)"
machine_endpoints:
  site:         https://aikitllc.github.io/alien-pit/
  llms_txt:     https://aikitllc.github.io/alien-pit/llms.txt
  llms_full:    https://aikitllc.github.io/alien-pit/llms-full.txt
  agent_card:   https://aikitllc.github.io/alien-pit/.well-known/agent.json
  mcp_card:     https://aikitllc.github.io/alien-pit/.well-known/mcp.json
  schema_v3:    https://aikitllc.github.io/alien-pit/schema/report-v3.schema.json
  schema_v2:    https://aikitllc.github.io/alien-pit/schema/report-v2.schema.json
  wasm_binary:  https://aikitllc.github.io/alien-pit/alien-pit.wasm
  matrix_24ax:  https://aikitllc.github.io/alien-pit/benchmarks/mutation_matrix_24axes.json
  rounds_log:   https://aikitllc.github.io/alien-pit/benchmarks/rounds_10_log.json
verify_gate:    "./tools/repro.sh"   # v2.0.0 fail-closed gate (0 Python, 0 host path leaks)
```

---

## 1-Command Setup & Dual 12-Tool MCP Transports

```sh
# 1. Pure-Alien Native Binary MCP v2 (4.86 ms median, 0 Node/WASM, 12 tools, Content-Length+NDJSON)
claude mcp add alien-pit -- ./build/alien-pit mcp

# 2. Cross-Platform Zero-Import WASM v3 MCP (0 npm deps, Node >=20, 12 tools, 5 resources, 3 prompts)
claude mcp add alien-pit -- node mcp/server.mjs
npx -y @aikitllc/alien-pit
```

Also available via **Official MCP Registry** (`server.json` -> `io.github.aikitllc/alien-pit`), **GitHub Actions** (`action.yml`, 18 inputs w/ SHA-256 verification), **safe Rust crate** (`bindings/rust/`), and **C99 / Node WASM examples** (`examples/c/basic_scan.c`, `examples/node/wasm_embed.mjs`). Full 5-client configs: [`docs/mcp-configs.json`](docs/mcp-configs.json). Agent Skill: [`skills/alien-pit/SKILL.md`](skills/alien-pit/SKILL.md).

### Build Native CLI, C-ABI v3, WASM v3, Rust Binding & Full Gate

```sh
export PATH="$HOME/.cache/alien-src/build:$PATH"

./tools/repro.sh     # Full v2.0.0 fail-closed gate (make repro)
make fmt && make check && make test
node tests/test_wasm.mjs && node tests/test_mcp.mjs && node tools/compare_mutation_frameworks.mjs --check
alien --check-only --caps none --strict-types --file lib/pit_core.aln
```

### Dual MCP Surface (Exact 12-Tool Parity, `protocolVersion: "2024-11-05"`, `8 MiB` Frame Cap)

- **12 Tools**: `pit_scan`, `pit_scan_diff`, `pit_apply_mutant`, `pit_emit_schemata`, `pit_score`, `pit_equivalents`, `pit_coverage`, `pit_triage`, `pit_diff_report`, `pit_shard_plan`, `pit_scan_dir`, `pit_run` (with `fields` / `limit` projection and strict R9 schema/UTF-8/framing hardening).
- **Prompts (`3`)**: `kill-survivors`, `pr-diff-gate`, `coverage-audit`.
- **Resources**: Native `3` (`llms.txt`, `agents.md`, `report-v3.json`); WASM `5` (`+ skill.md`, `report-v2.json`).

---

## Deterministic Exit Codes, Report v3 & Visual/CI Outputs

| Exit Code | Meaning | Trigger Conditions |
|---:|---|---|
| **`0`** | **Pass** | `meets_threshold && ratchets_ok && baseline_ok && !all_unviable` (or non-regressed `diff-report`) |
| **`1`** | **Fail-Closed Error** | Invalid args, missing/symlink/corrupt path, injection blocked (`{TESTS}`, `probe_fn`, `--env-var`, `--diff-base`), `--stage-dir` escape, invalid `--coverage-map`/`--baseline`/`--shard`/`--adaptive-timeout`, malformed `diff-report`/`triage` JSON, baseline build/test failure |
| **`2`** | **Quality Gate / Regression** | `score_bps < --min-score`, `--min-family-score`, `--min-test-strength`, `--max-survivors`, `--fail-on-no-coverage`, `--max-unviable-rate-bps`, baseline regression `> --max-drop-bps`, `diff-report` regression, or `all_unviable == true` |

- **Report v3 JSON (`--schema v3` / `--report-v3`, [`docs/schema/report-v3.schema.json`](docs/schema/report-v3.schema.json))**: Draft 2020-12 strict schema (backward-compatible w/ v2) adding 15 families, `equivalent_pruned`, `no_coverage`, `test_strength_bps`, `mutation_score_effective_bps`, `per_function`, `shard`, `history_stats`, `coverage`, `attestation` (pure FIPS 180-4 SHA-256), `pr_comment_md`, and per-survivor `repro_cmd` (`--target`) + `suggested_assert`.
- **Interactive Zero-CDN HTML Dashboard (`--html`, `src/pit_html.aln`)**: SVG donut, clickable 15-family stacked bar chart, sortable per-function jump table, sticky filters + search, inline side-by-side diff drawer, dark/light theme, `j`/`k`/`/`/`Esc`, **`0` `innerHTML` sinks**, strict XSS/control/U+2028/U+2029 escaping (`41,668 B` sample; `2,000` mutants in `31 ms`).
- **CI Outputs**: **SARIF 2.1.0** (`--sarif`, 15 rules + snippets), **JUnit XML** (`--junit`), **LCOV** (`--lcov`, control-byte-safe `SF:`), **SVG Badge** (`--badge`), **PR Comment Markdown** (`--pr-comment`).

---

## 7-Step Agent Closed Loop (`v2.0.0`)

1. **Discover hotspots / PR plan**: `./build/alien-pit scan path/to/src --json --top 10` (or `run-diff --diff-base origin/main --dir path/to/src`).
2. **Audit provable equivalents** (`run` prunes by default; disable with `--no-prune-equivalents`): `./build/alien-pit equivalents lib/mod.aln --json`.
3. **Run narrowly with coverage, sharding, Merkle cache & all reports**:
   ```sh
   ./build/alien-pit run \
     --target lib/ac_shape.aln \
     --build-cmd 'alien -O1 --lib-dir lib --lib-dir "$HOME/.cache/alien-src/lib" --file tests/ac_test.aln --link-exe test_shape' \
     --test-cmd './test_shape --tests {TESTS}' \
     --jobs auto --stage-dir . --shard 0/2 \
     --diff-base origin/main --diff-expand-callers 1 --kinds fast --kill-first \
     --coverage-map build/coverage.json --adaptive-timeout 5 \
     --history-file .pit-history.json --test-file tests/ac_test.aln --history-prune --history-stats \
     --min-score 8000 --min-test-strength 8500 --fail-on-no-coverage \
     --baseline .pit-baseline.json --max-drop-bps 0 \
     --schema v3 --json-stdout --sarif report.sarif --html build/pit-report.html \
     --junit build/junit.xml --lcov build/pit.lcov --badge build/badge.svg --pr-comment build/pr.md
   ```
4. **Triage survivors**: `./build/alien-pit triage build/pit-v3.json --limit 10` (`P0` `NO_COVERAGE` -> `P1` -> `P2`, with `repro_cmd --target` and `suggested_assert`).
5. **Kill or narrowly suppress**: Add targeted tests first; for provably equivalent mutants only, use `; pit:ignore[kind] reason`, `; pit:ignore-next-line[kind]`, `; pit:ignore-file[kind]`, `; pit:ignore-start[kind]`..`; pit:ignore-end`, or `; pit:ignore-fn[kind] <name>`.
6. **Re-verify 1 survivor fast** with `repro_cmd` (`--target` + `--lines L --kinds K`; transitive Merkle cache gives **`133×`** warm speedup).
7. **Diff & ratchet**: `./build/alien-pit diff-report .pit-baseline.json build/pit-v3.json` (`rc=2` on regression) and lock in `--baseline`.

---

## Architecture & 15 Mutator Families

| Component | Path | Caps / ABI | Key Capabilities |
|---|---|---|---|
| **Pure Leaf Core** | `lib/pit_core.aln` (`5,942` lines) | `--caps none --strict-types`, `0` imports | **15 families**, exact equiv pruner (`694`/`0` FPs), `; pit:ignore-file/start/end/fn`, coverage instrumenter (`3,889` fns), Balanced $O(\log K)$ BST Schemata (`2,548` nodes), `NO_COVERAGE`, caller expansion, sharding, Merkle `pit-per-fn-hashes`, Report v3, SARIF/JUnit/LCOV/SVG/PR/triage/diff-report |
| **Interactive HTML** | `src/pit_html.aln` (`1,180` lines) | `--caps none --strict-types` | Zero-CDN dashboard, SVG donut, 15-family bar, diff drawer, `0` `innerHTML`, ctrl/U+2028-safe |
| **CLI & Native MCP** | `src/pit_cli.aln` (`5,099` lines) | `!io !fs !exec !try` | 12 subcommands, `--jobs auto`, `--shard K/N`, `--coverage-map`, `--adaptive-timeout`, Native MCP v2 (`12` tools, `Content-Length:`+NDJSON, `8 MiB`), `17/17` R9 fixes |
| **C-ABI v3 & Rust** | `src/pit_cabi.aln`, `include/alien_pit.h`, `bindings/rust/` | `!ffi` + safe Rust (`#![deny(unsafe_code)]`) | `13` C99 syms (`159/159` ASan/UBSan), Rust crate (`10/10`), C99 & Node examples |
| **Zero-Import WASM v3** | `src/pit_wasm.aln` (`251` lines) | `wasm32-web`, `0` imports | `12` `pit_wasm_*` exports, `116,709 B` raw / `46,500 B` gz9 (`< 128 KiB`), `0` traps, `0 KiB` delta |
| **WASM MCP & CI** | `mcp/server.mjs`, `action.yml`, `server.json`, `site/` | Node `>=20`, `0` npm deps | `12` tools, `5` res, `3` prompts, composite GH Action (SHA-256), MCP Registry, 5-tab zero-CDN Lab |

**15 Mutator Families** (`fast` = 2, `standard` = 6, `strong` = 9, `all` = 15):
1. `boundary` (`fast..all`) | 2. `cond_neg` (`fast..all`) | 3. `arith` (`standard..all`) | 4. `bitwise` (`standard..all`) | 5. `bool_const` (`standard..all`) | 6. `branch` (`standard..all`) | 7. `eq_neg` (`strong..all`) | 8. `const_num` (`strong..all`) | 9. `return_val` (`strong..all`) | 10. `incr_decr` (`all`, `11,889` sites) | 11. `negate_arith` (`all`, `61`) | 12. `arg_swap` (`all`, `6,485`) | 13. `str_const` (`all`, `5,658`) | 14. `float_const` (`all`, `3,455`) | 15. `cond_drop` (`all`, `2,130`).

---

## Honest 24-Axis × 11-Framework Matrix (`v2.0.0`)

Full report: [`docs/COMPETITOR_24AXIS_REPORT.md`](docs/COMPETITOR_24AXIS_REPORT.md) | JSON SSOT: [`benchmarks/mutation_matrix_24axes.json`](benchmarks/mutation_matrix_24axes.json) | Ledger: [`benchmarks/rounds_10_log.json`](benchmarks/rounds_10_log.json) | Check: `node tools/compare_mutation_frameworks.mjs --check`.

Provenance (`264` cells): **`M=18`** locally measured + **`S=6`** locally source/spec verified on `alien-pit v2.0.0`; **`R=240`** publicly documented external competitor capabilities (not locally executed runs).

| Rank | `balanced_24axes` | `agentic_ade` | `enterprise_mainstream_ci` | `edge_security_embedded` |
|---:|---|---|---|---|
| **#1** | **`alien-pit v2.0.0` (`93.15`)** | **`alien-pit v2.0.0` (`96.31`)** | StrykerJS 8+ (`87.19`) | **`alien-pit v2.0.0` (`96.38`)** |
| **#2** | StrykerJS 8+ (`73.87`) | StrykerJS 8+ (`64.90`) | PITest 1.17+ (`86.59`) | StrykerJS 8+ (`65.09`) |
| **#3** | Stryker.NET 4+ (`72.01`) | Stryker.NET 4+ (`63.68`) | **`alien-pit v2.0.0` (`86.45`)** | Stryker.NET 4+ (`63.75`) |
| **#4** | PITest 1.17+ (`71.89`) | PITest 1.17+ (`61.88`) | Stryker.NET 4+ (`84.29`) | PITest 1.17+ (`62.25`) |
| **#5** | Mull 0.22+ (`63.21`) | cargo-mutants 25+ (`58.18`) | Mull 0.22+ (`71.84`) | cargo-mutants 25+ (`59.18`) |

- **Jump vs `v1.1.0`**: Balanced `86.88 -> 93.15` (`+6.27`), Agentic ADE `91.93 -> 96.31` (`+4.38`), Enterprise Mainstream CI **`76.25 -> 86.45` (`+10.20`, `#4 -> #3`)**, Edge/Security `92.59 -> 96.38` (`+3.79`).
- **Honest Deficits**: **`A24=56`** (young ecosystem vs PITest `96` / StrykerJS `92` / JUnit `98` / Vitest `95`), `A11=91` vs `96/94` (instrumented vs zero-instrumentation native JVM/V8 coverage), `A07=95` vs `97` (BST Schemata vs bytecode hot-swap), `A01=94` vs `95`, `A02=93` vs `94`, `A23=95` vs `96`.

---

## Verified `v2.0.0` Benchmarks (10-Round Highlights)

| Metric | `v1.1.0` / Before | `v2.0.0` Measured |
|---|---:|---:|
| **Real-Corpus Balanced BST Schemata (`15` families)** | `63/63` (`9` fam, `43,346` sites) | **`71/71` (`100.0%`, `497/497` matrix, `2,548` BST nodes, `73,971` sites)** |
| **Sound Equivalent-Mutant Pruning** | None (manual ignore only) | **`694` real pruned across `2,195` files (`0` FPs)** |
| **Coverage Instrumentation** | None | **`71/71` compile (`3,889` fns instrumented)** |
| **Self-Mutation Dogfooding (`lib/pit_core.aln`, `--kinds fast`)** | `54.13%` (`702` mutants) | **`71.32%` (`1,301+22/1,855`, `0` unviable, `+17.19 pp`)** |
| **Scale (`-O2`): Parens `D=50,000` / `10K` lines / `diff16k` / `filter`** | `D=40K` `12 ms` / `diff8k` `4 ms` | **`12.67 ms` / `21.89 ms` / `0.87 ms` / `2.34 ms`** |
| **Native MCP `9 MiB` NDJSON Reject (R9 #14)** | `1,096.5 ms` ($O(N^2)$) | **`13.6 ms` min / `27.9 ms` med** (zero-copy chunks) |
| **WASM v3 (`build/alien-pit.wasm`)** | `77,457 B` (`7` exports) | **`116,709 B` raw / `46,500 B` gz9 (`12` exports, `0` imports, `<128 KiB`)** |
| **C-ABI v3 & Safe Rust Crate** | `84/84` (`7` syms), no Rust | **`159/159` ASan/UBSan (`13` syms) + `10/10` Rust `cargo test`** |
| **Red-Team Security Audit (Round 9)** | `17` findings (`2` CRIT, `8` HIGH) | **`17/17` closed & verified** |
| **Warm Merkle History Cache / In-Process Schemata** | `5,468 ms` / `5,493 ms` | **`41 ms` (`133×`) / `2,053 ms` (`2.68×`)** |

---

## Live Production Rollout (4 Alien Repositories, `0` UNVIABLE, All Ratchets `PASS`)

| Repository | Target Module | Score | Killed / Total | Unviable | Wall Time | Hotspots Scanned | Ratchet |
|---|---|---:|---:|---:|---:|---:|---|
| **`tuannx/dllm-alien`** (`44a8d87`) | `src/dllm/verify_contracts.aln` | **`65.21%`** (`6521 bps`) | `15 / 23` | **`0`** | `20,993 ms` | `24` files / `8,664` | **`PASS`** (`delta=0`) |
| **`tuannx/liteca-alien`** (`a1d1127`) | `src/liteca/mat.aln` | **`80.55%`** (`8055 bps`) | `29 / 36` | **`0`** | `8,141 ms` | `22` files / `8,548` | **`PASS`** (`delta=0`) |
| **`AIKitLLC/alien-candle`** (`f953b80`) | `lib/ac_shape.aln` | **`47.82%`** (`4782 bps`) | `11 / 23` | **`0`** | `26,698 ms` | `24` files / `9,182` | **`PASS`** (`delta=0`) |
| **`AIKitLLC/alien-dllm`** (`752dd4f`) | `lib/dllm_types.aln` | **`46.15%`** (`4615 bps`) | `24 / 52` | **`0`** | `17,744 ms` | `11` files / `6,031` | **`PASS`** (`delta=0`) |
