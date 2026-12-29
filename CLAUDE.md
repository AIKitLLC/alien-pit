# CLAUDE.md — Agentic Guide for `alien-pit` (v2.0.0)

`alien-pit` is a pure-Alien PITest-style mutation testing engine with **15 mutator families** (`--kinds fast|standard|strong|all`): standalone leaf library (`lib/pit_core.aln`), interactive zero-CDN HTML dashboard (`src/pit_html.aln`), CLI & **Pure-Alien Native Binary MCP v2** (`build/alien-pit mcp`, `4.86 ms` median, `12` tools, `0` Node/WASM), C99 **C-ABI v3** (`13` syms, `159/159` ASan/UBSan), safe Rust crate (`bindings/rust/`, `10/10`), zero-import **WASM v3** (`12` exports, `116,709 B` raw / `46,500 B` gz9, `0` imports), cross-platform WASM MCP v2 (`mcp/server.mjs`), `action.yml`, and `server.json`. Dual-licensed `MIT OR Apache-2.0`.

## Auto-Discovery Docs (Read First)

- **`AGENTS.md`**: Full `v2.0.0` playbook, new subcommands/flags, suppressions, mode matrix, security invariants, repo recipes.
- **`llms.txt`** / **`llms-full.txt`**: Compact index (`<100` lines) / exhaustive single-fetch `v2.0.0` technical spec.
- **`skills/alien-pit/SKILL.md`**: Standard Agent Skill (Antigravity, Claude Code, Codex, Cursor).
- **`docs/schema/report-v3.schema.json`**: Draft 2020-12 JSON Schema for Report v3 (15 families, backward-compat w/ v2).
- **`docs/mcp-configs.json`**, **`server.json`**, **`site/.well-known/mcp.json`**, **`site/.well-known/agent.json`**: Dual-transport 12-tool MCP & Official Registry metadata.
- **`docs/COMPETITOR_24AXIS_REPORT.md`** & **`benchmarks/mutation_matrix_24axes.json`**: Honest 24-axis × 11-framework matrix (`M=18 / S=6 / R=240`, `A24=56`): `#1` Balanced (`93.15`), `#1` Agentic ADE (`96.31`), `#1` Edge/Security (`96.38`), `#3` Enterprise Mainstream CI (`86.45`, honestly behind StrykerJS `87.19` & PITest `86.59`).
- **`benchmarks/rounds_10_log.json`**: Full measured Round `0..10` ledger.

## Hard Invariants (Never Violate)

1. **Standalone leaf purity**: `alien --check-only --caps none --strict-types --file lib/pit_core.aln` passes with `0` imports and `0` `--lib-dir` flags; `alien-fmt --check` passes on all `.aln` files (`lib/pit_core.aln`, `src/pit_html.aln`, `src/pit_cli.aln`, `src/pit_cabi.aln`, `src/pit_wasm.aln`, `tests/test_core_dogfood.aln`).
2. **Zero Python & zero host path leaks**: `0` `.py` files anywhere; never hardcode local user home prefixes (use `$HOME` or repo-relative paths).
3. **Zero-import compact WASM v3**: `build/alien-pit.wasm` has `0` host imports, `12` exports, `< 128 KiB` raw (`116,709 B` / `46,500 B` gz9 final), `0` traps up to `D=50,000`, and `0 KiB` 500× reuse delta.
4. **ASan/UBSan-clean C-ABI v3 & safe Rust**: `include/alien_pit.h` (`13` syms) passes `-std=c99 -Wall -Wextra -Werror -pedantic` + ASan/UBSan (`159/159`, `0` errors); `bindings/rust/` (`#![deny(unsafe_code)]`) passes `10/10` tests.
5. **Security & fail-closed hardening (`17/17` R9 closed)**: `{TESTS}` allowlist, `--stage-dir` `abs_path` + worker containment, `probe_fn` validation in core/CLI/MCP, `--history-file` symlink/TOCTOU/corrupt guard, `--history-prune` over full un-filtered sites, transitive BFS Merkle import graph + `pit-per-fn-hashes`, fail-closed `--coverage-map`, 61-bit overflow guard, RFC 3629 UTF-8 / surrogate / strict JSON / `8 MiB` framing DoS caps, `0` `innerHTML`/XSS/CDN, and `strip-ctl` LCOV/HTML.

## Canonical Verification & Commands

```sh
export PATH="$HOME/.cache/alien-src/build:$PATH"
./tools/repro.sh                                    # Full v2.0.0 fail-closed gate (make repro)
make fmt && make check                              # Format + typecheck + standalone leaf check
make test                                           # CLI unit/aggr + dogfood + C-ABI/ASan (159) + Rust (10) + WASM + MCP
node tools/compare_mutation_frameworks.mjs --check  # Fail-closed 24-axis v2.0.0 matrix check
```

## Exit Code Contract

- **`0`**: Pass (`meets_threshold && ratchets_ok && baseline_ok && !all_unviable`).
- **`1`**: Fail-closed error (invalid args, missing/symlink/corrupt path, injection rejected, bad `--coverage-map`/`--baseline`/`--diff-base`/`--shard`, baseline build/test failure).
- **`2`**: Quality gate failed (`score_bps < --min-score`, `--min-family-score`/`--min-test-strength`/`--max-survivors`/`--fail-on-no-coverage`/`--max-unviable-rate-bps`, baseline regression `> --max-drop-bps`, `diff-report` regression, or `all_unviable == true`).

## Token-Minimal Agent Loop

1. Prefer Native MCP (`alien-pit mcp`, `4.86 ms`) or WASM MCP (`mcp/server.mjs`) with `fields`/`limit`, or CLI `--json-stdout`.
2. Scope tightly: `scan <dir> --json --top 10` -> `equivalents --json` -> `run --diff-base origin/main --diff-expand-callers 1 --kinds fast --jobs auto --stage-dir . --history-file .pit-history.json --test-file <test.aln> --history-prune --schema v3 --json-stdout --html report.html`.
3. Triage survivors via `triage <r.json>` (`P0` `NO_COVERAGE` -> `P1` -> `P2` + `repro_cmd --target` + `suggested_assert`), add targeted tests (or scoped `; pit:ignore[kind]`/`ignore-fn`/`ignore-start`..`end` only for provably equivalent mutants), re-verify with `repro_cmd`, then check `diff-report` and ratchet `--baseline`.
