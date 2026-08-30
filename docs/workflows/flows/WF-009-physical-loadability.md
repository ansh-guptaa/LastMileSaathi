# WF-009 — Physical package loadability

## Purpose

Show why aggregate weight/volume is not proof that cargo fits a vehicle.

## Primary Role

Fleet/Operations plan; Driver consumes instructions.

## Preconditions / Entry Point

Package groups on a shipment → Load plan or Benchmark lab.

## Happy Path — Step by Step

1. Package groups become `CargoUnit`s.
2. `planLoadability` checks cargo bay/door dimensions, orientations, stack rules, balance and unload access.
3. Load plan displays placements, stop state, load/unload order and modeled rehandling/service effect.
4. Pickup commits actual placements so later replanning respects physical state.

## Failure / Recovery

Explicit rejection includes dimension, door clearance, stacking, balance, unload-access, rehandling limit or time limit. A different vehicle can be selected; no false feasibility is reported.

## Reload / Reset / Evidence

Versions and commitments persist and reset deterministically. `loadability.test.ts` and physical benchmark cover constrained/committed cases.

## Final Verified Behavior

**LOCAL DETERMINISTIC COMPUTATION.** HIGH demo value, ~15s, starts reset: YES, splice WF-003/WF-005. **VERIFIED.**

