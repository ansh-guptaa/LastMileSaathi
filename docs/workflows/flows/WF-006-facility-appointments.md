# WF-006 — Facility appointment, dock and dwell

## Purpose

Coordinate a shipment stop against facility and dock constraints in ScenarioClock time.

## Primary Role

Shipper, Fleet or Operations request; Driver can see the operational appointment projection.

## Preconditions

Facilities screen with a non-cancelled load and selected vehicle.

## Entry Point

Facilities → Request pickup/delivery slot.

## Happy Path — Step by Step

1. `requestAppointment` creates REQUESTED from the shipment window and scenario time.
2. Find next slot invokes `findSlots`; the compatible dock/window becomes CONFIRMED.
3. Arrive, check in, assign dock, start service and complete service use guarded `transitionAppointment` calls.
4. `dwell` calculates a deterministic, modeled detention adjustment when free time is exceeded.

## State Transition Diagram

```mermaid
stateDiagram-v2
 REQUESTED --> CONFIRMED
 CONFIRMED --> ARRIVED
 ARRIVED --> WAITING
 WAITING --> AT_DOCK
 AT_DOCK --> LOADING
 AT_DOCK --> UNLOADING
 LOADING --> COMPLETED
 UNLOADING --> COMPLETED
```

## Alternate Valid Paths

Cargo-not-ready keeps the truck WAITING and records an exception.

## Failure / Rejection Paths

No compatible slot becomes RESCHEDULE_REQUIRED; invalid state transitions produce a notice.

## Recovery Paths

Choose a later compatible slot or resolve the operational exception.

## Reload Behavior

Appointments and scenario time persist; appointment risk is evaluated against ScenarioClock, never wall clock.

## Reset / Export / Role / Mobile

Reset removes appointments; export/import reference-validates facility, vehicle, trip and load. Narrow facility controls were sampled.

## Verification Evidence

`facility.test.ts`, `appointment-planning.test.ts`, appointment benchmark and browser surface review.

## Final Verified Behavior

**DETERMINISTIC SIMULATION.** Confirmed slots constrain later optimizer feasibility.

## Demo Value / Duration / Status

MEDIUM, ~30 seconds, starts from reset: YES. **VERIFIED.**

