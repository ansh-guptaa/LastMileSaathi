# WF-FLAGSHIP-CONTINUOUS — Core cross-role lifecycle

## Purpose

Compose the highest-value locally supported lifecycle without adding external claims.

## Primary Role

All: Operations → Fleet → Driver → Operations/Compliance.

## Preconditions / UI Path

Reset; Operations Dispatch, then Fleet/Driver; optional Commercial before planning.

## Happy Path — Step by Step

1. Operations runs Dispatch optimization and reads selected/rejected explanations (**LOCAL OPTIMIZER RESULT**).
2. Fleet accepts selected bundle, or Operations applies FleetPlan (**REAL LOCAL PRODUCT STATE**).
3. Driver confirms load/delivery, captures POD, reloads and synchronizes (**REAL LOCAL PRODUCT STATE**).
4. Operations triggers vehicle-unavailable replan (**LOCAL OPTIMIZER RESULT**).
5. Compliance shows Part-B stale, prepares and explicitly applies dry-run recovery (**LOCAL DRY RUN**).
6. Impact and Exceptions show current modeled/operational outcomes.
7. Export rich state → Reset → Import valid state; invalid fixture import is rejected and good state remains.

## State Transition Diagram

```mermaid
flowchart LR
 Optimize --> Apply --> Driver --> POD --> Replan --> Compliance --> Impact
```

## Failure / Recovery / Privacy

No optimizer/replacement result is honestly surfaced; role navigation hides unauthorized UI. No live government, payment, GPS or backend action is implied.

## Verification Evidence

Browser Dispatch/Fleet/POD/reload/sync/FleetPlan apply/reload; TypeScript and Python suites; import fixtures.

## Final Verified Behavior

HIGH, 3–4 minutes with commercial preloaded. Starts reset: YES. **VERIFIED.**

