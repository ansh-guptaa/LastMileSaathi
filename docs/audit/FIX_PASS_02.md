# Fix Pass 02

## RT-001 — safe transactional import

- Root cause: v10 validation checked only a small structural subset. Invalid enums/references passed, were stored, and crashed hydration on reload.
- Fix: `scenarioPersistence.ts` now runs parse → schema/version → enum → reference → semantic-invariant validation and returns structured errors. `importScenario` commits only the validated candidate after a successful storage write. Startup rejects legacy-corrupt storage, clears it, and loads the deterministic baseline with a recovery notice.
- Files: `src/app/scenarioPersistence.ts`, `src/app/scenario.ts`, `src/app/App.tsx`, import regression tests/fixtures.
- Browser: invalid enum, broken appointment, malformed JSON, and future schema all rejected with `IMPORT_*` notices; the existing Driver manifest survived reload.
- Status: CLOSED.

## RT-002 — FleetPlan operational cascade

- Root cause: Apply changed shipment labels then cleared the only Driver projection.
- Fix: FleetPlan application now materializes durable operational trips for every selected vehicle, selects one active Driver projection, commits the active bundle/load-plan recalculation, and persists it. Disruption replaces overlapping operational assignments before storing the replacement manifest, preventing duplicate shipment assignments.
- Files: `src/domain/fleetPlanning.ts`, `src/app/scenario.ts`, `src/features/operations/FleetPlanningScreen.tsx`, regression tests.
- Browser: Operations applied a three-trip plan; Driver displayed a manifest immediately and after reload. Vehicle-unavailable replan produced a replacement Driver manifest that also survived reload.
- Status: CLOSED.

## Validation

- 105 TypeScript tests across 19 files; 4 Python optimizer tests.
- typecheck, lint, build, appointment benchmark, and compliance benchmark twice all passed.
- No optimizer, frozen-compliance, Hackathon OS, or feature work was changed.
