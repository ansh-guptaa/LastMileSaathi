# Post-repair adversarial retest 01

Date: 2026-08-16  
Scope: audit only. No product behavior, Hackathon OS package, optimizer, benchmark, or screen redesign was changed. The four JSON files in `docs/audit/retest-fixtures/` are minimal audit inputs used only to exercise the importer.

## Decision

**NEEDS_FIX_PASS_02**

The retest found a new P1 persistence/import blocker before the required continuous journey could finish. The normal UI accepted an invalid-enum v10 file, persisted it, and reloaded into a blank application. As a result, the normal Reset control could not be reached to recover. This also means the invalid-import and complex export/import gates fail. No repair was made.

Demo reliability: **4/10 → 5/10**. The targeted fixes materially improve normal state handling, but invalid import can still make the persisted demo session unusable and FleetPlan application remains a recommendation rather than the requested end-to-end operational cascade.

## Original repair-target retest

| Original finding | Severity | Repair implemented | Retest procedure | Expected | Actual | Evidence | Result / classification |
| --- | --- | --- | --- | --- | --- | --- | --- |
| AUD-001 export/import schema mismatch | P0 | Current-schema constant and `deserializeScenario` guard | Created a real shipper shipment, reloaded successfully, then used the normal account-menu importer with `invalid-enum-v10.json`. Also probed future schema, duplicate IDs, and broken appointment references through the same guard. | Current valid exports import; malformed, future, invalid enum, and broken references are rejected. | Future schema and duplicate IDs reject, but an invalid load status and a broken appointment reference are accepted. The invalid enum was persisted and the reload crashed. Complex valid export/reset/import could not be completed after the crash. | Browser console: `TypeError ... carrierTransporterId` after accepted invalid import. Probe: valid=true, invalidEnum=true, brokenAppointment=true, duplicateLoad=false, future=false. | **REGRESSED / PARTIALLY_FIXED** |
| AUD-002 offline POD queue lost on reload | P0 | Persisted queue entries and derived count | Code/test audit verifies queue snapshot/restore and idempotent drain. The required legitimate UI capture → reload → sync chain was blocked before it could be run. | One queued POD survives reload; one sync clears it without duplicates. | The automated queue regression is green, but no adversarial real-UI completion was possible in this retest. | `src/app/reliability.test.ts`; 99-test suite green. | **NOT_APPLICABLE** (blocked by RT-001; not a PASS) |
| AUD-003 appointment wall-clock mismatch | P1 | Appointment transitions and facilities dwell now consume `scenarioTime` | Reviewed clock ownership and exercised the deterministic appointment test; intended real confirm/reload/advance sequence was blocked by RT-001. | Future confirmed appointment is not immediately missed and host time cannot alter it. | Code passes `scenarioTime` at creation, confirmation, progress, and dwell call sites. End-to-end browser proof was not completed. | `CLOCK_OWNERSHIP.md`, `reliability.test.ts`, `FacilitiesScreen.tsx`. | **NOT_APPLICABLE** (blocked; not a PASS) |
| AUD-004 reset leaked compliance state | P1 | Reset clears queue, POD, readiness, EWB drafts/history, dry runs, and consolidated state | Used normal Reset at the start of the retest, then created a shipment and reloaded. The required heavily-mutated reset and post-import recovery run was prevented by RT-001. | Canonical baseline everywhere and idempotent reset. | Clean reset works before corruption; complete adversarial reset matrix was not possible. | Browser status: `Flagship scenario reset.`; reset implementation coverage at `scenario.ts`. | **NOT_APPLICABLE** (blocked; not a PASS) |
| AUD-005 new shipment lacked document lifecycle | P1 | Explicit persisted `INCOMPLETE` readiness projection | Created `Retest Freight Co` in Shipper UI, added a package, reloaded, switched to Operations, opened Compliance. | Persisted shipment appears in Marketplace/planning/compliance with honest missing data and no fabricated invoice/EWB values. | Observed Marketplace after reload and Compliance `INCOMPLETE` with GSTIN, invoice date/number, item/HSN, and taxable value listed; no EWB was fabricated. No structured way to supply/re-evaluate those fields is exposed, and export/import/cancel checks were blocked. | Browser Compliance screen. | **NOT_APPLICABLE** (partial positive evidence, full lifecycle blocked) |
| AUD-006 premature POD and invisible evidence | P1 | Service requires `delivered`; Driver shows captured evidence | Prior browser repair verification exercised a premature attempt; this retest could not reach a legitimate delivery after RT-001. | Pre-pickup/in-transit denied; delivered capture persists/queues/syncs once and evidence remains visible. | Code gate and evidence projection exist; full required UI lifecycle was not completed. | `capturePod` requires `status === "delivered"`; Driver evidence region. | **NOT_APPLICABLE** (blocked; not a PASS) |
| AUD-007 shipment defaults used wall time | P1 | Shared drawer defaults derive from ScenarioClock | Opened real Shipper drawer at the reset clock. | Defaults are scenario-relative, survive reload, and advance with ScenarioClock. | Observed 2026-08-16 08:00 / 11:00 / 14:00 / 20:00 defaults from the fixed scenario. Reload preserved the created shipment, but advance/reopen/reset matrix was blocked. | Browser datetime-local fields; `shipmentDraftDefaults(scenarioTime)`. | **NOT_APPLICABLE** (partial positive evidence, full clock matrix blocked) |
| AUD-008 Fleet Apply plan UI/auth mismatch | P2 | Operations-only Apply control; fleet approval message | Source and prior UI path show Fleet can plan/inspect and is told that Operations approval is required. New role matrix was not completed after RT-001. | Fleet has no enabled control guaranteed to fail; Operations can apply. | UI implementation aligns visible Fleet control with authorization, but Operations application has the cascade limitation below. | `FleetPlanningScreen.tsx`. | **NOT_APPLICABLE** (blocked) |
| AUD-010 FleetPlan application not a durable operational assignment | demo-critical P2 | Apply marks recommendations and explicitly invalidates stale driver state | Static trace of authorized `applyFleetPlan`. | Applied multi-load plan creates/updates coherent assignment, trip, manifest, appointment, physical, compliance, and persistence projections. | Applying a plan sets selected loads to `proposed` then clears `result`, acceptance, driver manifest, and physical commitments. It deliberately leaves no operational trip for Driver. | `scenario.ts` `applyFleetPlan`; `applyFleetPlanRecommendations`. | **REGRESSED / PARTIALLY_FIXED**: stale manifest is avoided, but requested application cascade does not exist. |

### Original-defect register classification

| Repair target | Classification |
| --- | --- |
| AUD-001 | PARTIALLY_FIXED |
| AUD-002 | PARTIALLY_FIXED (automated evidence only in this retest) |
| AUD-003 | PARTIALLY_FIXED (automated/source evidence only in this retest) |
| AUD-004 | PARTIALLY_FIXED (clean reset observed; full mutation matrix blocked) |
| AUD-005 | PARTIALLY_FIXED |
| AUD-006 | PARTIALLY_FIXED (full UI path blocked) |
| AUD-007 | PARTIALLY_FIXED |
| AUD-008 | PARTIALLY_FIXED |
| AUD-010 | PARTIALLY_FIXED |

## New defects discovered — recorded, not repaired

| ID | Severity | Finding | Reproduction / evidence | Impact |
| --- | --- | --- | --- |
| RT-001 | **P1** | Import validation accepts invalid enum values and incomplete cross-domain references. | Upload `retest-fixtures/invalid-enum-v10.json` from the account-menu importer. It is accepted, saved, reloads, and crashes in `carrierTransporterId` because the minimal accepted fleet lacks runtime fields. `broken-reference-v10.json` also returns true from `isImportableScenario`. | Invalid input produces false success, poisons persisted state, and can remove access to normal reset/recovery. Blocks reliable export/import and continuous demo. |
| RT-002 | **P2** | FleetPlan apply is still not an operational state cascade. | Authorized apply clears the current optimization result, accepted IDs, telemetry, and physical commitment; it does not establish a replacement trip/manifest. | Any requirement that “Apply FleetPlan” produces a Driver-ready assignment remains unmet. |

New P0: **0**  
New P1: **1** (`RT-001`)  
New P2: **1** (`RT-002`)

## Section outcomes

| Section | Outcome | Notes |
| --- | --- | --- |
| 1 Export/import matrix | **REGRESSED** | Invalid enum accepted through real UI and app crashed. Current valid-state A–J matrix not complete. |
| 2 Offline POD reload/sync | **NOT_APPLICABLE** | Regression test passes, real chain blocked by RT-001. |
| 3 Appointment/ScenarioClock | **NOT_APPLICABLE** | Deterministic implementation/test supports repair; real clock progression/reload not complete. |
| 4 Reset | **NOT_APPLICABLE** | Clean normal reset observed; comprehensive mutated reset unable to run after imported corruption. |
| 5 New shipment lifecycle | **NOT_APPLICABLE** | Creation, reload, Marketplace and Compliance INCOMPLETE state observed; no full edit/cancel/export cycle. |
| 6 POD gate/evidence | **NOT_APPLICABLE** | Premature gate implementation exists; full legitimate capture sequence not complete. |
| 7 Shipment default clock | **NOT_APPLICABLE** | Scenario-relative initial defaults observed; advance/reload/reset matrix not complete. |
| 8 Fleet authorization/UI | **NOT_APPLICABLE** | Implemented policy is coherent for Fleet, but new role retest was interrupted. |
| 9 FleetPlan cascade | **REGRESSED** | Static application trace proves no operational trip cascade. |
| 10 Continuous flagship | **REGRESSED** | Stopped at persistence/import because invalid import produces a blank application. |
| 11 Disruption during flagship | **NOT_APPLICABLE** | Needs coherent assigned trip; unavailable after RT-001. |
| 12 Clock coherence | **NOT_APPLICABLE** | Static review found remaining business/audit `Date.now()` uses; planned UI progression blocked. |
| 13 Persistence invariants | **REGRESSED** | Importer accepts invalid enum and orphan appointment context, so invariants are not enforced at boundary. |
| 14 Verified strengths | **PASS** | Typecheck, 99 TS tests, 4 Python tests, build, appointment benchmark, and twice-run compliance benchmark pass. |
| 15 Mobile sample (~390px) | **NOT_APPLICABLE** | Not performed after the app became unusable from RT-001; no design changes made. |
| 16 Error honesty | **REGRESSED** | Invalid import gives false success then crashes, rather than a rejecting user-visible error. |

## Clock-ownership review

`shipmentDraftDefaults`, appointment creation/confirmation/progress, facility dwell, and POD timestamp use `scenarioTime`. Remaining `Date.now()` calls are mainly ID/audit/telemetry/runtime timing; however several domain-operation IDs and activity IDs remain wall-clock generated. Those calls are not evidence of a repeat of the original immediate-MISSED defect, but they should remain visible in a future persistence/idempotency review.

## Regression-strength checks

- OR-Tools runtime path: **PASS** — `npm run optimizer:test`: 4 tests.
- Structured optimizer rejections / physical loadability / appointment constraints / impact: **PASS** through existing 99-test suite and appointment benchmark.
- Opportunity no-lookahead materialization: **PASS** through existing suite; no new code changed it.
- Compliance freeze: **PASS** — compliance benchmark twice: 43/43 matched, 0 false accepts/rejects, 18/18 rules and 6/6 operations covered.
- Role projections: **PARTIALLY_FIXED** — visible Fleet Apply authorization is improved, but imported invalid persisted state and FleetPlan operational cascade remain blockers.

## Automated validation

| Command | Result |
| --- | --- |
| `npm run typecheck` | PASS |
| `npm test` | PASS — 99 TypeScript tests in 18 files |
| `npm run lint` | PASS |
| `npm run optimizer:test` | PASS — 4 Python tests |
| `npm run build` | PASS |
| `npm run benchmark:appointments` | PASS — 90 paired comparisons |
| `npm run benchmark:compliance` (twice) | PASS — 43/43 matched each run; 0 false accepts/rejects |

## Exact next action

**NEEDS_FIX_PASS_02**

The next pass must first harden the imported session boundary (full runtime-shape, enum, and cross-domain reference validation with a recoverable failed import) and decide/implement the FleetPlan application contract. Do not begin polish until those blockers are resolved and this retest can complete uninterrupted.
