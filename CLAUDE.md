# CLAUDE.md — Agentic Guide for `alien-pit` (v1.0.0)

`alien-pit` is a pure-Alien PITest-style mutation testing engine: standalone leaf library (`lib/pit_core.aln`), CLI (`build/alien-pit`), C99 C-ABI v2 (`build/libpit.{a,dylib|so}`), zero-import WASM (`build/alien-pit.wasm`, `72,768 B`, `0` imports), and zero-dependency MCP server (`mcp/server.mjs`, `alien-pit-mcp`). Dual-licensed `MIT OR Apache-2.0`.

## Auto-Discovery Docs (Read First)

- **`AGENTS.md`**: Full operational playbook, mode decision matrix, copy-paste repo recipes.
- **`llms.txt`** / **`llms-full.txt`**: Compact index / exhaustive single-fetch technical reference.
- **`skills/alien-pit/SKILL.md`**: Standard Agent Skill (Antigravity, Claude Code, Codex, Cursor).
- **`docs/schema/report-v2.schema.json`**: Draft 2020-12 JSON Schema for JSON v2 reports.
- **`docs/mcp-configs.json`**: Copy-paste MCP server setup for major ADEs.

## Hard Invariants (Never Violate)

1. **Standalone leaf purity**: `alien --check-only --caps none --strict-types --file lib/pit_core.aln` MUST pass with `0` imports and `0` `--lib-dir` flags, and `alien-fmt --check` MUST pass on all `.aln` files.
2. **Zero Python & zero host path leaks**: `0` `.py` files anywhere; never hardcode local user home prefixes (use `$HOME` or repo-relative paths).
3. **Zero-import compact WASM**: `build/alien-pit.wasm` MUST have `0` host imports, `< 128 KiB` raw, `0` traps, and `0 KiB` linear memory growth when reusing fixed scratch buffers (`node tests/test_wasm.mjs`).
4. **ASan/UBSan-clean C-ABI v2**: `include/alien_pit.h` (`7` symbols) MUST pass `-std=c99 -Wall -Wextra -Werror -pedantic` + ASan/UBSan (`0` errors).
5. **Fail-closed safety**: Baseline build/test and schemata `ID=0` must exit `0`; `100%`-unviable runs fail closed (`all_unviable: true`, exit `2`); `--target` always restores byte-for-byte.

## Canonical Verification & Commands

```sh
export PATH="$HOME/.cache/alien-src/build:$PATH"
./tools/repro.sh          # Full fail-closed gate (make repro): 31/31 PASS
make fmt && make check    # Format + typecheck + standalone leaf check
make test                 # CLI unit + aggressive + C-ABI + ASan + WASM
node tests/test_mcp.mjs   # MCP server stdio JSON-RPC 2.0 suite
```

## Exit Code Contract

- **`0`**: Pass (`meets_threshold && baseline_ok && !all_unviable`).
- **`1`**: Fail-closed error (invalid CLI args, missing path, IO error, bad `--baseline`/`--diff-base`, baseline build/test failure).
- **`2`**: Quality gate failed (`score_bps < --min-score`, baseline regression `> --max-drop-bps`, or `all_unviable == true`).

## Token-Minimal Agent Loop

1. Prefer MCP tools (`pit_scan`, `pit_scan_diff`, `pit_scan_dir`, `pit_run` with `fields` / `limit`) or CLI `--json-stdout`.
2. Scope tightly: `scan <dir> --json --top 10` -> `run --diff-base origin/main --fn <f> --kinds fast --jobs 8 --stage-dir . --json-stdout`.
3. Inspect `survived_mutants[].{source_line,repro_hint}`, add a targeted test (or scoped `; pit:ignore[kind]` for equivalent mutants only), re-verify with the exact `repro_hint`, then ratchet `--baseline`.
