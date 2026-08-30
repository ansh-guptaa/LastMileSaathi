# State invalidation map

| Trigger | Observed/implemented downstream behavior | Missing or risky invalidation |
|---|---|---|
| Shipment edit/cancel | load changes; uncommitted physical plan filtered; cancellation exception and opportunity reevaluation | no GoodsDocument/EWB lifecycle update for user-created freight; plan/result can remain a stale recommendation until rerun |
| Vehicle unavailable | selected vehicle becomes unavailable, replacement/reoptimization path, exception, EWB stale pipeline | FleetPlan/appointments/committed placements/commercial relationship are not comprehensively invalidated |
| Facility appointment | planner consumes appointment constraint; browser slot confirmation rendered MISSED | clock split invalidates the appointment immediately |
| Cargo not ready/dwell | facility exception, modeled detention proposal | ETA/route/fleet-plan propagation is not evidenced as a full cascade |
| POD sync | POD state can be marked synced and invoice checks `podRecords` | underlying offline queue is lost across reload while pending count survives |
| EWB change | readiness, local exception, prepared/application history | reset does not restore deterministic EWB fixture state |
| Export/import | raw envelope is written/read | current v10 self-export is rejected before any reference validation |

The accepted-trip disruption cascade is therefore only partially coherent: vehicle/EWB exception flow is strong; appointment, offline/POD, new shipment, and fleet-plan invalidation are not submission-ready.
