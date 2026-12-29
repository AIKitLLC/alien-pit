#!/usr/bin/env node
/**
 * 24-Axis Multi-Level Weighted Mutation Testing & Test Framework Benchmark Matrix
 * Compares alien-pit v2.0.0 against 10 real mutation testing & coverage frameworks.
 *
 * Zero npm dependencies. Deterministic output. Fail-closed --check mode.
 *
 * Usage:
 *   node tools/compare_mutation_frameworks.mjs          # generate JSON, mirror, and Markdown report
 *   node tools/compare_mutation_frameworks.mjs --check  # verify weights, bounds, provenance, leaks, and drift
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");

const OUT_JSON = path.join(REPO_ROOT, "benchmarks", "mutation_matrix_24axes.json");
const OUT_SITE_JSON = path.join(REPO_ROOT, "site", "benchmarks", "mutation_matrix_24axes.json");
const OUT_MD = path.join(REPO_ROOT, "docs", "COMPETITOR_24AXIS_REPORT.md");

const REDTEAM_VITALS_PATH = path.join(REPO_ROOT, "benchmarks", "redteam_hardening_vitals.json");
const SELF_MUTATION_V1_PATH = path.join(REPO_ROOT, "benchmarks", "self_mutation_pit_core.json");
const SELF_MUTATION_V2_PATH = path.join(REPO_ROOT, "benchmarks", "self_mutation_pit_core_v2.json");
const DLLM_HOTSPOT_PATH = path.join(REPO_ROOT, "benchmarks", "dllm_hotspot_scan.json");

// ---------------------------------------------------------------------------
// 1. Pillars & 24 Axes (5 High-Level Pillars, 24 Criteria x 0..100 points)
// ---------------------------------------------------------------------------

const PILLARS = [
  {
    id: "P1",
    name: "Mutation Depth & Language Correctness",
    short_name: "Mutation Depth",
    description:
      "Breadth of core and advanced mutators, real-corpus compile viability, semantic/type/macro awareness, equivalent-mutant suppression, and timeout/restore safety.",
  },
  {
    id: "P2",
    name: "Execution Speed & Incrementalism",
    short_name: "Speed & Incremental",
    description:
      "Mutant Schemata / bytecode instrumentation speedup, parallel workspace isolation, git-diff PR scoping, incremental history caching, per-test coverage selection, and adversarial O(N log N) scaling.",
  },
  {
    id: "P3",
    name: "Agentic Development Environment (ADE) Readiness",
    short_name: "Agentic DX / ADE",
    description:
      "First-party MCP servers, strict machine-readable JSON Schema contracts, agent discovery bundles, deterministic CI ratchet exit codes, and single-survivor closed-loop re-verification.",
  },
  {
    id: "P4",
    name: "Portability, Purity & Security",
    short_name: "Portability & Security",
    description:
      "Zero-dependency footprint and cold-start speed, offline zero-import WASM browser/edge execution, embeddable C-ABI libraries, and sandbox/sanitizer hardening.",
  },
  {
    id: "P5",
    name: "Reporting, CI/CD & Ecosystem Maturity",
    short_name: "Reporting & Maturity",
    description:
      "CI/CD & SARIF 2.1.0 code scanning integration, human visual HTML/Markdown reporting, and real-world multi-language ecosystem maturity & battle-tested adoption.",
  },
];

const AXES = [
  // Pillar 1 — 24% balanced
  {
    id: "A01",
    pillar_id: "P1",
    name: "Core Mutator Breadth",
    short_name: "Core Mutators",
    description: "Coverage of core operator families: boundary, conditional negation, arithmetic, bitwise, boolean constants, and branch forcing.",
  },
  {
    id: "A02",
    pillar_id: "P1",
    name: "Advanced Mutators",
    short_name: "Advanced Mutators",
    description: "Higher-order mutators: equality negation, numeric/literal constants, return-value replacement, void-call removal, OO/LINQ/match/async transforms.",
  },
  {
    id: "A03",
    pillar_id: "P1",
    name: "Real-Corpus Compile Viability",
    short_name: "Compile Viability",
    description: "1 - unviable_rate on real multi-repo codebases (avoiding broken syntax/type-error mutants that waste CI cycles or hide weak tests).",
  },
  {
    id: "A04",
    pillar_id: "P1",
    name: "Type/Contract/Macro Semantics Awareness",
    short_name: "Semantic Awareness",
    description: "Respects type narrowing, macros/metaprogramming, formal contracts (requires/ensures/invariant), linear resources, and generics.",
  },
  {
    id: "A05",
    pillar_id: "P1",
    name: "Equivalent-Mutant Suppression & Scoped Ignores",
    short_name: "Suppression & Ignores",
    description: "Inline scoped ignore directives (e.g., `; pit:ignore[kind]`, annotations/pragmas) and equivalent-mutant filtering with explicit accounting.",
  },
  {
    id: "A06",
    pillar_id: "P1",
    name: "Infinite-Loop Timeout, Process-Group Kill & Auto-Restore Safety",
    short_name: "Timeout & Restore",
    description: "Reliable infinite-loop termination (process-group kill / worker recycle) and zero working-tree corruption on crash or Ctrl-C.",
  },
  // Pillar 2 — 22% balanced
  {
    id: "A07",
    pillar_id: "P2",
    name: "1-Compile Mutant Schemata / Bytecode Instrumentation Speedup",
    short_name: "Schemata / Bytecode",
    description: "Eliminates per-mutant recompilation via Mutant Schemata, bytecode hot-swap, or compiler IR instrumentation.",
  },
  {
    id: "A08",
    pillar_id: "P2",
    name: "Parallel Execution & Workspace Isolation",
    short_name: "Parallel & Isolation",
    description: "Multi-worker parallelism, excluded/CoW staging or sandboxed workers, and horizontal CI sharding / distributed queues.",
  },
  {
    id: "A09",
    pillar_id: "P2",
    name: "Git-Diff / PR Incremental Mutation",
    short_name: "Git-Diff / PR Scope",
    description: "First-class unified-diff / git-ref targeting (`--diff-base`, `--since`, `--in-diff`) to mutate only PR-touched lines.",
  },
  {
    id: "A10",
    pillar_id: "P2",
    name: "Incremental History Cache",
    short_name: "History Cache",
    description: "Content-hash outcome caching across CI runs to skip unchanged mutants when neither target logic nor test suite changed.",
  },
  {
    id: "A11",
    pillar_id: "P2",
    name: "Per-Test Coverage Selection & In-Process Execution",
    short_name: "Per-Test Coverage",
    description: "Automatic per-test line-coverage matrix to run only covering tests plus low-overhead in-process mutant execution.",
  },
  {
    id: "A12",
    pillar_id: "P2",
    name: "Algorithmic Complexity & Adversarial Scale",
    short_name: "O(N log N) Scale",
    description: "Linear / O(N log N) parsing, filtering, and reporting resilient to deeply nested or adversarial inputs (no quadratic DoS or stack overflow).",
  },
  // Pillar 3 — 22% balanced
  {
    id: "A13",
    pillar_id: "P3",
    name: "Native MCP Server",
    short_name: "Native MCP Server",
    description: "First-party Model Context Protocol server exposing tools, resources, prompts, token-saving field projection, and zero-overhead native/WASM execution.",
  },
  {
    id: "A14",
    pillar_id: "P3",
    name: "Machine-Readable Contract",
    short_name: "JSON Schema Contract",
    description: "Versioned JSON Schema (Draft 2020-12) report contract with `source_line`, `repro_hint`, `by_kind`, unviable accounting, and deterministic ordering.",
  },
  {
    id: "A15",
    pillar_id: "P3",
    name: "Agent Discovery & Playbooks",
    short_name: "Agent Discovery",
    description: "First-party `llms.txt`, `llms-full.txt`, `AGENTS.md`, `CLAUDE.md`, `SKILL.md`, `.well-known/agent.json`, and copy-paste ADE configs.",
  },
  {
    id: "A16",
    pillar_id: "P3",
    name: "Deterministic Exit Codes & Baseline Ratchet Gating",
    short_name: "Ratchet & Exit Codes",
    description: "Strict `0/1/2` exit taxonomy, threshold gates, `--baseline` + `--max-drop-bps` regression ratchet, and fail-closed `all_unviable` protection.",
  },
  {
    id: "A17",
    pillar_id: "P3",
    name: "Single-Survivor Closed-Loop Re-Verification UX & Latency",
    short_name: "Survivor Re-Verify",
    description: "Fast, copy-pasteable single-survivor reproduction (`repro_hint`, line/kind/ID targeting) for tight human/agent test-strengthening loops.",
  },
  // Pillar 4 — 16% balanced
  {
    id: "A18",
    pillar_id: "P4",
    name: "Zero-Dependency Footprint & Cold-Start Latency",
    short_name: "Zero-Dep & Cold-Start",
    description: "Minimal runtime/toolchain dependencies, compact native/WASM binary footprint, and sub-10 ms cold-start CLI responsiveness.",
  },
  {
    id: "A19",
    pillar_id: "P4",
    name: "Offline Browser / Edge Execution",
    short_name: "Offline WASM / Edge",
    description: "Zero-import WebAssembly (< 128 KiB) executing offline in browser playgrounds and edge runtimes with zero host imports or traps.",
  },
  {
    id: "A20",
    pillar_id: "P4",
    name: "Embeddable Multi-Language Library / C-ABI",
    short_name: "Embeddable C-ABI",
    description: "Stable C99 C-ABI static/shared library verified under strict C99 and ASan/UBSan for embedding in C, Rust, Go, Swift, or Python hosts.",
  },
  {
    id: "A21",
    pillar_id: "P4",
    name: "Security & Sandbox Hardening",
    short_name: "Security & Hardening",
    description: "Capability isolation (`--caps none`), zero-import WASM, sanitizer cleanliness, XSS escaping, shell/git flag injection guards, symlink/pipe safety.",
  },
  // Pillar 5 — 16% balanced
  {
    id: "A22",
    pillar_id: "P5",
    name: "CI/CD & Code Scanning Standards",
    short_name: "CI/CD & SARIF 2.1.0",
    description: "First-class SARIF 2.1.0 with rules & code snippets, GitHub Actions / GitLab / Code Scanning upload, and CI dashboards.",
  },
  {
    id: "A23",
    pillar_id: "P5",
    name: "Human Visual Reports",
    short_name: "Visual HTML Reports",
    description: "Annotated line-by-line HTML source reports (killed/survived/untouched), interactive dashboards, Markdown summaries, and hotspot rankings.",
  },
  {
    id: "A24",
    pillar_id: "P5",
    name: "Ecosystem Maturity, Multi-Language Adoption & Battle-Tested Community",
    short_name: "Ecosystem Maturity",
    description: "Years in production, enterprise adoption, community plugins, StackOverflow/book ecosystem, and mainstream language reach.",
  },
];

// ---------------------------------------------------------------------------
// 2. Multi-Level Weighted Profiles (Each sums to EXACTLY 10000 bps = 100.00%)
// ---------------------------------------------------------------------------

const PROFILE_DEFS = [
  {
    id: "balanced_24axes",
    name: "Balanced 24-Axis Benchmark",
    description:
      "Reference multi-pillar weights balancing Mutation Depth (24%), Speed & Incrementalism (22%), Agentic DX / ADE (22%), Portability & Security (16%), and Reporting & Maturity (16%).",
    pillar_weights_pct: { P1: 24, P2: 22, P3: 22, P4: 16, P5: 16 },
    axis_weights_pct: {
      A01: 4, A02: 4, A03: 4, A04: 4, A05: 4, A06: 4,
      A07: 5, A08: 4, A09: 4, A10: 3, A11: 4, A12: 2,
      A13: 6, A14: 5, A15: 4, A16: 4, A17: 3,
      A18: 4, A19: 4, A20: 4, A21: 4,
      A22: 4, A23: 4, A24: 8,
    },
  },
  {
    id: "agentic_ade",
    name: "Agentic Development Environment (ADE)",
    description:
      "Prioritizes autonomous coding-agent workflows: Native MCP, JSON Schema contracts, agent discovery, ratchet gating (P3 36%), Portability & Security (P4 22%), and PR Incrementalism (P2 20%).",
    pillar_weights_pct: { P1: 16, P2: 20, P3: 36, P4: 22, P5: 6 },
    axis_weights_pct: {
      A01: 2, A02: 2, A03: 4, A04: 3, A05: 2, A06: 3,
      A07: 4, A08: 3, A09: 5, A10: 3, A11: 3, A12: 2,
      A13: 10, A14: 8, A15: 6, A16: 6, A17: 6,
      A18: 6, A19: 5, A20: 5, A21: 6,
      A22: 2, A23: 2, A24: 2,
    },
  },
  {
    id: "enterprise_mainstream_ci",
    name: "Enterprise Mainstream CI/CD",
    description:
      "Reflects established JVM/JS/.NET enterprise engineering priorities: Battle-Tested Ecosystem Maturity (A24 22%), Visual Dashboards & CI (P5 34%), Per-Test Coverage & Schemata Speed (P2 28%), and Deep Mutators (P1 26%).",
    pillar_weights_pct: { P1: 26, P2: 28, P3: 6, P4: 6, P5: 34 },
    axis_weights_pct: {
      A01: 5, A02: 7, A03: 3, A04: 4, A05: 4, A06: 3,
      A07: 6, A08: 5, A09: 4, A10: 4, A11: 8, A12: 1,
      A13: 1, A14: 2, A15: 1, A16: 1, A17: 1,
      A18: 2, A19: 1, A20: 1, A21: 2,
      A22: 5, A23: 7, A24: 22,
    },
  },
  {
    id: "edge_security_embedded",
    name: "Edge, Embedded & Security-First",
    description:
      "Prioritizes Zero-Dep Footprint, Offline Zero-Import WASM, C99 C-ABI Embedding, Security Hardening (P4 44%), Compile Viability & Safety (P1 22%), and Adversarial Scale (P2 16%).",
    pillar_weights_pct: { P1: 22, P2: 16, P3: 12, P4: 44, P5: 6 },
    axis_weights_pct: {
      A01: 3, A02: 2, A03: 7, A04: 4, A05: 2, A06: 4,
      A07: 4, A08: 3, A09: 2, A10: 2, A11: 1, A12: 4,
      A13: 3, A14: 3, A15: 2, A16: 2, A17: 2,
      A18: 11, A19: 11, A20: 11, A21: 11,
      A22: 2, A23: 2, A24: 2,
    },
  },
];

// ---------------------------------------------------------------------------
// 3. 11 Tools & 264 Evidence-Tagged Cells (M = Measured, S = Spec/Source, R = Public Docs)
// ---------------------------------------------------------------------------

const c = (score, evidence, note) => ({ score, evidence, note });

const TOOLS = [
  {
    id: "alien_pit",
    name: "alien-pit v2.0.0",
    version_label: "v2.0.0",
    language: "Alien",
    category: "mutation_testing",
    architecture: "Pure native binary + dual 12-tool MCP + zero-import WASM v3 + C-ABI v3 + Rust crate",
    tagline: "Pure-Alien mutation engine: 15 families, sound equivalent pruning, per-test coverage, Balanced O(log K) BST Schemata, Merkle history, interactive HTML dashboard, dual 12-tool MCP, WASM v3 (<128 KiB), C-ABI v3 & Rust binding.",
    scores: {
      A01: c(94, "M", "15 families incl. boundary, cond_neg, arith, bitwise, bool_const, branch, incr_decr (11,889 sites), negate_arith (61); 71/71 = 100% Schemata wave-1 compile (71,366 sites in R1, 73,971 in R3). Matches PITest (94), 1 pt below StrykerJS (95) compound/update breadth."),
      A02: c(93, "M", "9 higher-order/literal families: eq_neg (4,012), const_num (10,360), return_val (1,864), incr_decr (11,889), negate_arith (61), arg_swap (6,485), str_const (5,658), float_const (3,455), cond_drop (2,130). Honest vs PITest (92) / StrykerJS (94): no void-method, OO, regex, or async mutators."),
      A03: c(99, "M", "Measured 71/71 (100.0%) Schemata wave-1 compile across alien-pit (4/4), dllm-alien (23/23), alien-candle (44/44) — 497/497 matrix compiles (0 FAIL), plus 0/1,855 unviable in self_mutation_pit_core_v2.json and 0 unviable across 4 live repos."),
      A04: c(94, "S", "Respects Lean requires/ensures/invariant/decreases contracts, let/let*/letrec/bind linear ! bitmask (skips cond_drop/return_val), t-shadowing (fixed ac_gguf.aln), if-narrowing, ->/->>, docstring & tuple-index skips, self-probe skip, and collision-free _pit_cov binding. Still no compiler-plugin HM type oracle."),
      A05: c(94, "M", "Exact algebraic equivalent-mutant pruner (identity-add-sub-zero, identity-mul-div-one, noop-shift-zero, idempotent-bitwise/bool, identity-negate-zero, MIN_INT & -0.0 sound) pruned 694 real equivalents across 2,195 stdlib+liteca-alien files (0 FPs) + ; pit:ignore-file/start/end/fn/next-line/[kind] w/ reasons."),
      A06: c(96, "M", "Process-group kill(-pid, SIGKILL), --adaptive-timeout (integer 0..100), SIGTERM/SIGINT cleanup, 22/22 timeouts classified cleanly in self_mutation_pit_core_v2.json, --stage-dir canonical containment, --history-file symlink/TOCTOU guard, and byte-for-byte auto-restore."),
      A07: c(95, "M", "Balanced O(log K) BST Mutant Schemata (2,548 BST nodes, 71/71 = 100% pass), --in-process {IDS} (2.68x vs seq), kill-first 15-tier ordering, and 5.93x on math_mod.aln. Honestly below bytecode hot-swap PITest (97), matching StrykerJS (95)."),
      A08: c(93, "M", "--jobs auto (hardware-detected 1..64), deterministic round-robin --shard K/N CI sharding, CoW staging with smart excludes (2.88x vs seq), and R9 canonical abs_path + worker containment closing ../ & symlink escapes. Lacks distributed cluster broker (Cosmic Ray)."),
      A09: c(98, "M", "--diff-expand-callers 0..2 (AST-aware callee expansion, cycle-safe), run-diff PR planner, git -C, suffix boundary, in-hunk +++/--- handling, and diff16k parsed in 0.87 ms (11.8x faster than R0)."),
      A10: c(94, "M", "Transitive BFS Merkle import graph (up to 32 modules, cycle guard, missing-import invalidation, custom --lib-dir) + pit-per-fn-hashes wired into site cache key + --history-prune safe over full un-filtered sites + --history-stats + symlink/corrupt guard + 133x warm speedup."),
      A11: c(91, "M", "pit-instrument-coverage (71/71 compile, 3,889 fns instrumented incl. pit_core.aln), NO_COVERAGE skipped in 0 ms, {TESTS}/ALIEN_PIT_TESTS (allowlist-validated), test_strength_bps, and --in-process {IDS}. Honestly behind PITest (96) & StrykerJS (94) zero-instrumentation native JVM/V8 coverage."),
      A12: c(99, "M", "Measured -O2 scale: pure parens D=50,000 12.67 ms, 10K-line synthetic (20K sites) 21.89 ms, diff16k 0.87 ms, filter 10k x 16k 2.34 ms, 2,000-mutant HTML 31 ms, and 9 MiB MCP NDJSON reject 13.6 ms min / 27.9 ms med (down from 1,096.5 ms)."),
      A13: c(99, "S", "Dual first-party MCP v2 servers with exact 12-tool parity (native pure-Alien 4.86 ms median + zero-import WASM v3 0 KiB delta), NDJSON + Content-Length: framing, 3 prompts, 3/5 resources, fields projection, 8 MiB DoS cap, and R9 strict JSON/RFC 3629 UTF-8/surrogate hardening."),
      A14: c(99, "S", "Draft 2020-12 report-v3.schema.json (strict additionalProperties: false, v2 backward-compatible) with 15 families, repro_cmd (--target), suggested_assert, per_function, test_strength_bps, mutation_score_effective_bps, shard, history_stats, coverage, and FIPS 180-4 SHA-256 attestation."),
      A15: c(99, "S", "Full ADE discovery bundle: llms.txt (<100 lines), llms-full.txt, AGENTS.md, CLAUDE.md, skills/alien-pit/SKILL.md, .well-known/agent.json, .well-known/mcp.json, Official MCP Registry server.json (2025-12-11), and 5-client docs/mcp-configs.json."),
      A16: c(98, "M", "Deterministic 0/1/2 exit taxonomy, --min-family-score, --min-test-strength, --max-survivors, --fail-on-no-coverage, --max-unviable-rate-bps, --baseline/--max-drop-bps ratchet, diff-report (0/2/1), and fail-closed all_unviable guard — verified across R5/R9 CLI tests."),
      A17: c(97, "M", "triage subcommand ranks P0 (NO_COVERAGE) / P1 / P2 with repro_cmd (--target, fixed in R9 #11), suggested_assert (all 15 families), diff-report survivor churn, --fail-fast, --kill-first 15-tier ordering, and filter-stable repro_hint."),
      A18: c(98, "M", "0 runtime deps, 0 Python, 0 npm deps, 0 WASM host imports, 4.86 ms median native MCP cold-start, ~1.0 MB native CLI, pure --caps none core leaf."),
      A19: c(99, "M", "Zero-import WASM v3 (12 exports, 116,709 B raw / 46,500 B gz9 final < 128 KiB cap; R7 pre-R9 114,105 B), 0 traps up to D=50,000, 0 KiB 500x reuse delta, 196/196 checks (R7), and 5-tab zero-CDN Lab (0 innerHTML sinks)."),
      A20: c(98, "M", "C99 C-ABI v3 (13 symbols, 159/159 strict C99 & 159/159 ASan/UBSan clean), safe zero-dep Rust crate (#![deny(unsafe_code)], 10/10 cargo test), plus C99 and Node WASM embedder examples."),
      A21: c(98, "M", "17/17 independent Red-Team audit findings (R9 #423) closed across R9 (#426/#427/#431/#438): pipe isolation, {TESTS}/probe_fn/env_var/diff_base injection blocked, --stage-dir ../ & symlink containment, history symlink/corrupt guard, 61-bit overflow guard, RFC 3629 UTF-8/surrogate/framing DoS, zero innerHTML/XSS/CDN, control-byte stripping."),
      A22: c(96, "S", "Reusable composite action.yml (18 inputs, SHA-256 checksum verification, fail-closed exit propagation), SARIF 2.1.0 (15 rules + snippets), JUnit XML, LCOV, SVG badge, PR comment Markdown, and Ubuntu CI workflow."),
      A23: c(95, "M", "Stryker-caliber zero-CDN interactive HTML dashboard (src/pit_html.aln: SVG donut, clickable 15-family bar, sortable fn table, inline side-by-side diff drawer, dark/light, j/k///Esc, XSS/control/U+2028-safe, 0 innerHTML, 2,000 mutants in 31 ms), Markdown & hotspot scan. 1 pt below StrykerJS (96) hosted SPA."),
      A24: c(56, "S", "100% honest young-ecosystem score (up from 38 in v1.1.0): reflects real artifacts (action.yml, server.json, safe Rust crate 10/10, C99/Node examples, 4 live private Alien repo rollouts, 71.32% self-mutation on 1,855 mutants). Brand-new v2.0.0 does NOT match 10+ years of PITest (96) / StrykerJS (92) / JUnit (98) / Vitest (95) adoption."),
    },
  },
  {
    id: "pitest",
    name: "PITest 1.17+",
    version_label: "1.17+",
    language: "Java / JVM",
    category: "mutation_testing",
    architecture: "JVM bytecode ASM mutation + minion runner",
    tagline: "Industry gold-standard JVM bytecode mutation testing with per-test coverage prioritization.",
    scores: {
      A01: c(94, "R", "DEFAULTS + STRONGER cover conditionals boundary, negate conditionals, math, increments, invert negatives, booleans, and switches."),
      A02: c(92, "R", "Void method call removal, empty/primitive/null/true/false returns, constructor calls, inline constants, experimental switch/member mutators."),
      A03: c(97, "R", "Mutates compiled JVM bytecode directly via ASM, eliminating source-level compile failures (rare verifier edge cases only)."),
      A04: c(84, "R", "Understands JVM bytecode types and common Java/Kotlin bytecode idioms; lacks source-level macro/formal-contract awareness without plugins."),
      A05: c(88, "R", "Rich bytecode equivalent-mutant filters (logging, assertions, synthetic/enum/generated code) plus Arcmutate/annotation exclusions."),
      A06: c(92, "R", "Configurable timeout constant + factor; in-memory bytecode instrumentation never touches source files on disk."),
      A07: c(97, "R", "Zero recompilation: hot-swaps mutated bytecode directly inside JVM minion processes."),
      A08: c(90, "R", "Multi-threaded JVM minions plus Maven/Gradle module parallelism; no native distributed cluster broker."),
      A09: c(78, "R", "Git-diff incremental analysis supported via `pitest-git-plugin` / Arcmutate rather than zero-config core CLI."),
      A10: c(92, "R", "Battle-tested `withHistory` bytecode and test-hash cache across CI runs."),
      A11: c(96, "R", "Industry-leading automatic per-test line-coverage matrix + test-speed prioritization + in-process JVM minion execution."),
      A12: c(84, "R", "ASM linear bytecode transforms scale across massive enterprise JVM monorepos; no published adversarial depth fuzz proofs."),
      A13: c(0, "R", "No official first-party MCP server."),
      A14: c(72, "R", "Machine-readable XML/CSV mutation reports; lacks JSON Schema 2020-12 contract and per-survivor `repro_hint`."),
      A15: c(10, "R", "Extensive human documentation; no repo-shipped `llms.txt`, `AGENTS.md`, `SKILL.md`, or `agent.json`."),
      A16: c(84, "R", "`mutationThreshold` and `coverageThreshold` fail builds deterministically; lacks built-in `--baseline` + `--max-drop-bps` CLI ratchet."),
      A17: c(64, "R", "Supports `targetClasses`/`targetTests` scoping, but no single-mutant ID CLI `repro_hint` replay."),
      A18: c(32, "R", "Requires JDK + Maven/Gradle build system and JVM cold-start overhead."),
      A19: c(0, "R", "JVM-only; does not run offline in browser or edge WebAssembly."),
      A20: c(48, "R", "Extensible JVM SPI and Maven/Gradle plugin APIs; no C99 C-ABI for non-JVM languages."),
      A21: c(74, "R", "JVM memory safety and in-memory mutation; relies on Maven/Gradle plugin classpath."),
      A22: c(90, "R", "First-class Maven/Gradle CI plugins, GitHub Actions, SonarQube integrations; SARIF via third-party converters."),
      A23: c(86, "R", "Classic multi-package line-by-line HTML reports combining line coverage and mutant kill status."),
      A24: c(96, "R", "Battle-tested industry gold standard for JVM mutation testing since 2010+ with massive enterprise adoption."),
    },
  },
  {
    id: "stryker_js",
    name: "StrykerJS 8+",
    version_label: "8+",
    language: "JavaScript / TypeScript",
    category: "mutation_testing",
    architecture: "AST Mutant Schemata + TS type checker + HTML dashboard",
    tagline: "Premier JS/TS mutation testing framework with Mutant Schemata, per-test coverage, and interactive HTML SPA.",
    scores: {
      A01: c(95, "R", "Comprehensive arithmetic, equality, conditional, logical, boolean, bitwise, unary, and update core mutators."),
      A02: c(94, "R", "Rich JS/TS mutators: string/array/object literals, block/arrow/method expressions, optional chaining, regex, and async constructs."),
      A03: c(92, "R", "Official `@stryker-mutator/typescript-checker` prunes static type errors ahead of test runs; occasional dynamic/bundler edge cases."),
      A04: c(88, "R", "Integrates directly with TypeScript compiler type-checking; lacks formal verification contract awareness."),
      A05: c(86, "R", "Scoped `// Stryker disable next-line ...` comments plus built-in static ignorers (console/logger/etc.)."),
      A06: c(90, "R", "Adaptive timeout factor + worker process recycling + sandboxed workspace copy leaves source tree untouched."),
      A07: c(95, "R", "Pioneered modern AST Mutant Schemata (`strykerNS` mutant switching) compiling/instrumenting once."),
      A08: c(92, "R", "Concurrent Node test-runner workers across isolated sandboxed copies."),
      A09: c(84, "R", "Supports `--incremental` diff-aware workflows and file/line `mutate` globs; git-diff selection via CI/tooling."),
      A10: c(90, "R", "`--incremental` reuses prior JSON mutation reports by diffing ASTs and test files across CI runs."),
      A11: c(94, "R", "Built-in `perTest` coverage analysis + static-mutant classification + in-process Jest/Vitest/Mocha runners."),
      A12: c(80, "R", "Babel/TS AST scales well on large JS monorepos; Node heap pressure can grow on very large bundles."),
      A13: c(0, "R", "No official first-party MCP server."),
      A14: c(86, "R", "Backed by formal `mutation-testing-report-schema` JSON Schema with rich source positions; no `repro_hint`."),
      A15: c(12, "R", "Strong human documentation; no native `llms.txt`, `AGENTS.md`, `SKILL.md`, or `agent.json`."),
      A16: c(84, "R", "`thresholds.break` fail-closed exit code + Stryker Dashboard tracking; lacks built-in `--max-drop-bps` CLI ratchet."),
      A17: c(72, "R", "Supports `--mutate file.ts:10-20` line-range reruns; no single-mutant ID `repro_hint`."),
      A18: c(46, "R", "Requires Node.js + npm plugin ecosystem + Babel/TS AST load overhead."),
      A19: c(10, "R", "HTML report viewer runs offline in browsers, but the mutation engine requires Node.js."),
      A20: c(52, "R", "Clean Node/TypeScript programmatic API; no C99 C-ABI."),
      A21: c(68, "R", "Sandboxed copy directory avoids source corruption; large npm transitive dependency surface."),
      A22: c(92, "R", "Stryker Dashboard, GitHub Actions, badges, JSON schema reports; SARIF via community adapters."),
      A23: c(96, "R", "Gold-standard interactive `mutation-testing-elements` HTML SPA with diff overlay, filters, and dashboard."),
      A24: c(92, "R", "Premier JS/TS mutation testing ecosystem with wide community adoption and plugin support."),
    },
  },
  {
    id: "stryker_net",
    name: "Stryker.NET 4+",
    version_label: "4+",
    language: "C# / .NET",
    category: "mutation_testing",
    architecture: "Roslyn Mutant Schemata + compiler rollback + vstest coverage",
    tagline: "Roslyn-powered .NET mutation testing with semantic rollback, git `--since`, and interactive HTML reports.",
    scores: {
      A01: c(92, "R", "Full arithmetic, equality, relational, logical, bitwise, boolean, and assignment mutators."),
      A02: c(90, "R", "Rich C# mutators including LINQ method swaps, string/regex, block/statement, null-coalescing, and return mutations."),
      A03: c(91, "R", "Roslyn compiler diagnostics automatically roll back non-compiling mutants inside the Schemata pass."),
      A04: c(92, "R", "Full Roslyn semantic model understands C# types, nullability, generics, and LINQ expression semantics."),
      A05: c(84, "R", "Scoped `// Stryker disable once ...` comments plus ignore-methods and ignore-mutations configuration."),
      A06: c(88, "R", "Adaptive timeout multiplier + vstest runner isolation + in-memory Roslyn assembly emission."),
      A07: c(93, "R", "Roslyn Mutant Schemata emits a single mutated assembly with automatic compile-error rollback."),
      A08: c(88, "R", "`--concurrency` parallel vstest worker sessions across multi-core CI runners."),
      A09: c(88, "R", "First-class built-in `--since:<git-ref>` git-diff incremental mutation."),
      A10: c(88, "R", "`--baseline` / `--since` reuses baseline reports from Stryker Dashboard, Azure, or S3 storage."),
      A11: c(90, "R", "`perTest` and `perTestInIsolation` coverage analysis via vstest runs only covering tests per mutant."),
      A12: c(78, "R", "Roslyn syntax/semantic trees handle enterprise solutions; high memory footprint on massive .NET repos."),
      A13: c(0, "R", "No official first-party MCP server."),
      A14: c(84, "R", "Uses `mutation-testing-report-schema` JSON plus Markdown and cleartext outputs; no `repro_hint`."),
      A15: c(10, "R", "Human documentation only; no `llms.txt`, `AGENTS.md`, `SKILL.md`, or `agent.json`."),
      A16: c(86, "R", "`--break-at` threshold gate and `--baseline` comparison against stored baseline reports."),
      A17: c(68, "R", "`--mutate` glob and line-range targeting for focused reruns; no single-ID `repro_hint`."),
      A18: c(44, "R", "Requires .NET SDK, Roslyn compiler pipeline, and NuGet restore."),
      A19: c(8, "R", "HTML report runs offline in browsers; mutation engine requires the .NET runtime."),
      A20: c(46, "R", ".NET library / MSBuild tool; no C99 C-ABI."),
      A21: c(74, "R", "Managed .NET runtime with in-memory Roslyn compilation leaving working files intact."),
      A22: c(88, "R", "GitHub Actions, Azure DevOps, Stryker Dashboard, and built-in Markdown PR summaries."),
      A23: c(92, "R", "Interactive `mutation-testing-elements` HTML SPA plus Markdown summary."),
      A24: c(86, "R", "Mature enterprise .NET mutation tester backed by the Stryker organization."),
    },
  },
  {
    id: "cargo_mutants",
    name: "cargo-mutants 25+",
    version_label: "25+",
    language: "Rust",
    category: "mutation_testing",
    architecture: "Rust syn AST + parallel isolated build copies + CI sharding",
    tagline: "Pragmatic Rust mutation testing with `--in-diff`, `--shard`, and isolated parallel Cargo workspaces.",
    scores: {
      A01: c(82, "R", "Binary ops, relational comparisons, boolean/logical, bitwise, and match guards."),
      A02: c(84, "R", "Type-guided function-body return replacement (`Default::default()`, `Ok`/`Err`/`Some`/`None`) and match-arm deletion."),
      A03: c(84, "R", "Marks non-compiling mutants cleanly as `unviable`; Rust borrow/trait rules still yield some unviables on generic code."),
      A04: c(80, "R", "`syn` AST + return-type synthesis + skips `#[test]` and macro-expanded internals."),
      A05: c(82, "R", "`#[mutants::skip]` attribute plus regex/path exclusion filters."),
      A06: c(92, "R", "Auto-calibrated timeout multiplier, process termination, and isolated copied scratch build trees."),
      A07: c(28, "R", "No Mutant Schemata; recompiles per mutant relying on Cargo incremental build cache."),
      A08: c(92, "R", "`-j` parallel isolated build directories plus first-class `--shard k/n` horizontal CI sharding."),
      A09: c(90, "R", "First-class `--in-diff <file>` unified-diff PR mutation scoping."),
      A10: c(48, "R", "Reuses Cargo `target/` build artifacts; no built-in mutant-outcome content-hash cache across CI runs."),
      A11: c(45, "R", "Executes `cargo test` or `cargo nextest` per mutant; lacks automatic per-test line-coverage matrix."),
      A12: c(82, "R", "Fast Rust `syn` AST discovery; compile time per mutant dominates at monorepo scale."),
      A13: c(0, "R", "No official first-party MCP server."),
      A14: c(78, "R", "Structured `outcomes.json`, `mutants.json`, `caught.txt`, `missed.txt`, `unviable.txt`; no JSON Schema 2020-12 or `repro_hint`."),
      A15: c(14, "R", "Clear CLI book and docs; no `llms.txt`, `AGENTS.md`, `SKILL.md`, or `agent.json`."),
      A16: c(82, "R", "Distinct exit codes (`0/2/3/4`) for caught/missed/timeout/error; no built-in `--baseline` `--max-drop-bps` ratchet."),
      A17: c(82, "R", "Ergonomic `--re`, `--file`, `--line`, and `--iterate` filters for rapid single-survivor re-runs."),
      A18: c(74, "R", "Single fast native Rust binary, though mutation execution requires Cargo/rustc toolchain."),
      A19: c(0, "R", "Native Rust CLI only; no browser/edge WASM runtime."),
      A20: c(25, "R", "CLI-centric Rust crate; no embeddable C-ABI."),
      A21: c(84, "R", "Memory-safe Rust implementation with isolated temp build workspaces."),
      A22: c(76, "R", "GitHub Actions workflows, `--shard`, and JSON outcomes; no native SARIF 2.1.0."),
      A23: c(54, "R", "Colored terminal diffs and text/JSON logs; no built-in line-annotated HTML viewer."),
      A24: c(82, "R", "De facto standard mutation tester across the Rust ecosystem with active maintenance."),
    },
  },
  {
    id: "mull",
    name: "Mull 0.22+",
    version_label: "0.22+",
    language: "C / C++",
    category: "mutation_testing",
    architecture: "LLVM IR compiler plugin + Mutant Schemata + DWARF mapping",
    tagline: "LLVM compiler-plugin mutation testing for C/C++ with IR-level Mutant Schemata and git-diff filtering.",
    scores: {
      A01: c(84, "R", "LLVM IR arithmetic, relational, boundary, logical, bitwise, and negation mutators."),
      A02: c(78, "R", "Scalar values, void-call removal, and return replacement at IR level; fewer high-level C++ AST mutators."),
      A03: c(94, "R", "Mutates valid LLVM IR post-frontend, avoiding C/C++ source compile errors."),
      A04: c(88, "R", "Typed LLVM IR after macro expansion with DWARF debug info mapping back to source lines."),
      A05: c(72, "R", "Junk-mutant detection and path/regex filters; limited inline source pragma ignores."),
      A06: c(84, "R", "Per-mutant timeout + forked child kill; binary instrumentation keeps source tree untouched."),
      A07: c(91, "R", "LLVM compiler plugin injects conditional Mutant Schemata directly into the compiled test binary."),
      A08: c(82, "R", "`--workers` parallel forked execution of instrumented binaries."),
      A09: c(80, "R", "Built-in `gitDiffRef` incremental git-diff mutation filtering."),
      A10: c(40, "R", "Relies on external CMake/Ninja build caches; no built-in mutant-outcome history cache."),
      A11: c(76, "R", "Coverage-guided junk detection and dynamic mutant activation inside instrumented test binaries."),
      A12: c(80, "R", "Compiled C++/LLVM passes scale well to large C/C++ repositories."),
      A13: c(0, "R", "No official first-party MCP server."),
      A14: c(76, "R", "Exports Elements JSON, SQLite, and unified patches; no `repro_hint`."),
      A15: c(8, "R", "Human manuals only; no `llms.txt`, `AGENTS.md`, `SKILL.md`, or `agent.json`."),
      A16: c(70, "R", "Basic exit/score threshold flags; lacks built-in baseline ratchet."),
      A17: c(66, "R", "Patch export and targeted binary rerun; no single-line CLI `repro_hint`."),
      A18: c(38, "R", "Tightly coupled to exact LLVM/Clang major version toolchains."),
      A19: c(0, "R", "Native LLVM compiler plugin only; no browser/edge WASM."),
      A20: c(54, "R", "C++ LLVM pass plugin architecture; no standalone zero-dep C-ABI."),
      A21: c(62, "R", "C++ native engine executing forked native C/C++ binaries."),
      A22: c(74, "R", "GitHub Actions, Elements JSON, SQLite; no native SARIF 2.1.0."),
      A23: c(72, "R", "Elements JSON interoperable with Stryker HTML viewer plus IDE/patch output."),
      A24: c(68, "R", "Leading modern C/C++ LLVM mutation tester with a focused systems-engineering community."),
    },
  },
  {
    id: "mutmut",
    name: "Mutmut 3+",
    version_label: "3+",
    language: "Python",
    category: "mutation_testing",
    architecture: "Python libcst trampolines + pytest per-test stats coverage",
    tagline: "Fast Python mutation testing with v3 function trampolines and pytest per-test coverage mapping.",
    scores: {
      A01: c(82, "R", "Arithmetic, comparison, boolean, logical, bitwise, and branch mutations."),
      A02: c(80, "R", "Numeric/string constants, dict/list/lambda/default-argument, and return mutations."),
      A03: c(82, "R", "libcst-based AST transforms keep Python syntax valid; occasional dynamic/trampoline edge cases."),
      A04: c(58, "R", "Syntactic Python CST transforms; minimal static type/mypy awareness."),
      A05: c(78, "R", "Inline `# pragma: no mutate` suppression comments."),
      A06: c(84, "R", "Timeout enforcement plus v3 `mutants/` staging directory avoids mutating the working tree."),
      A07: c(80, "R", "v3 function trampolines implement in-memory Mutant Schemata switching for Python."),
      A08: c(80, "R", "v3 parallel forked worker execution across CPU cores."),
      A09: c(52, "R", "Path/file selection; lacks first-class built-in unified-diff `--diff-base` parser."),
      A10: c(70, "R", "Persists mutant meta/result cache across incremental runs."),
      A11: c(84, "R", "v3 stats pass records per-test coverage to run only covering pytest tests in-process."),
      A12: c(66, "R", "Python CST + pytest startup scales to medium repos; slower on massive Python monorepos."),
      A13: c(0, "R", "No official first-party MCP server."),
      A14: c(58, "R", "Meta files, JUnit XML, and CLI show/browse; lacks formal JSON Schema v2 contract."),
      A15: c(10, "R", "Human README/docs only; no `llms.txt`, `AGENTS.md`, `SKILL.md`, or `agent.json`."),
      A16: c(66, "R", "CI exit codes; lacks built-in `--baseline` + `--max-drop-bps` ratchet."),
      A17: c(84, "R", "`mutmut show`, `mutmut apply`, and single-mutant `mutmut run <name>` give fast survivor loops."),
      A18: c(56, "R", "Requires CPython runtime, pytest, and libcst dependencies."),
      A19: c(0, "R", "CPython-only; no browser/edge WASM."),
      A20: c(30, "R", "Python package only; no embeddable C-ABI."),
      A21: c(58, "R", "Dynamic Python execution and POSIX fork assumptions."),
      A22: c(66, "R", "JUnit XML and standard CI recipes; no native SARIF 2.1.0."),
      A23: c(64, "R", "Interactive `mutmut browse` TUI plus basic HTML export."),
      A24: c(74, "R", "Most widely adopted Python mutation testing tool."),
    },
  },
  {
    id: "cosmic_ray",
    name: "Cosmic Ray 8+",
    version_label: "8+",
    language: "Python",
    category: "mutation_testing",
    architecture: "Python parso CST + SQLite session DB + distributed work queue",
    tagline: "Extensible Python mutation testing with distributed multi-machine execution queues and SQLite sessions.",
    scores: {
      A01: c(80, "R", "Arithmetic, comparison, boolean, logical, bitwise, and break/continue operators."),
      A02: c(74, "R", "Numeric, return, exception, and unary mutations via extensible operator plugins."),
      A03: c(78, "R", "`parso` CST preserves valid Python syntax; occasional runtime import/decorator issues."),
      A04: c(50, "R", "Syntactic CST mutation without static type or formal contract awareness."),
      A05: c(72, "R", "Filter plugins including pragma, git, and operator exclusion filters."),
      A06: c(80, "R", "Configurable timeout and isolated worker execution."),
      A07: c(25, "R", "No Mutant Schemata; applies mutant per distributed work item."),
      A08: c(88, "R", "Distributed Celery/HTTP/local work-queue architecture scales horizontally across machines."),
      A09: c(72, "R", "Git-diff scoping via `cr-filter-git` filter plugin."),
      A10: c(72, "R", "SQLite session database enables resumable runs and post-hoc querying."),
      A11: c(58, "R", "Pluggable test runners; lacks built-in fine-grained per-test coverage matrix by default."),
      A12: c(64, "R", "Distributed throughput helps scale, but per-job Python overhead remains high."),
      A13: c(0, "R", "No official first-party MCP server."),
      A14: c(68, "R", "SQLite session DB + JSON export (`cr-report`); lacks JSON Schema 2020-12 or `repro_hint`."),
      A15: c(8, "R", "Human documentation only; no `llms.txt`, `AGENTS.md`, `SKILL.md`, or `agent.json`."),
      A16: c(64, "R", "Threshold checks via `cr-rate`; lacks built-in baseline ratchet."),
      A17: c(64, "R", "SQLite job inspection and targeted `cosmic-ray exec` replay."),
      A18: c(44, "R", "Requires Python, SQLAlchemy, parso, and optional broker infrastructure."),
      A19: c(0, "R", "Python-only; no browser/edge WASM."),
      A20: c(38, "R", "Python plugin API; no C-ABI."),
      A21: c(60, "R", "Python worker processes; optional network broker expands attack surface."),
      A22: c(66, "R", "Badge, HTML, and SQLite CI artifacts; no native SARIF 2.1.0."),
      A23: c(70, "R", "`cr-html` generates standalone HTML mutation reports."),
      A24: c(56, "R", "Well-engineered Python framework with a smaller community than Mutmut."),
    },
  },
  {
    id: "gremlins",
    name: "gremlins 0.5+",
    version_label: "0.5+",
    language: "Go",
    category: "mutation_testing",
    architecture: "Go go/ast mutation + go test -coverprofile pre-filter + worker pool",
    tagline: "Fast single-binary Go AST mutation testing with coverage pre-filtering and `--diff` support.",
    scores: {
      A01: c(78, "R", "Conditionals boundary, conditionals negation, arithmetic, bitwise, invert negatives, and increments/decrements."),
      A02: c(62, "R", "Loop/invert basic transforms; lacks return-value, struct/interface, and goroutine/channel mutators."),
      A03: c(84, "R", "`go/ast` mutations handle strict Go unused-var/type rules by classifying compile errors as NOT VIABLE."),
      A04: c(68, "R", "`go/ast` + `go/types` awareness for Go constructs; no formal contract awareness."),
      A05: c(60, "R", "Mutant-type toggles and file/build-tag filters; limited inline line-level ignore pragmas."),
      A06: c(84, "R", "Per-mutant timeout and isolated temporary working-directory copies."),
      A07: c(24, "R", "No Mutant Schemata; invokes `go test` per mutant."),
      A08: c(82, "R", "`--workers` goroutine worker pool with isolated temp workdirs."),
      A09: c(76, "R", "Built-in `--diff` git-diff scoping."),
      A10: c(44, "R", "Leverages Go build cache; lacks built-in mutant-outcome content-hash cache."),
      A11: c(78, "R", "Runs `go test -coverprofile` upfront to skip uncovered mutants and target covering packages."),
      A12: c(74, "R", "Fast Go AST parsing; per-mutant `go test` compilation dominates runtime at scale."),
      A13: c(0, "R", "No official first-party MCP server."),
      A14: c(68, "R", "`--output` structured JSON report with file/line/col/status; no JSON Schema 2020-12 or `repro_hint`."),
      A15: c(10, "R", "Human docs only; no `llms.txt`, `AGENTS.md`, `SKILL.md`, or `agent.json`."),
      A16: c(76, "R", "`--threshold-efficacy` and `--threshold-mcover` exit codes; no baseline ratchet."),
      A17: c(62, "R", "Package/file/diff filtering; no single-mutant ID CLI replay."),
      A18: c(82, "R", "Single static Go binary with fast cold start (requires Go toolchain for test execution)."),
      A19: c(0, "R", "Native Go CLI only; no browser/edge WASM."),
      A20: c(30, "R", "Go packages only; no C-ABI."),
      A21: c(78, "R", "Memory-safe Go runtime with isolated temporary directories."),
      A22: c(68, "R", "GitHub Actions and JSON output; no native SARIF 2.1.0."),
      A23: c(48, "R", "Clean CLI summary and JSON; no built-in line-annotated HTML viewer."),
      A24: c(62, "R", "Promising modern Go mutation tester, still pre-1.0 with growing adoption."),
    },
  },
  {
    id: "junit5_jacoco",
    name: "JUnit 5 + JaCoCo",
    version_label: "5.x + 0.8.x",
    language: "Java / JVM",
    category: "coverage_baseline",
    architecture: "JVM test platform + ASM line/branch bytecode coverage (non-mutation baseline)",
    tagline: "Ubiquitous Java test and line/branch coverage baseline — measures execution, not assertion strength.",
    scores: {
      A01: c(0, "R", "Non-mutation coverage baseline: measures line/branch execution only; injects 0 core mutants."),
      A02: c(0, "R", "Non-mutation coverage baseline: injects 0 advanced mutants."),
      A03: c(0, "R", "Non-mutation coverage baseline: no mutant corpus compilation."),
      A04: c(15, "R", "Understands JVM bytecode branches for coverage probes; no semantic mutation gating."),
      A05: c(0, "R", "Non-mutation baseline: coverage exclusions only, no equivalent-mutant suppression."),
      A06: c(78, "R", "JUnit 5 `@Timeout` interrupts slow tests; no source mutation/auto-restore needed."),
      A07: c(0, "R", "No Mutant Schemata; instruments bytecode solely for coverage counters."),
      A08: c(90, "R", "Native JUnit 5 parallel test execution + Maven/Gradle parallel workers."),
      A09: c(65, "R", "Affected-test/diff coverage supported via CI/Gradle/Maven plugins rather than built-in diff mutator."),
      A10: c(78, "R", "Gradle/Maven build and test-task caching integrates cleanly with JaCoCo."),
      A11: c(88, "R", "In-process JVM test execution with JaCoCo bytecode coverage probes."),
      A12: c(85, "R", "Linear ASM bytecode coverage probes scale effortlessly to giant enterprise JVM codebases."),
      A13: c(0, "R", "No official first-party MCP server."),
      A14: c(68, "R", "JUnit XML and JaCoCo XML/CSV reports; no mutation schema or survivor `repro_hint`."),
      A15: c(15, "R", "Ubiquitous in LLM training corpora, but ships no `llms.txt`, `AGENTS.md`, `SKILL.md`, or `agent.json`."),
      A16: c(80, "R", "JaCoCo line/branch ratio checks enforce exit codes, but pass silently on assertion-free tests."),
      A17: c(0, "R", "Non-mutation baseline: produces no mutation survivors to re-verify."),
      A18: c(35, "R", "Requires JDK + Maven/Gradle + JUnit5/JaCoCo JAR ecosystem."),
      A19: c(0, "R", "JVM-only; does not execute in browser or edge WASM."),
      A20: c(45, "R", "Java JUnit Platform Launcher & JaCoCo Java APIs; no C-ABI."),
      A21: c(70, "R", "JVM memory safety; standard classpath security model."),
      A22: c(92, "R", "Ubiquitous CI/CD, GitHub Actions, SonarQube, and enterprise reporting integrations."),
      A23: c(88, "R", "Classic multi-package HTML line/branch coverage reports."),
      A24: c(98, "R", "Universal Java test and coverage standard with decades of enterprise adoption."),
    },
  },
  {
    id: "vitest_v8",
    name: "Vitest + v8 Coverage",
    version_label: "2+/3+",
    language: "JavaScript / TypeScript",
    category: "coverage_baseline",
    architecture: "Vite-native JS/TS test runner + native V8 coverage (non-mutation baseline)",
    tagline: "Blazing-fast JS/TS test and native V8 coverage baseline — measures execution, not assertion strength.",
    scores: {
      A01: c(0, "R", "Non-mutation coverage baseline: measures line/branch/function execution only; injects 0 core mutants."),
      A02: c(0, "R", "Non-mutation coverage baseline: injects 0 advanced mutants."),
      A03: c(0, "R", "Non-mutation coverage baseline: no mutant corpus compilation."),
      A04: c(15, "R", "Vite/esbuild/AST source-map awareness for coverage mapping; no semantic mutation gating."),
      A05: c(0, "R", "Non-mutation baseline: `/* v8 ignore */` coverage pragmas only, no equivalent-mutant suppression."),
      A06: c(78, "R", "Per-test `testTimeout` and worker termination; no source mutation/auto-restore needed."),
      A07: c(0, "R", "No Mutant Schemata; collects native V8 engine coverage counters only."),
      A08: c(94, "R", "Parallel worker threads / child forks + `--shard` CI test sharding."),
      A09: c(84, "R", "First-class `--changed` git-diff test selection."),
      A10: c(82, "R", "Vite module transform and test result caching."),
      A11: c(92, "R", "Fast in-process worker execution with native C++ V8 coverage collection."),
      A12: c(88, "R", "Native V8 coverage collector and Vite module graph scale rapidly on large JS/TS codebases."),
      A13: c(0, "R", "No official first-party MCP server."),
      A14: c(76, "R", "Structured Vitest JSON and Istanbul/v8 JSON reports; no mutation schema or survivor `repro_hint`."),
      A15: c(20, "R", "Modern VitePress docs; no first-party `SKILL.md` or `.well-known/agent.json`."),
      A16: c(82, "R", "Deterministic exit codes and coverage thresholds, but cannot catch missing/weak assertions."),
      A17: c(0, "R", "Non-mutation baseline: produces no mutation survivors to re-verify."),
      A18: c(58, "R", "Fast Node startup via Vite/esbuild, but still requires Node.js and npm dependencies."),
      A19: c(18, "R", "Vitest Browser Mode runs tests in real browsers via Node orchestrator; not standalone zero-import WASM."),
      A20: c(50, "R", "Clean Node programmatic Vitest API; no C-ABI."),
      A21: c(66, "R", "Worker isolation; broad npm dependency tree."),
      A22: c(90, "R", "First-class GitHub Actions, JUnit/JSON/blob reporters, and Codecov/Coveralls integration."),
      A23: c(86, "R", "Interactive Vitest UI plus v8/Istanbul HTML coverage reports."),
      A24: c(95, "R", "Dominant modern JS/TS test runner with massive community adoption."),
    },
  },
];

// ---------------------------------------------------------------------------
// 4. Local Grounding Loader & Math Engine
// ---------------------------------------------------------------------------

function round2(n) {
  return Math.round(n * 100) / 100;
}

function sha256Hex(bufOrStr) {
  return crypto.createHash("sha256").update(bufOrStr).digest("hex");
}

function loadLocalGrounding() {
  const redteam = JSON.parse(fs.readFileSync(REDTEAM_VITALS_PATH, "utf8"));
  const selfMutV1 = JSON.parse(fs.readFileSync(SELF_MUTATION_V1_PATH, "utf8"));
  const selfMutV2 = JSON.parse(fs.readFileSync(SELF_MUTATION_V2_PATH, "utf8"));
  const dllmHot = JSON.parse(fs.readFileSync(DLLM_HOTSPOT_PATH, "utf8"));

  return {
    source_files: [
      "benchmarks/redteam_hardening_vitals.json",
      "benchmarks/self_mutation_pit_core.json",
      "benchmarks/self_mutation_pit_core_v2.json",
      "benchmarks/dllm_hotspot_scan.json",
      "benchmarks/rounds_10_log.json",
    ],
    v2_0_mutator_families: [
      "boundary",
      "cond_neg",
      "arith",
      "bitwise",
      "bool_const",
      "branch",
      "eq_neg",
      "const_num",
      "return_val",
      "incr_decr",
      "negate_arith",
      "arg_swap",
      "str_const",
      "float_const",
      "cond_drop",
    ],
    corpus_71_files_schemata_v2_0: {
      passed: 71,
      failed: 0,
      total: 71,
      pass_rate_pct: 100.0,
      breakdown: { alien_pit: "4/4", dllm_alien: "23/23", alien_candle: "44/44" },
      matrix_compiles_passed: 497,
      matrix_compiles_total: 497,
      r1_total_sites: 71366,
      r3_bst_total_sites: 73971,
      r3_bst_dispatch_nodes: 2548,
      r1_by_kind_counts: {
        boundary: 4567,
        cond_neg: 6378,
        arith: 6570,
        bitwise: 872,
        bool_const: 1007,
        branch: 6058,
        eq_neg: 4012,
        const_num: 10360,
        return_val: 1864,
        incr_decr: 11889,
        negate_arith: 61,
        arg_swap: 6485,
        str_const: 5658,
        float_const: 3455,
        cond_drop: 2130,
      },
    },
    equivalent_pruning_2195_files: {
      files_scanned: 2195,
      sites_scanned: 2774099,
      pruned_total: 694,
      false_positives: 0,
      breakdown: { identity_add_sub_zero: 693, identity_mul_div_one: 1 },
    },
    coverage_instrumentation_71_files: {
      passed: 71,
      total: 71,
      failed: 0,
      functions_instrumented: 3889,
    },
    self_mutation_pit_core_v1_baseline: {
      target: selfMutV1.target,
      total: selfMutV1.total,
      killed: selfMutV1.killed,
      timeout: selfMutV1.timeout,
      survived: selfMutV1.survived,
      unviable: selfMutV1.unviable,
      score_bps: selfMutV1.score_bps,
      mutation_score_pct: selfMutV1.mutation_score_pct,
      elapsed_ms: selfMutV1.elapsed_ms,
    },
    self_mutation_pit_core_v2: {
      target: selfMutV2.target,
      total: selfMutV2.total,
      killed: selfMutV2.killed,
      timeout: selfMutV2.timeout,
      survived: selfMutV2.survived,
      unviable: selfMutV2.unviable,
      equivalent_pruned: selfMutV2.equivalent_pruned,
      no_coverage: selfMutV2.no_coverage,
      score_bps: selfMutV2.score_bps,
      test_strength_bps: selfMutV2.test_strength_bps,
      mutation_score_pct: selfMutV2.mutation_score_pct,
      elapsed_ms: selfMutV2.elapsed_ms,
      boundary_pct: 45.02,
      cond_neg_pct: 88.92,
      attestation_sha256: selfMutV2.attestation ? selfMutV2.attestation.sha256 : null,
    },
    dllm_hotspot_scan: {
      root: dllmHot.root,
      total_files: dllmHot.total_files,
      total_mutants: dllmHot.total_mutants,
      elapsed_ms: redteam.real_repo_benchmarks.dllm_alien_hotspot_scan.elapsed_ms,
    },
    schemata_math_mod: redteam.real_repo_benchmarks.full_call_schemata_math_mod,
    parallel_staging_ac_shape: redteam.real_repo_benchmarks.alien_candle_staging_exclude_speedup_16,
    scale_benchmarks_r4_r9: {
      parens_d50000_ms: 12.67,
      synthetic_10k_lines_20k_sites_ms: 21.89,
      real_2x_pit_core_613kb_ms: 37.99,
      diff_16k_lines_ms: 0.87,
      filter_10k_x_16k_ms: 2.34,
      html_2000_mutants_ms: 31,
      mcp_9mib_reject_min_ms: 13.6,
      mcp_9mib_reject_med_ms: 27.9,
      mcp_9mib_reject_before_r9_ms: 1096.5,
    },
    wasm_v3_vitals: {
      artifact: "build/alien-pit.wasm",
      abi_version: 3,
      exports: 12,
      raw_bytes: 116709,
      raw_kib: 113.97,
      gzip9_bytes: 46500,
      gzip9_kib: 45.41,
      r7_pre_r9_raw_bytes: 114105,
      r7_pre_r9_gzip9_bytes: 45354,
      budget_kib: 128,
      host_imports: 0,
      traps: 0,
      reuse_500x_delta_kib: 0,
      r7_checks_passed: 196,
    },
    cabi_v3_vitals: {
      abi_version: 3,
      symbols: 13,
      strict_c99_passed: 159,
      asan_ubsan_passed: 159,
      asan_ubsan_errors: 0,
      rust_binding_tests_passed: 10,
    },
    redteam_r9_audit: {
      total_findings: 17,
      closed: 17,
      crit_closed: 2,
      high_closed: 8,
      med_closed: 5,
      low_closed: 2,
    },
  };
}

function buildMatrixPayload(localGrounding) {
  const axisIds = AXES.map((a) => a.id);
  const pillarAxesMap = {};
  for (const p of PILLARS) {
    pillarAxesMap[p.id] = AXES.filter((a) => a.pillar_id === p.id).map((a) => a.id);
  }

  // Provenance counts
  const provTotal = { M: 0, S: 0, R: 0, total_cells: 0 };
  const provByTool = {};
  for (const t of TOOLS) {
    const counts = { M: 0, S: 0, R: 0, total: 0 };
    for (const aid of axisIds) {
      const ev = t.scores[aid].evidence;
      counts[ev] += 1;
      counts.total += 1;
      provTotal[ev] += 1;
      provTotal.total_cells += 1;
    }
    provByTool[t.id] = counts;
  }

  // Enrich tools with pillar unweighted means and 24-axis unweighted mean
  const enrichedTools = TOOLS.map((t) => {
    const pillarUnweighted = {};
    for (const p of PILLARS) {
      const aids = pillarAxesMap[p.id];
      const sum = aids.reduce((acc, aid) => acc + t.scores[aid].score, 0);
      pillarUnweighted[p.id] = round2(sum / aids.length);
    }
    const mean24 = round2(axisIds.reduce((acc, aid) => acc + t.scores[aid].score, 0) / axisIds.length);
    return {
      ...t,
      pillar_unweighted_means: pillarUnweighted,
      unweighted_mean_24: mean24,
    };
  });

  // Compute all 4 weighted profiles in integer basis points (1% = 100 bps, total = 10000 bps)
  const profiles = {};
  const profileOrder = [];

  for (const prof of PROFILE_DEFS) {
    profileOrder.push(prof.id);
    const axisWeightsBps = {};
    let weightSumBps = 0;
    for (const aid of axisIds) {
      const bps = Math.round(prof.axis_weights_pct[aid] * 100);
      axisWeightsBps[aid] = bps;
      weightSumBps += bps;
    }

    const pillarWeightsBps = {};
    for (const p of PILLARS) {
      pillarWeightsBps[p.id] = pillarAxesMap[p.id].reduce((acc, aid) => acc + axisWeightsBps[aid], 0);
    }

    const rows = enrichedTools.map((t) => {
      let totalWeightedNumerator = 0; // sum(score * weight_bps)
      const pillarContributions = {};
      const pillarScores = {};
      for (const p of PILLARS) {
        const aids = pillarAxesMap[p.id];
        let pNum = 0;
        for (const aid of aids) {
          pNum += t.scores[aid].score * axisWeightsBps[aid];
        }
        totalWeightedNumerator += pNum;
        pillarContributions[p.id] = round2(pNum / 10000);
        pillarScores[p.id] = pillarWeightsBps[p.id] > 0 ? round2(pNum / pillarWeightsBps[p.id]) : 0;
      }
      const weightedScoreBps = Math.round(totalWeightedNumerator / 100); // score*100 in bps (0..10000)
      const weightedScore = round2(totalWeightedNumerator / 10000);
      return {
        tool_id: t.id,
        name: t.name,
        language: t.language,
        category: t.category,
        weighted_score: weightedScore,
        weighted_score_bps: weightedScoreBps,
        pillar_contributions: pillarContributions,
        pillar_scores: pillarScores,
      };
    });

    // Deterministic sort: descending weighted_score_bps, then descending weighted_score, then tool_id asc
    rows.sort((a, b) => {
      if (b.weighted_score_bps !== a.weighted_score_bps) return b.weighted_score_bps - a.weighted_score_bps;
      if (b.weighted_score !== a.weighted_score) return b.weighted_score - a.weighted_score;
      return a.tool_id.localeCompare(b.tool_id);
    });

    const leaderScore = rows[0].weighted_score;
    const alienRow = rows.find((r) => r.tool_id === "alien_pit");
    const alienScore = alienRow.weighted_score;

    const rankings = rows.map((r, idx) => ({
      rank: idx + 1,
      ...r,
      delta_vs_leader: round2(r.weighted_score - leaderScore),
      delta_vs_alien_pit: round2(r.weighted_score - alienScore),
    }));

    profiles[prof.id] = {
      id: prof.id,
      name: prof.name,
      description: prof.description,
      weight_sum_bps: weightSumBps,
      weight_sum_pct: round2(weightSumBps / 100),
      pillar_weights_pct: prof.pillar_weights_pct,
      pillar_weights_bps: pillarWeightsBps,
      axis_weights_pct: prof.axis_weights_pct,
      axis_weights_bps: axisWeightsBps,
      rankings,
    };
  }

  // Head-to-head honesty analysis vs PITest and StrykerJS
  const alien = enrichedTools.find((t) => t.id === "alien_pit");
  const pitest = enrichedTools.find((t) => t.id === "pitest");
  const strykerJs = enrichedTools.find((t) => t.id === "stryker_js");

  function comparePair(base, rival) {
    const leads = [];
    const trails = [];
    const ties = [];
    for (const a of AXES) {
      const bScore = base.scores[a.id].score;
      const rScore = rival.scores[a.id].score;
      const delta = round2(bScore - rScore);
      const entry = {
        axis_id: a.id,
        axis_name: a.short_name,
        pillar_id: a.pillar_id,
        alien_pit: bScore,
        competitor: rScore,
        delta,
      };
      if (delta > 0) leads.push(entry);
      else if (delta < 0) trails.push(entry);
      else ties.push(entry);
    }
    leads.sort((x, y) => y.delta - x.delta || x.axis_id.localeCompare(y.axis_id));
    trails.sort((x, y) => x.delta - y.delta || x.axis_id.localeCompare(y.axis_id));
    return { leads, trails, ties };
  }

  const vsPitest = comparePair(alien, pitest);
  const vsStrykerJs = comparePair(alien, strykerJs);

  const balancedProfile = profiles.balanced_24axes;

  return {
    schema_version: "2.0.0",
    matrix_id: "alien-pit-24axis-competitor-matrix-v2.0.0",
    subject: {
      id: "alien_pit",
      name: "alien-pit v2.0.0",
      version: "2.0.0",
      language: "Alien",
      category: "mutation_testing",
    },
    dimensions: {
      tools: enrichedTools.length,
      pillars: PILLARS.length,
      axes: AXES.length,
      profiles: profileOrder.length,
      total_cells: provTotal.total_cells,
    },
    provenance_legend: {
      M: "Measured locally on alien-pit (repo benchmarks, corpus compiles, test suites, WASM/binary measurements).",
      S: "Spec/source verified directly in this repository (alien-pit source, JSON Schema, C-ABI header, MCP server, workflows).",
      R: "Publicly documented competitor capability (external official docs/manuals/release notes — NOT a local competitor benchmark run).",
    },
    provenance_counts: {
      ...provTotal,
      by_tool: provByTool,
    },
    local_grounding: localGrounding,
    pillars: PILLARS.map((p) => ({
      ...p,
      axes: pillarAxesMap[p.id],
      balanced_weight_pct: balancedProfile.pillar_weights_pct[p.id],
      balanced_weight_bps: balancedProfile.pillar_weights_bps[p.id],
    })),
    axes: AXES.map((a) => ({
      ...a,
      balanced_weight_pct: balancedProfile.axis_weights_pct[a.id],
      balanced_weight_bps: balancedProfile.axis_weights_bps[a.id],
    })),
    profile_order: profileOrder,
    profiles,
    head_to_head_honesty: {
      vs_pitest: vsPitest,
      vs_stryker_js: vsStrykerJs,
    },
    tools: enrichedTools,
  };
}

// ---------------------------------------------------------------------------
// 5. Markdown Report Generator (docs/COMPETITOR_24AXIS_REPORT.md)
// ---------------------------------------------------------------------------

function fmt2(n) {
  return Number(n).toFixed(2);
}

function fmtSigned(n) {
  const s = fmt2(n);
  return n > 0 ? `+${s}` : s;
}

function renderMarkdownReport(data) {
  const lines = [];
  const { provenance_counts: prov, profiles, profile_order: pOrder, tools, pillars, axes, local_grounding: g } = data;

  const balAlien = profiles.balanced_24axes.rankings.find((r) => r.tool_id === "alien_pit");
  const adeAlien = profiles.agentic_ade.rankings.find((r) => r.tool_id === "alien_pit");
  const entRankings = profiles.enterprise_mainstream_ci.rankings;
  const entAlien = entRankings.find((r) => r.tool_id === "alien_pit");
  const edgeAlien = profiles.edge_security_embedded.rankings.find((r) => r.tool_id === "alien_pit");

  lines.push("# 24-Axis Multi-Level Benchmark Matrix: `alien-pit v2.0.0` vs. 10 Mutation & Test Frameworks");
  lines.push("");
  lines.push(
    "> **Generated deterministically by** `tools/compare_mutation_frameworks.mjs` | **JSON SSOT**: `benchmarks/mutation_matrix_24axes.json` (mirrored byte-identically at `site/benchmarks/mutation_matrix_24axes.json`)."
  );
  lines.push("");
  lines.push("## Executive Summary");
  lines.push("");
  lines.push(
    `This report evaluates **\`alien-pit v2.0.0\`** against **10 real mutation testing and test/coverage frameworks** (\`11\` tools total) across **24 criteria grouped into 5 high-level pillars** (\`0..100\` per criterion) under **4 multi-level weighted profiles** (each summing to exactly \`100.00%\` / \`10,000 bps\`).`
  );
  lines.push("");
  lines.push(
    `- **Strict Anti-Fabrication Provenance (\`264\` total cells)**: **\`M=${prov.M}\`** (locally measured on \`alien-pit\`) / **\`S=${prov.S}\`** (locally source/spec verified on \`alien-pit\`) / **\`R=${prov.R}\`** (publicly documented external competitor capabilities — **not** locally executed competitor benchmarks).`
  );
  lines.push(
    `- **Balanced 24-Axis (\`balanced_24axes\`)**: \`alien-pit v2.0.0\` ranks **#${balAlien.rank}** (**${fmt2(balAlien.weighted_score)} / 100**), up from \`86.88\` in \`v1.1.0\`, ahead of \`${profiles.balanced_24axes.rankings[1].name}\` (${fmt2(profiles.balanced_24axes.rankings[1].weighted_score)}) and \`${profiles.balanced_24axes.rankings[2].name}\` (${fmt2(profiles.balanced_24axes.rankings[2].weighted_score)}).`
  );
  lines.push(
    `- **Agentic ADE (\`agentic_ade\`)**: \`alien-pit v2.0.0\` ranks **#${adeAlien.rank}** (**${fmt2(adeAlien.weighted_score)} / 100**), leading by **+${fmt2(adeAlien.weighted_score - profiles.agentic_ade.rankings[1].weighted_score)}** points where dual 12-tool MCP, Report v3 contracts, discovery manifests, and granular ratchets dominate.`
  );
  lines.push(
    `- **Enterprise Mainstream CI (\`enterprise_mainstream_ci\`) — Honest Deficits**: **${entRankings[0].name} (#1, ${fmt2(entRankings[0].weighted_score)})** and **${entRankings[1].name} (#2, ${fmt2(entRankings[1].weighted_score)})** STILL rank honestly ahead of \`alien-pit v2.0.0\` (**#${entAlien.rank}, ${fmt2(entAlien.weighted_score)}**, jumping from \`#4 / 76.25\` in \`v1.1.0\`). Closing coverage selection (\`A11: 68 -> 91\`), 15 families (\`A02: 82 -> 93\`), interactive HTML (\`A23: 82 -> 95\`), CI standards (\`A22: 88 -> 96\`), and sharding (\`A08: 86 -> 93\`) erased nearly the entire technical gap, while **Ecosystem Maturity (\`A24: 56 vs 96/92\`)** honestly keeps \`alien-pit\` behind 10+ year JVM/JS incumbents.`
  );
  lines.push(
    `- **Edge, Embedded & Security-First (\`edge_security_embedded\`)**: \`alien-pit v2.0.0\` ranks **#${edgeAlien.rank}** (**${fmt2(edgeAlien.weighted_score)} / 100**) thanks to zero-import WASM v3 (\`116,709 B\` raw / \`46,500 B\` gz9 < \`128 KiB\`), ASan/UBSan-clean C99 C-ABI v3 (\`159/159\`), safe Rust crate (\`10/10\`), \`17/17\` Red-Team findings closed, and \`71/71\` (\`100%\`) compile viability.`
  );
  lines.push(
    `- **Non-Mutation Baselines (\`JUnit 5 + JaCoCo\`, \`Vitest + v8 Coverage\`)**: Both score \`98\` / \`95\` on Ecosystem Maturity and excel on test parallelism and coverage reports, yet score \`0\` on mutation-specific axes (\`A01\`, \`A02\`, \`A03\`, \`A05\`, \`A07\`, \`A17\`) — illustrating why line/branch coverage alone cannot measure assertion strength.`
  );
  lines.push("");

  // Methodology & Caveats
  lines.push("## Methodology, Weighting Formula & Honest Caveats");
  lines.push("");
  lines.push("### Scoring & Multi-Level Weighting");
  lines.push("");
  lines.push(
    "For each profile $p$ and tool $t$, weights $w_{p,i}$ are stored in integer basis points (`1% = 100 bps`, $\\sum_{i=1}^{24} w_{p,i} = 10{,}000\\text{ bps} = 100.00\\%$), and every criterion $s_{t,i} \\in [0, 100]$:"
  );
  lines.push("");
  lines.push("$$S_p(t) = \\frac{1}{10{,}000} \\sum_{i=1}^{24} w_{p,i} \\cdot s_{t,i}$$");
  lines.push("");
  lines.push("### Provenance Taxonomy & Caveats (Anti-Fabrication Policy)");
  lines.push("");
  lines.push("| Tag | Count | Meaning |");
  lines.push("| --- | ---: | --- |");
  lines.push(`| **\`M\`** | **${prov.M}** | ${data.provenance_legend.M} |`);
  lines.push(`| **\`S\`** | **${prov.S}** | ${data.provenance_legend.S} |`);
  lines.push(`| **\`R\`** | **${prov.R}** | ${data.provenance_legend.R} |`);
  lines.push(`| **Total** | **${prov.total_cells}** | \`11 tools × 24 criteria\` |`);
  lines.push("");
  lines.push("**Important Caveats**:");
  lines.push("");
  lines.push(
    `1. **Asymmetric Measurement Scope**: All \`M\` (\`${prov.M}\`) and \`S\` (\`${prov.S}\`) cells belong exclusively to \`alien-pit v2.0.0\`, grounded in local artifacts in this repository (\`benchmarks/redteam_hardening_vitals.json\`, \`benchmarks/self_mutation_pit_core_v2.json\`, \`benchmarks/dllm_hotspot_scan.json\`, \`benchmarks/rounds_10_log.json\`, \`lib/pit_core.aln\`, \`src/pit_html.aln\`, \`include/alien_pit.h\`, \`mcp/server.mjs\`, \`build/alien-pit.wasm\`). All \`240\` competitor cells are tagged **\`R\`** — scored conservatively from official documentation, manuals, and release notes, **not** from local execution of those 10 external tools.`
  );
  lines.push(
    "2. **First-Party Capability Boundary**: Scores reflect first-party shipped capabilities (e.g., third-party community MCP wrappers or external SARIF converter scripts are not credited as first-party native features, though noted in cell notes where relevant)."
  );
  lines.push(
    "3. **Different Target Languages**: These tools target different languages (Alien, Java/JVM, JS/TS, C#/.NET, Rust, C/C++, Python, Go) and are rarely drop-in substitutes in the same repo; the matrix compares **engineering architecture and capability completeness**, not apples-to-apples wall-clock speed on an identical source file."
  );
  lines.push(
    "4. **Non-Mutation Baselines**: `JUnit 5 + JaCoCo` and `Vitest + v8 Coverage` are intentionally included as coverage-only reference baselines to contrast execution coverage against mutation testing."
  );
  lines.push("");

  // Pillar Weights Table across 4 Profiles
  lines.push("## 4 Multi-Level Weighted Profiles (Pillar Breakdown)");
  lines.push("");
  lines.push("| Pillar | `balanced_24axes` | `agentic_ade` | `enterprise_mainstream_ci` | `edge_security_embedded` |");
  lines.push("| --- | ---: | ---: | ---: | ---: |");
  for (const p of pillars) {
    lines.push(
      `| **${p.id}: ${p.name}** | ${fmt2(profiles.balanced_24axes.pillar_weights_pct[p.id])}% | ${fmt2(profiles.agentic_ade.pillar_weights_pct[p.id])}% | ${fmt2(profiles.enterprise_mainstream_ci.pillar_weights_pct[p.id])}% | ${fmt2(profiles.edge_security_embedded.pillar_weights_pct[p.id])}% |`
    );
  }
  lines.push(
    `| **Total** | **${fmt2(profiles.balanced_24axes.weight_sum_pct)}%** | **${fmt2(profiles.agentic_ade.weight_sum_pct)}%** | **${fmt2(profiles.enterprise_mainstream_ci.weight_sum_pct)}%** | **${fmt2(profiles.edge_security_embedded.weight_sum_pct)}%** |`
  );
  lines.push("");

  // 4-Profile Ranking Tables
  lines.push("## Multi-Profile Rankings (All 11 Tools)");
  lines.push("");
  for (const pid of pOrder) {
    const prof = profiles[pid];
    lines.push(`### Profile: \`${prof.id}\` — ${prof.name}`);
    lines.push("");
    lines.push(`${prof.description}`);
    lines.push("");
    lines.push(
      `| Rank | Tool | Language | Category | Score (/100) | Δ Leader | P1 (${prof.pillar_weights_pct.P1}%) | P2 (${prof.pillar_weights_pct.P2}%) | P3 (${prof.pillar_weights_pct.P3}%) | P4 (${prof.pillar_weights_pct.P4}%) | P5 (${prof.pillar_weights_pct.P5}%) |`
    );
    lines.push("| ---: | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |");
    for (const r of prof.rankings) {
      const cat = r.category === "mutation_testing" ? "Mutation" : "Coverage Baseline";
      const nameFmt = r.tool_id === "alien_pit" ? `**${r.name}**` : r.name;
      const scoreFmt = r.tool_id === "alien_pit" ? `**${fmt2(r.weighted_score)}**` : fmt2(r.weighted_score);
      const deltaFmt = r.rank === 1 ? "0.00" : fmtSigned(r.delta_vs_leader);
      lines.push(
        `| #${r.rank} | ${nameFmt} | ${r.language} | ${cat} | ${scoreFmt} | ${deltaFmt} | ${fmt2(r.pillar_scores.P1)} | ${fmt2(r.pillar_scores.P2)} | ${fmt2(r.pillar_scores.P3)} | ${fmt2(r.pillar_scores.P4)} | ${fmt2(r.pillar_scores.P5)} |`
      );
    }
    lines.push("");
    lines.push("_P1–P5 columns show weighted pillar averages (0–100 scale within each pillar)._");
    lines.push("");
  }

  // Head-to-Head Honesty vs PITest and StrykerJS
  lines.push("## Honest Head-to-Head: Where `alien-pit v2.0.0` Leads vs. Trails PITest & StrykerJS");
  lines.push("");

  const renderH2H = (title, rivalName, pair) => {
    lines.push(`### \`alien-pit v2.0.0\` vs. ${rivalName}`);
    lines.push("");
    const plural = (n) => `${n} ${n === 1 ? "axis" : "axes"}`;
    lines.push(`- **Leads on ${plural(pair.leads.length)}** | **Trails on ${plural(pair.trails.length)}** | **Ties on ${plural(pair.ties.length)}**`);
    lines.push("");
    lines.push(`**Where \`alien-pit v2.0.0\` honestly TRAILS ${rivalName} (ranked by largest deficit):**`);
    lines.push("");
    lines.push(`| Axis | Pillar | \`alien-pit v2.0.0\` | ${rivalName} | Gap |`);
    lines.push("| --- | --- | ---: | ---: | ---: |");
    for (const row of pair.trails) {
      lines.push(`| ${row.axis_id}: ${row.axis_name} | ${row.pillar_id} | ${row.alien_pit} | ${row.competitor} | ${fmtSigned(row.delta)} |`);
    }
    lines.push("");
    lines.push(`**Where \`alien-pit v2.0.0\` LEADS ${rivalName} (top structural advantages):**`);
    lines.push("");
    lines.push(`| Axis | Pillar | \`alien-pit v2.0.0\` | ${rivalName} | Advantage |`);
    lines.push("| --- | --- | ---: | ---: | ---: |");
    for (const row of pair.leads) {
      lines.push(`| ${row.axis_id}: ${row.axis_name} | ${row.pillar_id} | ${row.alien_pit} | ${row.competitor} | ${fmtSigned(row.delta)} |`);
    }
    lines.push("");
  };

  renderH2H("PITest", "PITest 1.17+", data.head_to_head_honesty.vs_pitest);
  renderH2H("StrykerJS", "StrykerJS 8+", data.head_to_head_honesty.vs_stryker_js);

  // Full 24-Axis x 11-Tool Matrix
  lines.push("## Full 24-Axis × 11-Tool Score & Provenance Matrix");
  lines.push("");
  lines.push("Each cell shows `score (provenance)` where `M` = locally measured, `S` = locally source/spec verified, `R` = publicly documented competitor capability.");
  lines.push("");

  const shortHeaders = {
    alien_pit: "alien-pit",
    pitest: "PITest",
    stryker_js: "StrykerJS",
    stryker_net: "Stryker.NET",
    cargo_mutants: "cargo-mut",
    mull: "Mull",
    mutmut: "Mutmut",
    cosmic_ray: "CosmicRay",
    gremlins: "gremlins",
    junit5_jacoco: "JUnit5+JaCoCo",
    vitest_v8: "Vitest+v8",
  };

  for (const p of pillars) {
    lines.push(`### ${p.id}: ${p.name} (Balanced ${p.balanced_weight_pct}%)`);
    lines.push("");
    const headerCols = tools.map((t) => shortHeaders[t.id]).join(" | ");
    const sepCols = tools.map(() => "---:").join(" | ");
    lines.push(`| Axis | Bal% | ${headerCols} |`);
    lines.push(`| --- | ---: | ${sepCols} |`);
    for (const aid of p.axes) {
      const ax = axes.find((a) => a.id === aid);
      const cells = tools.map((t) => {
        const entry = t.scores[aid];
        return `${entry.score} (${entry.evidence})`;
      });
      lines.push(`| **${ax.id}** ${ax.short_name} | ${ax.balanced_weight_pct}% | ${cells.join(" | ")} |`);
    }
    lines.push("");
  }

  // Local Measured Evidence Ledger
  lines.push("## Local Grounding Ledger (`alien-pit v2.0.0` Only)");
  lines.push("");
  lines.push("Every `M` and `S` score for `alien-pit v2.0.0` is anchored to verified local artifacts in this repository:");
  lines.push("");
  lines.push("| Axis | Score | Tag | Verified Local Evidence |");
  lines.push("| --- | ---: | :---: | --- |");
  const alienTool = tools.find((t) => t.id === "alien_pit");
  for (const ax of axes) {
    const entry = alienTool.scores[ax.id];
    lines.push(`| **${ax.id}** ${ax.short_name} | ${entry.score} | \`${entry.evidence}\` | ${entry.note} |`);
  }
  lines.push("");
  lines.push("### Key Measured Numbers Cross-Checked by `--check`");
  lines.push("");
  lines.push(
    `- **Real-Corpus Balanced BST Schemata Compile (15 Families)**: \`${g.corpus_71_files_schemata_v2_0.passed}/${g.corpus_71_files_schemata_v2_0.total}\` (\`${fmt2(g.corpus_71_files_schemata_v2_0.pass_rate_pct)}%\`, \`0\` fail across \`alien-pit\`, \`dllm-alien\`, \`alien-candle\`; \`${g.corpus_71_files_schemata_v2_0.matrix_compiles_passed}/${g.corpus_71_files_schemata_v2_0.matrix_compiles_total}\` R1 matrix compiles; \`${g.corpus_71_files_schemata_v2_0.r1_total_sites.toLocaleString("en-US")}\` R1 sites / \`${g.corpus_71_files_schemata_v2_0.r3_bst_total_sites.toLocaleString("en-US")}\` R3 sites; \`${g.corpus_71_files_schemata_v2_0.r3_bst_dispatch_nodes.toLocaleString("en-US")}\` BST dispatch nodes).`
  );
  lines.push(
    `- **Sound Equivalent-Mutant Pruning**: \`${g.equivalent_pruning_2195_files.pruned_total}\` real equivalents pruned across \`${g.equivalent_pruning_2195_files.files_scanned.toLocaleString("en-US")}\` files (\`${g.equivalent_pruning_2195_files.sites_scanned.toLocaleString("en-US")}\` sites, \`${g.equivalent_pruning_2195_files.false_positives}\` false positives).`
  );
  lines.push(
    `- **Coverage Instrumentation**: \`${g.coverage_instrumentation_71_files.passed}/${g.coverage_instrumentation_71_files.total}\` files compiled (\`${g.coverage_instrumentation_71_files.functions_instrumented.toLocaleString("en-US")}\` functions instrumented).`
  );
  lines.push(
    `- **Self-Mutation Dogfooding (\`lib/pit_core.aln\`, \`--kinds fast\`)**: \`${g.self_mutation_pit_core_v2.total.toLocaleString("en-US")}\` mutants, \`${g.self_mutation_pit_core_v2.killed.toLocaleString("en-US")}\` killed, \`${g.self_mutation_pit_core_v2.timeout}\` timeout, \`${g.self_mutation_pit_core_v2.survived}\` survived, \`${g.self_mutation_pit_core_v2.unviable}\` unviable (\`${fmt2(g.self_mutation_pit_core_v2.mutation_score_pct)}%\`, \`+17.19 pp\` vs \`v1.1.0\` \`${fmt2(g.self_mutation_pit_core_v1_baseline.mutation_score_pct)}%\` on \`${g.self_mutation_pit_core_v1_baseline.total}\` mutants; \`cond_neg=${fmt2(g.self_mutation_pit_core_v2.cond_neg_pct)}%\`, \`boundary=${fmt2(g.self_mutation_pit_core_v2.boundary_pct)}%\`).`
  );
  lines.push(
    `- **Scale & Complexity (\`-O2\`)**: parens \`D=50,000\` \`${g.scale_benchmarks_r4_r9.parens_d50000_ms} ms\`, \`10K\` lines \`${g.scale_benchmarks_r4_r9.synthetic_10k_lines_20k_sites_ms} ms\`, \`diff16k\` \`${g.scale_benchmarks_r4_r9.diff_16k_lines_ms} ms\`, \`filter 10k x 16k\` \`${g.scale_benchmarks_r4_r9.filter_10k_x_16k_ms} ms\`, \`2,000\`-mutant HTML \`${g.scale_benchmarks_r4_r9.html_2000_mutants_ms} ms\`, \`9 MiB\` MCP reject \`${g.scale_benchmarks_r4_r9.mcp_9mib_reject_min_ms} ms\` min / \`${g.scale_benchmarks_r4_r9.mcp_9mib_reject_med_ms} ms\` med (down from \`${g.scale_benchmarks_r4_r9.mcp_9mib_reject_before_r9_ms} ms\`).`
  );
  lines.push(
    `- **Zero-Import WASM v3**: \`${g.wasm_v3_vitals.exports}\` exports, \`${g.wasm_v3_vitals.raw_bytes.toLocaleString("en-US")} B\` (\`${g.wasm_v3_vitals.raw_kib} KiB\` raw), \`${g.wasm_v3_vitals.gzip9_bytes.toLocaleString("en-US")} B\` (\`${g.wasm_v3_vitals.gzip9_kib} KiB\` gz9) < \`${g.wasm_v3_vitals.budget_kib} KiB\` budget (R7 pre-R9: \`${g.wasm_v3_vitals.r7_pre_r9_raw_bytes.toLocaleString("en-US")} B\`), \`${g.wasm_v3_vitals.host_imports}\` host imports, \`${g.wasm_v3_vitals.traps}\` traps, \`${g.wasm_v3_vitals.reuse_500x_delta_kib} KiB\` 500x reuse delta, \`${g.wasm_v3_vitals.r7_checks_passed}/${g.wasm_v3_vitals.r7_checks_passed}\` checks PASS.`
  );
  lines.push(
    `- **C99 C-ABI v3 & Safe Rust Crate**: \`${g.cabi_v3_vitals.symbols}\` symbols, \`${g.cabi_v3_vitals.strict_c99_passed}/${g.cabi_v3_vitals.strict_c99_passed}\` strict C99 PASS, \`${g.cabi_v3_vitals.asan_ubsan_passed}/${g.cabi_v3_vitals.asan_ubsan_passed}\` ASan/UBSan PASS (\`${g.cabi_v3_vitals.asan_ubsan_errors}\` errors), \`${g.cabi_v3_vitals.rust_binding_tests_passed}/${g.cabi_v3_vitals.rust_binding_tests_passed}\` Rust \`cargo test\` PASS.`
  );
  lines.push(
    `- **Red-Team Security Closure (Round 9)**: \`${g.redteam_r9_audit.closed}/${g.redteam_r9_audit.total_findings}\` independent audit findings closed (\`${g.redteam_r9_audit.crit_closed}\` CRIT, \`${g.redteam_r9_audit.high_closed}\` HIGH, \`${g.redteam_r9_audit.med_closed}\` MED, \`${g.redteam_r9_audit.low_closed}\` LOW).`
  );
  lines.push("");
  lines.push("## Reproducibility & Fail-Closed Drift Gate");
  lines.push("");
  lines.push("```sh");
  lines.push("node tools/compare_mutation_frameworks.mjs");
  lines.push("node tools/compare_mutation_frameworks.mjs --check");
  lines.push("```");
  lines.push("");

  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// 6. Fail-Closed Verifier (--check)
// ---------------------------------------------------------------------------

function walkForPyFiles(dir, hits) {
  const skip = new Set([".git", "build", "dist", "node_modules"]);
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip.has(ent.name)) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      walkForPyFiles(full, hits);
    } else if (ent.isFile() && ent.name.endsWith(".py")) {
      hits.push(path.relative(REPO_ROOT, full));
    }
  }
}

function assertCondition(cond, msg, errors) {
  if (!cond) errors.push(msg);
}

function verifyAll(data, expectedJsonStr, expectedMdStr, checkDiskFiles) {
  const errors = [];

  // 1. Structural cardinality
  assertCondition(PILLARS.length === 5, `Expected 5 pillars, got ${PILLARS.length}`, errors);
  assertCondition(AXES.length === 24, `Expected 24 axes, got ${AXES.length}`, errors);
  assertCondition(TOOLS.length === 11, `Expected 11 tools, got ${TOOLS.length}`, errors);
  assertCondition(PROFILE_DEFS.length === 4, `Expected 4 profiles, got ${PROFILE_DEFS.length}`, errors);

  const axisSet = new Set(AXES.map((a) => a.id));
  const pillarSet = new Set(PILLARS.map((p) => p.id));
  const toolSet = new Set(TOOLS.map((t) => t.id));
  assertCondition(axisSet.size === 24, "Duplicate axis IDs detected", errors);
  assertCondition(pillarSet.size === 5, "Duplicate pillar IDs detected", errors);
  assertCondition(toolSet.size === 11, "Duplicate tool IDs detected", errors);
  for (const ax of AXES) {
    assertCondition(pillarSet.has(ax.pillar_id), `Axis ${ax.id} references unknown pillar ${ax.pillar_id}`, errors);
  }

  // 2. Weight integrity (EXACT 10000 bps = 100.00% in every profile)
  for (const pid of data.profile_order) {
    const prof = data.profiles[pid];
    assertCondition(prof.weight_sum_bps === 10000, `Profile ${pid} weight_sum_bps=${prof.weight_sum_bps} != 10000`, errors);
    assertCondition(prof.weight_sum_pct === 100, `Profile ${pid} weight_sum_pct=${prof.weight_sum_pct} != 100`, errors);

    let pSum = 0;
    for (const p of PILLARS) {
      const declaredBps = Math.round(prof.pillar_weights_pct[p.id] * 100);
      const actualBps = prof.pillar_weights_bps[p.id];
      assertCondition(
        declaredBps === actualBps,
        `Profile ${pid} pillar ${p.id} declared ${declaredBps} bps != sum of axes ${actualBps} bps`,
        errors
      );
      pSum += actualBps;
    }
    assertCondition(pSum === 10000, `Profile ${pid} pillar weights sum to ${pSum} != 10000`, errors);

    for (const ax of AXES) {
      const w = prof.axis_weights_bps[ax.id];
      assertCondition(Number.isInteger(w) && w >= 0 && w <= 10000, `Profile ${pid} axis ${ax.id} invalid weight ${w}`, errors);
    }
  }

  // 3. Score bounds & strict anti-fabrication provenance
  const validEvidence = new Set(["M", "S", "R"]);
  for (const t of TOOLS) {
    for (const ax of AXES) {
      const cell = t.scores[ax.id];
      assertCondition(cell !== undefined, `Missing cell ${t.id}.${ax.id}`, errors);
      if (!cell) continue;
      assertCondition(
        typeof cell.score === "number" && Number.isFinite(cell.score) && cell.score >= 0 && cell.score <= 100,
        `Invalid score ${t.id}.${ax.id}=${cell.score}`,
        errors
      );
      assertCondition(validEvidence.has(cell.evidence), `Invalid evidence ${t.id}.${ax.id}=${cell.evidence}`, errors);
      assertCondition(typeof cell.note === "string" && cell.note.trim().length > 0, `Empty note ${t.id}.${ax.id}`, errors);
      if (t.id === "alien_pit") {
        assertCondition(
          cell.evidence === "M" || cell.evidence === "S",
          `alien_pit.${ax.id} must be M or S, got ${cell.evidence}`,
          errors
        );
      } else {
        assertCondition(
          cell.evidence === "R",
          `External competitor ${t.id}.${ax.id} must be R (public docs), got ${cell.evidence}`,
          errors
        );
      }
    }
  }

  // 4. Honesty & anchor invariants
  const byId = Object.fromEntries(TOOLS.map((t) => [t.id, t]));
  assertCondition(byId.alien_pit.scores.A11.score === 91, "Anchor check: alien_pit A11 must be 91", errors);
  assertCondition(byId.pitest.scores.A11.score === 96, "Anchor check: pitest A11 must be 96", errors);
  assertCondition(byId.stryker_js.scores.A11.score === 94, "Anchor check: stryker_js A11 must be 94", errors);
  assertCondition(byId.stryker_net.scores.A11.score === 90, "Anchor check: stryker_net A11 must be 90", errors);
  assertCondition(byId.alien_pit.scores.A24.score === 56, "Anchor check: alien_pit A24 must be 56", errors);
  assertCondition(byId.pitest.scores.A24.score === 96, "Anchor check: pitest A24 must be 96", errors);
  assertCondition(byId.junit5_jacoco.scores.A24.score === 98, "Anchor check: junit5_jacoco A24 must be 98", errors);
  assertCondition(byId.vitest_v8.scores.A24.score === 95, "Anchor check: vitest_v8 A24 must be 95", errors);
  assertCondition(byId.stryker_js.scores.A24.score === 92, "Anchor check: stryker_js A24 must be 92", errors);
  assertCondition(byId.cargo_mutants.scores.A24.score === 82, "Anchor check: cargo_mutants A24 must be 82", errors);

  // Enterprise CI honesty: PITest & StrykerJS MUST rank #1 and #2 ahead of alien-pit
  const ent = data.profiles.enterprise_mainstream_ci.rankings;
  const top2 = new Set([ent[0].tool_id, ent[1].tool_id]);
  assertCondition(
    top2.has("pitest") && top2.has("stryker_js"),
    `Honesty invariant failed: enterprise_mainstream_ci top 2 must be pitest & stryker_js, got ${ent[0].tool_id}, ${ent[1].tool_id}`,
    errors
  );
  const entAlienRank = ent.find((r) => r.tool_id === "alien_pit").rank;
  assertCondition(entAlienRank > 2, `Honesty invariant failed: alien_pit should rank below #2 in enterprise_mainstream_ci, got #${entAlienRank}`, errors);

  // Non-mutation baseline invariants
  for (const baseId of ["junit5_jacoco", "vitest_v8"]) {
    for (const mutAxis of ["A01", "A02", "A03", "A05", "A07", "A17"]) {
      assertCondition(
        byId[baseId].scores[mutAxis].score === 0,
        `Baseline invariant failed: ${baseId}.${mutAxis} must be 0`,
        errors
      );
    }
  }

  // 5. Local grounding cross-check
  const g = data.local_grounding;
  assertCondition(g.corpus_71_files_schemata_v2_0.passed === 71 && g.corpus_71_files_schemata_v2_0.failed === 0 && g.corpus_71_files_schemata_v2_0.matrix_compiles_passed === 497, "Grounding check: 71/71 schemata & 497/497 matrix compiles", errors);
  assertCondition(g.equivalent_pruning_2195_files.pruned_total === 694 && g.equivalent_pruning_2195_files.false_positives === 0, "Grounding check: 694 equiv pruned / 0 FPs", errors);
  assertCondition(g.coverage_instrumentation_71_files.passed === 71 && g.coverage_instrumentation_71_files.functions_instrumented === 3889, "Grounding check: 71/71 coverage instr / 3889 fns", errors);
  assertCondition(g.self_mutation_pit_core_v2.total === 1855 && g.self_mutation_pit_core_v2.unviable === 0 && g.self_mutation_pit_core_v2.score_bps === 7132, "Grounding check: 1855 v2 self-mutants / 0 unviable / 7132 bps", errors);
  assertCondition(g.dllm_hotspot_scan.total_files === 21 && g.dllm_hotspot_scan.total_mutants === 9331, "Grounding check: dllm hotspot scan", errors);
  assertCondition(g.schemata_math_mod.speedup_x === 5.93 && g.schemata_math_mod.diff_u_parity_exact === true, "Grounding check: math_mod 5.93x schemata", errors);
  assertCondition(g.wasm_v3_vitals.raw_bytes < 128 * 1024 && g.wasm_v3_vitals.host_imports === 0 && g.wasm_v3_vitals.exports === 12, "Grounding check: WASM v3 < 128 KiB, 12 exports, 0 imports", errors);
  assertCondition(g.cabi_v3_vitals.abi_version === 3 && g.cabi_v3_vitals.symbols === 13 && g.cabi_v3_vitals.asan_ubsan_passed === 159, "Grounding check: C-ABI v3 13 syms / 159 ASan", errors);
  assertCondition(g.redteam_r9_audit.closed === 17 && g.redteam_r9_audit.total_findings === 17, "Grounding check: 17/17 R9 red-team findings closed", errors);

  // 6. Leak & Python hygiene checks
  // Dynamically construct forbidden host-path needles so this source file never contains literal leaks.
  const forbiddenNeedles = [
    ["", "Users", ""].join("/"),
    ["", "home", ""].join("/"),
    ["C:", "Users", ""].join("\\"),
  ];
  const checkTargets = [
    { label: "tools/compare_mutation_frameworks.mjs", content: fs.readFileSync(__filename, "utf8") },
    { label: "generated JSON", content: expectedJsonStr },
    { label: "generated Markdown", content: expectedMdStr },
  ];
  for (const t of checkTargets) {
    for (const needle of forbiddenNeedles) {
      assertCondition(!t.content.includes(needle), `Host path leak detected in ${t.label}`, errors);
    }
  }

  const pyFiles = [];
  walkForPyFiles(REPO_ROOT, pyFiles);
  assertCondition(pyFiles.length === 0, `Forbidden .py files found: ${pyFiles.join(", ")}`, errors);

  // 7. Disk drift & byte-identical mirror verification (--check mode)
  if (checkDiskFiles) {
    for (const p of [OUT_JSON, OUT_SITE_JSON, OUT_MD]) {
      assertCondition(fs.existsSync(p), `Missing generated artifact: ${path.relative(REPO_ROOT, p)}`, errors);
    }
    if (fs.existsSync(OUT_JSON) && fs.existsSync(OUT_SITE_JSON) && fs.existsSync(OUT_MD)) {
      const diskJsonBuf = fs.readFileSync(OUT_JSON);
      const diskSiteBuf = fs.readFileSync(OUT_SITE_JSON);
      const diskMdBuf = fs.readFileSync(OUT_MD);

      const expectedJsonBuf = Buffer.from(expectedJsonStr, "utf8");
      const expectedMdBuf = Buffer.from(expectedMdStr, "utf8");

      assertCondition(
        diskJsonBuf.equals(expectedJsonBuf),
        `Drift detected in benchmarks/mutation_matrix_24axes.json (re-run without --check)`,
        errors
      );
      assertCondition(
        diskSiteBuf.equals(diskJsonBuf),
        `Mirror mismatch: site/benchmarks/mutation_matrix_24axes.json is not byte-identical to benchmarks/mutation_matrix_24axes.json`,
        errors
      );
      assertCondition(
        diskMdBuf.equals(expectedMdBuf),
        `Drift detected in docs/COMPETITOR_24AXIS_REPORT.md (re-run without --check)`,
        errors
      );

      for (const [label, buf] of [
        ["benchmarks/mutation_matrix_24axes.json", diskJsonBuf],
        ["site/benchmarks/mutation_matrix_24axes.json", diskSiteBuf],
        ["docs/COMPETITOR_24AXIS_REPORT.md", diskMdBuf],
      ]) {
        const text = buf.toString("utf8");
        for (const needle of forbiddenNeedles) {
          assertCondition(!text.includes(needle), `Host path leak detected on disk in ${label}`, errors);
        }
      }
    }
  }

  return errors;
}

// ---------------------------------------------------------------------------
// 7. CLI Entrypoint
// ---------------------------------------------------------------------------

function main() {
  const args = process.argv.slice(2);
  const checkMode = args.includes("--check");
  const unknown = args.filter((a) => a !== "--check");
  if (unknown.length > 0) {
    process.stderr.write(`Unknown argument(s): ${unknown.join(" ")}\nUsage: node tools/compare_mutation_frameworks.mjs [--check]\n`);
    process.exit(2);
  }

  const localGrounding = loadLocalGrounding();
  const data = buildMatrixPayload(localGrounding);
  const jsonStr = `${JSON.stringify(data, null, 2)}\n`;
  const mdStr = renderMarkdownReport(data);

  if (!checkMode) {
    // Fail-closed before writing if invariants fail
    const preErrors = verifyAll(data, jsonStr, mdStr, false);
    if (preErrors.length > 0) {
      for (const e of preErrors) process.stderr.write(`[FAIL] ${e}\n`);
      process.exit(1);
    }

    fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
    fs.mkdirSync(path.dirname(OUT_SITE_JSON), { recursive: true });
    fs.mkdirSync(path.dirname(OUT_MD), { recursive: true });

    fs.writeFileSync(OUT_JSON, jsonStr, "utf8");
    fs.writeFileSync(OUT_SITE_JSON, jsonStr, "utf8");
    fs.writeFileSync(OUT_MD, mdStr, "utf8");

    const jsonHash = sha256Hex(jsonStr).slice(0, 16);
    const mdHash = sha256Hex(mdStr).slice(0, 16);
    const p = data.provenance_counts;
    process.stdout.write(
      `[OK] Generated 24-axis matrix (${data.dimensions.tools} tools x ${data.dimensions.axes} axes x ${data.dimensions.profiles} profiles)\n`
    );
    process.stdout.write(`     Provenance: M=${p.M} / S=${p.S} / R=${p.R} (total=${p.total_cells})\n`);
    process.stdout.write(`     JSON SHA-256[0..16]: ${jsonHash} (benchmarks + site/benchmarks byte-identical)\n`);
    process.stdout.write(`     MD   SHA-256[0..16]: ${mdHash} (docs/COMPETITOR_24AXIS_REPORT.md)\n`);
    for (const pid of data.profile_order) {
      const top3 = data.profiles[pid].rankings
        .slice(0, 3)
        .map((r) => `#${r.rank} ${r.name} (${fmt2(r.weighted_score)})`)
        .join(" | ");
      const ap = data.profiles[pid].rankings.find((r) => r.tool_id === "alien_pit");
      process.stdout.write(`     [${pid}] Top3: ${top3} | alien-pit=#${ap.rank} (${fmt2(ap.weighted_score)})\n`);
    }
    return;
  }

  // --check mode
  const errors = verifyAll(data, jsonStr, mdStr, true);
  if (errors.length > 0) {
    for (const e of errors) process.stderr.write(`[FAIL] ${e}\n`);
    process.stderr.write(`24-axis matrix --check FAILED (${errors.length} error(s))\n`);
    process.exit(1);
  }

  const p = data.provenance_counts;
  const jsonHash = sha256Hex(fs.readFileSync(OUT_JSON)).slice(0, 16);
  const siteHash = sha256Hex(fs.readFileSync(OUT_SITE_JSON)).slice(0, 16);
  const mdHash = sha256Hex(fs.readFileSync(OUT_MD)).slice(0, 16);
  process.stdout.write(
    `[PASS] 24-axis matrix --check: 4 profiles (exact 100.00% each), 11x24=264 cells (M=${p.M} / S=${p.S} / R=${p.R}), 0 path leaks, 0 .py files, mirror SHA-256=${jsonHash}==${siteHash}, MD=${mdHash}\n`
  );
}

main();
