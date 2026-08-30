# Runtime paths

## App composition

`src/main.tsx` → `src/app/App.tsx` → `useScenario()` → `AppNavigation` / `ActiveScreen` → feature screen callbacks. `useScenario` persists one JSON envelope in `localStorage` under `last-mile-saathi-session-v2` and renders derived projections.

## Single trip

Dispatch button → `scenario.runOptimization` → `optimizeBackhaulWithGateway` → local candidate feasibility/sequencing in `domain/optimizer.ts` → `POST http://127.0.0.1:8787/selection` → Python OR-Tools CP-SAT returns an authoritative bundle ID → result/history/load plan state → Dispatch/Fleet/Driver/Impact. Browser evidence: selected bundle and structured CARGO_INCOMPATIBLE / DELIVERY_WINDOW_VIOLATION reasons appeared after actual dev-stack run. There is no silent heuristic fallback; unavailable gateway raises an honest notice.

## Fleet plan

Fleet Planning → `runFleetPlanning` → `fleetPlan` / generated per-vehicle candidates with appointment/loadability inputs → `POST /fleet-selection` → CP-SAT set packing → proposed plan/read model → operations-only `applyFleetPlan` marks selected loads proposed. Gap: applying does not create the single-trip accepted execution state.

## Opportunity

Synthetic corridor forecast → `prepareBackhaul` → `PreparedOpportunity` → ScenarioClock advance → due `ScenarioEvent` materializes a real `LoadRequest` → only materialized `actual-nagpur-*` loads enter `optimizeBackhaulWithGateway` → recommendation/explicit acceptance/outcome. Browser inspected before and after Next event; forecast language is explicit and event materialization worked.

## Compliance

Operational vehicle/transporter state → `syncOperationalEway` / movement readiness → reconciliation of operational exceptions → local PREPARED dry-run record → explicit APPLIED_DEMO → local EWB history/readiness. This was verified in the separate freeze and was not altered in this audit. New marketplace freight does not enter this document state (`AUD-005`).

## Major seam risks

1. Persistence is a monolithic raw JSON envelope with version mismatch.
2. ScenarioClock and `Date.now()` are mixed in facilities, activity and offline behavior.
3. Offline queue is an in-memory port while its count/POD state are persisted.
4. Role policy is mostly callback-side and cannot constitute server enforcement.
