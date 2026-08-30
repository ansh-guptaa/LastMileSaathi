# Cross-workflow cascades

```mermaid
flowchart LR
  A[Operations applies FleetPlan] --> B[OperationalTrip]
  B --> C[Selected bundle / Driver manifest]
  C --> D[Physical plan]
  C --> E[Movement-document readiness]
  C --> F[Facility appointment constraints]
  G[Vehicle unavailable] --> H[Reoptimizer]
  H --> I[Replacement trip]
  I --> J[Part-B stale local dry-run]
  J --> K[Prepared then APPLIED_DEMO recovery]
```

Verified cascade rules:

- Shipment edit removes uncommitted physical-plan versions; cancellation updates shipment/document-readiness and creates/reconciles an exception.
- FleetPlan application materializes one durable trip per assigned vehicle, marks mutable loads accepted, chooses a Driver-ready active trip and regenerates its physical plan.
- Vehicle-unavailable replanning retires overlapping/old assignments, selects a replacement when feasible, resets obsolete placements and exposes the compliance review need.
- Pickup commits feasible placements; delivery creates a POD_MISSING exception; captured POD resolves it and creates OFFLINE_SYNC_PENDING until sync.
- Confirmed appointments feed optimizer constraints; excess dwell creates a modeled detention adjustment and exception.
- Operational vehicle changes never silently rewrite EWB Part B: sync marks it stale; prepare is non-mutating; explicit local apply recovers it.

