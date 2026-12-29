# AGENTS.md — Working Guide for Coding Agents (`alien-pit`)

`alien-pit` is a pure-Alien **PITest-style Mutation Testing** leaf library, CLI runner, C99 C-ABI library (`libpit`), and zero-import WebAssembly module (`alien-pit.wasm`). Dual-licensed `MIT OR Apache-2.0`; zero Python, zero runtime dependencies.

## Hard Invariants (Never Break)

1. **Pure leaf core (`lib/pit_core.aln`)**: MUST compile standalone under `alien --check-only --caps none --strict-types --file lib/pit_core.aln` with **0 external module imports** and **0 `--lib-dir` flags**, and pass `alien-fmt --check`.
2. **Zero Python in repo**: No Python scripts anywhere in the repository (`0` Python files).
3. **Zero hardcoded local home paths**: Never embed host user home prefixes in code, tests, docs, or benchmark outputs. Use `$HOME` or repo-relative paths only.
4. **Zero-import compact WASM**: `build/alien-pit.wasm` (`wasm32-web`) MUST have **`0` host imports** and size **`< 128 KiB`** raw (`node tests/test_wasm.mjs`).
5. **Memory-safe C-ABI v2**: `build/libpit.{o,a,dylib}` (`include/alien_pit.h`, `7` C99 symbols) MUST compile clean under `-std=c99 -Wall -Wextra -Werror -pedantic` and pass `test_cabi` + `test_cabi_asan` (ASan/UBSan, `0` errors).
6. **Fail-closed execution & sanity checks**:
   - Baseline build (`--build-cmd`) and baseline test (`--test-cmd` with `{ID}=0`) MUST exit `0` before any mutant executes.
   - Each `--schemata` wave MUST pass an `ID=0` (`<env-var>=0` / `{ID}=0`) sanity check before testing mutants; wave compile or `ID=0` failure falls back cleanly to single-mutant patching.
   - `100%`-unviable runs (`total > 0` and `killed + timeout + survived == 0`) fail closed (`all_unviable: true`, exit `2`) — never report a false-green `100.00% PASS`.
   - Missing/unreadable targets, bad `--baseline` JSON, or bad `--diff-base` refs (including refs starting with `-`) fail closed (exit `1`).
7. **Auto-restore guarantee**: Sequential and `--schemata` runs always restore `--target` byte-for-byte after completion. Parallel `--stage-dir` runs mutate isolated per-worker clones and never modify the live working tree.
8. **Safe skip zones**: Mutators never alter `;` comments, string literals, quoted/quasiquoted forms, declarations (`import`, `export`, `export-c`, `extern-c`, `struct`, `data`, `type`, `defmacro`, `quote`, `def-const`), `cond` default `t`, or Lean formal contract clauses (`requires`, `ensures`, `invariant`, `decreases`).

## Exit Code Contract

| Exit Code | Meaning | Trigger Conditions |
|---:|---|---|
| **`0`** | **Pass** | `run`: `meets_threshold && baseline_ok && !all_unviable`; `scan`, `scan-dir`, `schemata`, `test`: succeeded |
| **`1`** | **Error (fail-closed)** | Bad/missing CLI args, missing file/dir, IO write error, invalid `--baseline` file, invalid/failing `--diff-base` git ref, baseline `--build-cmd` or `--test-cmd` failure |
| **`2`** | **Quality gate failed** | Mutation score `< --min-score` (bps), regression vs `--baseline` exceeding `--max-drop-bps`, or `100%`-unviable guard (`all_unviable == true`) |

## Project Map

| Path | Caps / ABI | Role |
|---|---|---|
| `lib/pit_core.aln` | `--caps none --strict-types`, `0` imports | $O(N)$ S-expr scanner, `; pit:ignore` suppression, 6 mutator families, single-mutant patcher, multi-wave Full-Call Schemata, unified diff parser, JSON v2 / Markdown / SARIF 2.1.0 + dir-scan reporters |
| `src/pit_cli.aln` | `!io !fs !exec !try` | CLI: `scan`, `scan-dir`, `schemata`, `run`, `test [--aggressive]`, `version` |
| `src/pit_cabi.aln`, `include/alien_pit.h` | `!ffi` leaf (C-ABI v2) | `build/libpit.{o,a,dylib}` (`7` C99 symbols) |
| `src/pit_wasm.aln` | `wasm32-web`, `0` imports | `build/alien-pit.wasm` (`6` `pit_wasm_*` exports) |
| `tests/test_cabi.c`, `tests/test_wasm.mjs` | C99 + Node ESM | Native/ASan/UBSan C-ABI tests & zero-import WASM verification |
| `tools/repro.sh`, `Makefile` | POSIX `sh` | Canonical fail-closed build, format, leak, sanitizer, WASM, and CLI E2E gate |
| `benchmarks/` | Measured JSON / SARIF | Grounded live benchmark & production-module mutation artifacts |

## Toolchain Prerequisites

```sh
export PATH="$HOME/.cache/alien-src/build:$PATH"
```

When targeting external Alien repos that import the Alien standard library, pass `--lib-dir "$HOME/.cache/alien-src/lib"` inside `--build-cmd`.

## Canonical Verification

Run the full fail-closed verification gate (format, standalone `--caps none`, builds, self-tests, ASan/UBSan, WASM `<128 KiB` / `0` imports, leak checks, and live CLI E2E exit `0`/`1`/`2` + auto-restore checks):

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
   - High-signal fast families: `--kinds fast` (`boundary,cond_neg`; full set: `--kinds all` or CSV of `boundary,cond_neg,arith,bitwise,bool_const,branch`)
   - Specific lines / budget cap: `--lines 42,58` / `--max 25`
3. **Run with machine-readable JSON v2, baseline ratchet, and SARIF 2.1.0**:
   ```sh
   ./build/alien-pit run \
     --target path/to/mod.aln \
     --build-cmd "alien -O1 --lib-dir path/to/lib --file tests/test_mod.aln --link-exe build/test_mod" \
     --test-cmd "./build/test_mod" \
     --jobs 8 --stage-dir . \
     --diff-base origin/main \
     --kinds fast \
     --min-score 8000 \
     --baseline .pit-baseline.json --max-drop-bps 0 \
     --json-stdout --sarif out.sarif
   ```
   Use `--json-stdout` whenever piping to `jq` or parsing programmatically (emits pure RFC 8259 JSON on stdout; suppresses progress logs and Markdown).
4. **Inspect survivors & diagnostics in JSON v2**:
   - Summary metrics: `score_bps`, `threshold_bps`, `elapsed_ms`, `suppressed`, `unviable_rate_bps`, `all_unviable`, `by_kind.<family>.{total,killed,timeout,survived,unviable,score_bps}`, and `baseline.{prev_score_bps,delta_bps,prev_survived,delta_survived,passed}`.
   - Per-survivor action fields in `survived_mutants[]`:
     - `source_line` — trimmed source snippet (up to 240 B) showing the exact mutated line
     - `fn`, `line`, `col`, `kind`, `orig`, `repl`, `elapsed_ms`
     - `repro_hint` — filter-stable re-run flags (e.g. `--lines 46 --kinds boundary`) that stay valid even when mutant IDs shift after filtering
   - SARIF 2.1.0 (`--sarif`) includes `tool.driver.rules`, `region.snippet.text`, and `properties.reproHint`.
5. **Eliminate each survivor** (prefer tests over ignores):
   - **Add a targeted test** asserting the boundary, negated condition, or branch difference that kills the mutant.
   - **Or suppress only provably equivalent mutants** with the narrowest inline directive and a reason:
     - `; pit:ignore[boundary] equivalent: clamped upstream` (current line, scoped family)
     - `; pit:ignore-next-line[arith] equivalent: zero-offset identity` (next code line)
     - `; pit:ignore` / `; @pit-ignore` (all families on line — use sparingly)
6. **Re-verify the single survivor fast** using its `repro_hint` (seconds, not minutes):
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
| **Parallel Staging** | `--jobs N --stage-dir .` | `M` (across `N` workers) | **`0`** | **Pure `--caps none` modules** (`alien-candle/lib/*`, `dllm-alien/src/dllm/*`, `lib/pit_core.aln`) when you want zero test-harness changes | Smart default `--stage-exclude` skips `.git,build,build-cmake,dist,target,node_modules,models,site,web,.cache` (`--no-default-stage-excludes` disables). Uses APFS CoW (`cp -Rc`) on macOS. Never touches live `--target`. |
| **Multi-Wave Mutant Schemata** | `--schemata --id-expr "(pit-active-id)" --jobs N` | **`1–3` waves total** | Minimal `(pit-active-id)` hook | **Large modules or effectful/parameterized harnesses** where tests can read `--env-var ALIEN_PIT_ID` or `{ID}` CLI arg | Wraps all 6 families into conflict-free waves; runs fail-closed `ID=0` sanity check per wave; auto-falls back to single-mutant patch on compile/`ID=0` failure or non-schemata-safe sites. |
| **Sequential Patch** | `--jobs 1` (default) | `M` (serial) | `0` | **Single-survivor `repro_hint` verification** (`1–3` mutants) or harnesses sharing non-reentrant external resources | Patches `--target` in place per mutant and auto-restores byte-for-byte afterward. |

## Copy-Paste Integration Recipes

Assume `PIT="$HOME/.gemini/antigravity/scratch/alien-pit/build/alien-pit"` (or `alien-pit` on `PATH`) and `export PATH="$HOME/.cache/alien-src/build:$PATH"`.

### 1. `dllm-alien` (`src/dllm/*.aln`, `--caps none` pure core)

```sh
# 1. Rank mutation hotspots across src/dllm (20+ pure modules)
"$PIT" scan src/dllm --json --top 10

# 2. Fast PR-diff mutation run on a pure module (e.g. verify_contracts.aln or adaptive_sched.aln)
"$PIT" run \
  --target src/dllm/verify_contracts.aln \
  --build-cmd 'alien -O1 --lib-dir src --lib-dir "$HOME/.cache/alien-src/lib" --file src/dllm_cli.aln --link-exe build/dllm-alien' \
  --test-cmd './build/dllm-alien test' \
  --jobs 8 --stage-dir . \
  --diff-base origin/main \
  --kinds fast \
  --min-score 8000 \
  --json-stdout --sarif build/pit_dllm.sarif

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
  --min-score 8000 \
  --json build/pit_ac_shape.json --sarif build/pit_ac_shape.sarif

# 3. Re-verify a single survivor from survived_mutants[].repro_hint
"$PIT" run \
  --target lib/ac_shape.aln \
  --build-cmd 'alien -O1 --lib-dir lib --lib-dir "$HOME/.cache/alien-src/lib" --file tests/test_shape.aln --link-exe build/test_shape' \
  --test-cmd './build/test_shape' \
  --lines 46 --kinds boundary \
  --json-stdout
```

### 3. Generic Alien Project (Parallel Staging vs Multi-Wave Schemata)

```sh
# A. Pure --caps none module (zero source edits)
"$PIT" run \
  --target lib/my_mod.aln \
  --build-cmd 'alien -O1 --lib-dir lib --lib-dir "$HOME/.cache/alien-src/lib" --file tests/test_my_mod.aln --link-exe build/test_my_mod' \
  --test-cmd './build/test_my_mod' \
  --jobs 8 --stage-dir . \
  --min-score 8000 \
  --json-stdout --sarif build/pit.sarif

# B. 1-3 compile Multi-Wave Schemata (when harness passes {ID} / ALIEN_PIT_ID to (pit-active-id))
"$PIT" run \
  --target lib/my_mod.aln \
  --build-cmd 'alien -O1 --lib-dir lib --file tests/test_my_mod.aln --link-exe build/test_my_mod' \
  --test-cmd './build/test_my_mod {ID}' \
  --schemata --id-expr "(pit-active-id)" --env-var ALIEN_PIT_ID \
  --jobs 8 --min-score 8000 \
  --json-stdout --sarif build/pit.sarif

# C. Standalone leaf library verification (drop lib/pit_core.aln into any Alien repo)
alien --check-only --caps none --strict-types --file lib/pit_core.aln
```
