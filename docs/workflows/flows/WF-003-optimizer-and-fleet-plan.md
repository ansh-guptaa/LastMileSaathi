# WF-003 — Explainable optimization and FleetPlan application

## Purpose
Turn feasible local candidates into a globally non-overlapping operational assignment.
## Primary Role
Operations; Fleet accepts/reviews.
## Preconditions / Entry Point
Reset; Operations → Dispatch or Fleet planning; local optimizer on port 8787.
## Happy Path — Step by Step
1. Click **Run optimization**. `optimizeBackhaulWithGateway` checks route/capacity/time/cargo/physical/appointment rules, calls CP-SAT, then exposes selected/rejected explanations.
2. Fleet may **Accept selected bundle**; mutable selected loads become accepted and the Driver manifest is ready.
3. For global planning, Operations → Fleet planning → **Run planner**. Per-vehicle candidates are passed to fleet CP-SAT set packing.
4. Inspect vehicle/load “why not” explanation, then **Apply plan**. `applyFleetPlanRecommendations` creates non-duplicated `OperationalTrip`s, accepted loads and a regenerated active physical plan.
## State Transition Diagram
```mermaid
flowchart LR
 A[Open loads] --> B[Feasible candidates]
 B --> C[CP-SAT selected bundle(s)]
 C --> D[FleetPlan]
 D --> E[OperationalTrip]
 E --> F[Driver manifest]
```
## Alternate / Failure / Recovery
Rejected loads show structured reason codes; HTTP failure reports optimizer unavailable. Fleet cannot apply a plan; only Operations can. An empty mutable application gets an honest notice.
## Reload / Cross-System Effects
Browser planner/apply/reload retained accepted active bundle/manifest; operational trip persistence is reference-validated. Cross-effects: trip → physical plan → Driver → movement-document projection → impact.
## Final Verified Behavior
**LOCAL OPTIMIZER RESULT / REAL LOCAL PRODUCT STATE.** No runtime selection heuristic substitutes for CP-SAT.
## Demo Value / Duration / Evidence
HIGH; ~40s; optimizer/fleetPlanning tests, Python solver tests, browser Dispatch and FleetPlan runs. Start reset: YES. Splice WF-005/WF-008/WF-010.
## Final Status
VERIFIED

