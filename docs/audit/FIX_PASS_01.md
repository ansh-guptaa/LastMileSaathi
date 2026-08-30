# Fix pass 01

## Closed findings

| Finding | Root cause | Repair | Regression evidence |
| --- | --- | --- | --- |
| P0-1 | Session writer emitted schema 10 while import allowed only 2–9. | One v10 schema constant, serializer and structural reference validator. | `product.test.ts`, `reliability.test.ts` |
| P0-2 | Offline count persisted separately from the in-memory queue. | Persist queue entries, restore queue on mount, snapshot on enqueue/sync/reset. | `reliability.test.ts` |
| P1-1 | Appointment timestamps used wall time against scenario windows. | Appointment lifecycle and facility dwell use `scenarioTime`. | `reliability.test.ts` |
| P1-2 | Reset skipped compliance, POD and queue state. | Reset restores fixture compliance state and clears all mutable evidence/history/queue state. | typecheck plus browser reset path |
| P1-3 | User-created shipment had no truthful document lifecycle. | Explicit `INCOMPLETE` document readiness, with required source fields shown in Compliance; no GST, tax, HSN or invoice is fabricated. | `product.test.ts` |
| P1-4 | POD could be captured after pickup and was not shown on the driver surface. | POD now requires `delivered`; evidence is visible in Driver and shipment detail; capture does not advance delivery. | browser flow |
| P1-5 | Drawer defaults used wall time. | Shared defaults derive from `scenarioTime`. | `product.test.ts` |
| P2 | Fleet users saw an enabled Apply action that authorization denied; application left an old driver assignment. | Operations-only Apply UI; fleet sees approval state. Applying recommendations invalidates stale driver assignment/acceptance/placements. | `fleetPlanning.test.ts`, browser role check |

## Validation

- `npm run typecheck`
- `npm test` — 18 files, 99 tests
- `npm run lint`
- `npm run build`
- `npm run optimizer:test` — 4 tests
- `npm run benchmark:appointments`
- `npm run benchmark:compliance` — 43/43 matched, 0 false accepts/rejects

## Retest status

P0 remaining: 0  
P1 remaining: 0  
Demo-critical P2 remaining: 0  

`READY-FOR-AUDIT-RETEST: YES`
