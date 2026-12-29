# Changelog

All notable changes to `alien-pit` are documented in this file.

## v1.0.0 — Agent-First Public Release

- **Zero-Dependency MCP Server (`@aikitllc/alien-pit`, `mcp/server.mjs`)**: Standard stdio JSON-RPC 2.0 server (`alien-pit-mcp`) powered by pre-allocated zero-import WASM scratch buffers (`0 KiB` growth across calls) and safe `execFileSync` native CLI dispatch (no shell interpolation). Exposes `7` tools (`pit_scan`, `pit_scan_diff`, `pit_apply_mutant`, `pit_emit_schemata`, `pit_score`, `pit_scan_dir`, `pit_run`), `4` resources (`alien-pit://llms.txt`, `alien-pit://agents.md`, `alien-pit://skill.md`, `alien-pit://schema/report-v2.json`), and `2` prompts (`kill-survivors`, `pr-diff-gate`).
- **Agent Skill & Machine-Readable Specs**: Added `skills/alien-pit/SKILL.md`, Draft 2020-12 JSON Schema (`docs/schema/report-v2.schema.json`), copy-paste ADE configs (`docs/mcp-configs.json`), `CLAUDE.md`, `llms-full.txt`, updated `llms.txt`, and Agent-First `README.md`.
- **Zero-CDN Offline GitHub Pages + Live WASM Lab (`site/`)**: Added `site/index.html`, `site/robots.txt`, `site/.well-known/agent.json`, `site/alien-pit.wasm`, `site/llms.txt`, `site/llms-full.txt`, `site/AGENTS.md`, and `site/benchmarks/redteam_hardening_vitals.json` with interactive Scan & Patch, Unified Diff Filter, 1-Compile Schemata, and Benchmarks tabs.
- **WASM ABI Parity (`7` exports)**: Added `pit_wasm_score_bps` alongside all 6 core WASM exports (`72,768 B` raw / `30,854 B` gz9, `0` host imports, `0` traps, `0 KiB` 500x reuse delta).
- **4-Repository Production Rollout Verified**: Deployed and baseline-ratcheted across `tuannx/dllm-alien` (`65.21%`), `tuannx/liteca-alien` (`80.55%`), `AIKitLLC/alien-candle` (`47.82%`), and `AIKitLLC/alien-dllm` (`46.15%`) — `0` UNVIABLE mutants, `0` regressions, all ratchets `PASS`.

## v0.3.0 — Red-Team Hardening, 100% Real-Corpus Schemata & Agentic DX

- **100% Real-Corpus Schemata Wave-1 Compile**: Raised `alien --check-only` pass rate from `15/64` (`23.44%`) to `63/63` (`100.0%`) across `alien-pit` (`4/4`), `dllm-alien` (`23/23`), and `alien-candle` (`36/36`) by eliminating `f64<=`/polymorphic `nil`/type-narrowing/`->`/`->>` incompatibilities.
- **$O(N \log N)$ Complexity & Stack Safety**: Precomputed paren-match table (`443x` faster nested-`if` `D=8,000`, `>1,250x` faster `D=40,000`), $O(L \log L)$ unified diff parser (`80x` faster, in-hunk `+++`/`---` & `/` boundary fixes), $O((L+M)\log L)$ line filter (`148x` faster), and `0` WASM traps up to `D=20,000`.
- **Security & Pipe Isolation**: Sentinel pipe framing (zero noisy-stdout outcome flips), strict validation of `--env-var`/`--diff-base` (blocks injection and `-`-prefixed git args), exact parallel-stage `TIMEOUT` classification, `SIGTERM` auto-restore, and fail-closed `100%`-unviable guard (`all_unviable: true`, exit `2`).
- **Agentic DX**: Added recursive directory hotspot scanning (`scan <dir> --json --top N`), `--diff-base`, `--kinds fast`, `--json-stdout`, `--quiet`, `--baseline`/`--max-drop-bps` ratchet, default `--stage-exclude` (`2.88x` speedup vs sequential), `repro_hint` + `source_line` in JSON v2 & SARIF 2.1.0, `AGENTS.md`, `llms.txt`, and `31/31` `./tools/repro.sh` gate.

## v0.2.0 — Multi-Wave Schemata, Parallel Staging & SARIF 2.1.0

- Added Full-Call Multi-Wave Mutant Schemata (`--schemata`, `1-3` compiles total, `5.93x` speedup on `math_mod.aln`) with fail-closed `ID=0` sanity check and single-mutant fallback.
- Added parallel isolated CoW staging (`--jobs N --stage-dir .`), unified diff filtering (`--diff`, `pit_scan_diff_json`), inline `; pit:ignore` / `; pit:ignore[kind]` / `; pit:ignore-next-line` directives, C-ABI v2 (`7` symbols), and SARIF 2.1.0 (`--sarif`).

## v0.1.0 — Initial Pure-Alien Leaf Release

- Released standalone `--caps none --strict-types` pure-Alien leaf library (`lib/pit_core.aln`, `0` imports) with 6 mutator families (`boundary`, `cond_neg`, `arith`, `bitwise`, `bool_const`, `branch`), CLI runner (`src/pit_cli.aln`), C99 C-ABI (`libpit`), and zero-import `wasm32-web` module (`alien-pit.wasm`).
