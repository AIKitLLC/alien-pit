# alien-pit (`v0.3.0`)

Pure-Alien **PITest-style Mutation Testing Leaf Library**, Agentic CLI runner, C99 C-ABI library (`libpit`), and zero-import WebAssembly module (`alien-pit.wasm`).

Dual-licensed under `MIT OR Apache-2.0`. Zero Python, zero runtime dependencies.

## Architecture (Pure Leaf Lib + Thin Drivers)

| Component | Path | Caps / Deps | Role |
|---|---|---|---|
| **Pure Leaf Library** | `lib/pit_core.aln` | `--caps none --strict-types`, **0 imports** | Stack-safe $O(N)$ S-expr scanner & paren-match table, inline `; pit:ignore` suppression, 6 type-narrowing-aware mutator families, single-mutant patcher, **Full-Call Multi-Wave Mutant Schemata**, $O(L \log L)$ unified diff parser, JSON v2 / Markdown v2 / **SARIF 2.1.0** + directory hotspot reporters |
| **CLI Runner** | `src/pit_cli.aln` | `!io !fs !exec !try` | `scan` (file or directory), `scan-dir`, `schemata`, `run` (`--schemata`, `--jobs N --stage-dir`, `--stage-exclude`, `--diff`, `--diff-base`, `--fn`, `--kinds fast`, `--baseline`, `--max-drop-bps`, `--json-stdout`, `--quiet`, `--sarif`), fail-closed baseline + `ID=0` + `100%`-unviable guards, signal-safe auto-restore, `test [--aggressive]` |
| **C-ABI Leaf Library** | `src/pit_cabi.aln`, `include/alien_pit.h` | `!ffi` leaf (ABI v2) | `build/libpit.{o,a,dylib\|so}` (`7` C99 symbols incl. `pit_scan_diff_json`, strict C99 + ASan/UBSan verified **`72/72`**) |
| **Zero-Import WASM** | `src/pit_wasm.aln` | `wasm32-web`, **`0` imports** | `build/alien-pit.wasm` (**`72,768 B`** (`71.06 KiB`) raw / **`30,854 B`** (`30.13 KiB`) gz9, **`0` host imports**, **`0` traps**, **`0 KiB`** 500x reuse delta, **`83/83`** checks) |
| **Agentic Docs & Gate** | `AGENTS.md`, `llms.txt`, `tools/repro.sh` | POSIX `sh` | Machine-readable agent playbooks, copy-paste repo recipes, and fail-closed E2E reproducibility & security gate (`make repro`) |

Drop `lib/pit_core.aln` into any Alien project and verify standalone with zero `--lib-dir` flags:

```sh
alien --check-only --caps none --strict-types --file lib/pit_core.aln
```

## Mutator Families & Suppression

Automatically skips `;` comments, string literals, quoted/quasiquoted forms (`'`, `` ` ``, `,`, `,@`), declarations (`import`, `export`, `export-c`, `extern-c`, `struct`, `data`, `type`, `defmacro`, `def-const`, `quote`), `cond` default `t`, type-narrowing guards (`fixnump`, `null`, etc.), unary negation `(fx- x)`, non-boolean polymorphic `nil`, and formal Lean specification clauses (`requires`, `ensures`, `invariant`, `decreases`):

1. **`boundary`**: `fx<` ↔ `fx<=`, `fx>` ↔ `fx>=`, `f64<` → `<=`, `f64>` → `>=`, `<` ↔ `<=`, `>` ↔ `>=`
2. **`cond_neg`**: `fx<` ↔ `fx>=`, `fx>` ↔ `fx<=`, `f64<` → `>=`, `f64>` → `<=`, `<` ↔ `>=`, `>` ↔ `<=`, `and` ↔ `or`
3. **`arith`**: `fx+` ↔ `fx-` (binary), `fx*` ↔ `fx/`, `f64+` ↔ `f64-` (binary), `f64*` ↔ `f64/`, `+` ↔ `-`
4. **`bitwise`**: `fxand` ↔ `fxor`, `fxshl` ↔ `fxshr`, `fxxor` → `fxand`
5. **`bool_const`**: `t` → `nil` (expression positions), `nil` → `t` (provably boolean contexts)
6. **`branch`**: `(if <cond> <a> <b>)` → `(if t <a> <b>)` / `(if nil <a> <b>)` (preserving flow-sensitive type narrowing)

### Inline Equivalent-Mutant Suppression
Annotate equivalent or intentionally excluded lines at the start of an Alien comment:
- `; pit:ignore` / `; @pit-ignore` — suppress all mutator families on the current line
- `; pit:ignore[boundary,arith]` — suppress only specific families on the current line
- `; pit:ignore-next-line` / `; @pit-ignore-next-line[boundary]` — suppress the next non-blank, non-comment code line

## Quickstart & Canonical Verification

```sh
# Full fail-closed verification gate (hygiene, format, pure-core, builds, ASan/UBSan, WASM, CLI E2E):
make repro
# Equivalent direct invocation:
./tools/repro.sh

# Inner-loop targets:
make fmt
make check
make test
```

## Agentic DX Features (`v0.3.0`)

Designed for zero-friction closed-loop use by coding agents and CI pipelines (see [`AGENTS.md`](AGENTS.md) and [`llms.txt`](llms.txt)):

- **Directory Hotspot Scanning**: `alien-pit scan <dir> --json --top N` (and `scan-dir <dir>`) recursively discovers `.aln` files, skips symlinks and heavy dirs (`.git,build,build-cmake,dist,target,node_modules,models,site,web,.cache`), and ranks hotspots descending with per-family counts. Fails closed (`exit 1`) on missing paths.
- **Scoped Fast Targeting**: Combine `--diff-base <ref>` (uses `git -C <target-dir>`, rejects `-`-prefixed flags), `--diff <patch>`, `--fn f1,f2`, `--lines L1,L2`, `--kinds fast` (`boundary,cond_neg`) or `--kinds all`, and `--max N`.
- **Machine-Readable JSON v2 & `--json-stdout`**: Emits pure RFC 8259 JSON on stdout (suppressing progress/Markdown) with real wall-clock `elapsed_ms`, `score_bps`, `threshold_bps`, `suppressed`, `unviable_rate_bps`, `all_unviable`, per-family `by_kind`, `baseline` deltas, and per-survivor `source_line`, `elapsed_ms`, and filter-stable `repro_hint` (`--lines L --kinds K`). Use `--quiet` to suppress stdout when writing `--json`/`--md`/`--sarif` files.
- **Ratchet Gating (`--baseline` & `--max-drop-bps`)**: Prevents score regressions against a saved JSON v2 report (`exit 0` pass, `exit 2` score/ratchet regression or `100%`-unviable `all_unviable` guard, `exit 1` IO/CLI/git/invalid-baseline/baseline-test error).
- **Smart Parallel Staging (`--stage-exclude`)**: `--jobs N --stage-dir .` automatically excludes `.git,build,build-cmake,dist,target,node_modules,models,site,web,.cache` before cloning (`--no-default-stage-excludes` opts out). When linking into `build/` inside `--build-cmd`, ensure `mkdir -p build` or emit the test binary in the staged root.
- **SARIF 2.1.0 (`--sarif`)**: Includes `tool.driver.rules` for all 6 mutator families, `region.snippet.text` (`source_line`), and `properties.reproHint` for GitHub Code Scanning and IDE ingestion.

### CLI Examples

```sh
# 1. Rank mutation hotspots across a directory
./build/alien-pit scan path/to/src --json --top 5

# 2. Fast PR-diff & function-scoped run with JSON v2, SARIF 2.1.0, and baseline ratchet
./build/alien-pit run \
  --target lib/ac_shape.aln \
  --build-cmd 'alien -O1 --lib-dir lib --lib-dir "$HOME/.cache/alien-src/lib" --file tests/ac_test.aln --link-exe test_shape' \
  --test-cmd './test_shape' \
  --jobs 8 --stage-dir . \
  --diff-base origin/main --fn shape-dim --kinds fast \
  --min-score 8000 --baseline .pit-baseline.json --max-drop-bps 0 \
  --json-stdout --sarif report.sarif

# 3. Re-verify a single survivor using its JSON v2 repro_hint
./build/alien-pit run \
  --target lib/ac_shape.aln \
  --build-cmd 'alien -O1 --lib-dir lib --lib-dir "$HOME/.cache/alien-src/lib" --file tests/ac_test.aln --link-exe test_shape' \
  --test-cmd './test_shape' \
  --lines 46 --kinds boundary --json-stdout

# 4. Multi-Wave 1-Compile Mutant Schemata run (1-3 compiles total + fail-closed ID=0 sanity check)
./build/alien-pit run \
  --target math_mod.aln \
  --build-cmd 'alien -O1 --lib-dir . --file test_math.aln --link-exe test_math' \
  --test-cmd './test_math {ID}' \
  --schemata --id-expr '(pit-active-id)' --jobs 8 \
  --sarif report.sarif
```

## Red-Team Hardening & Performance (`v0.2.0` → `v0.3.0`)

All metrics verified on Apple Silicon (`aarch64-apple-darwin`, consolidated in [`benchmarks/redteam_hardening_vitals.json`](benchmarks/redteam_hardening_vitals.json)):

| Category / Metric | Before (`v0.2.0`) | After (`v0.3.0`) | Delta / Impact |
|---|---:|---:|---|
| **Real-Corpus Schemata Wave-1 Compile** (`alien --check-only`) | `15 / 64` (`23.4%` pass; `49` fail) | **`63 / 63` (`100.0%` pass; `0` fail)** | Eliminated `f64<=`, polymorphic `nil`, narrowing, & `->`/`->>` breaks |
| **Nested `if` AST Scan (`D=8,000`)** | `3,544.3 ms` ($O(N^2)$) | **`8 ms`** ($O(N)$) | **`443x` faster** (precomputed paren table) |
| **Deep Parens Stress (`D=40,000`)** | `>15,000 ms` (`TIMEOUT`) | **`12 ms`** | **`>1,250x` faster** |
| **WASM Deep Nesting (`D=500..20,000`)** | `RuntimeError: unreachable` at `D=500` | **`2.66 / 12.34 / 30.63 ms` (`0` traps)** | Stack-safe depth cap + dynamic bounds checking |
| **Unified Diff Parser (`L=8,000`)** | `318.6 ms` ($O(L^2)$) | **`4 ms`** ($O(L \log L)$) | **`80x` faster** + in-hunk `+++`/`---` & `/` boundary fixes |
| **Line Filter (`M=9,000 × L=8,000`)** | `738.9 ms` ($O(M \cdot L)$) | **`5 ms`** ($O((L+M)\log L)$) | **`148x` faster** + fail-closed empty filter |
| **Real-Repo Staging (`alien-candle`, `16` mutants)** | `12,164 ms` (copies `3,817` files / `372 MB build/`) | **`6,397 ms`** (default `--stage-exclude`) | **`1.90x` faster staging** (`2.88x` vs `18,427 ms` seq) |
| **Security & Pipe Isolation** | Noisy stdout flipped outcomes; `--env-var`/`--diff-base` injectable; timeout `[UNKNOWN]` | **Sentinel protocol, strict arg validation, `TIMEOUT` exact, `all_unviable` rc=2** | `0` outcome flips, `0` side-effect files, `SIGTERM` restore |
| **WASM Size & Safety (`build/alien-pit.wasm`)** | `56,857 B`, trapped on `-1` / OOB | **`72,768 B` (`30,854 B` gz9), `0` imports, `0` traps** | `< 128 KiB` budget, `0 KiB` 500x reuse delta, `83/83` checks |
| **Automated Test Coverage** | Unit `17`, Aggr `28`, C-ABI `22` | **Unit `25`, Aggr `44`, C-ABI `72` (+ASan), WASM `83`, Repro `31`** | **`255` checks across 5 suites (`0` failed)** |

## Verified Live Benchmarks & Production Module Runs

Measured on Apple Silicon (`aarch64-apple-darwin`, `v0.3.0`):

| Benchmark | Mode | Compiles | Wall Time | Speedup | Result & Artifact |
|---|---|---:|---:|---:|---|
| **Full-Call Schemata** (`math_mod.aln`, `22` mutants across all 6 families) | Sequential patch (`--jobs 1`) | `22` | `7,266 ms` | `1.00x` | `90.90%` (`20` KILLED, `2` SURVIVED, `0` UNVIABLE) |
| **Full-Call Schemata** (`math_mod.aln`, `22` mutants) | `--schemata --jobs 8` (2 waves: `16` + `6`) | **`2`** | **`1,226 ms`** | **`5.93x`** | **`90.90%` `diff -u` exact parity** + SARIF 2.1.0 ([`bench_schemata_math.sarif`](benchmarks/bench_schemata_math.sarif)) |
| **Self-Mutation Dogfooding** (`lib/pit_core.aln`, `--kinds boundary,cond_neg`, `702` mutants) | `--jobs 8 --stage-dir .` (`alien-pit test --aggressive`) | `702` (8 parallel) | **`137,795 ms`** | — | **`54.13%`** (`370` KILLED, `10` TIMEOUT, `322` SURVIVED, **`0` UNVIABLE**, [`self_mutation_pit_core.json`](benchmarks/self_mutation_pit_core.json)) |
| **`alien-candle` `lib/ac_shape.aln`** (`--caps none`, full `73` mutants) | `--jobs 8 --stage-dir .` (0 edits) | `73` (8 parallel) | **`25,853 ms`** | — | **`54.79%`** (`40` KILLED, `33` SURVIVED, **`0` UNVIABLE**, [`demo_alien_candle_ac_shape.json`](benchmarks/demo_alien_candle_ac_shape.json) & [`.sarif`](benchmarks/demo_alien_candle_ac_shape.sarif)) |
| **`alien-candle` `lib/ac_shape.aln`** (`--max 16`, staging exclude benchmark) | `--jobs 8 --stage-dir .` vs `--jobs 1` (`18,427 ms`) | `16` (8 parallel) | **`6,397 ms`** | **`2.88x`** | **`81.25%`** (`13` KILLED, `3` SURVIVED, `0` UNVIABLE; `1.90x` faster than unexcluded `12,164 ms`) |
| **`dllm-alien` `src/dllm` Hotspot Scan** (`21` files, `9,331` mutants) | `scan src/dllm --json --top 5` | `0` | **`57 ms`** | — | Top 5: `gguf_kquant.aln` (`2,663`), `json_schema.aln` (`1,413`), `sampler.aln` (`1,029`), `math.aln` (`864`), `safetensors.aln` (`553`) ([`dllm_hotspot_scan.json`](benchmarks/dllm_hotspot_scan.json)) |
| **`alien-candle` `lib/ac_shape.aln` PR Diff** (`--diff` on L46 `shape-dim`) | `--diff --jobs 8 --stage-dir .` | `7` (parallel) | `864 ms` | — | Filtered `73` → `7` mutants (`57.14%`, `4` KILLED, `3` SURVIVED, [`demo_diff_ac_shape_L46.json`](benchmarks/demo_diff_ac_shape_L46.json)) |
| **`dllm-alien` `src/dllm/verify_contracts.aln`** (`16` mutants, contracts skipped) | Sequential patch | `16` | — | — | `68.75%` (`11` KILLED, `5` SURVIVED, `0` UNVIABLE, [`demo_dllm_verify_contracts.json`](benchmarks/demo_dllm_verify_contracts.json)) |

### Self-Tests, Sanitizers & Hygiene (`make repro`)
- `./build/alien-pit test`: **`25/25` PASS**
- `./build/alien-pit test --aggressive`: **`44/44` PASS**
- `./build/test_cabi` & `./build/test_cabi_asan` (ASan/UBSan `-std=c99 -Wall -Wextra -Werror -pedantic`): **`72/72` PASS (`0` errors)**
- `node tests/test_wasm.mjs`: **`83/83` PASS (`72,768 B` raw / `30,854 B` gz9, `0` host imports, `0` traps, `0 KiB` reuse delta)**
- `./tools/repro.sh` (`make repro`): **`31/31` PASS (`0` failed, `0` `.py` files, `0` host home path leaks)**
