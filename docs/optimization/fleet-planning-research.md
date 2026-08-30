# Fleet planning research and formulation

## Research conclusion

OR-Tools models fleet routing with vehicle, capacity, time-window and pickup-delivery constraints; pickup and delivery must be assigned to the same vehicle and ordered by precedence. Its documentation also cautions that routing is combinatorial and may return feasible rather than proven-optimal solutions at larger sizes. The corresponding product pattern in mature TMS platforms is capacity-aware load planning with carrier commitments and auditability, rather than automatic reassignment of committed freight.

For LastMileSaathi, a direct global VRP would duplicate the already verified per-return-route feasibility engine. The adopted decomposition is therefore:

1. Generate constraint-valid, bounded pickup/delivery bundle candidates separately for every eligible return route.
2. Solve a global weighted set-packing problem over those candidates.
3. Expose selected route bundles as proposals; carrier acceptance remains a separate workflow.

This keeps capacity-at-every-stop, cargo compatibility, time windows, service time, detour and economics inside the existing tested route evaluator. The global model adds: at most one bundle per vehicle/route intent and at most one bundle per load.

## Policy

Hard constraints are never relaxed: availability, cancelled/picked-up/accepted commitment status, vehicle body compatibility, capacity, pickup-before-delivery, time windows, route horizon, detour, and positive contribution.

The integer CP-SAT objective is a deterministic weighted business score: positive carrier contribution is primary; recovered capacity-km and fulfilled priority are rewarded; detour is penalized; service slack resolves operationally close alternatives. It intentionally does not optimize raw load count alone.

Candidate safety: hard eligibility filtering occurs before candidate generation; bundle size stays bounded at the established four loads; each vehicle is deterministically capped to its top candidates; the global solver has a short time limit and reports `OPTIMAL`, `FEASIBLE`, or `TIME_LIMITED` honestly.

## Commitment rule

Recommendations and proposed assignments are mutable. Carrier-accepted and picked-up shipments are excluded from a new fleet planning cycle; picked-up freight is never reassigned. A vehicle becoming unavailable can only cause proposals to be replaced or left unassigned.

Sources: [OR-Tools VRP](https://developers.google.com/optimization/routing/vrp), [OR-Tools pickup/delivery](https://developers.google.com/optimization/routing/pickup_delivery), [OR-Tools time windows](https://developers.google.com/optimization/routing/vrptw), [OR-Tools routing limitations](https://developers.google.com/optimization/routing?hl=en), [Uber Freight TMS planning](https://insights.uberfreight.com/hubfs/UF%20TMS%20eBook%201.pdf?hsLang=en).
