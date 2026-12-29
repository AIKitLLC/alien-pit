---
name: alien-pit
description: Pure-Alien PITest mutation testing (`v2.0.0`) with 15 mutator families, equivalent pruning, coverage selection (`NO_COVERAGE`), CI sharding, Merkle incremental history, interactive HTML/JUnit/LCOV/SVG badge/PR comment outputs, 12-tool MCP (Pure-Alien Native Binary `alien-pit mcp` or Zero-Import WASM v3 `alien-pit-mcp`), C-ABI v3 (13 symbols), and native CLI.
---

# alien-pit Agent Skill (`v2.0.0`)

Pure-Alien PITest-style mutation testing with **15 mutator families**, **static equivalent-mutant pruning**, **coverage-based test selection (`NO_COVERAGE`)**, **deterministic CI sharding (`--shard K/N`)**, **dependency-aware Merkle incremental history (`--history-file`)**, **Balanced $O(\log K)$ Mutant Schemata**, **JSON v2/v3 reports** with SHA-256 attestation, **interactive zero-CDN HTML**, **JUnit XML**, **LCOV**, **SVG badge**, **PR comment Markdown**, **SARIF 2.1.0**, **12 MCP tools** (native `alien-pit mcp` and zero-import WASM v3 `116,709 B` / `12` exports), and **C99 C-ABI v3** (`13` symbols).

## 15 Mutator Families & `--kinds` Presets

| Preset | Count | Included Families |
|---|---:|---|
| `fast` | 2 | `boundary`, `cond_neg` |
| `standard` | 6 | `boundary`, `cond_neg`, `arith`, `bitwise`, `bool_const`, `branch` |
| `strong` | 9 | `standard` + `eq_neg`, `const_num`, `return_val` |
| `all` | 15 | `strong` + `incr_decr`, `negate_arith`, `arg_swap`, `str_const`, `float_const`, `cond_drop` |

Added in `v2.0.0` (families 10..15, linear-`!` & `t`-shadow safe):
- **`incr_decr`**: `1 -> 2`, `-1 -> -2`, `2..255 -> n+1`, `-255..-2 -> n-1`.
- **`negate_arith`**: unary `(fx- x)` / `(- x)` / `(f64- x) -> x`, `(fx- 0 x)` / `(f64- 0.0 x) -> x`.
- **`arg_swap`**: non-commutative pure binary `(op a b) -> (op b a)` when `a != b` and no `!` ops.
- **`str_const`**: `"foo" -> ""`, `"" -> "__pit__"` (skips I/O, error, FFI, path, decl, and docstrings).
- **`float_const`**: `0.0 -> 1.0`, finite non-zero float -> `0.0`.
- **`cond_drop`**: `(cond (t1 e1) (t2 e2) ...) -> (cond (nil e1) ...)` (skips narrowing & active linear bindings).

## 12 MCP Tools (5 Resources, 3 Prompts)

Choose **Pure-Alien Native Binary MCP** (`alien-pit mcp` — 0 Node.js, 0 WASM) or **Zero-Import WASM v3 MCP** (`npx -y @aikitllc/alien-pit` / `node mcp/server.mjs` — Node >= 20, `0` npm deps, `116,709 B` / `46,500 B` gz9 WASM v3, `12` exports, `0` host imports, `0 KiB` reuse delta). Copy-paste configs for Claude Code, Antigravity, Cursor, Codex, and Windsurf live in `docs/mcp-configs.json`.

| MCP Tool | Backend | CLI Fallback | Purpose |
|---|---|---|---|
| `pit_scan` | WASM v3 / native | `alien-pit scan <file.aln> --json` | Scan source across 15 families (`kinds`, `limit`, `fields`). |
| `pit_scan_diff` | WASM v3 / native | `alien-pit scan <file.aln> --diff <patch> --json` | Filter mutants to unified diff hunks with `/` suffix boundary guard. |
| `pit_apply_mutant` | WASM v3 / native | *(use MCP or `schemata`)* | Apply 1-based `mutant_id`, returning exact patched source. |
| `pit_emit_schemata` | WASM v3 / native | `alien-pit schemata <file.aln>` | Emit 1-compile Balanced $O(\log K)$ Full-Call Mutant Schemata. |
| `pit_score` | WASM v3 / native | *(reported in JSON v2/v3)* | Compute PITest bps score (0..10000; timeout counts as killed). |
| `pit_equivalents` | WASM v3 / native | `alien-pit equivalents <file.aln> --json` | Detect provably equivalent mutants with static proof reasons. |
| `pit_coverage` | WASM v3 / native | `alien-pit instrument <file.aln> --probe-fn <fn>` | Instrument `def`/`def-` bodies with coverage probes (preserves lines). |
| `pit_triage` | WASM v3 / native | `alien-pit triage <report.json> --limit N` | Rank actionable survivors (`P0=no_coverage`, `P1=core`, `P2=rest`). |
| `pit_diff_report` | WASM v3 / native | `alien-pit diff-report <prev.json> <curr.json>` | Diff two JSON v2/v3 reports (`score_delta_bps`, `regressed`). |
| `pit_shard_plan` | WASM v3 / native | `alien-pit run --shard K/N ...` | Compute round-robin CI shard counts and `K/N` plan. |
| `pit_scan_dir` | CLI / native | `alien-pit scan <dir> --json --top 10` | Rank mutation hotspots recursively across `.aln` files. |
| `pit_run` | CLI / native | `alien-pit run --json-stdout ...` | Full mutation run with all v2.0.0 gates, cache, and reporters. |

**MCP Resources (5)**: `alien-pit://llms.txt`, `alien-pit://agents.md`, `alien-pit://skill.md`, `alien-pit://schema/report-v2.json`, `alien-pit://schema/report-v3.json`.
**MCP Prompts (3)**: `kill-survivors`, `pr-diff-gate`, `coverage-audit`.

## Key `v2.0.0` Workflows

### 1. Equivalent-Mutant Pruning
Static proof rules automatically prune provably equivalent mutants (e.g. `identity-add-sub-zero`, `self-arg-swap`, `identity-negate-zero`, `dead-branch-const`, `noop-return-val`) before compile/test execution:
- Inspect directly with `pit_equivalents` (or `alien-pit equivalents <file.aln> --json`).
- Control during runs with `--prune-equivalents` / `--no-prune-equivalents` (report exposes `equivalent_pruned` and `mutation_score_effective_bps`).

### 2. Inline Suppression Directives (`; pit:ignore*`)
Always prefer adding a killing test. Suppress **only** provably equivalent sites with anchored comments (prose comments mentioning `pit:ignore` are ignored):
- `; pit:ignore[boundary] equivalent: caller clamps x >= 0` — single line, scoped family.
- `; pit:ignore-next-line[const_num] equivalent: sentinel overwritten` — next code line.
- `; pit:ignore-file[str_const]` — entire file (optionally scoped to `[family,...]`).
- `; pit:ignore-start[arith]` ... `; pit:ignore-end` — block range suppression.
- `; pit:ignore-fn helper-name` (or `; pit:ignore-fn[eq_neg] helper-name`) — single function suppression.

### 3. Coverage Selection & `NO_COVERAGE`
- Instrument every executable `def`/`def-` body with line-preserving probe calls via `pit_coverage` (or `alien-pit instrument <file.aln> --probe-fn pit-cov-hit --out <out.aln> --fns-out <fns.json>`).
- Pass `--coverage-map cov.json` to `alien-pit run` (or `coverage_map` to `pit_run`). Uncovered mutants are marked `NO_COVERAGE` (`P0` in `pit_triage`) without wasting compile/test time.
- Gate with `--min-test-strength <bps>` (kill rate over covered viable mutants only) and `--fail-on-no-coverage`.

### 4. Deterministic CI Sharding (`--shard K/N`)
- Call `pit_shard_plan({ source, shard_total: 4 })` to inspect round-robin counts across shards `0..N-1` (original mutant IDs preserved).
- Execute matrix jobs with `--shard 0/4`, `--shard 1/4`, `--shard 2/4`, `--shard 3/4` (or `shard: "0/4"` in `pit_run`).

### 5. Merkle Incremental History Cache
- Content-hash caching (`--history-file <cache.json> --test-file <test.aln>`) combined with dependency-aware Merkle hashing across imported sibling `.aln` files and verbatim function spans.
- Maintain cache hygiene with `--history-prune` and inspect hit/miss/stale metrics with `--history-stats` (`history_stats` in report v3).

### 6. Reports, Reporters & Schema v3
Pass `--report-v3` (or `--schema v3`) for the backward-compatible `docs/schema/report-v3.schema.json` envelope (adds `equivalent_pruned`, `no_coverage`, `test_strength_bps`, `mutation_score_effective_bps`, `per_function`, `shard`, `history_stats`, `coverage`, `attestation` SHA-256, `baseline.per_family`, `repro_cmd`, `suggested_assert`, and `pr_comment_md`).

| Flag | `pit_run` Param | Output |
|---|---|---|
| `--html <out.html>` | `html_out` | Interactive zero-CDN XSS-safe dark HTML report |
| `--junit <out.xml>` | `junit_out` | JUnit XML report for CI test dashboards |
| `--lcov <out.info>` | `lcov_out` | LCOV mutation-coverage info file (`DA`/`LF`/`LH`) |
| `--badge <out.svg>` | `badge_out` | Self-contained SVG mutation score badge |
| `--pr-comment <out.md>` | `pr_comment_out` | GitHub PR Markdown summary with top-10 survivors |
| `--sarif <out.sarif>` | `sarif_out` | SARIF 2.1.0 security/quality annotations (15 rules) |
| `--json <out.json>` / `--json-stdout` | *(automatic)* | Machine-readable JSON v2 or v3 report |

## Token-Budget & Re-Verify Loop

1. Rank hotspots with `pit_scan_dir({ dir: "lib", top: 10 })`.
2. Scope to PR diff (`pit_scan_diff`, `diff_base: "origin/main"`, optional `diff_expand_callers: 1|2`), and pass `fields: ["id","line","kind","fn","orig","repl"]` + `limit: 25` to avoid dumping full offsets.
3. Check `pit_equivalents` and `pit_coverage` first; eliminate `NO_COVERAGE` blind spots before heavy runs.
4. Run `pit_run` with `mode: "parallel-stage"`, `jobs: 8`, `stage_dir: "."`, `kinds: "fast"` -> `standard` -> `strong` -> `all`, plus `history_file`, `report_v3: true`.
5. Call `pit_triage` to prioritize `P0` (`no_coverage`), then `P1` (`cond_neg`/`boundary`/`eq_neg`/`return_val`/`branch`), then `P2`.
6. Fix survivors with targeted tests, re-verify in seconds using `repro_hint` (`--lines L --kinds K`), diff against prior report via `pit_diff_report`, and ratchet with `--baseline <prev.json> --max-drop-bps 0`.

## Exit Code Contract (`0` / `1` / `2`)

| Exit Code | Meaning |
|---:|---|
| **`0`** | Pass (`meets_threshold && baseline_ok && !all_unviable`) |
| **`1`** | Fail-closed error (invalid args, missing file/dir, bad baseline/diff-base/test-file/coverage-map/shard, baseline build/test failure) |
| **`2`** | Quality gate failure (`score_bps < min_score`, `min_family_score`, `min_test_strength`, `max_survivors`, `fail_on_no_coverage`, baseline drop `> max_drop_bps`, or `all_unviable: true`) |
