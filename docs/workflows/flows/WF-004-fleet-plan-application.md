# WF-004 — FleetPlan application

## Purpose

Commit an Operations-approved global plan into durable operational trips.

## Primary Role / Supporting Roles

Operations applies; Fleet reviews; Driver receives manifest.

## Preconditions / Entry Point

Fleet planning after a generated plan.

## Happy Path — Step by Step

1. Operations runs planner and inspects assignments/unassigned reasons.
2. Operations clicks Apply plan; `applyFleetPlanRecommendations` accepts mutable assigned loads and materializes unique `OperationalTrip`s.
3. Scenario selects an active trip, constructs a Driver-facing bundle and recomputes the physical plan.

## Failure / Recovery / Persistence

Fleet role cannot apply. Duplicate assignments are rejected by materialization; no mutable assignment gives a notice. Trips/loads/recomputed plan persist and reload.

## Cross-System Effects

FleetPlan → OperationalTrip → Driver manifest → Load plan → EWB operational vehicle projection.

## Verification Evidence / Status

Browser generate/apply/reload; `reliability.test.ts`. **REAL LOCAL PRODUCT STATE; HIGH; ~20s; VERIFIED.**

