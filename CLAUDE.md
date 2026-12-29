# CLAUDE.md — Agentic Guide for `alien-pit` (v1.1.0)

`alien-pit` is a pure-Alien PITest-style mutation testing engine with **9 mutator families** (`--kinds fast|standard|strong|all`): standalone leaf library (`lib/pit_core.aln`), CLI & **Pure-Alien Native Binary MCP** (`build/alien-pit mcp`, `4.86 ms` median, `0` Node.js, `0` WASM), C99 C-ABI v2 (`build/libpit.{a,dylib|so}`), zero-import WASM (`build/alien-pit.wasm`, `77,457 B` raw / `32,752 B` gz9, `0` imports), and cross-platform WASM MCP server (`mcp/server.mjs`, `alien-pit-mcp`). Dual-licensed `MIT OR Apache-2.0`.

## Auto-Discovery Docs (Read First)

- **`AGENTS.md`**: Full operational playbook, mode decision matrix, 9-family presets, `--history-file` / `--html` / `--in-process`, copy-paste repo recipes.
- **`llms.txt`** / **`llms-full.txt`**: Compact index (`<100` lines) / exhaustive single-fetch technical reference.
- **`skills/alien-pit/SKILL.md`**: Standard Agent Skill (Antigravity, Claude Code, Codex, Cursor).
- **`docs/schema/report-v2.schema.json`**: Draft 2020-12 JSON Schema for JSON v2 reports (9 families + `cache_hits`).
- **`docs/mcp-configs.json`**: Copy-paste Native Binary (`alien-pit mcp`) + WASM MCP setup for 5 ADEs.
- **`docs/COMPETITOR_24AXIS_REPORT.md`** & **`benchmarks/mutation_matrix_24axes.json`**: Honest 24-axis × 11-framework 4-profile matrix (`#1` Balanced `86.88`, `#1` Agentic ADE `91.93`, `#1` Edge/Security `92.59`, `#4` Enterprise Mainstream CI `76.25` behind StrykerJS `87.19` & PITest `86.59`).

## Hard Invariants (Never Violate)

1. **Standalone leaf purity**: `alien --check-only --caps none --strict-types --file lib/pit_core.aln` MUST pass with `0` imports and `0` `--lib-dir` flags, and `alien-fmt --check` MUST pass on all `.aln` files.
2. **Zero Python & zero host path leaks**: `0` `.py` files anywhere; never hardcode local user home prefixes (use `$HOME` or repo-relative paths).
3. **Zero-import compact WASM**: `build/alien-pit.wasm` MUST have `0` host imports, `< 128 KiB` raw (`77,457 B` / `32,752 B` gz9), `0` traps, and `0 KiB` linear memory growth when reusing fixed scratch buffers (`node tests/test_wasm.mjs`).
4. **ASan/UBSan-clean C-ABI v2**: `include/alien_pit.h` (`7` symbols) MUST pass `-std=c99 -Wall -Wextra -Werror -pedantic` + ASan/UBSan (`84/84`, `0` errors).
5. **Fail-closed safety**: Baseline build/test and schemata `ID=0` must exit `0`; `100%`-unviable runs fail closed (`all_unviable: true`, exit `2`); `--target` always restores byte-for-byte; `--html` escapes `&<>"'` with zero external CDNs.

## Canonical Verification & Commands

```sh
export PATH="$HOME/.cache/alien-src/build:$PATH"
./tools/repro.sh                                    # Full fail-closed gate (make repro): 41/41 PASS
make fmt && make check                              # Format + typecheck + standalone leaf check
make test                                           # CLI unit (31) + aggr (52) + C-ABI (84) + ASan + WASM (92) + MCP (134)
node tools/compare_mutation_frameworks.mjs --check  # Fail-closed 24-axis benchmark matrix check
```

## Exit Code Contract

- **`0`**: Pass (`meets_threshold && baseline_ok && !all_unviable`).
- **`1`**: Fail-closed error (invalid CLI args, missing path, IO error, bad `--baseline`/`--diff-base`/`--test-file`, baseline build/test failure).
- **`2`**: Quality gate failed (`score_bps < --min-score`, baseline regression `> --max-drop-bps`, or `all_unviable == true`).

## Token-Minimal Agent Loop

1. Prefer Pure-Alien Native MCP (`alien-pit mcp`, `4.86 ms` median) or WASM MCP (`mcp/server.mjs`) with `fields` / `limit`, or CLI `--json-stdout`.
2. Scope tightly: `scan <dir> --json --top 10` -> `run --diff-base origin/main --fn <f> --kinds fast --history-file .pit-history.json --test-file <test.aln> --jobs 8 --stage-dir . --json-stdout --html report.html`.
3. Inspect `survived_mutants[].{source_line,repro_hint}`, add a targeted test (or scoped `; pit:ignore[kind]` for equivalent mutants only), re-verify with the exact `repro_hint` (`133×` warm cache speedup), then ratchet `--baseline`.
