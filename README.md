# alien-pit

Pure-Alien **PITest-style Mutation Testing Leaf Library**, CLI runner, C-ABI library (`libpit`), and zero-import WebAssembly module (`alien-pit.wasm`).

Dual-licensed under `MIT OR Apache-2.0`. Zero Python, zero runtime dependencies.

## Architecture (Pure Leaf Lib + Thin Drivers)

| Component | Path | Caps / Deps | Role |
|---|---|---|---|
| **Pure Leaf Library** | `lib/pit_core.aln` | `--caps none --strict-types`, **0 imports** | Comment/string/contract-aware $O(N)$ S-expr scanner, 6 mutator families, single-mutant patcher, 1-compile Mutant Schemata emitter, line/kind filters, JSON & Markdown scoring |
| **CLI Runner** | `src/pit_cli.aln` | `!io !fs !exec !try` | `scan`, `schemata`, `run` (baseline fail-closed + auto-restore + POSIX timeout for infinite tail-recursion), `test [--aggressive]` |
| **C-ABI Leaf Library** | `src/pit_cabi.aln`, `include/alien_pit.h` | `!ffi` leaf | `libpit.{o,a,dylib}` (`6` C99 symbols, ASan/UBSan verified `18/18`) |
| **Zero-Import WASM** | `src/pit_wasm.aln` | `wasm32-web`, **`0` imports** | `build/alien-pit.wasm` (`45,046 B` raw / `19,714 B` (`19.25 KiB`) gz9, `0` host imports) |

Drop `lib/pit_core.aln` into any Alien project and verify standalone with zero `--lib-dir` flags:

```sh
alien --check-only --caps none --strict-types --file lib/pit_core.aln
```

## Mutator Families

Automatically skips `;` comments, string literals, `(import ...)`, `(export ...)`, `(struct ...)`, `(data ...)`, `(type ...)`, `(extern-c ...)`, `cond` default `t`, and formal specification clauses (`requires`, `ensures`, `invariant`, `decreases`):

1. **`boundary`**: `fx<` ↔ `fx<=`, `fx>` ↔ `fx>=`, `f64<` ↔ `f64<=`, `f64>` ↔ `f64>=`, `<` ↔ `<=`, `>` ↔ `>=`
2. **`cond_neg`**: `fx<` ↔ `fx>=`, `fx>` ↔ `fx<=`, `f64<` ↔ `f64>=`, `f64>` ↔ `f64<=`, `<` ↔ `>=`, `>` ↔ `<=`, `and` ↔ `or`
3. **`arith`**: `fx+` ↔ `fx-`, `fx*` ↔ `fx/`, `f64+` ↔ `f64-`, `f64*` ↔ `f64/`, `+` ↔ `-`
4. **`bitwise`**: `fxand` ↔ `fxor`, `fxshl` ↔ `fxshr`, `fxxor` → `fxand`
5. **`bool_const`**: `t` ↔ `nil` (expression positions only)
6. **`branch`**: `(if <cond> <a> <b>)` → `(if t <a> <b>)` / `(if nil <a> <b>)` (with 1-compile Mutant Schemata `cond` grouping)

## Quickstart

```sh
make fmt
make test
```

### CLI Examples

```sh
# Scan all mutation sites in an Alien module
./build/alien-pit scan path/to/module.aln [--lines 24,28] [--kinds boundary,cond_neg] [--json]

# Emit 1-compile Mutant Schemata wrapping eligible expression sites
./build/alien-pit schemata path/to/module.aln --id-expr "(pit-active-id)" --out module_schemata.aln

# Run fail-closed mutation testing with per-mutant timeout & automatic file restore
./build/alien-pit run \
  --target src/mymod.aln \
  --build-cmd "alien --lib-dir src --file test_mymod.aln --link-exe build/test_mymod" \
  --test-cmd "./build/test_mymod" \
  --kinds boundary,cond_neg,arith \
  --timeout 5 \
  --min-score 8000 \
  --json report.json \
  --md report.md
```

## Verified Live Mutation Runs (Real Alien Production Modules)

- **`dllm-alien` (`src/dllm/verify_contracts.aln`)** — `16` boundary/cond_neg mutants tested (`benchmarks/demo_dllm_verify_contracts.json`): **`11` KILLED**, `0` TIMEOUT, `5` SURVIVED (`0` UNVIABLE) → **`68.75%`** Mutation Score (immediately exposed `100%` `cond_neg` kill rate vs `3` untested clamp boundaries in `gqa_head_group_mapping` and `2` mathematically equivalent boundaries!).
- **`alien-candle` (`lib/ac_shape.aln`)** — `16` boundary/cond_neg/arith mutants tested (`benchmarks/demo_alien_candle_ac_shape.json`): **`12` KILLED**, `0` TIMEOUT, `4` SURVIVED (`0` UNVIABLE) → **`75.00%`** Mutation Score (caught 4 real test gaps across `shape-dim`, `dims-eq-loop`, and `shape-str-loop` with per-mutant POSIX timeout protection).
- **Self-Tests & Sanitizers**:
  - `./build/alien-pit test`: **`15/15` PASS**
  - `./build/alien-pit test --aggressive`: **`24/24` PASS**
  - `./build/test_cabi` & `./build/test_cabi_asan` (ASan/UBSan `-Wall -Wextra -Werror -pedantic`): **`18/18` PASS (`0` errors)**
  - `node tests/test_wasm.mjs`: **`45,046 B` (`0` host imports) PASS**
