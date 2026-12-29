---
name: alien-pit
description: Pure-Alien PITest mutation testing (`v1.1.0`) via Pure-Alien Native Binary MCP (`alien-pit mcp` — 0 Node.js, 0 WASM), Zero-Import WASM MCP (`alien-pit-mcp` / `mcp/server.mjs`), or native CLI (`alien-pit`). Use when auditing test strength on `.aln` modules, killing surviving mutants, gating PR diffs, caching CI runs, emitting HTML/SARIF reports, or ratcheting mutation score baselines.
---

# alien-pit Agent Skill (`v1.1.0`)

Pure-Alien PITest-style mutation testing with **9 mutator families**, content-hash incremental history caching (`--history-file`), self-contained zero-CDN line-by-line HTML reports (`--html`), in-process `{IDS}` Mutant Schemata (`--in-process`), pure-Alien native MCP (`alien-pit mcp`), zero-import WASM inspection (`< 128 KiB`), fail-closed execution, and machine-readable JSON v2 / SARIF 2.1.0 outputs.

## 9 Mutator Families & `--kinds` Presets

| Preset | Included Families |
|---|---|
| `fast` | `boundary`, `cond_neg` |
| `standard` | `boundary`, `cond_neg`, `arith`, `bitwise`, `bool_const`, `branch` (6 core families) |
| `strong` / `all` | All 9 families: `standard` + `eq_neg`, `const_num`, `return_val` |

New in `v1.1.0`:
- **`eq_neg`**: `(fx=/=/equal a b)` -> `(not (...))`, and `(not x)` -> `x` (preserving type-narrowing and strict types).
- **`const_num`**: `0` -> `1`, `1` -> `0`, `-1` -> `0` (automatically skips fixed tuple/vector index positions like `(at tup 0)`).
- **`return_val`**: `(def/def- fn (...) -> i64/f64/str/bool body)` -> `0` / `0.0` / `""` / `nil` (automatically skips functions with linear `!` params such as `!strbuf`).

## When to Activate

- Measuring or improving test suite strength on Alien (`.aln`) libraries or services.
- Killing surviving mutants reported in JSON v2, SARIF 2.1.0, or annotated HTML output.
- Running PR-incremental mutation gates (`--diff-base origin/main`) before merge.
- Speeding up repeated CI or agentic iterations via `--history-file` incremental cache or `--schemata --in-process` (`{IDS}`).
- Ranking mutation hotspots across a directory of `.aln` files.
- Ratcheting mutation scores with `--baseline` and `--max-drop-bps 0`.

## MCP Server Choice: Native Binary vs Zero-Import WASM

Choose whichever MCP transport fits the host environment (copy-paste configs for Claude Code, Antigravity, Cursor, Codex, and Windsurf live in `docs/mcp-configs.json`):

| Transport | Launch Command | Runtime Requirements | Best For |
|---|---|---|---|
| **Pure-Alien Native Binary MCP** | `alien-pit mcp` (or `./build/alien-pit mcp`) | **0 Node.js, 0 WASM** (compiled native Alien binary) | Local dev / CI containers with `alien-pit` installed; lowest cold start and direct in-process `pit_run` / `pit_scan_dir`. |
| **Zero-Import WASM MCP** | `npx -y @aikitllc/alien-pit` or `node mcp/server.mjs` | Node.js >= 20 (`< 128 KiB` 0-import WASM, `0 KiB` reuse delta; optional native CLI for `pit_run`/`pit_scan_dir`) | Instant zero-build agent onboarding via `npx`, WASM-only inspection sandboxes, or hosts without a pre-built native binary. |

### Tool Map (MCP First, CLI Fallback)

| Task | MCP Tool | CLI Fallback |
|---|---|---|
| Scan single file / snippet | `pit_scan` | `alien-pit scan <file.aln> --json` |
| Scan unified diff hunks | `pit_scan_diff` | `alien-pit scan <file.aln> --diff <patch> --json` |
| Preview exact mutant patch | `pit_apply_mutant` | *(use MCP or `schemata`)* |
| Emit 1-compile schemata | `pit_emit_schemata` | `alien-pit schemata <file.aln>` |
| Compute bps score / gate | `pit_score` | *(reported in JSON v2)* |
| Rank directory hotspots | `pit_scan_dir` | `alien-pit scan <dir> --json --top 10` |
| Execute full mutation run | `pit_run` | `alien-pit run --json-stdout ...` |

Ensure the Alien compiler is on `PATH` when `--build-cmd` invokes `alien`:

```sh
export PATH="$HOME/.cache/alien-src/build:$PATH"
```

## 7-Step Survivor-Killing Loop

1. **Discover hotspots**: Call `pit_scan_dir({ dir: "lib", top: 10 })` (or `alien-pit scan lib --json --top 10`). Default excludes skip `.git,build,build-cmake,dist,target,node_modules,models,site,web,.cache`.
2. **Narrow scope first**: Filter to PR delta (`diff_base: "origin/main"` or `pit_scan_diff`), target functions (`fn`), or `kinds: "fast"` (`boundary,cond_neg`) before scaling up to `standard` (6 families) or `strong`/`all` (9 families).
3. **Run mutation test with cache & reports**: Call `pit_run` with `mode: "parallel-stage"`, `jobs: 8`, `stage_dir: "."`, `kinds: "fast"`, optional `history_file: ".pit-history.json"`, `test_file: "tests/test_target.aln"`, `html_out: "build/pit-report.html"`, `sarif_out`, `min_score_bps`, `baseline`, `max_drop_bps: 0`. Always use `--json-stdout` in CLI mode.
4. **Read actionable survivors**: Inspect `survived_mutants[]` — specifically `fn`, `line`, `kind`, `orig`, `repl`, `source_line`, and `repro_hint` (`--lines L --kinds K`). Check `by_kind` (all 9 families), `cache_hits`, and `unviable_rate_bps` / `all_unviable`.
5. **Kill each survivor** (prefer tests over ignores):
   - Add a focused unit test exercising the exact boundary, negated predicate, equality/constant, return value, or branch.
   - Only if the mutant is provably equivalent, add a narrowly scoped inline ignore with a reason (see below).
6. **Re-verify in seconds via `repro_hint` (and `--history-file`)**: Re-run `pit_run` passing only `lines` and `kinds` from `survived_mutants[].repro_hint` (filter-stable even when mutant IDs shift). Unchanged mutants hit `--history-file` with `0 ms` re-execution.
7. **Ratchet the baseline**: Once green, write the full-scope report via `--json .pit-baseline.json` and enforce `--baseline .pit-baseline.json --max-drop-bps 0`.

## Incremental Cache, HTML Report & In-Process Schemata (`v1.1.0`)

- **Content-hash incremental cache (`--history-file <path>`, `--test-file <path>`)**: Hashes each mutant's site + replacement + `build_cmd` + `test_cmd` (+ test file contents when `--test-file` is passed) with dual 32-bit FNV-1a (`16`-hex-char key). Warm runs skip unchanged mutants (`cache_hits` reported) and automatically invalidate on any source or test edit.
- **Annotated HTML report (`--html <out.html>`)**: Zero-CDN dark-mode HTML with strict XSS escaping, KPI cards (incl. Cache Hits & Baseline Delta), 9-family `by_kind` table, and line-by-line killed/survived/untouched source highlighting with inline survivor badges and `repro_hint`.
- **In-process Schemata (`--schemata --in-process`)**: When `--test-cmd` contains `{IDS}`, `alien-pit` compiles once per wave and launches **one** process with comma-separated wave IDs (`1,2,3,...`), parsing `__PIT_RES__:<id>:<rc>:<ms>` lines from stdout (validating baseline `0` first).

## Token-Budget Discipline

- **Project fields on scans**: Pass `fields: ["id", "line", "kind", "fn", "orig", "repl"]` and `limit: 25` to `pit_scan` / `pit_scan_diff` instead of pulling full byte-offset arrays.
- **Tiered family escalation**: Start with `kinds: "fast"` (`boundary,cond_neg`), expand to `standard` (6 core families), then `strong`/`all` (all 9 families including `eq_neg`, `const_num`, `return_val`).
- **Scope to PR diffs & reuse history cache**: Combine `diff_base: "origin/main"` with `history_file` so unchanged code consumes zero compile/test budget.
- **Re-verify with `repro_hint`**: Never re-run a 100-mutant suite to verify 1 new test; target `--lines L --kinds K` first, then run the full gate once at the end.
- **Use `--json-stdout`**: Suppresses progress chatter and emits pure RFC 8259 JSON v2 conforming to `docs/schema/report-v2.schema.json`.

## Inline Suppression Discipline (`; pit:ignore`)

Always prefer adding a test. Suppress **only** provably equivalent mutants using the narrowest family tag and an explicit justification:

- `; pit:ignore[boundary] equivalent: caller clamps x >= 0` — suppresses only `boundary` on the same line.
- `; pit:ignore-next-line[const_num] equivalent: sentinel init overwritten before read` — suppresses only `const_num` on the next code line.
- `; pit:ignore[eq_neg,return_val] equivalent: dead defensive guard` — multi-family scoped ignore across any of the 9 family names.
- Avoid unscoped `; pit:ignore` / `; @pit-ignore` unless every family on that line is demonstrably equivalent.

## Exit Code Contract (`0` / `1` / `2`)

| Exit Code | Meaning | Action |
|---:|---|---|
| **`0`** | Pass (`meets_threshold && baseline_ok && !all_unviable`) | Safe to proceed / ratchet baseline. |
| **`1`** | Fail-closed error (bad args, missing path, invalid `--baseline`, `--test-file`, or `--diff-base`, baseline build/test failed) | Fix command, target, or baseline test before mutating. |
| **`2`** | Quality gate failed (`score_bps < threshold_bps`, baseline drop `> max_drop_bps`, or `all_unviable: true`) | Parse JSON v2 `survived_mutants[]` (or fix `--build-cmd` if `all_unviable: true`). |

## Execution Mode Quick Pick

- **`parallel-stage`** (`--jobs N --stage-dir .`): Default for pure `--caps none` modules; zero source edits, never modifies live `--target`.
- **`schemata`** (`--schemata --id-expr "(pit-active-id)" --jobs N`): `1–3` compiles total when the test harness reads `ALIEN_PIT_ID` / `{ID}`; add `--in-process` with `{IDS}` for 1 process launch per wave. Auto-verifies `ID=0` per wave and falls back cleanly on error.
- **`patch`** (`--jobs 1`): Best for `1–3` mutant `repro_hint` spot checks; auto-restores `--target` byte-for-byte.
