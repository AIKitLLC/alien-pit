---
name: alien-pit
description: Pure-Alien PITest mutation testing via zero-import WASM MCP server (`alien-pit-mcp`) or native CLI (`alien-pit`). Use when auditing test strength on `.aln` modules, killing surviving mutants, gating PR diffs, inspecting mutation hotspots, or ratcheting mutation score baselines.
---

# alien-pit Agent Skill

Pure-Alien PITest-style mutation testing with 6 mutator families (`boundary`, `cond_neg`, `arith`, `bitwise`, `bool_const`, `branch`), zero-import WASM inspection (`< 128 KiB`), fail-closed execution, and machine-readable JSON v2 / SARIF 2.1.0 outputs.

## When to Activate

- Measuring or improving test suite strength on Alien (`.aln`) libraries or services.
- Killing surviving mutants reported in JSON v2 or SARIF 2.1.0 output.
- Running PR-incremental mutation gates (`--diff-base origin/main`) before merge.
- Ranking mutation hotspots across a directory of `.aln` files.
- Ratcheting mutation scores with `--baseline` and `--max-drop-bps 0`.

## Tool Preference: MCP First, CLI Fallback

Prefer the `alien-pit-mcp` MCP server when connected; it runs WASM inspection in-process with `0 KiB` memory growth and invokes the native CLI safely without shell interpolation.

| Task | MCP Tool | CLI Fallback |
|---|---|---|
| Scan single file / snippet | `pit_scan` (WASM) | `alien-pit scan <file.aln> --json` |
| Scan unified diff hunks | `pit_scan_diff` (WASM) | `alien-pit scan <file.aln> --diff <patch> --json` |
| Preview exact mutant patch | `pit_apply_mutant` (WASM) | *(use MCP or `schemata`)* |
| Emit 1-compile schemata | `pit_emit_schemata` (WASM) | `alien-pit schemata <file.aln>` |
| Compute bps score / gate | `pit_score` (WASM) | *(reported in JSON v2)* |
| Rank directory hotspots | `pit_scan_dir` (native) | `alien-pit scan <dir> --json --top 10` |
| Execute full mutation run | `pit_run` (native) | `alien-pit run --json-stdout ...` |

Ensure the Alien compiler is on `PATH` when `--build-cmd` invokes `alien`:

```sh
export PATH="$HOME/.cache/alien-src/build:$PATH"
```

## 7-Step Survivor-Killing Loop

1. **Discover hotspots**: Call `pit_scan_dir({ dir: "lib", top: 10 })` (or `alien-pit scan lib --json --top 10`). Default excludes skip `.git,build,build-cmake,dist,target,node_modules,models,site,web,.cache`.
2. **Narrow scope first**: Filter to PR delta (`diff_base: "origin/main"` or `pit_scan_diff`), target functions (`fn`), or high-signal fast families (`kinds: "fast"` = `boundary,cond_neg`).
3. **Run mutation test**: Call `pit_run` with `mode: "parallel-stage"`, `jobs: 8`, `stage_dir: "."`, `kinds: "fast"`, and optional `min_score_bps`, `baseline`, `max_drop_bps: 0`, `sarif_out`. Always use `--json-stdout` in CLI mode.
4. **Read actionable survivors**: Inspect `survived_mutants[]` — specifically `fn`, `line`, `kind`, `orig`, `repl`, `source_line`, and `repro_hint` (`--lines L --kinds K`). Check `by_kind` and `unviable_rate_bps` / `all_unviable`.
5. **Kill each survivor** (prefer tests over ignores):
   - Add a focused unit test exercising the exact boundary, negated predicate, or branch.
   - Only if the mutant is provably equivalent, add a narrowly scoped inline ignore with a reason (see below).
6. **Re-verify in seconds via `repro_hint`**: Re-run `pit_run` passing only `lines` and `kinds` from `survived_mutants[].repro_hint` (filter-stable even when mutant IDs shift).
7. **Ratchet the baseline**: Once green, write the full-scope report via `--json .pit-baseline.json` and enforce `--baseline .pit-baseline.json --max-drop-bps 0`.

## Token-Budget Discipline

- **Project fields on scans**: Pass `fields: ["id", "line", "kind", "fn", "orig", "repl"]` and `limit: 25` to `pit_scan` / `pit_scan_diff` instead of pulling full byte-offset arrays.
- **Start with `fast` kinds**: Use `kinds: "fast"` (`boundary,cond_neg`) before expanding to `all` (`boundary,cond_neg,arith,bitwise,bool_const,branch`).
- **Scope to PR diffs**: Use `diff_base: "origin/main"` (or `pit_scan_diff` with `target_suffix`) so unchanged code consumes zero compile/test budget.
- **Re-verify with `repro_hint`**: Never re-run a 100-mutant suite to verify 1 new test; target `--lines L --kinds K` first, then run the full gate once at the end.
- **Use `--json-stdout`**: Suppresses progress chatter and emits pure RFC 8259 JSON v2 conforming to `docs/schema/report-v2.schema.json`.

## Inline Suppression Discipline (`; pit:ignore`)

Always prefer adding a test. Suppress **only** provably equivalent mutants using the narrowest family tag and an explicit justification:

- `; pit:ignore[boundary] equivalent: caller clamps x >= 0` — suppresses only `boundary` on the same line.
- `; pit:ignore-next-line[arith] equivalent: zero-offset identity` — suppresses only `arith` on the next code line.
- `; pit:ignore[boundary,cond_neg] equivalent: dead defensive guard` — multi-family scoped ignore.
- Avoid unscoped `; pit:ignore` / `; @pit-ignore` unless every family on that line is demonstrably equivalent.

## Exit Code Contract (`0` / `1` / `2`)

| Exit Code | Meaning | Action |
|---:|---|---|
| **`0`** | Pass (`meets_threshold && baseline_ok && !all_unviable`) | Safe to proceed / ratchet baseline. |
| **`1`** | Fail-closed error (bad args, missing path, invalid `--baseline` or `--diff-base`, baseline build/test failed) | Fix command, target, or baseline test before mutating. |
| **`2`** | Quality gate failed (`score_bps < threshold_bps`, baseline drop `> max_drop_bps`, or `all_unviable: true`) | Parse JSON v2 `survived_mutants[]` (or fix `--build-cmd` if `all_unviable: true`). |

## Execution Mode Quick Pick

- **`parallel-stage`** (`--jobs N --stage-dir .`): Default for pure `--caps none` modules; zero source edits, never modifies live `--target`.
- **`schemata`** (`--schemata --id-expr "(pit-active-id)" --jobs N`): `1–3` compiles total when the test harness reads `ALIEN_PIT_ID` / `{ID}`; auto-verifies `ID=0` per wave and falls back cleanly on error.
- **`patch`** (`--jobs 1`): Best for `1–3` mutant `repro_hint` spot checks; auto-restores `--target` byte-for-byte.
