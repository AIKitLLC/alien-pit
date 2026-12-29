# 24-Axis Multi-Level Benchmark Matrix: `alien-pit v2.0.0` vs. 10 Mutation & Test Frameworks

> **Generated deterministically by** `tools/compare_mutation_frameworks.mjs` | **JSON SSOT**: `benchmarks/mutation_matrix_24axes.json` (mirrored byte-identically at `site/benchmarks/mutation_matrix_24axes.json`).

## Executive Summary

This report evaluates **`alien-pit v2.0.0`** against **10 real mutation testing and test/coverage frameworks** (`11` tools total) across **24 criteria grouped into 5 high-level pillars** (`0..100` per criterion) under **4 multi-level weighted profiles** (each summing to exactly `100.00%` / `10,000 bps`).

- **Strict Anti-Fabrication Provenance (`264` total cells)**: **`M=18`** (locally measured on `alien-pit`) / **`S=6`** (locally source/spec verified on `alien-pit`) / **`R=240`** (publicly documented external competitor capabilities — **not** locally executed competitor benchmarks).
- **Balanced 24-Axis (`balanced_24axes`)**: `alien-pit v2.0.0` ranks **#1** (**93.15 / 100**), up from `86.88` in `v1.1.0`, ahead of `StrykerJS 8+` (73.87) and `Stryker.NET 4+` (72.01).
- **Agentic ADE (`agentic_ade`)**: `alien-pit v2.0.0` ranks **#1** (**96.31 / 100**), leading by **+31.41** points where dual 12-tool MCP, Report v3 contracts, discovery manifests, and granular ratchets dominate.
- **Enterprise Mainstream CI (`enterprise_mainstream_ci`) — Honest Deficits**: **StrykerJS 8+ (#1, 87.19)** and **PITest 1.17+ (#2, 86.59)** STILL rank honestly ahead of `alien-pit v2.0.0` (**#3, 86.45**, jumping from `#4 / 76.25` in `v1.1.0`). Closing coverage selection (`A11: 68 -> 91`), 15 families (`A02: 82 -> 93`), interactive HTML (`A23: 82 -> 95`), CI standards (`A22: 88 -> 96`), and sharding (`A08: 86 -> 93`) erased nearly the entire technical gap, while **Ecosystem Maturity (`A24: 56 vs 96/92`)** honestly keeps `alien-pit` behind 10+ year JVM/JS incumbents.
- **Edge, Embedded & Security-First (`edge_security_embedded`)**: `alien-pit v2.0.0` ranks **#1** (**96.38 / 100**) thanks to zero-import WASM v3 (`116,709 B` raw / `46,500 B` gz9 < `128 KiB`), ASan/UBSan-clean C99 C-ABI v3 (`159/159`), safe Rust crate (`10/10`), `17/17` Red-Team findings closed, and `71/71` (`100%`) compile viability.
- **Non-Mutation Baselines (`JUnit 5 + JaCoCo`, `Vitest + v8 Coverage`)**: Both score `98` / `95` on Ecosystem Maturity and excel on test parallelism and coverage reports, yet score `0` on mutation-specific axes (`A01`, `A02`, `A03`, `A05`, `A07`, `A17`) — illustrating why line/branch coverage alone cannot measure assertion strength.

## Methodology, Weighting Formula & Honest Caveats

### Scoring & Multi-Level Weighting

For each profile $p$ and tool $t$, weights $w_{p,i}$ are stored in integer basis points (`1% = 100 bps`, $\sum_{i=1}^{24} w_{p,i} = 10{,}000\text{ bps} = 100.00\%$), and every criterion $s_{t,i} \in [0, 100]$:

$$S_p(t) = \frac{1}{10{,}000} \sum_{i=1}^{24} w_{p,i} \cdot s_{t,i}$$

### Provenance Taxonomy & Caveats (Anti-Fabrication Policy)

| Tag | Count | Meaning |
| --- | ---: | --- |
| **`M`** | **18** | Measured locally on alien-pit (repo benchmarks, corpus compiles, test suites, WASM/binary measurements). |
| **`S`** | **6** | Spec/source verified directly in this repository (alien-pit source, JSON Schema, C-ABI header, MCP server, workflows). |
| **`R`** | **240** | Publicly documented competitor capability (external official docs/manuals/release notes — NOT a local competitor benchmark run). |
| **Total** | **264** | `11 tools × 24 criteria` |

**Important Caveats**:

1. **Asymmetric Measurement Scope**: All `M` (`18`) and `S` (`6`) cells belong exclusively to `alien-pit v2.0.0`, grounded in local artifacts in this repository (`benchmarks/redteam_hardening_vitals.json`, `benchmarks/self_mutation_pit_core_v2.json`, `benchmarks/dllm_hotspot_scan.json`, `benchmarks/rounds_10_log.json`, `lib/pit_core.aln`, `src/pit_html.aln`, `include/alien_pit.h`, `mcp/server.mjs`, `build/alien-pit.wasm`). All `240` competitor cells are tagged **`R`** — scored conservatively from official documentation, manuals, and release notes, **not** from local execution of those 10 external tools.
2. **First-Party Capability Boundary**: Scores reflect first-party shipped capabilities (e.g., third-party community MCP wrappers or external SARIF converter scripts are not credited as first-party native features, though noted in cell notes where relevant).
3. **Different Target Languages**: These tools target different languages (Alien, Java/JVM, JS/TS, C#/.NET, Rust, C/C++, Python, Go) and are rarely drop-in substitutes in the same repo; the matrix compares **engineering architecture and capability completeness**, not apples-to-apples wall-clock speed on an identical source file.
4. **Non-Mutation Baselines**: `JUnit 5 + JaCoCo` and `Vitest + v8 Coverage` are intentionally included as coverage-only reference baselines to contrast execution coverage against mutation testing.

## 4 Multi-Level Weighted Profiles (Pillar Breakdown)

| Pillar | `balanced_24axes` | `agentic_ade` | `enterprise_mainstream_ci` | `edge_security_embedded` |
| --- | ---: | ---: | ---: | ---: |
| **P1: Mutation Depth & Language Correctness** | 24.00% | 16.00% | 26.00% | 22.00% |
| **P2: Execution Speed & Incrementalism** | 22.00% | 20.00% | 28.00% | 16.00% |
| **P3: Agentic Development Environment (ADE) Readiness** | 22.00% | 36.00% | 6.00% | 12.00% |
| **P4: Portability, Purity & Security** | 16.00% | 22.00% | 6.00% | 44.00% |
| **P5: Reporting, CI/CD & Ecosystem Maturity** | 16.00% | 6.00% | 34.00% | 6.00% |
| **Total** | **100.00%** | **100.00%** | **100.00%** | **100.00%** |

## Multi-Profile Rankings (All 11 Tools)

### Profile: `balanced_24axes` — Balanced 24-Axis Benchmark

Reference multi-pillar weights balancing Mutation Depth (24%), Speed & Incrementalism (22%), Agentic DX / ADE (22%), Portability & Security (16%), and Reporting & Maturity (16%).

| Rank | Tool | Language | Category | Score (/100) | Δ Leader | P1 (24%) | P2 (22%) | P3 (22%) | P4 (16%) | P5 (16%) |
| ---: | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| #1 | **alien-pit v2.0.0** | Alien | Mutation | **93.15** | 0.00 | 95.00 | 94.68 | 98.55 | 98.25 | 75.75 |
| #2 | StrykerJS 8+ | JavaScript / TypeScript | Mutation | 73.87 | -19.28 | 90.83 | 90.23 | 46.82 | 44.00 | 93.00 |
| #3 | Stryker.NET 4+ | C# / .NET | Mutation | 72.01 | -21.14 | 89.50 | 88.59 | 45.82 | 43.00 | 88.00 |
| #4 | PITest 1.17+ | Java / JVM | Mutation | 71.89 | -21.26 | 91.17 | 90.23 | 42.18 | 38.50 | 92.00 |
| #5 | Mull 0.22+ | C / C++ | Mutation | 63.21 | -29.94 | 83.33 | 76.68 | 40.45 | 38.50 | 70.50 |
| #6 | cargo-mutants 25+ | Rust | Mutation | 63.00 | -30.15 | 84.00 | 61.64 | 46.36 | 45.75 | 73.50 |
| #7 | Mutmut 3+ | Python | Mutation | 59.96 | -33.19 | 77.33 | 73.00 | 38.45 | 36.00 | 69.50 |
| #8 | gremlins 0.5+ | Go | Mutation | 56.78 | -36.37 | 72.67 | 61.09 | 39.55 | 47.50 | 60.00 |
| #9 | Cosmic Ray 8+ | Python | Mutation | 54.57 | -38.58 | 72.33 | 60.95 | 37.27 | 35.50 | 62.00 |
| #10 | Vitest + v8 Coverage | JavaScript / TypeScript | Coverage Baseline | 48.94 | -44.21 | 15.50 | 68.27 | 35.82 | 48.00 | 91.50 |
| #11 | JUnit 5 + JaCoCo | Java / JVM | Coverage Baseline | 45.72 | -47.43 | 15.50 | 62.55 | 32.73 | 37.50 | 94.00 |

_P1–P5 columns show weighted pillar averages (0–100 scale within each pillar)._

### Profile: `agentic_ade` — Agentic Development Environment (ADE)

Prioritizes autonomous coding-agent workflows: Native MCP, JSON Schema contracts, agent discovery, ratchet gating (P3 36%), Portability & Security (P4 22%), and PR Incrementalism (P2 20%).

| Rank | Tool | Language | Category | Score (/100) | Δ Leader | P1 (16%) | P2 (20%) | P3 (36%) | P4 (22%) | P5 (6%) |
| ---: | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| #1 | **alien-pit v2.0.0** | Alien | Mutation | **96.31** | 0.00 | 95.50 | 95.10 | 98.50 | 98.23 | 82.33 |
| #2 | StrykerJS 8+ | JavaScript / TypeScript | Mutation | 64.90 | -31.41 | 90.75 | 89.40 | 47.11 | 45.18 | 93.33 |
| #3 | Stryker.NET 4+ | C# / .NET | Mutation | 63.68 | -32.63 | 89.75 | 88.30 | 46.00 | 44.45 | 88.67 |
| #4 | PITest 1.17+ | Java / JVM | Mutation | 61.88 | -34.43 | 91.50 | 89.00 | 42.33 | 39.82 | 90.67 |
| #5 | cargo-mutants 25+ | Rust | Mutation | 58.18 | -38.13 | 84.25 | 64.05 | 47.00 | 48.77 | 70.67 |
| #6 | Mull 0.22+ | C / C++ | Mutation | 56.48 | -39.83 | 85.00 | 75.90 | 40.89 | 39.55 | 71.33 |
| #7 | gremlins 0.5+ | Go | Mutation | 53.26 | -43.05 | 74.50 | 61.80 | 39.78 | 50.45 | 59.33 |
| #8 | Mutmut 3+ | Python | Mutation | 53.14 | -43.17 | 77.13 | 70.70 | 39.56 | 37.91 | 68.00 |
| #9 | Cosmic Ray 8+ | Python | Mutation | 49.54 | -46.77 | 72.13 | 62.10 | 37.78 | 37.00 | 64.00 |
| #10 | Vitest + v8 Coverage | JavaScript / TypeScript | Coverage Baseline | 45.25 | -51.06 | 17.44 | 70.00 | 33.89 | 49.27 | 90.33 |
| #11 | JUnit 5 + JaCoCo | Java / JVM | Coverage Baseline | 40.67 | -55.64 | 17.44 | 63.15 | 30.94 | 38.86 | 92.67 |

_P1–P5 columns show weighted pillar averages (0–100 scale within each pillar)._

### Profile: `enterprise_mainstream_ci` — Enterprise Mainstream CI/CD

Reflects established JVM/JS/.NET enterprise engineering priorities: Battle-Tested Ecosystem Maturity (A24 22%), Visual Dashboards & CI (P5 34%), Per-Test Coverage & Schemata Speed (P2 28%), and Deep Mutators (P1 26%).

| Rank | Tool | Language | Category | Score (/100) | Δ Leader | P1 (26%) | P2 (28%) | P3 (6%) | P4 (6%) | P5 (34%) |
| ---: | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| #1 | StrykerJS 8+ | JavaScript / TypeScript | Mutation | 87.19 | 0.00 | 91.35 | 91.36 | 56.67 | 48.33 | 92.82 |
| #2 | PITest 1.17+ | Java / JVM | Mutation | 86.59 | -0.60 | 91.12 | 91.57 | 50.33 | 43.33 | 93.06 |
| #3 | **alien-pit v2.0.0** | Alien | Mutation | **86.45** | -0.74 | 94.54 | 93.93 | 98.50 | 98.17 | 69.91 |
| #4 | Stryker.NET 4+ | C# / .NET | Mutation | 84.29 | -2.90 | 89.65 | 89.29 | 55.33 | 48.33 | 87.53 |
| #5 | Mull 0.22+ | C / C++ | Mutation | 71.84 | -15.35 | 82.31 | 75.86 | 49.33 | 42.33 | 69.71 |
| #6 | Mutmut 3+ | Python | Mutation | 70.58 | -16.61 | 77.38 | 75.21 | 46.00 | 43.00 | 70.76 |
| #7 | cargo-mutants 25+ | Rust | Mutation | 70.33 | -16.86 | 83.62 | 57.93 | 55.67 | 56.83 | 75.35 |
| #8 | gremlins 0.5+ | Go | Mutation | 62.46 | -24.73 | 70.77 | 61.86 | 47.33 | 58.33 | 60.00 |
| #9 | Cosmic Ray 8+ | Python | Mutation | 61.44 | -25.75 | 72.31 | 60.50 | 45.33 | 41.00 | 60.35 |
| #10 | Vitest + v8 Coverage | JavaScript / TypeScript | Coverage Baseline | 59.64 | -27.55 | 11.31 | 69.93 | 42.33 | 52.67 | 92.41 |
| #11 | JUnit 5 + JaCoCo | Java / JVM | Coverage Baseline | 58.23 | -28.96 | 11.31 | 64.68 | 38.50 | 42.50 | 95.06 |

_P1–P5 columns show weighted pillar averages (0–100 scale within each pillar)._

### Profile: `edge_security_embedded` — Edge, Embedded & Security-First

Prioritizes Zero-Dep Footprint, Offline Zero-Import WASM, C99 C-ABI Embedding, Security Hardening (P4 44%), Compile Viability & Safety (P1 22%), and Adversarial Scale (P2 16%).

| Rank | Tool | Language | Category | Score (/100) | Δ Leader | P1 (22%) | P2 (16%) | P3 (12%) | P4 (44%) | P5 (6%) |
| ---: | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| #1 | **alien-pit v2.0.0** | Alien | Mutation | **96.38** | 0.00 | 95.86 | 95.63 | 98.50 | 98.25 | 82.33 |
| #2 | StrykerJS 8+ | JavaScript / TypeScript | Mutation | 65.09 | -31.29 | 90.95 | 88.63 | 49.50 | 44.00 | 93.33 |
| #3 | Stryker.NET 4+ | C# / .NET | Mutation | 63.75 | -32.63 | 90.05 | 86.88 | 48.33 | 43.00 | 88.67 |
| #4 | PITest 1.17+ | Java / JVM | Mutation | 62.25 | -34.13 | 92.05 | 89.38 | 44.33 | 38.50 | 90.67 |
| #5 | cargo-mutants 25+ | Rust | Mutation | 59.18 | -37.20 | 84.27 | 64.81 | 49.17 | 45.75 | 70.67 |
| #6 | Mull 0.22+ | C / C++ | Mutation | 57.82 | -38.56 | 86.27 | 77.88 | 43.00 | 38.50 | 71.33 |
| #7 | gremlins 0.5+ | Go | Mutation | 55.76 | -40.62 | 76.09 | 59.75 | 41.67 | 47.50 | 59.33 |
| #8 | Mutmut 3+ | Python | Mutation | 53.42 | -42.96 | 77.45 | 72.00 | 41.17 | 36.00 | 68.00 |
| #9 | Cosmic Ray 8+ | Python | Mutation | 49.86 | -46.52 | 72.64 | 60.38 | 39.67 | 35.50 | 64.00 |
| #10 | Vitest + v8 Coverage | JavaScript / TypeScript | Coverage Baseline | 45.16 | -51.22 | 16.91 | 66.13 | 36.00 | 48.00 | 90.33 |
| #11 | JUnit 5 + JaCoCo | Java / JVM | Coverage Baseline | 39.56 | -56.82 | 16.91 | 61.50 | 32.83 | 37.50 | 92.67 |

_P1–P5 columns show weighted pillar averages (0–100 scale within each pillar)._

## Honest Head-to-Head: Where `alien-pit v2.0.0` Leads vs. Trails PITest & StrykerJS

### `alien-pit v2.0.0` vs. PITest 1.17+

- **Leads on 20 axes** | **Trails on 3 axes** | **Ties on 1 axis**

**Where `alien-pit v2.0.0` honestly TRAILS PITest 1.17+ (ranked by largest deficit):**

| Axis | Pillar | `alien-pit v2.0.0` | PITest 1.17+ | Gap |
| --- | --- | ---: | ---: | ---: |
| A24: Ecosystem Maturity | P5 | 56 | 96 | -40.00 |
| A11: Per-Test Coverage | P2 | 91 | 96 | -5.00 |
| A07: Schemata / Bytecode | P2 | 95 | 97 | -2.00 |

**Where `alien-pit v2.0.0` LEADS PITest 1.17+ (top structural advantages):**

| Axis | Pillar | `alien-pit v2.0.0` | PITest 1.17+ | Advantage |
| --- | --- | ---: | ---: | ---: |
| A13: Native MCP Server | P3 | 99 | 0 | +99.00 |
| A19: Offline WASM / Edge | P4 | 99 | 0 | +99.00 |
| A15: Agent Discovery | P3 | 99 | 10 | +89.00 |
| A18: Zero-Dep & Cold-Start | P4 | 98 | 32 | +66.00 |
| A20: Embeddable C-ABI | P4 | 98 | 48 | +50.00 |
| A17: Survivor Re-Verify | P3 | 97 | 64 | +33.00 |
| A14: JSON Schema Contract | P3 | 99 | 72 | +27.00 |
| A21: Security & Hardening | P4 | 98 | 74 | +24.00 |
| A09: Git-Diff / PR Scope | P2 | 98 | 78 | +20.00 |
| A12: O(N log N) Scale | P2 | 99 | 84 | +15.00 |
| A16: Ratchet & Exit Codes | P3 | 98 | 84 | +14.00 |
| A04: Semantic Awareness | P1 | 94 | 84 | +10.00 |
| A23: Visual HTML Reports | P5 | 95 | 86 | +9.00 |
| A05: Suppression & Ignores | P1 | 94 | 88 | +6.00 |
| A22: CI/CD & SARIF 2.1.0 | P5 | 96 | 90 | +6.00 |
| A06: Timeout & Restore | P1 | 96 | 92 | +4.00 |
| A08: Parallel & Isolation | P2 | 93 | 90 | +3.00 |
| A03: Compile Viability | P1 | 99 | 97 | +2.00 |
| A10: History Cache | P2 | 94 | 92 | +2.00 |
| A02: Advanced Mutators | P1 | 93 | 92 | +1.00 |

### `alien-pit v2.0.0` vs. StrykerJS 8+

- **Leads on 18 axes** | **Trails on 5 axes** | **Ties on 1 axis**

**Where `alien-pit v2.0.0` honestly TRAILS StrykerJS 8+ (ranked by largest deficit):**

| Axis | Pillar | `alien-pit v2.0.0` | StrykerJS 8+ | Gap |
| --- | --- | ---: | ---: | ---: |
| A24: Ecosystem Maturity | P5 | 56 | 92 | -36.00 |
| A11: Per-Test Coverage | P2 | 91 | 94 | -3.00 |
| A01: Core Mutators | P1 | 94 | 95 | -1.00 |
| A02: Advanced Mutators | P1 | 93 | 94 | -1.00 |
| A23: Visual HTML Reports | P5 | 95 | 96 | -1.00 |

**Where `alien-pit v2.0.0` LEADS StrykerJS 8+ (top structural advantages):**

| Axis | Pillar | `alien-pit v2.0.0` | StrykerJS 8+ | Advantage |
| --- | --- | ---: | ---: | ---: |
| A13: Native MCP Server | P3 | 99 | 0 | +99.00 |
| A19: Offline WASM / Edge | P4 | 99 | 10 | +89.00 |
| A15: Agent Discovery | P3 | 99 | 12 | +87.00 |
| A18: Zero-Dep & Cold-Start | P4 | 98 | 46 | +52.00 |
| A20: Embeddable C-ABI | P4 | 98 | 52 | +46.00 |
| A21: Security & Hardening | P4 | 98 | 68 | +30.00 |
| A17: Survivor Re-Verify | P3 | 97 | 72 | +25.00 |
| A12: O(N log N) Scale | P2 | 99 | 80 | +19.00 |
| A09: Git-Diff / PR Scope | P2 | 98 | 84 | +14.00 |
| A16: Ratchet & Exit Codes | P3 | 98 | 84 | +14.00 |
| A14: JSON Schema Contract | P3 | 99 | 86 | +13.00 |
| A05: Suppression & Ignores | P1 | 94 | 86 | +8.00 |
| A03: Compile Viability | P1 | 99 | 92 | +7.00 |
| A04: Semantic Awareness | P1 | 94 | 88 | +6.00 |
| A06: Timeout & Restore | P1 | 96 | 90 | +6.00 |
| A10: History Cache | P2 | 94 | 90 | +4.00 |
| A22: CI/CD & SARIF 2.1.0 | P5 | 96 | 92 | +4.00 |
| A08: Parallel & Isolation | P2 | 93 | 92 | +1.00 |

## Full 24-Axis × 11-Tool Score & Provenance Matrix

Each cell shows `score (provenance)` where `M` = locally measured, `S` = locally source/spec verified, `R` = publicly documented competitor capability.

### P1: Mutation Depth & Language Correctness (Balanced 24%)

| Axis | Bal% | alien-pit | PITest | StrykerJS | Stryker.NET | cargo-mut | Mull | Mutmut | CosmicRay | gremlins | JUnit5+JaCoCo | Vitest+v8 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **A01** Core Mutators | 4% | 94 (M) | 94 (R) | 95 (R) | 92 (R) | 82 (R) | 84 (R) | 82 (R) | 80 (R) | 78 (R) | 0 (R) | 0 (R) |
| **A02** Advanced Mutators | 4% | 93 (M) | 92 (R) | 94 (R) | 90 (R) | 84 (R) | 78 (R) | 80 (R) | 74 (R) | 62 (R) | 0 (R) | 0 (R) |
| **A03** Compile Viability | 4% | 99 (M) | 97 (R) | 92 (R) | 91 (R) | 84 (R) | 94 (R) | 82 (R) | 78 (R) | 84 (R) | 0 (R) | 0 (R) |
| **A04** Semantic Awareness | 4% | 94 (S) | 84 (R) | 88 (R) | 92 (R) | 80 (R) | 88 (R) | 58 (R) | 50 (R) | 68 (R) | 15 (R) | 15 (R) |
| **A05** Suppression & Ignores | 4% | 94 (M) | 88 (R) | 86 (R) | 84 (R) | 82 (R) | 72 (R) | 78 (R) | 72 (R) | 60 (R) | 0 (R) | 0 (R) |
| **A06** Timeout & Restore | 4% | 96 (M) | 92 (R) | 90 (R) | 88 (R) | 92 (R) | 84 (R) | 84 (R) | 80 (R) | 84 (R) | 78 (R) | 78 (R) |

### P2: Execution Speed & Incrementalism (Balanced 22%)

| Axis | Bal% | alien-pit | PITest | StrykerJS | Stryker.NET | cargo-mut | Mull | Mutmut | CosmicRay | gremlins | JUnit5+JaCoCo | Vitest+v8 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **A07** Schemata / Bytecode | 5% | 95 (M) | 97 (R) | 95 (R) | 93 (R) | 28 (R) | 91 (R) | 80 (R) | 25 (R) | 24 (R) | 0 (R) | 0 (R) |
| **A08** Parallel & Isolation | 4% | 93 (M) | 90 (R) | 92 (R) | 88 (R) | 92 (R) | 82 (R) | 80 (R) | 88 (R) | 82 (R) | 90 (R) | 94 (R) |
| **A09** Git-Diff / PR Scope | 4% | 98 (M) | 78 (R) | 84 (R) | 88 (R) | 90 (R) | 80 (R) | 52 (R) | 72 (R) | 76 (R) | 65 (R) | 84 (R) |
| **A10** History Cache | 3% | 94 (M) | 92 (R) | 90 (R) | 88 (R) | 48 (R) | 40 (R) | 70 (R) | 72 (R) | 44 (R) | 78 (R) | 82 (R) |
| **A11** Per-Test Coverage | 4% | 91 (M) | 96 (R) | 94 (R) | 90 (R) | 45 (R) | 76 (R) | 84 (R) | 58 (R) | 78 (R) | 88 (R) | 92 (R) |
| **A12** O(N log N) Scale | 2% | 99 (M) | 84 (R) | 80 (R) | 78 (R) | 82 (R) | 80 (R) | 66 (R) | 64 (R) | 74 (R) | 85 (R) | 88 (R) |

### P3: Agentic Development Environment (ADE) Readiness (Balanced 22%)

| Axis | Bal% | alien-pit | PITest | StrykerJS | Stryker.NET | cargo-mut | Mull | Mutmut | CosmicRay | gremlins | JUnit5+JaCoCo | Vitest+v8 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **A13** Native MCP Server | 6% | 99 (S) | 0 (R) | 0 (R) | 0 (R) | 0 (R) | 0 (R) | 0 (R) | 0 (R) | 0 (R) | 0 (R) | 0 (R) |
| **A14** JSON Schema Contract | 5% | 99 (S) | 72 (R) | 86 (R) | 84 (R) | 78 (R) | 76 (R) | 58 (R) | 68 (R) | 68 (R) | 68 (R) | 76 (R) |
| **A15** Agent Discovery | 4% | 99 (S) | 10 (R) | 12 (R) | 10 (R) | 14 (R) | 8 (R) | 10 (R) | 8 (R) | 10 (R) | 15 (R) | 20 (R) |
| **A16** Ratchet & Exit Codes | 4% | 98 (M) | 84 (R) | 84 (R) | 86 (R) | 82 (R) | 70 (R) | 66 (R) | 64 (R) | 76 (R) | 80 (R) | 82 (R) |
| **A17** Survivor Re-Verify | 3% | 97 (M) | 64 (R) | 72 (R) | 68 (R) | 82 (R) | 66 (R) | 84 (R) | 64 (R) | 62 (R) | 0 (R) | 0 (R) |

### P4: Portability, Purity & Security (Balanced 16%)

| Axis | Bal% | alien-pit | PITest | StrykerJS | Stryker.NET | cargo-mut | Mull | Mutmut | CosmicRay | gremlins | JUnit5+JaCoCo | Vitest+v8 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **A18** Zero-Dep & Cold-Start | 4% | 98 (M) | 32 (R) | 46 (R) | 44 (R) | 74 (R) | 38 (R) | 56 (R) | 44 (R) | 82 (R) | 35 (R) | 58 (R) |
| **A19** Offline WASM / Edge | 4% | 99 (M) | 0 (R) | 10 (R) | 8 (R) | 0 (R) | 0 (R) | 0 (R) | 0 (R) | 0 (R) | 0 (R) | 18 (R) |
| **A20** Embeddable C-ABI | 4% | 98 (M) | 48 (R) | 52 (R) | 46 (R) | 25 (R) | 54 (R) | 30 (R) | 38 (R) | 30 (R) | 45 (R) | 50 (R) |
| **A21** Security & Hardening | 4% | 98 (M) | 74 (R) | 68 (R) | 74 (R) | 84 (R) | 62 (R) | 58 (R) | 60 (R) | 78 (R) | 70 (R) | 66 (R) |

### P5: Reporting, CI/CD & Ecosystem Maturity (Balanced 16%)

| Axis | Bal% | alien-pit | PITest | StrykerJS | Stryker.NET | cargo-mut | Mull | Mutmut | CosmicRay | gremlins | JUnit5+JaCoCo | Vitest+v8 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **A22** CI/CD & SARIF 2.1.0 | 4% | 96 (S) | 90 (R) | 92 (R) | 88 (R) | 76 (R) | 74 (R) | 66 (R) | 66 (R) | 68 (R) | 92 (R) | 90 (R) |
| **A23** Visual HTML Reports | 4% | 95 (M) | 86 (R) | 96 (R) | 92 (R) | 54 (R) | 72 (R) | 64 (R) | 70 (R) | 48 (R) | 88 (R) | 86 (R) |
| **A24** Ecosystem Maturity | 8% | 56 (S) | 96 (R) | 92 (R) | 86 (R) | 82 (R) | 68 (R) | 74 (R) | 56 (R) | 62 (R) | 98 (R) | 95 (R) |

## Local Grounding Ledger (`alien-pit v2.0.0` Only)

Every `M` and `S` score for `alien-pit v2.0.0` is anchored to verified local artifacts in this repository:

| Axis | Score | Tag | Verified Local Evidence |
| --- | ---: | :---: | --- |
| **A01** Core Mutators | 94 | `M` | 15 families incl. boundary, cond_neg, arith, bitwise, bool_const, branch, incr_decr (11,889 sites), negate_arith (61); 71/71 = 100% Schemata wave-1 compile (71,366 sites in R1, 73,971 in R3). Matches PITest (94), 1 pt below StrykerJS (95) compound/update breadth. |
| **A02** Advanced Mutators | 93 | `M` | 9 higher-order/literal families: eq_neg (4,012), const_num (10,360), return_val (1,864), incr_decr (11,889), negate_arith (61), arg_swap (6,485), str_const (5,658), float_const (3,455), cond_drop (2,130). Honest vs PITest (92) / StrykerJS (94): no void-method, OO, regex, or async mutators. |
| **A03** Compile Viability | 99 | `M` | Measured 71/71 (100.0%) Schemata wave-1 compile across alien-pit (4/4), dllm-alien (23/23), alien-candle (44/44) — 497/497 matrix compiles (0 FAIL), plus 0/1,855 unviable in self_mutation_pit_core_v2.json and 0 unviable across 4 live repos. |
| **A04** Semantic Awareness | 94 | `S` | Respects Lean requires/ensures/invariant/decreases contracts, let/let*/letrec/bind linear ! bitmask (skips cond_drop/return_val), t-shadowing (fixed ac_gguf.aln), if-narrowing, ->/->>, docstring & tuple-index skips, self-probe skip, and collision-free _pit_cov binding. Still no compiler-plugin HM type oracle. |
| **A05** Suppression & Ignores | 94 | `M` | Exact algebraic equivalent-mutant pruner (identity-add-sub-zero, identity-mul-div-one, noop-shift-zero, idempotent-bitwise/bool, identity-negate-zero, MIN_INT & -0.0 sound) pruned 694 real equivalents across 2,195 stdlib+liteca-alien files (0 FPs) + ; pit:ignore-file/start/end/fn/next-line/[kind] w/ reasons. |
| **A06** Timeout & Restore | 96 | `M` | Process-group kill(-pid, SIGKILL), --adaptive-timeout (integer 0..100), SIGTERM/SIGINT cleanup, 22/22 timeouts classified cleanly in self_mutation_pit_core_v2.json, --stage-dir canonical containment, --history-file symlink/TOCTOU guard, and byte-for-byte auto-restore. |
| **A07** Schemata / Bytecode | 95 | `M` | Balanced O(log K) BST Mutant Schemata (2,548 BST nodes, 71/71 = 100% pass), --in-process {IDS} (2.68x vs seq), kill-first 15-tier ordering, and 5.93x on math_mod.aln. Honestly below bytecode hot-swap PITest (97), matching StrykerJS (95). |
| **A08** Parallel & Isolation | 93 | `M` | --jobs auto (hardware-detected 1..64), deterministic round-robin --shard K/N CI sharding, CoW staging with smart excludes (2.88x vs seq), and R9 canonical abs_path + worker containment closing ../ & symlink escapes. Lacks distributed cluster broker (Cosmic Ray). |
| **A09** Git-Diff / PR Scope | 98 | `M` | --diff-expand-callers 0..2 (AST-aware callee expansion, cycle-safe), run-diff PR planner, git -C, suffix boundary, in-hunk +++/--- handling, and diff16k parsed in 0.87 ms (11.8x faster than R0). |
| **A10** History Cache | 94 | `M` | Transitive BFS Merkle import graph (up to 32 modules, cycle guard, missing-import invalidation, custom --lib-dir) + pit-per-fn-hashes wired into site cache key + --history-prune safe over full un-filtered sites + --history-stats + symlink/corrupt guard + 133x warm speedup. |
| **A11** Per-Test Coverage | 91 | `M` | pit-instrument-coverage (71/71 compile, 3,889 fns instrumented incl. pit_core.aln), NO_COVERAGE skipped in 0 ms, {TESTS}/ALIEN_PIT_TESTS (allowlist-validated), test_strength_bps, and --in-process {IDS}. Honestly behind PITest (96) & StrykerJS (94) zero-instrumentation native JVM/V8 coverage. |
| **A12** O(N log N) Scale | 99 | `M` | Measured -O2 scale: pure parens D=50,000 12.67 ms, 10K-line synthetic (20K sites) 21.89 ms, diff16k 0.87 ms, filter 10k x 16k 2.34 ms, 2,000-mutant HTML 31 ms, and 9 MiB MCP NDJSON reject 13.6 ms min / 27.9 ms med (down from 1,096.5 ms). |
| **A13** Native MCP Server | 99 | `S` | Dual first-party MCP v2 servers with exact 12-tool parity (native pure-Alien 4.86 ms median + zero-import WASM v3 0 KiB delta), NDJSON + Content-Length: framing, 3 prompts, 3/5 resources, fields projection, 8 MiB DoS cap, and R9 strict JSON/RFC 3629 UTF-8/surrogate hardening. |
| **A14** JSON Schema Contract | 99 | `S` | Draft 2020-12 report-v3.schema.json (strict additionalProperties: false, v2 backward-compatible) with 15 families, repro_cmd (--target), suggested_assert, per_function, test_strength_bps, mutation_score_effective_bps, shard, history_stats, coverage, and FIPS 180-4 SHA-256 attestation. |
| **A15** Agent Discovery | 99 | `S` | Full ADE discovery bundle: llms.txt (<100 lines), llms-full.txt, AGENTS.md, CLAUDE.md, skills/alien-pit/SKILL.md, .well-known/agent.json, .well-known/mcp.json, Official MCP Registry server.json (2025-12-11), and 5-client docs/mcp-configs.json. |
| **A16** Ratchet & Exit Codes | 98 | `M` | Deterministic 0/1/2 exit taxonomy, --min-family-score, --min-test-strength, --max-survivors, --fail-on-no-coverage, --max-unviable-rate-bps, --baseline/--max-drop-bps ratchet, diff-report (0/2/1), and fail-closed all_unviable guard — verified across R5/R9 CLI tests. |
| **A17** Survivor Re-Verify | 97 | `M` | triage subcommand ranks P0 (NO_COVERAGE) / P1 / P2 with repro_cmd (--target, fixed in R9 #11), suggested_assert (all 15 families), diff-report survivor churn, --fail-fast, --kill-first 15-tier ordering, and filter-stable repro_hint. |
| **A18** Zero-Dep & Cold-Start | 98 | `M` | 0 runtime deps, 0 Python, 0 npm deps, 0 WASM host imports, 4.86 ms median native MCP cold-start, ~1.0 MB native CLI, pure --caps none core leaf. |
| **A19** Offline WASM / Edge | 99 | `M` | Zero-import WASM v3 (12 exports, 116,709 B raw / 46,500 B gz9 final < 128 KiB cap; R7 pre-R9 114,105 B), 0 traps up to D=50,000, 0 KiB 500x reuse delta, 196/196 checks (R7), and 5-tab zero-CDN Lab (0 innerHTML sinks). |
| **A20** Embeddable C-ABI | 98 | `M` | C99 C-ABI v3 (13 symbols, 159/159 strict C99 & 159/159 ASan/UBSan clean), safe zero-dep Rust crate (#![deny(unsafe_code)], 10/10 cargo test), plus C99 and Node WASM embedder examples. |
| **A21** Security & Hardening | 98 | `M` | 17/17 independent Red-Team audit findings (R9 #423) closed across R9 (#426/#427/#431/#438): pipe isolation, {TESTS}/probe_fn/env_var/diff_base injection blocked, --stage-dir ../ & symlink containment, history symlink/corrupt guard, 61-bit overflow guard, RFC 3629 UTF-8/surrogate/framing DoS, zero innerHTML/XSS/CDN, control-byte stripping. |
| **A22** CI/CD & SARIF 2.1.0 | 96 | `S` | Reusable composite action.yml (18 inputs, SHA-256 checksum verification, fail-closed exit propagation), SARIF 2.1.0 (15 rules + snippets), JUnit XML, LCOV, SVG badge, PR comment Markdown, and Ubuntu CI workflow. |
| **A23** Visual HTML Reports | 95 | `M` | Stryker-caliber zero-CDN interactive HTML dashboard (src/pit_html.aln: SVG donut, clickable 15-family bar, sortable fn table, inline side-by-side diff drawer, dark/light, j/k///Esc, XSS/control/U+2028-safe, 0 innerHTML, 2,000 mutants in 31 ms), Markdown & hotspot scan. 1 pt below StrykerJS (96) hosted SPA. |
| **A24** Ecosystem Maturity | 56 | `S` | 100% honest young-ecosystem score (up from 38 in v1.1.0): reflects real artifacts (action.yml, server.json, safe Rust crate 10/10, C99/Node examples, 4 live private Alien repo rollouts, 71.32% self-mutation on 1,855 mutants). Brand-new v2.0.0 does NOT match 10+ years of PITest (96) / StrykerJS (92) / JUnit (98) / Vitest (95) adoption. |

### Key Measured Numbers Cross-Checked by `--check`

- **Real-Corpus Balanced BST Schemata Compile (15 Families)**: `71/71` (`100.00%`, `0` fail across `alien-pit`, `dllm-alien`, `alien-candle`; `497/497` R1 matrix compiles; `71,366` R1 sites / `73,971` R3 sites; `2,548` BST dispatch nodes).
- **Sound Equivalent-Mutant Pruning**: `694` real equivalents pruned across `2,195` files (`2,774,099` sites, `0` false positives).
- **Coverage Instrumentation**: `71/71` files compiled (`3,889` functions instrumented).
- **Self-Mutation Dogfooding (`lib/pit_core.aln`, `--kinds fast`)**: `1,855` mutants, `1,301` killed, `22` timeout, `532` survived, `0` unviable (`71.32%`, `+17.19 pp` vs `v1.1.0` `54.13%` on `702` mutants; `cond_neg=88.92%`, `boundary=45.02%`).
- **Scale & Complexity (`-O2`)**: parens `D=50,000` `12.67 ms`, `10K` lines `21.89 ms`, `diff16k` `0.87 ms`, `filter 10k x 16k` `2.34 ms`, `2,000`-mutant HTML `31 ms`, `9 MiB` MCP reject `13.6 ms` min / `27.9 ms` med (down from `1096.5 ms`).
- **Zero-Import WASM v3**: `12` exports, `116,709 B` (`113.97 KiB` raw), `46,500 B` (`45.41 KiB` gz9) < `128 KiB` budget (R7 pre-R9: `114,105 B`), `0` host imports, `0` traps, `0 KiB` 500x reuse delta, `196/196` checks PASS.
- **C99 C-ABI v3 & Safe Rust Crate**: `13` symbols, `159/159` strict C99 PASS, `159/159` ASan/UBSan PASS (`0` errors), `10/10` Rust `cargo test` PASS.
- **Red-Team Security Closure (Round 9)**: `17/17` independent audit findings closed (`2` CRIT, `8` HIGH, `5` MED, `2` LOW).

## Reproducibility & Fail-Closed Drift Gate

```sh
node tools/compare_mutation_frameworks.mjs
node tools/compare_mutation_frameworks.mjs --check
```
