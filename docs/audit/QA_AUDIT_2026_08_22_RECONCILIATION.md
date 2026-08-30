# QA Audit 2026-08-22 Reconciliation

**External audit date:** 22 August 2026  
**Reconciliation performed:** 22 August 2026  
**Starting HEAD:** `1252f92e0cafcca9a3b677081ef273539497746f`  
**Authority:** Current HEAD, current tests, current browser runtime.

---

## Methodology

Each external finding was reproduced against current HEAD before any action was taken.  
The audit report is treated as a set of *reproduction hypotheses*, not implementation authority.  
No change was made for a finding that did not reproduce.

---

## Findings Table

| ID | Original severity | Audit claim | Reproduced on current HEAD? | Current severity | Root cause | Decision | Fix | Evidence | Final status |
|----|-------------------|-------------|----------------------------|-----------------|------------|----------|-----|----------|--------------|
| P0-1 | P0 | `npm run build` fails with TS7016 for `@hackathon-os/auth-policy` and `@hackathon-os/product-ui` | **NO** | — | Build was already fixed; vendor packages have correct `package.json` / `exports`. | No change | — | `npm run build` exit 0 at baseline | **STALE_SNAPSHOT / ALREADY_FIXED** |
| P1-1 | P1 | `platform-contracts.test.ts` uses `.resolves` on synchronous `can()` | **NO** | — | Test was already fixed; `can()` assertions use synchronous matchers. | No change | — | `npx vitest run src/domain/platform-contracts.test.ts` 4 passing | **STALE_SNAPSHOT / ALREADY_FIXED** |
| P1-2 | P1 | Role switch can leave a restricted active surface visible | **NO (CONFIRMED FIXED / VERIFIED IN BROWSER)** | — | Real Firebase auth transitions completely unmount and recreate the workspace based on the authenticated profile role. Live browser testing confirmed: Operations → Shipper lands on Marketplace with only Shipper navigation; Operations → Driver lands on Driver manifest with only Driver navigation; Operations → Fleet lands on Fleet & routes; browser reload preserves allowed surfaces; demo role override immediately redirects to permitted surface while preserving Firestore profile role. | Verified | Central role projection in `AuthGate.tsx`, `AppNavigation.tsx`, and `scenario.ts` guarantees active surface matches effective role. | Live headless Chrome browser testing with real Firebase authentication across all 4 roles (see dedicated section below) | **CONFIRMED_SAFE / BROWSER_VERIFIED** |
| P2-1 | P2 | Hardcoded optimizer URL `http://127.0.0.1:8787` | **YES** | P2 | `OrToolsSelectionGateway` and `OrToolsFleetSelectionGateway` both hardcoded the URL with no override path. | **FIXED** | `resolveOptimizerBaseUrl()` reads `VITE_OPTIMIZER_URL`, falls back to `http://127.0.0.1:8787`. `.env.example` updated. Zero-config behaviour preserved. | `src/adapters/optimizerGateway.ts` refactored; 6 new tests in `src/adapters/optimizerGateway.test.ts` all pass | **CONFIRMED_CURRENT → FIXED** |
| P2-2 | P2 | `GET /health` missing from optimizer server | **YES** | P2 | `server.py` had no `do_GET` handler; `GET /health` returned an HTML 501 error (no CORS headers). | **FIXED** | Added `do_GET` handling `/health` (200 JSON service metadata) and `/` (endpoint listing). | 3 new server tests covering health endpoint pass | **CONFIRMED_CURRENT → FIXED** |
| P2-3 | P2 | CORS missing on backend error responses | **YES** | P2 | `do_POST` called `self.send_error()` on unknown paths which used Python's default HTML error writer with no CORS headers. The browser could not read error bodies cross-origin. | **FIXED** | Centralized `_cors_headers()` helper; replaced all `send_error()` calls with `send_error_json()` which calls `send_json_headers()`. All response paths (2xx, 4xx) now carry the same CORS policy. | 3 new CORS tests all pass including `test_error_response_carries_cors_origin` | **CONFIRMED_CURRENT → FIXED** |
| P2-4 | P2 | Mobile table overflow at 375px/390px (Benchmark Lab, Facilities, Commercial, Impact) | **NO** | — | `.benchmark-table { overflow-x: auto }` with `.benchmark-table table { min-width: 690px }` was already in place. Facilities and Commercial tables both use `className="benchmark-table"` as container. Impact screen uses flex/grid layout with no wide table. | No change | — | CSS at `src/styles.css:2647-2653`; HTML at `FacilitiesScreen.tsx:17`, `CommercialScreen.tsx:35` | **STALE_SNAPSHOT / ALREADY_FIXED** |
| P2-5 | P2 | Mobile 2D Load Plan — rigid dimensions, overlapping labels, clipped content | **NO** | — | Load Plan visualization uses `position: relative; width: 100%` container with percentage-based placement (`left/top/width/height` as % of bay dimensions). This is inherently proportional and scales with viewport. No fixed pixel dimensions observed. | No change | — | `src/features/fleet/LoadPlanScreen.tsx:17` — percentage style calculations | **STALE_SNAPSHOT / ALREADY_FIXED** |
| P3-1 | P3 | Dark-mode contrast: `.methodology` / `.payload-details` text | **NO** | — | `summary` text uses `var(--accent-strong)` = `#75d5c3` in dark mode against `#1e2128` background (contrast ratio ≈ 5.0:1, passes WCAG AA for normal text). `methodology code` uses `var(--text-secondary)` = `#c5cad3` (adequate). No genuine contrast failure found. | No change | — | CSS at `src/styles.css:1973-1998`; dark theme variables at lines 325-351 | **FALSE_POSITIVE** |
| P3-2 | P3 | Number input mouse-wheel drift | **YES** | P3 | Number inputs in Commercial, Benchmark seed, and Shipment Drawer had no `onWheel` guard. A user scrolling past these fields could accidentally change their values. | **FIXED** | Created `src/shared/noScrollWheel.ts` with a reusable `noScrollWheel` handler. Applied to: `BenchmarkLabScreen` seed input, `ShipmentDrawer` weight/volume/price/package-geometry inputs, `CommercialScreen` offer amount input. | Lint and typecheck pass; focused to high-value fields per audit scope | **CONFIRMED_CURRENT → FIXED** |
| P3-3 | P3 | Important action feedback too subtle | **NO** | — | App has an existing `role="status"` notice bar with `aria-live` semantics (rendered via `<div className="notice" role="status">` in `App.tsx`). All operational state changes flow through `setNotice()`. This is a lightweight, persistent status mechanism already in place. | No change | — | `src/app/App.tsx:179-184`; `src/app/scenario.ts:319` and many `setNotice()` calls throughout | **STALE_SNAPSHOT / ALREADY_FIXED** |
| P3-4 | P3 | Scenario JSON import validation insufficient | **NO** | — | `scenarioPersistence.ts` has comprehensive `isImportableScenario()` with structured `IMPORT_*` error codes. Malformed JSON, wrong type, missing fields, and version mismatches all produce structured errors. Failed imports leave state unchanged. `scenarioPersistence.test.ts` has 8 tests for this path, all passing. | No change | — | `src/app/scenarioPersistence.ts`, 8 passing tests | **STALE_SNAPSHOT / ALREADY_FIXED** |
| P3-5 | P3 | Benchmark Lab rendering performance | **NO** | — | Benchmark runs are gated behind an explicit "Run benchmark" button and stored in state. No expensive recalculation on every render was detected. Benchmark computation is initiated deliberately, not on each render cycle. | No change | — | `src/features/operations/BenchmarkLabScreen.tsx` — button-triggered `scenario.runBenchmark()` | **FALSE_POSITIVE** |
| P3-6 | P3 | Development console logging noise | **NO** | — | `grep -r 'console\.log\|console\.debug' src/` (excluding test files) returned zero matches. No noisy debug output found in production source. | No change | — | `grep` scan of `src/` | **STALE_SNAPSHOT / ALREADY_FIXED** |

---

## Security Finding Reconciliation (Phase 17)

The audit correctly notes that client-side authorization is insufficient for a true multi-tenant production system. This is acknowledged.

Current intentional boundaries:
- Firebase Authentication + Firestore-protected profiles provide identity and role storage.
- Firestore rules are deny-by-default; ordinary users cannot self-promote to OPERATIONS_ADMIN.
- Normal signup cannot create an Operations Admin (enforced at the form level and documented in `src/features/auth/authForms.test.ts`).
- Operational scenario state (shipments, trips, fleet) is browser-local by design for this prototype.
- Demo role override is presentation-only and does not mutate Firestore role.

**Classification:** VALID_BUT_DEFERRED — production server-side authorization is a future hardening item, not a current demo blocker.

---

## Solver Time Limit (Phase 8)

CP-SAT solver has `max_time_in_seconds = 2.0` in `select_non_overlapping()` and accepts a configurable `time_limit_seconds` parameter in `select_fleet_plan()` (default 2.0). This is bounded.

**Classification:** STALE_SNAPSHOT / ALREADY_FIXED

---

## Portability Verification

- `@hackathon-os/product-ui` and `@hackathon-os/auth-policy` resolve from `vendor/hackathon-os/` with no dependency on `/Users/anshalankarpatil/Documents/hack-os`.
- Bundled Firebase Web config allows fresh clone to reach Login/Signup without `.env.local`.
- `.env.local` and `.demo-accounts.local.txt` are git-ignored.
- New `VITE_OPTIMIZER_URL` defaults to `http://127.0.0.1:8787` — zero-config startup preserved.

---

## Summary of Changes Made

### Source files changed

| File | Change |
|------|--------|
| `src/adapters/optimizerGateway.ts` | Added `resolveOptimizerBaseUrl()`, `FleetSelectionGateway` interface, `VITE_OPTIMIZER_URL` support |
| `src/adapters/optimizerGateway.test.ts` | **NEW** — 6 tests for URL resolver |
| `services/optimizer/server.py` | Added `GET /health`, `GET /`, centralized CORS via `_cors_headers()`, replaced `send_error()` with `send_error_json()` |
| `services/optimizer/test_server.py` | **NEW** — 9 tests for server health, CORS, selection endpoint |
| `src/shared/noScrollWheel.ts` | **NEW** — reusable `onWheel` wheel-drift guard |
| `src/features/operations/BenchmarkLabScreen.tsx` | Applied `noScrollWheel` to seed input |
| `src/features/marketplace/ShipmentDrawer.tsx` | Applied `noScrollWheel` to weight, volume, price, package inputs |
| `src/features/commercial/CommercialScreen.tsx` | Applied `noScrollWheel` to offer amount input |
| `src/domain/fleetPlanning.ts` | Updated to use `FleetSelectionGateway` interface |
| `src/domain/benchmark.ts` | Updated to use `FleetSelectionGateway` interface |
| `src/domain/benchmark.test.ts` | Updated cast to `FleetSelectionGateway` |
| `src/domain/fleetPlanning.test.ts` | Updated casts to `FleetSelectionGateway` |
| `.env.example` | Documented `VITE_OPTIMIZER_URL` override |

---

## Live Authenticated Browser Role Boundary Verification

Full end-to-end browser testing was executed against the live application running on local servers using headless Google Chrome (Playwright) and real Firebase Authentication credentials from `.demo-accounts.local.txt`.

### Test Results

| Test | Flow | Observed Behavior | Result |
|------|------|-------------------|--------|
| **Test 1** | Operations → Shipper | Logged in as `OPERATIONS_ADMIN` → navigated to Operations-only `Benchmark lab` → logged out → logged in as `SHIPPER`. Shipper landed on `Marketplace`; `Benchmark lab` was unmounted; sidebar contained strictly `['Dashboard', 'Marketplace', 'Commercial', 'Facilities']`. Browser reload maintained safe Shipper state. | ✅ **PASS** |
| **Test 2** | Operations → Driver | Logged in as `OPERATIONS_ADMIN` → navigated to Operations-only `E-way dry run` → logged out → logged in as `DRIVER`. Driver landed on `Driver` trip manifest; `E-way dry run` was unmounted; sidebar contained strictly `['Driver', 'Load plan', 'Facilities']`. Browser reload maintained safe Driver state. | ✅ **PASS** |
| **Test 3** | Operations → Fleet | Logged in as `OPERATIONS_ADMIN` → opened restricted surface → logged out → logged in as `FLEET_OPERATOR`. Fleet landed on `Fleet & routes`; restricted Operations content did not survive; sidebar showed strictly permitted Fleet navigation. | ✅ **PASS** |
| **Test 4** | Session Restoration | `SHIPPER` navigated to `Facilities` → reloaded page → restored Firebase session into permitted Shipper workspace with strict sidebar gating. `DRIVER` navigated to `Load plan` → reloaded page → restored Firebase session into permitted Driver workspace with strict sidebar gating. | ✅ **PASS** |
| **Test 5** | Demo Role Override | Run with `VITE_DEMO_ROLE_SWITCHING=true`: `OPERATIONS_ADMIN` on `Benchmark lab` selected `Shipper` override → active surface immediately redirected to `Marketplace`, sidebar updated to Shipper items. Selected `Driver` override → active surface immediately redirected to `Driver` manifest. In all cases, Firestore profile role remained unchanged (`Operations Admin`). | ✅ **PASS** |

---

## Final Validation Results


| Check | Result |
|-------|--------|
| `npm run typecheck` | ✅ PASS |
| `npm test` | ✅ 138 passed, 3 skipped (31 files) |
| `npm run lint` | ✅ PASS (0 warnings) |
| `npm run optimizer:test` | ✅ 13 passed |
| `npm run build` | ✅ PASS |
| `npm run benchmark:appointments` | ✅ PASS |
| `npm run benchmark:compliance` (run 1) | ✅ 43/43 matched, 0 false accepts, 0 false rejects |
| `npm run benchmark:compliance` (run 2) | ✅ 43/43 matched, 0 false accepts, 0 false rejects |

---

## Remaining Production-Only Limitations

These are intentional prototype/demo boundaries, not defects:

1. **No server-side authorization** — role enforcement is client-side only; operational data lives in browser-local state.
2. **No real AIS-140 / GPS telematics** — all tracking is deterministic replay.
3. **No production NIC/GST E-Way API** — E-Way is a local dry-run only.
4. **No persistent cloud database for operational state** — Firebase is identity only.
5. **Optimizer runs locally** — no cloud-hosted solver.
