# alien-pit

Pure-Alien **PITest-style Mutation Testing Leaf Library**, CLI runner, C-ABI library (`libpit`), and zero-import WebAssembly module (`alien-pit.wasm`).

Dual-licensed under `MIT OR Apache-2.0`. Zero Python, zero runtime dependencies.

## Architecture (Pure Leaf Lib + Thin Drivers)

| Component | Path | Caps / Deps | Role |
|---|---|---|---|
| **Pure Leaf Library** | `lib/pit_core.aln` | `--caps none --strict-types`, **0 imports** | Comment/string/contract-aware $O(N)$ S-expr scanner, inline `; pit:ignore` suppression, 6 mutator families, single-mutant patcher, **Full-Call Multi-Wave Mutant Schemata** (all 6 families), **Unified Diff parser**, JSON/Markdown/**SARIF 2.1.0** scoring |
| **CLI Runner** | `src/pit_cli.aln` | `!io !fs !exec !try` | `scan`, `schemata`, `run` (`--schemata`, `--jobs N --stage-dir`, `--diff`, `--diff-base`, `--sarif`, baseline + `ID=0` fail-closed sanity checks, auto-restore, POSIX process-group timeout), `test [--aggressive]` |
| **C-ABI Leaf Library** | `src/pit_cabi.aln`, `include/alien_pit.h` | `!ffi` leaf (ABI v2) | `libpit.{o,a,dylib}` (`7` C99 symbols incl. `pit_scan_diff_json`, ASan/UBSan verified `22/22`) |
| **Zero-Import WASM** | `src/pit_wasm.aln` | `wasm32-web`, **`0` imports** | `build/alien-pit.wasm` (`56,857 B` (`55.52 KiB`) raw / `24,674 B` (`24.10 KiB`) gz9, `0` host imports, incl. `pit_wasm_scan_diff_json`) |

Drop `lib/pit_core.aln` into any Alien project and verify standalone with zero `--lib-dir` flags:

```sh
alien --check-only --caps none --strict-types --file lib/pit_core.aln
```

## Mutator Families & Suppression

Automatically skips `;` comments, string literals, `(import ...)`, `(export ...)`, `(struct ...)`, `(data ...)`, `(type ...)`, `(extern-c ...)`, `cond` default `t`, and formal Lean specification clauses (`requires`, `ensures`, `invariant`, `decreases`):

1. **`boundary`**: `fx<` ↔ `fx<=`, `fx>` ↔ `fx>=`, `f64<` ↔ `f64<=`, `f64>` ↔ `f64>=`, `<` ↔ `<=`, `>` ↔ `>=`
2. **`cond_neg`**: `fx<` ↔ `fx>=`, `fx>` ↔ `fx<=`, `f64<` ↔ `f64>=`, `f64>` ↔ `f64<=`, `<` ↔ `>=`, `>` ↔ `<=`, `and` ↔ `or`
3. **`arith`**: `fx+` ↔ `fx-`, `fx*` ↔ `fx/`, `f64+` ↔ `f64-`, `f64*` ↔ `f64/`, `+` ↔ `-`
4. **`bitwise`**: `fxand` ↔ `fxor`, `fxshl` ↔ `fxshr`, `fxxor` → `fxand`
5. **`bool_const`**: `t` ↔ `nil` (expression positions only)
6. **`branch`**: `(if <cond> <a> <b>)` → `(if t <a> <b>)` / `(if nil <a> <b>)`

### Inline Equivalent-Mutant Suppression
Annotate equivalent or intentionally excluded lines directly in Alien source comments:
- `; pit:ignore` / `; @pit-ignore` — suppress all mutator families on the current line
- `; pit:ignore[boundary,arith]` — suppress only specific families on the current line
- `; pit:ignore-next-line` / `; @pit-ignore-next-line[boundary]` — suppress the following line

## Quickstart

```sh
make fmt
make test
```

### CLI Examples

```sh
# Scan all mutation sites (or only PR-changed lines via git diff)
./build/alien-pit scan path/to/module.aln [--diff-base origin/main] [--kinds boundary,cond_neg] [--json]

# Emit Full-Call Mutant Schemata (wave 1 covering all 6 non-overlapping families)
./build/alien-pit schemata path/to/module.aln --id-expr "(pit-active-id)" --out module_schemata.aln

# Fast parallel run on pure --caps none modules (zero source edits, isolated staging dirs)
./build/alien-pit run \
  --target lib/ac_shape.aln \
  --build-cmd "alien -O1 --lib-dir lib --file test_shape.aln --link-exe test_shape" \
  --test-cmd "./test_shape" \
  --jobs 8 --stage-dir . \
  --diff-base HEAD~1 \
  --min-score 8000 \
  --json report.json --md report.md --sarif report.sarif

# Multi-Wave 1-Compile Mutant Schemata run (1-3 compiles total for 100% of mutants + fail-closed ID=0 check)
./build/alien-pit run \
  --target math_mod.aln \
  --build-cmd "alien -O1 --lib-dir . --file test_math.aln --link-exe test_math" \
  --test-cmd "./test_math {ID}" \
  --schemata --id-expr "(pit-active-id)" --jobs 8 \
  --sarif report.sarif
```

## Verified Live Benchmarks & Production Module Runs

Measured on Apple Silicon (`aarch64-apple-darwin`, `swaps=0`):

| Benchmark | Mode | Compiles | Wall Time | Speedup | Result & Parity |
|---|---|---:|---:|---:|---|
| **Full-Call Schemata** (`math_mod.aln`, `24` mutants across all 6 families) | Sequential patch (`--jobs 1`) | `24` | `6,398 ms` | `1.00x` | `91.66%` (`22` KILLED, `2` SURVIVED, `0` UNVIABLE) |
| **Full-Call Schemata** (`math_mod.aln`, `24` mutants) | `--schemata --jobs 8` (2 waves: `18` + `6`) | **`2`** | **`1,067 ms`** | **`6.00x`** | **`91.66%` byte-for-byte identical JSON** + valid SARIF 2.1.0 (`benchmarks/bench_schemata_math.sarif`) |
| **`alien-candle` `lib/ac_shape.aln`** (`--caps none`, `16` mutants) | Sequential patch (`--jobs 1`) | `16` | `5,815 ms` | `1.00x` | `87.50%` (`14` KILLED, `2` SURVIVED, `0` UNVIABLE) |
| **`alien-candle` `lib/ac_shape.aln`** (`--caps none`, `16` mutants) | `--jobs 8 --stage-dir .` (0 edits) | `16` (8 parallel) | **`1,282 ms`** | **`4.54x`** | **`87.50%` byte-for-byte identical JSON** + valid SARIF 2.1.0 (`benchmarks/demo_alien_candle_ac_shape.sarif`) |
| **`alien-candle` `lib/ac_shape.aln` PR Diff** (`--diff` on L46 `shape-dim`) | `--diff --jobs 8 --stage-dir .` | `7` (parallel) | **`864 ms`** | **`6.73x`** | Filtered `73` → `7` mutants (`57.14%`, `4` KILLED, `3` SURVIVED, `benchmarks/demo_diff_ac_shape_L46.json`) |
| **`dllm-alien` `src/dllm/verify_contracts.aln`** (`16` mutants, formal contracts skipped) | Sequential patch | `16` | — | — | `68.75%` (`11` KILLED, `5` SURVIVED, `0` UNVIABLE, `benchmarks/demo_dllm_verify_contracts.json`) |

### Self-Tests, Sanitizers & Hygiene
- `./build/alien-pit test`: **`17/17` PASS**
- `./build/alien-pit test --aggressive`: **`28/28` PASS**
- `./build/test_cabi` & `./build/test_cabi_asan` (ASan/UBSan `-Wall -Wextra -Werror -pedantic`): **`22/22` PASS (`0` errors)**
- `node tests/test_wasm.mjs`: **`56,857 B` (`24,674 B` gz9, `0` host imports) PASS**
- Zero `.py` files, zero host path leaks.
