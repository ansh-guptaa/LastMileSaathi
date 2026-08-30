# WF-007 — Prepared return opportunity with no-lookahead

## Purpose

Treat a forecast as a signal, not as bookable freight.

## Primary Role

Fleet operator; Operations also permitted.

## Preconditions / Entry Point

Reset → Opportunity intelligence with an available selected vehicle.

## Happy Path — Step by Step

1. Select corridor/departure and Prepare; `prepareOpportunity` creates a PREPARED record and changes no freight commitment.
2. Optionally create a planned return `RouteIntent`.
3. Advance ScenarioClock; only `advanceScenarioTo` materializes due fixture events as actual `LoadRequest`s.
4. Automatic evaluation filters actual compatible loads and asks the local optimizer for a recommendation; Fleet acceptance remains manual.

## State Transition Diagram

```mermaid
flowchart LR
 Forecast[Synthetic forecast] --> Prepared[PreparedOpportunity]
 Prepared --> Clock[ScenarioClock event]
 Clock --> Actual[Actual LoadRequest]
 Actual --> Recommendation[Local optimizer recommendation]
```

## Alternate / Failure / Recovery

Cancellation, expiry, unavailable vehicle, no materialized compatible load and optimizer failure each record an honest outcome. Forecast data never reaches candidate generation.

## Reload / Reset / Export / Role / Mobile

Prepared records/outcomes persist; Reset clears them. Fleet/Operations can act; other roles cannot. Responsive surface sampled.

## Verification Evidence / Final Behavior

`opportunity.test.ts`, parity benchmark tests and browser execution. **SYNTHETIC FORECAST + LOCAL OPTIMIZER RESULT.**

## Demo Value / Duration / Status

HIGH, ~25 seconds, starts reset: YES, splice into WF-003. **VERIFIED.**

