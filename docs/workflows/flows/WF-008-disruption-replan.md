# WF-008 — Vehicle disruption and replan

## Purpose

Recover from cancellation, pickup delay or vehicle unavailability without stale operational assignment.

## Primary Role / Entry Point

Operations → Dispatch → Trip exceptions.

## Preconditions

Accepted bundle or applied operational trip.

## Happy Path — Step by Step

1. Choose Vehicle unavailable; `disrupt` marks original vehicle unavailable and selects a real replacement only if one exists.
2. `reoptimizeWithGateway` runs the locked load set on the replacement.
3. Overlapping old trips are removed, replacement OperationalTrip becomes active, and stale physical placements are cleared.
4. An exception/activity entry is created; EWB Part-B review is surfaced rather than silently rewritten.

## State Transition Diagram

```mermaid
flowchart LR
 Assigned --> Unavailable --> Reoptimize --> ReplacementTrip --> PartBStale
```

## Failure / Recovery / Persistence

No feasible replacement gives an optimizer explanation, never a fake truck. Cancellation/delay use the same replan route. Replacement manifest survives reload; exceptions can be acknowledged/resolved.

## Final Verified Behavior

**REAL LOCAL PRODUCT STATE + LOCAL OPTIMIZER RESULT.** Browser replan/reload and compliance freeze tests verify replacement/stale-recovery cascade.

## Demo Value / Duration / Status

HIGH, ~25 seconds; follows WF-003/WF-004. **VERIFIED.**

