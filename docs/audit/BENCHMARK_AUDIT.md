# Benchmark audit

| Benchmark | Purpose / strategies | Inputs and no-lookahead | Evidence / limitation |
|---|---|---|---|
| Compliance | 43 source-pinned expected outcomes across six local dry-run operations | curated corpus, no external submission | CLI twice: 43/43, 0 false accepts/rejects, 18/18 rules, 6/6 ops; validation benchmark not product behavior |
| Appointment | appointment-aware versus agnostic route planning across 30 seeds × three congestion levels | deterministic synthetic scenarios and held-out fixture timing | CLI produced JSON/CSV artifact; fairness is covered by domain tests, but no independent external dataset |
| Fleet | baseline/greedy/local/fleet plan functions in `benchmark.ts` and UI | deterministic fixtures / local OR-Tools | no package CLI script; UI-oriented benchmark needs separate reproducible command |
| Opportunity | reactive/preemptive comparisons in `benchmark.ts` and UI | ScenarioEvents enforce actual-load handoff in runtime path | no package CLI script; UI batch is only 10×3 |
| Physical | `runPhysicalLoadabilityBenchmark` in domain/UI | synthetic cargo/bay fixture | no package CLI script or checked artifact |

Repeated compliance output was semantically identical. Appointment artifact was freshly written. Do not present fleet/opportunity/physical benchmark numbers as independently CLI-reproduced until scripts/artifacts exist.
