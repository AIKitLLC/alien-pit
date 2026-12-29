# 24-Axis Multi-Level Benchmark Matrix: `alien-pit v1.1.0` vs. 10 Mutation & Test Frameworks

> **Generated deterministically by** `tools/compare_mutation_frameworks.mjs` | **JSON SSOT**: `benchmarks/mutation_matrix_24axes.json` (mirrored byte-identically at `site/benchmarks/mutation_matrix_24axes.json`).

## Executive Summary

This report evaluates **`alien-pit v1.1.0`** against **10 real mutation testing and test/coverage frameworks** (`11` tools total) across **24 criteria grouped into 5 high-level pillars** (`0..100` per criterion) under **4 multi-level weighted profiles** (each summing to exactly `100.00%` / `10,000 bps`).

- **Strict Anti-Fabrication Provenance (`264` total cells)**: **`M=14`** (locally measured on `alien-pit`) / **`S=10`** (locally source/spec verified on `alien-pit`) / **`R=240`** (publicly documented external competitor capabilities — **not** locally executed competitor benchmarks).
- **Balanced 24-Axis (`balanced_24axes`)**: `alien-pit v1.1.0` ranks **#1** (**86.88 / 100**), ahead of `StrykerJS 8+` (73.87) and `Stryker.NET 4+` (72.01) due to strong Agentic DX (MCP, JSON Schema, discovery) and Portability/WASM/C-ABI scores.
- **Agentic ADE (`agentic_ade`)**: `alien-pit v1.1.0` ranks **#1** (**91.93 / 100**), leading by **+27.03** points where native MCP, structured contracts, and ratchet gating dominate.
- **Enterprise Mainstream CI (`enterprise_mainstream_ci`) — Honest Deficits**: **StrykerJS 8+ (#1, 87.19)** and **PITest 1.17+ (#2, 86.59)** (plus **Stryker.NET 4+ #3, 84.29**) rank strictly ahead of `alien-pit v1.1.0` (**#4, 76.25**). In mature JVM/JS/.NET enterprise CI pipelines, `alien-pit v1.1.0` honestly trails on Ecosystem Maturity (`A24: 38 vs 96/92`), Automatic Per-Test Coverage Selection (`A11: 68 vs 96/94`), Advanced Mutators (`A02: 82 vs 92/94`), Single-Load Schemata (`A07: 88 vs 97/95`), and Interactive SPA Dashboards (`A23: 82 vs 86/96`).
- **Edge, Embedded & Security-First (`edge_security_embedded`)**: `alien-pit v1.1.0` ranks **#1** (**92.59 / 100**) thanks to zero-import WASM (`77,457 B` raw / `32,752 B` gz9), ASan/UBSan-clean C99 C-ABI v2, `--caps none` purity, and `63/63` (`100%`) compile viability.
- **Non-Mutation Baselines (`JUnit 5 + JaCoCo`, `Vitest + v8 Coverage`)**: Both score `98` / `95` on Ecosystem Maturity and excel on test parallelism and coverage reports, yet score `0` on mutation-specific axes (`A01`, `A02`, `A03`, `A05`, `A07`, `A17`) — illustrating why line/branch coverage alone cannot measure assertion strength.

## Methodology, Weighting Formula & Honest Caveats

### Scoring & Multi-Level Weighting

For each profile $p$ and tool $t$, weights $w_{p,i}$ are stored in integer basis points (`1% = 100 bps`, $\sum_{i=1}^{24} w_{p,i} = 10{,}000\text{ bps} = 100.00\%$), and every criterion $s_{t,i} \in [0, 100]$:

$$S_p(t) = \frac{1}{10{,}000} \sum_{i=1}^{24} w_{p,i} \cdot s_{t,i}$$

### Provenance Taxonomy & Caveats (Anti-Fabrication Policy)

| Tag | Count | Meaning |
| --- | ---: | --- |
| **`M`** | **14** | Measured locally on alien-pit (repo benchmarks, corpus compiles, test suites, WASM/binary measurements). |
| **`S`** | **10** | Spec/source verified directly in this repository (alien-pit source, JSON Schema, C-ABI header, MCP server, workflows). |
| **`R`** | **240** | Publicly documented competitor capability (external official docs/manuals/release notes — NOT a local competitor benchmark run). |
| **Total** | **264** | `11 tools × 24 criteria` |

**Important Caveats**:

1. **Asymmetric Measurement Scope**: All `M` (`14`) and `S` (`10`) cells belong exclusively to `alien-pit v1.1.0`, grounded in local artifacts in this repository (`benchmarks/redteam_hardening_vitals.json`, `benchmarks/self_mutation_pit_core.json`, `benchmarks/dllm_hotspot_scan.json`, `lib/pit_core.aln`, `include/alien_pit.h`, `mcp/server.mjs`, `build/alien-pit.wasm`). All `240` competitor cells are tagged **`R`** — scored conservatively from official documentation, manuals, and release notes, **not** from local execution of those 10 external tools.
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
| #1 | **alien-pit v1.1.0** | Alien | Mutation | **86.88** | 0.00 | 90.00 | 85.45 | 96.36 | 96.50 | 61.50 |
| #2 | StrykerJS 8+ | JavaScript / TypeScript | Mutation | 73.87 | -13.01 | 90.83 | 90.23 | 46.82 | 44.00 | 93.00 |
| #3 | Stryker.NET 4+ | C# / .NET | Mutation | 72.01 | -14.87 | 89.50 | 88.59 | 45.82 | 43.00 | 88.00 |
| #4 | PITest 1.17+ | Java / JVM | Mutation | 71.89 | -14.99 | 91.17 | 90.23 | 42.18 | 38.50 | 92.00 |
| #5 | Mull 0.22+ | C / C++ | Mutation | 63.21 | -23.67 | 83.33 | 76.68 | 40.45 | 38.50 | 70.50 |
| #6 | cargo-mutants 25+ | Rust | Mutation | 63.00 | -23.88 | 84.00 | 61.64 | 46.36 | 45.75 | 73.50 |
| #7 | Mutmut 3+ | Python | Mutation | 59.96 | -26.92 | 77.33 | 73.00 | 38.45 | 36.00 | 69.50 |
| #8 | gremlins 0.5+ | Go | Mutation | 56.78 | -30.10 | 72.67 | 61.09 | 39.55 | 47.50 | 60.00 |
| #9 | Cosmic Ray 8+ | Python | Mutation | 54.57 | -32.31 | 72.33 | 60.95 | 37.27 | 35.50 | 62.00 |
| #10 | Vitest + v8 Coverage | JavaScript / TypeScript | Coverage Baseline | 48.94 | -37.94 | 15.50 | 68.27 | 35.82 | 48.00 | 91.50 |
| #11 | JUnit 5 + JaCoCo | Java / JVM | Coverage Baseline | 45.72 | -41.16 | 15.50 | 62.55 | 32.73 | 37.50 | 94.00 |

_P1–P5 columns show weighted pillar averages (0–100 scale within each pillar)._

### Profile: `agentic_ade` — Agentic Development Environment (ADE)

Prioritizes autonomous coding-agent workflows: Native MCP, JSON Schema contracts, agent discovery, ratchet gating (P3 36%), Portability & Security (P4 22%), and PR Incrementalism (P2 20%).

| Rank | Tool | Language | Category | Score (/100) | Δ Leader | P1 (16%) | P2 (20%) | P3 (36%) | P4 (22%) | P5 (6%) |
| ---: | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| #1 | **alien-pit v1.1.0** | Alien | Mutation | **91.93** | 0.00 | 91.00 | 86.65 | 96.28 | 96.45 | 69.33 |
| #2 | StrykerJS 8+ | JavaScript / TypeScript | Mutation | 64.90 | -27.03 | 90.75 | 89.40 | 47.11 | 45.18 | 93.33 |
| #3 | Stryker.NET 4+ | C# / .NET | Mutation | 63.68 | -28.25 | 89.75 | 88.30 | 46.00 | 44.45 | 88.67 |
| #4 | PITest 1.17+ | Java / JVM | Mutation | 61.88 | -30.05 | 91.50 | 89.00 | 42.33 | 39.82 | 90.67 |
| #5 | cargo-mutants 25+ | Rust | Mutation | 58.18 | -33.75 | 84.25 | 64.05 | 47.00 | 48.77 | 70.67 |
| #6 | Mull 0.22+ | C / C++ | Mutation | 56.48 | -35.45 | 85.00 | 75.90 | 40.89 | 39.55 | 71.33 |
| #7 | gremlins 0.5+ | Go | Mutation | 53.26 | -38.67 | 74.50 | 61.80 | 39.78 | 50.45 | 59.33 |
| #8 | Mutmut 3+ | Python | Mutation | 53.14 | -38.79 | 77.13 | 70.70 | 39.56 | 37.91 | 68.00 |
| #9 | Cosmic Ray 8+ | Python | Mutation | 49.54 | -42.39 | 72.13 | 62.10 | 37.78 | 37.00 | 64.00 |
| #10 | Vitest + v8 Coverage | JavaScript / TypeScript | Coverage Baseline | 45.25 | -46.68 | 17.44 | 70.00 | 33.89 | 49.27 | 90.33 |
| #11 | JUnit 5 + JaCoCo | Java / JVM | Coverage Baseline | 40.67 | -51.26 | 17.44 | 63.15 | 30.94 | 38.86 | 92.67 |

_P1–P5 columns show weighted pillar averages (0–100 scale within each pillar)._

### Profile: `enterprise_mainstream_ci` — Enterprise Mainstream CI/CD

Reflects established JVM/JS/.NET enterprise engineering priorities: Battle-Tested Ecosystem Maturity (A24 22%), Visual Dashboards & CI (P5 34%), Per-Test Coverage & Schemata Speed (P2 28%), and Deep Mutators (P1 26%).

| Rank | Tool | Language | Category | Score (/100) | Δ Leader | P1 (26%) | P2 (28%) | P3 (6%) | P4 (6%) | P5 (34%) |
| ---: | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| #1 | StrykerJS 8+ | JavaScript / TypeScript | Mutation | 87.19 | 0.00 | 91.35 | 91.36 | 56.67 | 48.33 | 92.82 |
| #2 | PITest 1.17+ | Java / JVM | Mutation | 86.59 | -0.60 | 91.12 | 91.57 | 50.33 | 43.33 | 93.06 |
| #3 | Stryker.NET 4+ | C# / .NET | Mutation | 84.29 | -2.90 | 89.65 | 89.29 | 55.33 | 48.33 | 87.53 |
| #4 | **alien-pit v1.1.0** | Alien | Mutation | **76.25** | -10.94 | 88.69 | 82.64 | 96.17 | 96.33 | 54.41 |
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
| #1 | **alien-pit v1.1.0** | Alien | Mutation | **92.59** | 0.00 | 91.91 | 88.75 | 96.25 | 96.50 | 69.33 |
| #2 | StrykerJS 8+ | JavaScript / TypeScript | Mutation | 65.09 | -27.50 | 90.95 | 88.63 | 49.50 | 44.00 | 93.33 |
| #3 | Stryker.NET 4+ | C# / .NET | Mutation | 63.75 | -28.84 | 90.05 | 86.88 | 48.33 | 43.00 | 88.67 |
| #4 | PITest 1.17+ | Java / JVM | Mutation | 62.25 | -30.34 | 92.05 | 89.38 | 44.33 | 38.50 | 90.67 |
| #5 | cargo-mutants 25+ | Rust | Mutation | 59.18 | -33.41 | 84.27 | 64.81 | 49.17 | 45.75 | 70.67 |
| #6 | Mull 0.22+ | C / C++ | Mutation | 57.82 | -34.77 | 86.27 | 77.88 | 43.00 | 38.50 | 71.33 |
| #7 | gremlins 0.5+ | Go | Mutation | 55.76 | -36.83 | 76.09 | 59.75 | 41.67 | 47.50 | 59.33 |
| #8 | Mutmut 3+ | Python | Mutation | 53.42 | -39.17 | 77.45 | 72.00 | 41.17 | 36.00 | 68.00 |
| #9 | Cosmic Ray 8+ | Python | Mutation | 49.86 | -42.73 | 72.64 | 60.38 | 39.67 | 35.50 | 64.00 |
| #10 | Vitest + v8 Coverage | JavaScript / TypeScript | Coverage Baseline | 45.16 | -47.43 | 16.91 | 66.13 | 36.00 | 48.00 | 90.33 |
| #11 | JUnit 5 + JaCoCo | Java / JVM | Coverage Baseline | 39.56 | -53.03 | 16.91 | 61.50 | 32.83 | 37.50 | 92.67 |

_P1–P5 columns show weighted pillar averages (0–100 scale within each pillar)._

## Honest Head-to-Head: Where `alien-pit v1.1.0` Leads vs. Trails PITest & StrykerJS

### `alien-pit v1.1.0` vs. PITest 1.17+

- **Leads on 14 axes** | **Trails on 9 axes** | **Ties on 1 axis**

**Where `alien-pit v1.1.0` honestly TRAILS PITest 1.17+ (ranked by largest deficit):**

| Axis | Pillar | `alien-pit v1.1.0` | PITest 1.17+ | Gap |
| --- | --- | ---: | ---: | ---: |
| A24: Ecosystem Maturity | P5 | 38 | 96 | -58.00 |
| A11: Per-Test Coverage | P2 | 68 | 96 | -28.00 |
| A02: Advanced Mutators | P1 | 82 | 92 | -10.00 |
| A07: Schemata / Bytecode | P2 | 88 | 97 | -9.00 |
| A10: History Cache | P2 | 84 | 92 | -8.00 |
| A08: Parallel & Isolation | P2 | 86 | 90 | -4.00 |
| A23: Visual HTML Reports | P5 | 82 | 86 | -4.00 |
| A01: Core Mutators | P1 | 92 | 94 | -2.00 |
| A22: CI/CD & SARIF 2.1.0 | P5 | 88 | 90 | -2.00 |

**Where `alien-pit v1.1.0` LEADS PITest 1.17+ (top structural advantages):**

| Axis | Pillar | `alien-pit v1.1.0` | PITest 1.17+ | Advantage |
| --- | --- | ---: | ---: | ---: |
| A19: Offline WASM / Edge | P4 | 98 | 0 | +98.00 |
| A13: Native MCP Server | P3 | 97 | 0 | +97.00 |
| A15: Agent Discovery | P3 | 98 | 10 | +88.00 |
| A18: Zero-Dep & Cold-Start | P4 | 97 | 32 | +65.00 |
| A20: Embeddable C-ABI | P4 | 96 | 48 | +48.00 |
| A17: Survivor Re-Verify | P3 | 94 | 64 | +30.00 |
| A14: JSON Schema Contract | P3 | 96 | 72 | +24.00 |
| A21: Security & Hardening | P4 | 95 | 74 | +21.00 |
| A09: Git-Diff / PR Scope | P2 | 95 | 78 | +17.00 |
| A12: O(N log N) Scale | P2 | 96 | 84 | +12.00 |
| A16: Ratchet & Exit Codes | P3 | 96 | 84 | +12.00 |
| A04: Semantic Awareness | P1 | 86 | 84 | +2.00 |
| A06: Timeout & Restore | P1 | 94 | 92 | +2.00 |
| A03: Compile Viability | P1 | 98 | 97 | +1.00 |

### `alien-pit v1.1.0` vs. StrykerJS 8+

- **Leads on 14 axes** | **Trails on 10 axes** | **Ties on 0 axes**

**Where `alien-pit v1.1.0` honestly TRAILS StrykerJS 8+ (ranked by largest deficit):**

| Axis | Pillar | `alien-pit v1.1.0` | StrykerJS 8+ | Gap |
| --- | --- | ---: | ---: | ---: |
| A24: Ecosystem Maturity | P5 | 38 | 92 | -54.00 |
| A11: Per-Test Coverage | P2 | 68 | 94 | -26.00 |
| A23: Visual HTML Reports | P5 | 82 | 96 | -14.00 |
| A02: Advanced Mutators | P1 | 82 | 94 | -12.00 |
| A07: Schemata / Bytecode | P2 | 88 | 95 | -7.00 |
| A08: Parallel & Isolation | P2 | 86 | 92 | -6.00 |
| A10: History Cache | P2 | 84 | 90 | -6.00 |
| A22: CI/CD & SARIF 2.1.0 | P5 | 88 | 92 | -4.00 |
| A01: Core Mutators | P1 | 92 | 95 | -3.00 |
| A04: Semantic Awareness | P1 | 86 | 88 | -2.00 |

**Where `alien-pit v1.1.0` LEADS StrykerJS 8+ (top structural advantages):**

| Axis | Pillar | `alien-pit v1.1.0` | StrykerJS 8+ | Advantage |
| --- | --- | ---: | ---: | ---: |
| A13: Native MCP Server | P3 | 97 | 0 | +97.00 |
| A19: Offline WASM / Edge | P4 | 98 | 10 | +88.00 |
| A15: Agent Discovery | P3 | 98 | 12 | +86.00 |
| A18: Zero-Dep & Cold-Start | P4 | 97 | 46 | +51.00 |
| A20: Embeddable C-ABI | P4 | 96 | 52 | +44.00 |
| A21: Security & Hardening | P4 | 95 | 68 | +27.00 |
| A17: Survivor Re-Verify | P3 | 94 | 72 | +22.00 |
| A12: O(N log N) Scale | P2 | 96 | 80 | +16.00 |
| A16: Ratchet & Exit Codes | P3 | 96 | 84 | +12.00 |
| A09: Git-Diff / PR Scope | P2 | 95 | 84 | +11.00 |
| A14: JSON Schema Contract | P3 | 96 | 86 | +10.00 |
| A03: Compile Viability | P1 | 98 | 92 | +6.00 |
| A06: Timeout & Restore | P1 | 94 | 90 | +4.00 |
| A05: Suppression & Ignores | P1 | 88 | 86 | +2.00 |

## Full 24-Axis × 11-Tool Score & Provenance Matrix

Each cell shows `score (provenance)` where `M` = locally measured, `S` = locally source/spec verified, `R` = publicly documented competitor capability.

### P1: Mutation Depth & Language Correctness (Balanced 24%)

| Axis | Bal% | alien-pit | PITest | StrykerJS | Stryker.NET | cargo-mut | Mull | Mutmut | CosmicRay | gremlins | JUnit5+JaCoCo | Vitest+v8 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **A01** Core Mutators | 4% | 92 (M) | 94 (R) | 95 (R) | 92 (R) | 82 (R) | 84 (R) | 82 (R) | 80 (R) | 78 (R) | 0 (R) | 0 (R) |
| **A02** Advanced Mutators | 4% | 82 (M) | 92 (R) | 94 (R) | 90 (R) | 84 (R) | 78 (R) | 80 (R) | 74 (R) | 62 (R) | 0 (R) | 0 (R) |
| **A03** Compile Viability | 4% | 98 (M) | 97 (R) | 92 (R) | 91 (R) | 84 (R) | 94 (R) | 82 (R) | 78 (R) | 84 (R) | 0 (R) | 0 (R) |
| **A04** Semantic Awareness | 4% | 86 (S) | 84 (R) | 88 (R) | 92 (R) | 80 (R) | 88 (R) | 58 (R) | 50 (R) | 68 (R) | 15 (R) | 15 (R) |
| **A05** Suppression & Ignores | 4% | 88 (S) | 88 (R) | 86 (R) | 84 (R) | 82 (R) | 72 (R) | 78 (R) | 72 (R) | 60 (R) | 0 (R) | 0 (R) |
| **A06** Timeout & Restore | 4% | 94 (M) | 92 (R) | 90 (R) | 88 (R) | 92 (R) | 84 (R) | 84 (R) | 80 (R) | 84 (R) | 78 (R) | 78 (R) |

### P2: Execution Speed & Incrementalism (Balanced 22%)

| Axis | Bal% | alien-pit | PITest | StrykerJS | Stryker.NET | cargo-mut | Mull | Mutmut | CosmicRay | gremlins | JUnit5+JaCoCo | Vitest+v8 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **A07** Schemata / Bytecode | 5% | 88 (M) | 97 (R) | 95 (R) | 93 (R) | 28 (R) | 91 (R) | 80 (R) | 25 (R) | 24 (R) | 0 (R) | 0 (R) |
| **A08** Parallel & Isolation | 4% | 86 (M) | 90 (R) | 92 (R) | 88 (R) | 92 (R) | 82 (R) | 80 (R) | 88 (R) | 82 (R) | 90 (R) | 94 (R) |
| **A09** Git-Diff / PR Scope | 4% | 95 (M) | 78 (R) | 84 (R) | 88 (R) | 90 (R) | 80 (R) | 52 (R) | 72 (R) | 76 (R) | 65 (R) | 84 (R) |
| **A10** History Cache | 3% | 84 (S) | 92 (R) | 90 (R) | 88 (R) | 48 (R) | 40 (R) | 70 (R) | 72 (R) | 44 (R) | 78 (R) | 82 (R) |
| **A11** Per-Test Coverage | 4% | 68 (S) | 96 (R) | 94 (R) | 90 (R) | 45 (R) | 76 (R) | 84 (R) | 58 (R) | 78 (R) | 88 (R) | 92 (R) |
| **A12** O(N log N) Scale | 2% | 96 (M) | 84 (R) | 80 (R) | 78 (R) | 82 (R) | 80 (R) | 66 (R) | 64 (R) | 74 (R) | 85 (R) | 88 (R) |

### P3: Agentic Development Environment (ADE) Readiness (Balanced 22%)

| Axis | Bal% | alien-pit | PITest | StrykerJS | Stryker.NET | cargo-mut | Mull | Mutmut | CosmicRay | gremlins | JUnit5+JaCoCo | Vitest+v8 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **A13** Native MCP Server | 6% | 97 (S) | 0 (R) | 0 (R) | 0 (R) | 0 (R) | 0 (R) | 0 (R) | 0 (R) | 0 (R) | 0 (R) | 0 (R) |
| **A14** JSON Schema Contract | 5% | 96 (S) | 72 (R) | 86 (R) | 84 (R) | 78 (R) | 76 (R) | 58 (R) | 68 (R) | 68 (R) | 68 (R) | 76 (R) |
| **A15** Agent Discovery | 4% | 98 (S) | 10 (R) | 12 (R) | 10 (R) | 14 (R) | 8 (R) | 10 (R) | 8 (R) | 10 (R) | 15 (R) | 20 (R) |
| **A16** Ratchet & Exit Codes | 4% | 96 (M) | 84 (R) | 84 (R) | 86 (R) | 82 (R) | 70 (R) | 66 (R) | 64 (R) | 76 (R) | 80 (R) | 82 (R) |
| **A17** Survivor Re-Verify | 3% | 94 (M) | 64 (R) | 72 (R) | 68 (R) | 82 (R) | 66 (R) | 84 (R) | 64 (R) | 62 (R) | 0 (R) | 0 (R) |

### P4: Portability, Purity & Security (Balanced 16%)

| Axis | Bal% | alien-pit | PITest | StrykerJS | Stryker.NET | cargo-mut | Mull | Mutmut | CosmicRay | gremlins | JUnit5+JaCoCo | Vitest+v8 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **A18** Zero-Dep & Cold-Start | 4% | 97 (M) | 32 (R) | 46 (R) | 44 (R) | 74 (R) | 38 (R) | 56 (R) | 44 (R) | 82 (R) | 35 (R) | 58 (R) |
| **A19** Offline WASM / Edge | 4% | 98 (M) | 0 (R) | 10 (R) | 8 (R) | 0 (R) | 0 (R) | 0 (R) | 0 (R) | 0 (R) | 0 (R) | 18 (R) |
| **A20** Embeddable C-ABI | 4% | 96 (M) | 48 (R) | 52 (R) | 46 (R) | 25 (R) | 54 (R) | 30 (R) | 38 (R) | 30 (R) | 45 (R) | 50 (R) |
| **A21** Security & Hardening | 4% | 95 (M) | 74 (R) | 68 (R) | 74 (R) | 84 (R) | 62 (R) | 58 (R) | 60 (R) | 78 (R) | 70 (R) | 66 (R) |

### P5: Reporting, CI/CD & Ecosystem Maturity (Balanced 16%)

| Axis | Bal% | alien-pit | PITest | StrykerJS | Stryker.NET | cargo-mut | Mull | Mutmut | CosmicRay | gremlins | JUnit5+JaCoCo | Vitest+v8 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **A22** CI/CD & SARIF 2.1.0 | 4% | 88 (S) | 90 (R) | 92 (R) | 88 (R) | 76 (R) | 74 (R) | 66 (R) | 66 (R) | 68 (R) | 92 (R) | 90 (R) |
| **A23** Visual HTML Reports | 4% | 82 (S) | 86 (R) | 96 (R) | 92 (R) | 54 (R) | 72 (R) | 64 (R) | 70 (R) | 48 (R) | 88 (R) | 86 (R) |
| **A24** Ecosystem Maturity | 8% | 38 (S) | 96 (R) | 92 (R) | 86 (R) | 82 (R) | 68 (R) | 74 (R) | 56 (R) | 62 (R) | 98 (R) | 95 (R) |

## Local Grounding Ledger (`alien-pit v1.1.0` Only)

Every `M` and `S` score for `alien-pit v1.1.0` is anchored to verified local artifacts in this repository:

| Axis | Score | Tag | Verified Local Evidence |
| --- | ---: | :---: | --- |
| **A01** Core Mutators | 92 | `M` | 6 core families (boundary, cond_neg, arith, bitwise, bool_const, branch); 27,254 sites across 63 real files. |
| **A02** Advanced Mutators | 82 | `M` | v1.1.0 adds eq_neg (3,701), const_num (10,693), return_val (1,698) = 43,346 total across 63 files (252/252 isolated compiles); lacks void-call & OO/async/match-arm mutators. |
| **A03** Compile Viability | 98 | `M` | Measured 63/63 (100.0%) Schemata wave-1 compile across alien-pit (4/4), dllm-alien (23/23), alien-candle (36/36); 0% unviable across all live runs (0/702, 0/73, 0/16, 0/22). |
| **A04** Semantic Awareness | 86 | `S` | Skips if-narrowing conditions, defmacro/quote, formal contracts (requires/ensures/invariant), tuple (at tup 0) index, linear !strbuf returns; no compiler-plugin HM type oracle. |
| **A05** Suppression & Ignores | 88 | `S` | Scoped `; pit:ignore`, `; pit:ignore[kind,...]`, `; pit:ignore-next-line[...]` with O(log N) resolution and report accounting; no automatic ML/static equivalent-mutant pruner. |
| **A06** Timeout & Restore | 94 | `M` | Process-group kill(-pid, SIGKILL) caught 10/10 infinite loops in self_mutation_pit_core.json; atomic temp staging with auto-restore and 0 leaked files. |
| **A07** Schemata / Bytecode | 88 | `M` | Measured 5.93x speedup on math_mod.aln (7,266 ms -> 1,226 ms, 22 compiles -> 2 waves, 100% diff -u parity, 0 unschematable); wave-batched (16/wave), trails single-load bytecode/JS Schemata. |
| **A08** Parallel & Isolation | 86 | `M` | Measured --jobs 8 --stage-dir . with default excludes: 2.88x vs sequential, 1.90x vs unexcluded staging (702 mutants in 137.8 s); lacks multi-node cluster queue or CI --shard. |
| **A09** Git-Diff / PR Scope | 95 | `M` | Measured L=8,000 unified-diff parse in 4.0 ms (79.65x speedup); --diff-base/--diff/--lines/pit_scan_diff with combined-diff and git-quoted path support. |
| **A10** History Cache | 84 | `S` | v1.1.0 pure-core overflow-safe dual-32-bit FNV-1a (16-hex) content-hash cache (--history-file, --test-file); newly shipped, less CI mileage than PITest/Stryker history. |
| **A11** Per-Test Coverage | 68 | `S` | Honest gap: supports --in-process {IDS} wave execution and --fn scoping, but lacks an automatic per-test line-coverage matrix. |
| **A12** O(N log N) Scale | 96 | `M` | Measured adversarial stress: nested if D=8000 8.0 ms (443x), parens D=40000 12.0 ms (>1250x), WASM D=20000 30.63 ms (0 traps), dllm-alien 21 files / 9,331 mutants in 57 ms, O(M log M + L) HTML. |
| **A13** Native MCP Server | 97 | `S` | Dual first-party MCP servers: pure-Alien native binary `alien-pit mcp` (0 Node, 0 WASM) + zero-import WASM `mcp/server.mjs` (7 tools, 4 resources, 2 prompts, `fields` projection). |
| **A14** JSON Schema Contract | 96 | `S` | JSON Schema Draft 2020-12 (`report-v2.schema.json`) with `source_line`, `repro_hint`, 9-family `by_kind`, `unviable_rate_bps`, `all_unviable`, and `baseline` delta. |
| **A15** Agent Discovery | 98 | `S` | Ships full ADE discovery bundle: `llms.txt`, `llms-full.txt`, `AGENTS.md`, `CLAUDE.md`, `skills/alien-pit/SKILL.md`, `.well-known/agent.json`, and 5-client `docs/mcp-configs.json`. |
| **A16** Ratchet & Exit Codes | 96 | `M` | Verified 31/31 E2E gate (`repro.sh`): deterministic 0/1/2 exit codes, `--min-score-bps`, `--baseline` + `--max-drop-bps` ratchet, fail-closed `all_unviable`. |
| **A17** Survivor Re-Verify | 94 | `M` | Every survivor emits copy-pasteable `repro_hint` (`--lines N --kinds K`) + sub-10 ms `pit_apply_mutant` + targeted `--lines`/`--fn`/`--in-process` verification. |
| **A18** Zero-Dep & Cold-Start | 97 | `M` | Pure `--caps none` leaf (0 imports), 433,848 B native CLI, 77,457 B raw (32,752 B gz9) WASM, 0 Python, 0 npm runtime deps, sub-10 ms cold start. |
| **A19** Offline WASM / Edge | 98 | `M` | Measured `build/alien-pit.wasm`: 77,457 B (75.64 KiB raw / 31.98 KiB gz9) < 128 KiB budget, 0 host imports, 0 traps, 0 KiB 500x reuse delta, 83/83 checks PASS, offline browser playground. |
| **A20** Embeddable C-ABI | 96 | `M` | C99 C-ABI v2 (`include/alien_pit.h`, `libpit.a` 214 KiB, `libpit.dylib` 236 KiB, 7 symbols); 72/72 strict C99 & 72/72 ASan/UBSan PASS (0 errors). |
| **A21** Security & Hardening | 95 | `M` | `--caps none` pure core, 0 WASM host imports, 0 ASan/UBSan errors, 0 OOB/traps, strict HTML XSS escaping (&<>"'), shell/git injection guards, symlink/pipe isolation, 0 path leaks. |
| **A22** CI/CD & SARIF 2.1.0 | 88 | `S` | Native SARIF 2.1.0 (`version: 1.1.0`, 9 rules + snippets), GitHub Actions `ci.yml` & `pages.yml`; lacks hosted SaaS dashboard or SonarQube plugin. |
| **A23** Visual HTML Reports | 82 | `S` | v1.1.0 zero-CDN dark-mode standalone HTML (8 KPI cards, 9-family table, O(M log M + L) line-annotated source + inline `repro_hint`), Markdown & hotspot scan; trails Stryker interactive SPA. |
| **A24** Ecosystem Maturity | 38 | `S` | Honest gap: brand-new v1.1.0 targeting the Alien language with early community adoption versus decade-old JVM/JS/.NET/Rust/Python ecosystems. |

### Key Measured Numbers Cross-Checked by `--check`

- **Real-Corpus Schemata Compile**: `63/63` (`100.00%`, `0` fail across `alien-pit`, `dllm-alien`, `alien-candle`; `43,346` discovered sites across 9 families; `252/252` isolated new-family compiles).
- **Self-Mutation Dogfooding (`lib/pit_core.aln`)**: `702` mutants, `370` killed, `10` timeout, `322` survived, `0` unviable (`54.13%` in `137795 ms`).
- **Hotspot Scan (`dllm-alien`)**: `21` files, `9,331` mutants scanned in `57 ms`.
- **1-Compile Schemata Speedup (`math_mod.aln`)**: `5.93x` (`7266 ms` / `22` compiles -> `1226 ms` / `2` waves, exact `diff -u` parity).
- **Zero-Import WASM (`v1.1.0`)**: `77,457 B` (`75.64 KiB` raw), `32,752 B` (`31.98 KiB` gz9) < `128 KiB` budget, `0` host imports, `0` traps, `0 KiB` 500x reuse delta, `83/83` checks PASS.
- **C99 C-ABI v2**: `7` symbols, `72/72` strict C99 PASS, `72/72` ASan/UBSan PASS (`0` errors).

## Reproducibility & Fail-Closed Drift Gate

```sh
node tools/compare_mutation_frameworks.mjs
node tools/compare_mutation_frameworks.mjs --check
```
