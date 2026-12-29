# AGENTS.md — Working Guide for Coding Agents (`alien-pit v2.0.0`)

`alien-pit` is a pure-Alien **PITest-style Mutation Testing** leaf library (**15 mutator families**), interactive zero-CDN HTML dashboard (`src/pit_html.aln`), CLI & **Pure-Alien Native Binary MCP v2** (`alien-pit mcp`, `4.86 ms` median, `12` tools, `0` Node/WASM), C99 **C-ABI v3** (`13` symbols), safe Rust crate (`bindings/rust/`), zero-import **WASM v3** (`12` exports, `116,709 B` raw / `46,500 B` gz9), cross-platform WASM MCP v2 (`mcp/server.mjs`), reusable `action.yml`, and Official MCP Registry `server.json`. Dual-licensed `MIT OR Apache-2.0`; zero Python, zero runtime dependencies.

## Hard Invariants (Never Break)

1. **Pure leaf core (`lib/pit_core.aln`)**: MUST compile standalone under `alien --check-only --caps none --strict-types --file lib/pit_core.aln` with **0 external module imports** and **0 `--lib-dir` flags**, and pass `alien-fmt --check`.
2. **Zero Python in repo**: `0` `.py` files anywhere in the repository.
3. **Zero hardcoded local home paths**: Never embed host user home prefixes in code, tests, docs, or benchmark outputs. Use `$HOME` or repo-relative paths only.
4. **Zero-import compact WASM v3**: `build/alien-pit.wasm` (`wasm32-web`) MUST have **`0` host imports**, `12` `pit_wasm_*` exports, and size **`< 128 KiB`** raw (`116,709 B` raw / `46,500 B` gz9 final; R7 pre-R9 was `114,105 B`; `0` traps up to `D=50,000`; `0 KiB` 500× reuse delta).
5. **Memory-safe C-ABI v3 & safe Rust**: `build/libpit.{o,a,dylib|so}` (`include/alien_pit.h`, `13` C99 symbols) MUST pass `-std=c99 -Wall -Wextra -Werror -pedantic` + ASan/UBSan (`159/159`, `0` errors). `bindings/rust/` (`#![deny(unsafe_code)]`) passes `10/10 cargo test`.
6. **Fail-closed execution & R9 security invariants (`17/17` closed)**:
   - Baseline build (`--build-cmd`) and baseline test (`{ID}=0` / `{IDS}=0`) MUST exit `0` before any mutant executes; every `--schemata` wave MUST pass `ID=0` sanity or fall back cleanly.
   - `100%`-unviable runs (`total > 0 && killed + timeout + survived == 0`) fail closed (`all_unviable: true`, exit `2`).
   - `{TESTS}` coverage names obey `^[A-Za-z0-9_.:/\-]+$` (max 128); `probe_fn` obeys `^[A-Za-z_][A-Za-z0-9_\-/?!]*$` (max 64) in core, CLI, and MCP.
   - `--stage-dir` canonicalizes via `Cwd::abs_path` and blocks `..` segments, symlinks, and escapes outside staging dir before spawning.
   - `--history-file` rejects symlinks/dirs/non-regular files (read & write TOCTOU) and corrupted JSON (`rc=1`, never overwrites). `--history-prune` computes valid keys over the **full un-filtered, un-sharded, un-capped** post-equiv site set.
   - `--coverage-map` validates strict JSON + regular non-empty file + valid test names (`rc=1` on corruption).
   - `diff-parse-uint` guards against 61-bit overflow wraparound; `cmd-triage` rejects non-array `survived_mutants`.
   - Native & WASM MCP enforce `8 MiB` frame caps, strict JSON / RFC 3629 UTF-8 / surrogate-pair handling, and `Content-Type:`-before-`Content-Length:` headers while rejecting conflicting duplicate `Content-Length:`.
7. **Auto-restore guarantee**: Sequential and `--schemata` runs always restore `--target` byte-for-byte (including on `SIGTERM`/`SIGINT`). Parallel `--stage-dir` runs mutate isolated per-worker clones only.
8. **Safe skip zones**: Mutators skip `;` comments, strings, docstrings, quoted/quasiquoted forms, declarations (`import`, `export`, `export-c`, `extern-c`, `struct`, `data`, `type`, `defmacro`, `quote`, `def-const`), `cond` default `t`, `if` type-narrowing guards, `t`-shadowed locals (`def`/`lambda`/`let`/`let*`/`letrec`/`bind`), linear `!` bindings (`cond_drop`/`return_val`), tuple/vector indices (`(at tup 0)`, `(pvec-ref v 1)`), and Lean contracts (`requires`, `ensures`, `invariant`, `decreases`). `pit-instrument-coverage` skips self-probes and picks collision-free bindings (`_pit_cov` -> `__pit_cov_0..63` -> underscore fallback).

## Exit Code Contract

| Exit Code | Meaning | Trigger Conditions |
|---:|---|---|
| **`0`** | **Pass** | `run`: `meets_threshold && ratchets_ok && baseline_ok && !all_unviable`; `diff-report`: not regressed; other subcommands succeeded |
| **`1`** | **Error (fail-closed)** | Bad args, missing/symlink/corrupt file, injection rejected (`{TESTS}`, `probe_fn`, `--env-var`, `--diff-base`), `--stage-dir` escape, bad `--coverage-map`/`--baseline`/`--shard`/`--adaptive-timeout`, invalid `diff-report`/`triage` JSON, baseline build/test failure |
| **`2`** | **Quality gate / regression** | `score_bps < --min-score`, `--min-family-score`, `--min-test-strength`, `--max-survivors`, `--fail-on-no-coverage`, `--max-unviable-rate-bps`, baseline regression `> --max-drop-bps`, `diff-report` regressed, or `all_unviable == true` |

## Project Map

| Path | Caps / ABI | Role |
|---|---|---|
| `lib/pit_core.aln` | `--caps none --strict-types`, `0` imports | **15 families**, exact algebraic equiv pruner (`694` pruned / `0` FPs), `; pit:ignore-file/start/end/fn`, coverage instrumenter (`3,889` fns), Balanced $O(\log K)$ BST Schemata (`2,548` nodes), `NO_COVERAGE`, kill-first ordering, caller expansion, sharding, Merkle `pit-per-fn-hashes`, Report v3, SARIF (15 rules), JUnit, LCOV, SVG badge, PR comment, triage, diff-report |
| `src/pit_html.aln` | `--caps none --strict-types` (imports `pit_core`) | Zero-CDN interactive dashboard (`SVG` donut, 15-family bar, sortable fn table, side-by-side diff drawer, dark/light, `j`/`k`/`/`/`Esc`, `0` `innerHTML`, ctrl/U+2028/U+2029 stripped) |
| `src/pit_cli.aln` | `!io !fs !exec !try` | CLI (`scan`, `scan-dir`, `schemata`, `equivalents`, `instrument`, `triage`, `diff-report`, `run-diff`, `run`, `mcp`, `test`, `version`) + **Native MCP v2** (`12` tools, `3` prompts, `3` resources, `Content-Length:`+NDJSON, `8 MiB` cap) |
| `src/pit_cabi.aln`, `include/alien_pit.h` | `!ffi` (C-ABI v3) | `build/libpit.{o,a,dylib\|so}` (`13` C99 symbols, `159/159` ASan/UBSan) |
| `src/pit_wasm.aln` | `wasm32-web`, `0` imports | `build/alien-pit.wasm` (`12` `pit_wasm_*` exports, `116,709 B` raw / `46,500 B` gz9, `0` traps) |
| `bindings/rust/`, `examples/{c,node}/` | Safe Rust + C99 + Node ESM | Zero-dep Rust wrapper (`#![deny(unsafe_code)]`, `10/10`) + C99 & WASM embedders |
| `mcp/server.mjs`, `action.yml`, `server.json` | Node `>=20`, `0` npm deps | WASM MCP v2 (`12` tools, `5` resources, `3` prompts), reusable GH Action (SHA-256), Official MCP Registry manifest |
| `docs/schema/report-v3.schema.json` | Draft 2020-12 | Backward-compatible Report v3 schema (`additionalProperties: false`, 15 families, attestation) |
| `tests/` | C99, Node ESM, Alien | `test_cabi.c` (`159`), `test_wasm.mjs` (`196` at R7), `test_mcp.mjs` (`329` live / `308` skip), `test_core_dogfood.aln` (`71.32%`) |
| `tools/repro.sh`, `tools/compare_mutation_frameworks.mjs`, `Makefile` | POSIX `sh` + Node ESM | `v2.0.0` fail-closed gate & deterministic 24-axis matrix (`M=18 / S=6 / R=240`) |
| `benchmarks/`, `docs/COMPETITOR_24AXIS_REPORT.md` | Measured JSON / SARIF / MD | `rounds_10_log.json`, `self_mutation_pit_core_v2.json`, `mutation_matrix_24axes.json`, `redteam_hardening_vitals.json` |

## Dual 12-Tool MCP Server Selection

- **Pure-Alien Native Binary MCP (`./build/alien-pit mcp`)**: **`4.86 ms`** median, `0` Node/WASM, `12` tools, `3` resources (`llms.txt`, `agents.md`, `report-v3.json`), `3` prompts (`kill-survivors`, `pr-diff-gate`, `coverage-audit`), dual `NDJSON` + `Content-Length:` framing, `8 MiB` cap (`9 MiB` reject `13.6 ms` min).
- **Cross-Platform Zero-Import WASM MCP (`npx -y @aikitllc/alien-pit` / `node mcp/server.mjs`)**: `0` npm deps, `12` tools exact parity, `5` resources (`+ skill.md`, `report-v2.json`), `3` prompts, `0 KiB` reuse delta, graceful WASM-only fallback when native CLI is absent.

## Toolchain & Verification

```sh
export PATH="$HOME/.cache/alien-src/build:$PATH"
./tools/repro.sh                                    # Full v2.0.0 gate (make repro)
make fmt && make check && make test                 # Format, typecheck, dogfood, C-ABI/ASan, Rust, WASM, MCP
node tools/compare_mutation_frameworks.mjs --check  # 24-axis matrix drift & provenance check
```

## 7-Step Agent Closed Loop (v2.0.0)

1. **Discover hotspots**: `./build/alien-pit scan path/to/src --json --top 10` (or `run-diff --diff-base origin/main --dir path/to/src`).
2. **Inspect equivalents** (optional; `run` prunes them by default): `./build/alien-pit equivalents path/to/mod.aln --json`.
3. **Scope & run** with `--diff-base origin/main --diff-expand-callers 1`, `--fn f1,f2`, `--kinds fast|standard|strong|all`, `--coverage-map cov.json`, `--shard 0/2`, `--jobs auto --stage-dir .`, `--history-file .pit-history.json --test-file tests/test_mod.aln --history-prune --history-stats`, `--schema v3`, `--html build/pit-report.html`, `--junit build/junit.xml`, `--lcov build/pit.lcov`, `--badge build/badge.svg`, `--pr-comment build/pr.md`, `--sarif build/pit.sarif`.
4. **Triage prioritized survivors**: `./build/alien-pit triage build/pit-v3.json --limit 10` (`P0` `NO_COVERAGE` -> `P1` control/boundary/eq/return/branch -> `P2`, each with `repro_cmd --target` and `suggested_assert`).
5. **Kill or narrowly suppress**: Add targeted tests first; for provably equivalent mutants only, use `; pit:ignore[kind] reason`, `; pit:ignore-next-line[kind]`, `; pit:ignore-file[kind]`, `; pit:ignore-start[kind]`..`; pit:ignore-end`, or `; pit:ignore-fn[kind] <name>`.
6. **Re-verify 1 survivor fast** using `repro_cmd` (`--target` + `--lines L --kinds K`, transitive Merkle history cache skips unchanged sites at **`133×`**).
7. **Diff & ratchet**: Run `./build/alien-pit diff-report .pit-baseline.json build/pit-v3.json` (`rc=2` on regression) and enforce `--baseline .pit-baseline.json --max-drop-bps 0 --min-family-score boundary=7000 --min-test-strength 8000 --fail-on-no-coverage --max-unviable-rate-bps 0`.

## Execution Mode Decision Matrix

| Mode | Flags | Compiles | Source Edits | When to Use |
|---|---|---:|---:|---|
| **Parallel Staging** | `--jobs auto --stage-dir .` (`--shard K/N`) | `M` across `N` workers | `0` | Pure `--caps none` modules; default excludes skip `.git,build,...`; R9 canonical containment blocks escapes |
| **In-Process Balanced BST Schemata** | `--schemata --in-process --id-expr "(pit-active-id)"` + `{IDS}` | `1–3` waves total | `{IDS}` loop | Lowest spawn overhead (`1` proc/wave, `2.68×` vs seq, `2,548` BST nodes across 71 files) |
| **Multi-Wave BST Schemata** | `--schemata --id-expr "(pit-active-id)" --jobs auto` | `1–3` waves total | `(pit-active-id)` hook | Large modules (`71/71 = 100%` wave-1 compile, `5.93×` on `math_mod.aln`) |
| **Sequential Patch** | `--jobs 1` (default) | `M` serial | `0` | Single-survivor `repro_cmd` replay or non-reentrant external resources |

## Honest 24-Axis Benchmark Positioning (`v2.0.0`, `M=18 / S=6 / R=240`)

- **#1** Balanced (`93.15`), **#1** Agentic ADE (`96.31`), **#1** Edge/Security (`96.38`).
- **#3** Enterprise Mainstream CI (`86.45`) behind StrykerJS 8+ (`87.19`) and PITest 1.17+ (`86.59`) — honest `A24=56` young-ecosystem deficit (plus `A11=91` vs `96/94`, `A07=95` vs `97`, `A01=94` vs `95`, `A02=93` vs `94`, `A23=95` vs `96`).

## Copy-Paste Integration Recipes

Assume `PIT="$HOME/.gemini/antigravity/scratch/alien-pit/build/alien-pit"` (or `alien-pit` on `PATH`) and `export PATH="$HOME/.cache/alien-src/build:$PATH"`.

### 1. `dllm-alien` (`src/dllm/*.aln`)

```sh
"$PIT" scan src/dllm --json --top 10
"$PIT" run \
  --target src/dllm/verify_contracts.aln \
  --build-cmd 'alien -O1 --lib-dir src --lib-dir "$HOME/.cache/alien-src/lib" --file src/dllm_cli.aln --link-exe build/dllm-alien' \
  --test-cmd './build/dllm-alien test' \
  --jobs auto --stage-dir . --diff-base origin/main --diff-expand-callers 1 \
  --kinds fast --history-file .pit-history.json --test-file src/dllm_cli.aln --history-prune \
  --min-score 8000 --schema v3 --json-stdout --sarif build/pit_dllm.sarif --html build/pit_dllm.html
```

### 2. `alien-candle` (`lib/*.aln`)

```sh
"$PIT" scan lib --json --top 10
"$PIT" run \
  --target lib/ac_shape.aln \
  --build-cmd 'alien -O1 --lib-dir lib --lib-dir "$HOME/.cache/alien-src/lib" --file tests/test_shape.aln --link-exe build/test_shape' \
  --test-cmd './build/test_shape' \
  --jobs auto --stage-dir . --diff-base origin/main --kinds standard \
  --history-file .pit-history.json --test-file tests/test_shape.aln \
  --min-score 8000 --schema v3 --json build/pit_ac_shape.json --sarif build/pit_ac_shape.sarif --html build/pit_ac_shape.html
```

### 3. Generic Project + Coverage + Sharding + Action

```sh
"$PIT" instrument lib/my_mod.aln --probe-fn pit-cov-hit --out build/my_mod_cov.aln --fns-out build/my_mod_fns.json
"$PIT" run --target lib/my_mod.aln \
  --build-cmd 'alien -O1 --lib-dir lib --file tests/test_my_mod.aln --link-exe build/test_my_mod' \
  --test-cmd './build/test_my_mod --tests {TESTS}' \
  --coverage-map build/coverage.json --shard 0/2 --jobs auto --stage-dir . \
  --kinds all --kill-first --adaptive-timeout 5 --schema v3 \
  --min-score 8000 --min-test-strength 8500 --fail-on-no-coverage \
  --html build/pit.html --junit build/junit.xml --lcov build/pit.lcov --badge build/badge.svg --pr-comment build/pr.md --sarif build/pit.sarif
```
