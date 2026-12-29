# AGENTS.md — Working Guide for Coding Agents (`alien-pit v1.1.0`)

`alien-pit` is a pure-Alien **PITest-style Mutation Testing** leaf library (**9 mutator families**), CLI & **Pure-Alien Native Binary MCP** (`alien-pit mcp`, `4.86 ms` median, `0` Node.js, `0` WASM), C99 C-ABI v2 library (`libpit`), zero-import WebAssembly module (`alien-pit.wasm`, `77,457 B` raw / `32,752 B` gz9), and cross-platform WASM MCP server (`mcp/server.mjs`). Dual-licensed `MIT OR Apache-2.0`; zero Python, zero runtime dependencies.

## Hard Invariants (Never Break)

1. **Pure leaf core (`lib/pit_core.aln`)**: MUST compile standalone under `alien --check-only --caps none --strict-types --file lib/pit_core.aln` with **0 external module imports** and **0 `--lib-dir` flags**, and pass `alien-fmt --check`.
2. **Zero Python in repo**: No Python scripts anywhere in the repository (`0` Python files).
3. **Zero hardcoded local home paths**: Never embed host user home prefixes in code, tests, docs, or benchmark outputs. Use `$HOME` or repo-relative paths only.
4. **Zero-import compact WASM**: `build/alien-pit.wasm` (`wasm32-web`) MUST have **`0` host imports** and size **`< 128 KiB`** raw (`77,457 B` raw / `32,752 B` gz9; `node tests/test_wasm.mjs`).
5. **Memory-safe C-ABI v2**: `build/libpit.{o,a,dylib|so}` (`include/alien_pit.h`, `7` C99 symbols) MUST compile clean under `-std=c99 -Wall -Wextra -Werror -pedantic` and pass `test_cabi` + `test_cabi_asan` (`84/84` ASan/UBSan, `0` errors).
6. **Fail-closed execution & sanity checks**:
   - Baseline build (`--build-cmd`) and baseline test (`--test-cmd` with `{ID}=0` / `{IDS}=0`) MUST exit `0` before any mutant executes.
   - Each `--schemata` wave MUST pass an `ID=0` (`<env-var>=0` / `{ID}=0` / `{IDS}=0`) sanity check before testing mutants; wave compile or `ID=0` failure falls back cleanly to single-mutant patching.
   - `100%`-unviable runs (`total > 0` and `killed + timeout + survived == 0`) fail closed (`all_unviable: true`, exit `2`) — never report a false-green `100.00% PASS`.
   - Missing/unreadable targets, missing `--test-file`, unwritable `--html`, bad `--baseline` JSON, or bad `--diff-base` refs (including refs starting with `-`) fail closed (exit `1`).
7. **Auto-restore guarantee**: Sequential and `--schemata` runs always restore `--target` byte-for-byte after completion. Parallel `--stage-dir` runs mutate isolated per-worker clones and never modify the live working tree.
8. **Safe skip zones**: Mutators never alter `;` comments, string literals, quoted/quasiquoted forms, declarations (`import`, `export`, `export-c`, `extern-c`, `struct`, `data`, `type`, `defmacro`, `quote`, `def-const`), `cond` default `t`, type-narrowing guards, tuple/vector index literals (`(at tup 0)`, `(pvec-ref v 1)`), linear `!`-parameter functions (e.g. `!strbuf`) for `return_val`, or Lean formal contract clauses (`requires`, `ensures`, `invariant`, `decreases`).

## Exit Code Contract

| Exit Code | Meaning | Trigger Conditions |
|---:|---|---|
| **`0`** | **Pass** | `run`: `meets_threshold && baseline_ok && !all_unviable`; `scan`, `scan-dir`, `schemata`, `test`: succeeded |
| **`1`** | **Error (fail-closed)** | Bad/missing CLI args, missing file/dir/`--test-file`, IO/HTML write error, invalid `--baseline` file, invalid/failing `--diff-base` git ref, baseline `--build-cmd` or `--test-cmd` failure |
| **`2`** | **Quality gate failed** | Mutation score `< --min-score` (bps), regression vs `--baseline` exceeding `--max-drop-bps`, or `100%`-unviable guard (`all_unviable == true`) |

## Project Map

| Path | Caps / ABI | Role |
|---|---|---|
| `lib/pit_core.aln` | `--caps none --strict-types`, `0` imports | $O(N)$ S-expr scanner, `; pit:ignore` suppression, **9 mutator families**, single-mutant patcher, multi-wave Full-Call Schemata, unified diff parser, dual-32-bit FNV-1a history cache, JSON v2 / Markdown / SARIF 2.1.0 / XSS-safe HTML + dir-scan reporters |
| `src/pit_cli.aln` | `!io !fs !exec !try` | CLI & **Pure-Alien Native MCP**: `scan`, `scan-dir`, `schemata`, `run` (`--history-file`, `--test-file`, `--html`, `--in-process` `{IDS}`), `mcp`, `test [--aggressive]`, `version` |
| `src/pit_cabi.aln`, `include/alien_pit.h` | `!ffi` leaf (C-ABI v2) | `build/libpit.{o,a,dylib\|so}` (`7` C99 symbols, `84/84` ASan/UBSan) |
| `src/pit_wasm.aln` | `wasm32-web`, `0` imports | `build/alien-pit.wasm` (`7` `pit_wasm_*` exports, `77,457 B` raw / `32,752 B` gz9, `92/92`) |
| `mcp/server.mjs`, `docs/mcp-configs.json` | Node `>=20`, `0` npm deps | Cross-platform Zero-Import WASM MCP (`7` tools, `4` resources, `2` prompts) + 5-client native & WASM configs |
| `tests/test_cabi.c`, `tests/test_wasm.mjs`, `tests/test_mcp.mjs` | C99 + Node ESM | Native/ASan/UBSan C-ABI (`84/84`), WASM (`92/92`), and Dual MCP (`134/134`) test suites |
| `tools/repro.sh`, `tools/compare_mutation_frameworks.mjs`, `Makefile` | POSIX `sh` + Node ESM | Fail-closed `41/41` repro gate & deterministic 24-axis matrix generator/verifier |
| `benchmarks/`, `docs/COMPETITOR_24AXIS_REPORT.md` | Measured JSON / SARIF / MD | Hardening vitals, self-mutation artifacts, and honest 24-axis × 11-framework 4-profile benchmark matrix |

## Dual MCP Server Selection

- **Pure-Alien Native Binary MCP (`./build/alien-pit mcp`)**: **`4.86 ms`** median (`initialize` + `tools/list` + `pit_scan`), `12.47 ms` warm in-process `pit_run`, **`0` Node.js, `0` WASM**. Ideal when `alien-pit` is built locally or in CI containers.
- **Cross-Platform Zero-Import WASM MCP (`npx -y @aikitllc/alien-pit` / `node mcp/server.mjs`)**: `0` npm deps, `< 128 KiB` zero-import WASM (`0 KiB` reuse delta), `7` tools + `4` resources + `2` prompts; gracefully falls back to WASM-only inspection when native `alien-pit` is unavailable.

## Toolchain Prerequisites

```sh
export PATH="$HOME/.cache/alien-src/build:$PATH"
```

When targeting external Alien repos that import the Alien standard library, pass `--lib-dir "$HOME/.cache/alien-src/lib"` inside `--build-cmd`.

## Canonical Verification

Run the full fail-closed verification gate (format, standalone `--caps none`, builds, self-tests, ASan/UBSan, WASM `<128 KiB` / `0` imports, Dual MCP, 24-axis matrix `--check`, leak checks, `--history-file` warm cache, `--html` XSS safety, native `alien-pit mcp`, and live CLI E2E exit `0`/`1`/`2` + auto-restore checks):

```sh
./tools/repro.sh
# Equivalent Make target:
make repro
```

Fast inner-loop checks while iterating:

```sh
make fmt
make check
make test
node tools/compare_mutation_frameworks.mjs --check
```

## Agent Closed-Loop Mutation Workflow

Follow this 7-step loop to systematically kill surviving mutants without wasting turns or compile budget:

1. **Discover hotspots** across a repo or module directory (auto-skips symlinks and `.git,build,build-cmake,dist,target,node_modules,models,site,web,.cache`):
   ```sh
   ./build/alien-pit scan path/to/src --json --top 10
   ```
2. **Narrow scope** before running full builds — combine any of:
   - PR/branch delta: `--diff-base origin/main` (or `--diff patch.diff`)
   - Specific functions: `--fn fn_a,fn_b`
   - Tiered mutator presets:
     - `--kinds fast`: `boundary,cond_neg` (2 high-signal families)
     - `--kinds standard`: `boundary,cond_neg,arith,bitwise,bool_const,branch` (6 core families)
     - `--kinds strong` / `--kinds all`: all **9 families** (`standard` + `eq_neg,const_num,return_val`)
   - Specific lines / budget cap: `--lines 42,58` / `--max 25`
3. **Run with machine-readable JSON v2, `--history-file` cache, `--html`, baseline ratchet, and SARIF 2.1.0**:
   ```sh
   ./build/alien-pit run \
     --target path/to/mod.aln \
     --build-cmd "alien -O1 --lib-dir path/to/lib --file tests/test_mod.aln --link-exe build/test_mod" \
     --test-cmd "./build/test_mod" \
     --jobs 8 --stage-dir . \
     --diff-base origin/main \
     --kinds fast \
     --history-file .pit-history.json --test-file tests/test_mod.aln \
     --min-score 8000 \
     --baseline .pit-baseline.json --max-drop-bps 0 \
     --json-stdout --sarif out.sarif --html build/pit-report.html
   ```
   Use `--json-stdout` whenever piping to `jq` or parsing programmatically (emits pure RFC 8259 JSON on stdout; suppresses progress logs and Markdown).
4. **Inspect survivors & diagnostics in JSON v2**:
   - Summary metrics: `score_bps`, `threshold_bps`, `elapsed_ms`, `suppressed` (plus optional `cache_hits` in schema / HTML KPI card), `unviable_rate_bps`, `all_unviable`, 9-family `by_kind.<family>.{total,killed,timeout,survived,unviable,score_bps}`, and `baseline.{prev_score_bps,delta_bps,prev_survived,delta_survived,passed}`.
   - Per-survivor action fields in `survived_mutants[]`:
     - `source_line` — trimmed source snippet (up to 240 B) showing the exact mutated line
     - `fn`, `line`, `col`, `kind`, `orig`, `repl`, `elapsed_ms`
     - `repro_hint` — filter-stable re-run flags (e.g. `--lines 46 --kinds boundary`) that stay valid even when mutant IDs shift after filtering
   - SARIF 2.1.0 (`--sarif`) includes 9 `tool.driver.rules`, `region.snippet.text`, and `properties.reproHint`.
   - Annotated HTML (`--html`) renders zero-CDN dark-mode line-by-line killed/survived highlighting with strict XSS escaping and inline `repro_hint`.
5. **Eliminate each survivor** (prefer tests over ignores):
   - **Add a targeted test** asserting the boundary, negated condition, equality, constant, return value, or branch difference that kills the mutant.
   - **Or suppress only provably equivalent mutants** with the narrowest inline directive and a reason:
     - `; pit:ignore[boundary] equivalent: clamped upstream` (current line, scoped family)
     - `; pit:ignore-next-line[const_num] equivalent: overwritten sentinel` (next code line)
     - `; pit:ignore` / `; @pit-ignore` (all 9 families on line — use sparingly)
6. **Re-verify the single survivor fast** using its `repro_hint` (and `--history-file` gives **`133×`** speedup on unchanged mutants):
   ```sh
   ./build/alien-pit run \
     --target path/to/mod.aln \
     --build-cmd "<same build cmd>" \
     --test-cmd "<same test cmd>" \
     --lines 46 --kinds boundary \
     --json-stdout
   ```
7. **Ratchet baseline**: Re-run the target scope with `--json .pit-baseline.json` once green so future runs enforce `--baseline .pit-baseline.json --max-drop-bps 0`.

## Execution Mode Decision Matrix

| Mode | Flags | Compiles | Source Edits | When to Use | Notes |
|---|---|---:|---:|---|---|
| **Parallel Staging** | `--jobs N --stage-dir .` | `M` (across `N` workers) | **`0`** | **Pure `--caps none` modules** (`alien-candle/lib/*`, `dllm-alien/src/dllm/*`, `lib/pit_core.aln`) when you want zero test-harness changes | Smart default `--stage-exclude` skips `.git,build,build-cmake,dist,target,node_modules,models,site,web,.cache`. Combine with `--history-file` + `--test-file` for `133×` warm cache hits. Never touches live `--target`. |
| **In-Process Multi-Wave Schemata** | `--schemata --in-process --id-expr "(pit-active-id)"` + `{IDS}` in `--test-cmd` | **`1–3` waves total** | Minimal `{IDS}` loop printing `__PIT_RES__:<id>:<rc>:<ms>` | **Lowest process-spawn overhead** (`1` process per wave, **`2.68×`** vs sequential) | Runs `ID=0` sanity check first; parses `__PIT_RES__:<id>:<rc>:<ms>` from stdout; auto-falls back on compile/`ID=0` failure. |
| **Multi-Wave Mutant Schemata** | `--schemata --id-expr "(pit-active-id)" --jobs N` | **`1–3` waves total** | Minimal `(pit-active-id)` hook | **Large modules** where tests read `--env-var ALIEN_PIT_ID` or `{ID}` CLI arg | Wraps all 9 families into conflict-free waves (`63/63` `100%` real-corpus wave-1 compile); `ID=0` sanity check per wave. |
| **Sequential Patch** | `--jobs 1` (default) | `M` (serial) | `0` | **Single-survivor `repro_hint` verification** (`1–3` mutants) or harnesses sharing non-reentrant external resources | Patches `--target` in place per mutant and auto-restores byte-for-byte afterward. |

## Honest 24-Axis Benchmark Positioning

See [`docs/COMPETITOR_24AXIS_REPORT.md`](docs/COMPETITOR_24AXIS_REPORT.md) and [`benchmarks/mutation_matrix_24axes.json`](benchmarks/mutation_matrix_24axes.json) (`M=14 / S=10 / R=240` provenance):
- **#1** in Balanced (`86.88`), **#1** in Agentic ADE (`91.93`), **#1** in Edge/Security (`92.59`).
- **#4** in Enterprise Mainstream CI (`76.25`) behind StrykerJS 8+ (`87.19`), PITest 1.17+ (`86.59`), and Stryker.NET 4+ (`84.29`) — honestly trailing on Ecosystem Maturity (`A24: 38`), automatic per-test coverage matrix (`A11: 68`), interactive SPA dashboards (`A23: 82`), and single-load bytecode/JS Schemata (`A07: 88`).

## Copy-Paste Integration Recipes

Assume `PIT="$HOME/.gemini/antigravity/scratch/alien-pit/build/alien-pit"` (or `alien-pit` on `PATH`) and `export PATH="$HOME/.cache/alien-src/build:$PATH"`.

### 1. `dllm-alien` (`src/dllm/*.aln`, `--caps none` pure core)

```sh
# 1. Rank mutation hotspots across src/dllm (20+ pure modules)
"$PIT" scan src/dllm --json --top 10

# 2. Fast PR-diff mutation run with history cache + HTML/SARIF
"$PIT" run \
  --target src/dllm/verify_contracts.aln \
  --build-cmd 'alien -O1 --lib-dir src --lib-dir "$HOME/.cache/alien-src/lib" --file src/dllm_cli.aln --link-exe build/dllm-alien' \
  --test-cmd './build/dllm-alien test' \
  --jobs 8 --stage-dir . \
  --diff-base origin/main \
  --kinds fast \
  --history-file .pit-history.json --test-file src/dllm_cli.aln \
  --min-score 8000 \
  --json-stdout --sarif build/pit_dllm.sarif --html build/pit_dllm.html

# 3. Function-scoped run with baseline ratchet (skips build/, .git/, models/ automatically)
"$PIT" run \
  --target src/dllm/adaptive_sched.aln \
  --build-cmd 'alien -O1 --lib-dir src --lib-dir "$HOME/.cache/alien-src/lib" --file src/dllm_cli.aln --link-exe build/dllm-alien' \
  --test-cmd './build/dllm-alien adaptive-check' \
  --jobs 8 --stage-dir . \
  --fn should-remask-token?,evaluate-remask-gate \
  --baseline benchmarks/pit_adaptive_baseline.json --max-drop-bps 0 \
  --json-stdout
```

### 2. `alien-candle` (`lib/*.aln`, `--caps none` pure tensor/shape modules)

```sh
# 1. Rank mutation hotspots across lib/
"$PIT" scan lib --json --top 10

# 2. Parallel-stage run on lib/ac_shape.aln (default --stage-exclude drops 372 MB build/ & .git/)
"$PIT" run \
  --target lib/ac_shape.aln \
  --build-cmd 'alien -O1 --lib-dir lib --lib-dir "$HOME/.cache/alien-src/lib" --file tests/test_shape.aln --link-exe build/test_shape' \
  --test-cmd './build/test_shape' \
  --jobs 8 --stage-dir . \
  --diff-base origin/main \
  --kinds standard \
  --history-file .pit-history.json --test-file tests/test_shape.aln \
  --min-score 8000 \
  --json build/pit_ac_shape.json --sarif build/pit_ac_shape.sarif --html build/pit_ac_shape.html

# 3. Re-verify a single survivor from survived_mutants[].repro_hint
"$PIT" run \
  --target lib/ac_shape.aln \
  --build-cmd 'alien -O1 --lib-dir lib --lib-dir "$HOME/.cache/alien-src/lib" --file tests/test_shape.aln --link-exe build/test_shape' \
  --test-cmd './build/test_shape' \
  --lines 46 --kinds boundary \
  --json-stdout
```

### 3. Generic Alien Project (Parallel Staging vs In-Process Schemata)

```sh
# A. Pure --caps none module (zero source edits, 9-family strong sweep + warm cache)
"$PIT" run \
  --target lib/my_mod.aln \
  --build-cmd 'alien -O1 --lib-dir lib --lib-dir "$HOME/.cache/alien-src/lib" --file tests/test_my_mod.aln --link-exe build/test_my_mod' \
  --test-cmd './build/test_my_mod' \
  --jobs 8 --stage-dir . --kinds strong \
  --history-file .pit-history.json --test-file tests/test_my_mod.aln \
  --min-score 8000 \
  --json-stdout --sarif build/pit.sarif --html build/pit.html

# B. In-Process Multi-Wave Schemata (1 process launch per wave via {IDS})
"$PIT" run \
  --target lib/my_mod.aln \
  --build-cmd 'alien -O1 --lib-dir lib --file tests/test_my_mod.aln --link-exe build/test_my_mod' \
  --test-cmd './build/test_my_mod --ids {IDS}' \
  --schemata --in-process --id-expr "(pit-active-id)" \
  --min-score 8000 \
  --json-stdout --sarif build/pit.sarif

# C. Standalone leaf library verification (drop lib/pit_core.aln into any Alien repo)
alien --check-only --caps none --strict-types --file lib/pit_core.aln
```
