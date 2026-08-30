# LastMileSaathi — tech stack and data flow

## Read this first

In five minutes: read **Overview**, **Optimization**, **One shipment journey**, and **Synthetic versus real**. In 20 minutes add **Application state**, **Persistence**, **Compliance**, and **Disruption**. For source, read in order: `src/app/App.tsx`, `src/app/scenario.ts`, `src/domain/types.ts`, `src/domain/optimizer.ts`, `src/domain/fleetPlanning.ts`, then the relevant feature screen. For the demo, start with `DEMO_COMBINATIONS.md`.

## Overview

LastMileSaathi is a deterministic local prototype that helps combine fragmented MSME freight into an already-planned Raipur–Nagpur return leg. Shippers publish freight and agree a freight rate; Fleet operators expose vehicle/return intent and accept work; Drivers execute a deliberately simple manifest/POD flow; Operations runs explainable planning, exceptions, facility, compliance dry runs and benchmarks. It is intentionally not a production marketplace, telematics backend, payment rail, or government E-Way Bill integration.

## Actual stack

| Layer | Technology | Where used | Why it exists |
|---|---|---|---|
| UI | React + TypeScript | `src/app`, `src/features` | stateful role-specific operational screens with typed contracts |
| Build/style | Vite, CSS, lucide-react | `vite.config.ts`, `styles.css` | fast local build, responsive product shell and icons |
| Product components | `@hackathon-os/product-ui` | action buttons | direct local package reuse for small UI primitives |
| Scenario orchestration | React `useState`/effects | `src/app/scenario.ts` | canonical local demo state and cross-module cascades |
| Domain | TypeScript functions | `src/domain` | deterministic, testable feasibility/commercial/facility/compliance rules |
| Persistence | `localStorage`, JSON v10 | `scenario.ts`, `scenarioPersistence.ts` | reloadable, exportable deterministic demo without backend |
| Optimization | Python, OR-Tools CP-SAT, HTTP | `services/optimizer`, `optimizerGateway.ts` | exact selection over route-feasible candidates and fleet set packing |
| Tests | Vitest + Python unittest | `src/**/*.test.ts`, `services/optimizer/test_selection_solver.py` | fast domain/regression and solver protocol coverage |
| Benchmarks | `tsx` scripts | `scripts/appointment-benchmark.ts`, `compliance-benchmark.ts` | reproducible local appointment/compliance evidence |

`@hackathon-os/auth-policy` is used through `src/domain/auth.ts`; the demo still has no server-enforced authorization. No sibling Hackathon OS source is modified.

## Source map

```text
src/app/       app shell, navigation, scenario orchestration and persistence
src/domain/    typed models and deterministic business/constraint logic
src/features/  screen-level React UI grouped by product area
src/adapters/  optimizer HTTP and local telemetry/offline/audit seams
services/optimizer/  Python HTTP server and CP-SAT selector
scripts/       benchmark entry points
docs/          research, freeze audit and workflow evidence
```

Look in `product.ts` for draft mapping/roles, `scenario.ts` for a click’s orchestration, `optimizer.ts` for one-trip feasibility, `fleetPlanning.ts` for global selection, `loadability.ts` for package geometry, `facility.ts` for slots/dwell, `commercial.ts` for tender/invoice state, `eway.ts` for dry-run compliance, and `scenarioPersistence.ts` for reload/import failures.

## Runtime architecture

```mermaid
flowchart TD
 U[Role-specific React UI] --> S[useScenario orchestrator]
 S --> D[TypeScript domain rules]
 S --> P[localStorage / JSON v10]
 S --> O[Optimizer gateway]
 O --> PY[Python OR-Tools CP-SAT]
 D --> F[Feature read models]
 F --> U
 S --> Q[offline queue / telemetry seams]
```

The architecture deliberately keeps domain calculations out of components, but `scenario.ts` remains a large centralized orchestrator. That is practical for this single-browser prototype and a future decomposition seam.

## Domain relationships

```mermaid
flowchart LR
 L[LoadRequest] --> T[FreightTender]
 T --> O[CarrierOffer]
 O --> R[RateConfirmation]
 L --> FP[FleetPlan]
 FP --> TR[OperationalTrip]
 TR --> V[Vehicle]
 TR --> A[FacilityAppointment]
 TR --> P[POD evidence]
 L --> G[GoodsDocument]
 G --> E[EWB draft / dry run]
 P --> I[InvoiceRecord]
```

Important entities are `LoadRequest`, `Vehicle`, `RouteIntent`, `Bundle`, `FleetPlan`, `OperationalTrip`, `CargoUnit`, `Facility`, `FacilityAppointment`, `FreightTender`, `CarrierOffer`, `RateConfirmation`, `PreparedOpportunity`, `TripException`, `PodEvidence`, `GoodsDocument`, `EwayBillDraft`, `DryRunOperation` and `InvoiceRecord`.

## What happens when a shipper posts freight?

`ShipmentDrawer` validates form fields; `scenario.createShipment` calls `validateShipmentDraft`, maps with `draftToLoad`, appends an open `LoadRequest`, and adds an `INCOMPLETE` shipment-readiness record. The effect serializes v10 to browser storage. Marketplace and planning can see the shipment immediately. Compliance honestly says it lacks GSTIN/invoice/item/taxable-value data; no goods document or EWB is fabricated.

```mermaid
sequenceDiagram
 Shipper->>Marketplace: Post shipment
 Marketplace->>scenario.createShipment: validated draft
 scenario.createShipment->>Domain: draftToLoad
 scenario.createShipment->>localStorage: serialize v10
 scenario.createShipment-->>Marketplace: open shipment + readiness notice
```

## Optimization: one trip versus fleet-wide

Stage 1 (`optimizer.ts`) generates bounded candidate bundles for an available vehicle and filters route/detour, time windows, capacity, cargo compatibility, package loadability and appointment constraints. Stage 2 calculates the frozen balanced-recovery objective: positive contribution and recovered capacity-km are favored, detour and weak slack are penalized; load count only breaks ties. Stage 3 sends candidate IDs and objective fields to `127.0.0.1:8787`; Python CP-SAT makes the authoritative selection and returns the selected ID. There is no silent runtime heuristic fallback.

Fleet planning first generates feasible candidates per vehicle, then CP-SAT solves set packing: choose non-overlapping bundles, so one shipment cannot go on two trucks. Applying its result materializes `OperationalTrip` records and regenerates physical-plan state for the active trip.

```mermaid
sequenceDiagram
 Operations->>Dispatch: Run optimization
 Dispatch->>optimizer.ts: analyze feasible bundles
 optimizer.ts->>Gateway: candidate IDs + score fields
 Gateway->>CP-SAT: /selection or /fleet-selection
 CP-SAT-->>Gateway: authoritative selected ID(s)
 Gateway-->>scenario: OptimizationResult / FleetPlan
 scenario-->>UI: explanations, manifest, impact
```

## Physical, facility and opportunity flows

Weight and volume are only aggregate checks. For `CargoUnit` data, `planLoadability` checks bay and door dimensions, orientations, stack rules, balance and unload access. It returns a confirmed, partial/time-limited, or infeasible plan; pickup commits placements so later replans must respect physical reality.

Appointments flow Facility → compatible dock slot → confirmed window → scenario-time arrival/check-in/wait/dock/service. `appointmentConstraints` feeds hard confirmed constraints back into optimization, so a longer route or another truck may be necessary. Dwell calculates a **modeled** detention adjustment, never a payment.

Opportunity intelligence separates a synthetic forecast from a real `LoadRequest`. `prepareOpportunity` only creates a prepared/watch record. Only `advanceScenarioTo` materializes the fixture event; then `evaluateAutomaticOpportunity` may request a local recommendation. Forecast data never enters the optimizer as freight.

## Driver, offline and compliance flows

An accepted bundle or applied operational trip gives the Driver a filtered manifest. Pickup records committed placements; delivery creates a POD-missing exception; POD requires an actually delivered shipment and a recipient. `OfflineQueuePort` persists pickup/delivery/POD mutation records with idempotency keys in the scenario envelope. Reload restores them; Sync acknowledges and removes pending mutations and marks queued PODs SYNCED. This is local durable queue behavior, **not** a full PWA/offline web application.

E-Way Bill is a frozen local dry-run: goods document → draft → preflight → PREPARED `DryRunOperation` → explicit `APPLIED_DEMO`. No NIC/GST call occurs. If a replacement vehicle differs from the document vehicle, `syncOperationalEway` marks Part B stale; preparing a payload does not fix it; applying the demo update does.

## ScenarioClock, state and persistence

`scenarioTime` starts from the deterministic fixture vehicle departure. It owns shipment draft defaults, event materialization, appointment progression, POD timestamps and compliance validity. Wall time is used for UI/audit identity and should never decide a business deadline; performance timing is separate. See `docs/audit/CLOCK_OWNERSHIP.md`.

The persistence pipeline is: React canonical state → `serializeScenario` → localStorage/export JSON v10. On import/startup: JSON parse → exact version → structure/enum validation → reference validation → invariants → candidate commit. Invalid import does not mutate the active session; invalid legacy storage is removed and baseline is recovered with an `IMPORT_*` notice. TypeScript alone cannot protect edited JSON at runtime.

Reset clears persisted state and restores deterministic fixtures, clock, documents, queue, commercial, appointments, planner, POD and benchmark state.

## Map, shipper dashboard, and local document extraction

The route map is a Leaflet view over the existing deterministic bundle stops and telemetry progress; its base layer is OpenStreetMap, while route geometry, stop markers, truck marker, and replay position remain local projections. If map tiles fail, it falls back to the existing no-network corridor visualization and the trip workflow continues. It does not claim live GPS, live routing, or traffic-aware ETA.

The Shipper Dashboard is deliberately current-state-only: it scopes the seeded Bhilai Fabrications shipment plus locally created demo shipments, shows active/in-transit/document-attention counts, and reads the existing current-scenario impact projection. It does not invent historical trends, users, market data, or analytics.

The shipment drawer processes a selected document before any shipment mutation. A text PDF is read with PDF.js; PNG/JPG is sent to a browser Web Worker with bundled Tesseract core and English language data. The user reviews parser results and explicitly applies the permitted commodity/weight patch before posting. The original bytes are neither persisted nor exported. A bounded (50,000-character) local text extract and extracted fields are validated in the v10 import path only after a shipment is posted.

```mermaid
sequenceDiagram
 Shipper->>Shipment drawer: Select PDF / PNG / JPG
 Shipment drawer->>Browser: PDF.js text OR bundled OCR worker
 Browser-->>Shipment drawer: raw text
 Shipment drawer->>Parser: deterministic field extraction
 Parser-->>Shipper: reviewable fields, confidence, missing values
 Shipper->>Shipment drawer: Explicitly apply permitted fields
 Shipper->>scenario.createShipment: Post reviewed draft
 scenario.createShipment->>localStorage: bounded extraction metadata; never source bytes
```

## One concrete journey and disruption journey

`Bhilai Fabrications` can be opened as a tender, receive Fleet’s `CG 04 LM 2207` offer, be awarded/confirmed by both parties, be chosen in a bundle, accepted/applied to an operational trip, picked up/delivered, receive a local POD, then become invoice-eligible once the POD is SYNCED. Goods value remains distinct from the freight rate.

For disruption: an Operations vehicle-unavailable action marks the original truck unavailable, invokes reoptimization with another available vehicle, replaces overlapping operational-trip commitment, clears stale placements, raises an exception and prompts EWB Part-B review. The compliance screen can prepare then explicitly apply a local update; no external document is changed.

## Invariants and boundaries

| Invariant / capability | Actual boundary |
|---|---|
| A shipment cannot be assigned twice in FleetPlan | checked during operational trip materialization/import |
| Invalid import cannot replace good session | transactional validation before storage write |
| POD needs delivery and recipient | Driver action guard |
| Offline replay is idempotent | queue idempotency key |
| Future opportunity load is not planable early | ScenarioClock event gate |
| CP-SAT selection | real local computation |
| GPS | deterministic replay |
| facility delay/cost | deterministic simulation / modeled estimate |
| EWB | local dry run, no government API |
| authorization/persistence | local prototype, not server security/backend |

## Run and debug

```bash
npm install
npm run setup:optimizer
npm run dev                 # Vite plus loopback Python optimizer
npm run typecheck && npm test && npm run lint
npm run optimizer:test && npm run build
npm run benchmark:appointments
npm run benchmark:compliance
```

If optimization fails, confirm `127.0.0.1:8787` and inspect gateway errors. If a manifest is stale, trace applied FleetPlan → `operationalTrips` → selected result. If appointments seem wrong, inspect `scenarioTime`, not wall clock. If EWB is stale, compare operational and documented vehicle. If import fails, read the specific `IMPORT_*` path. If POD does not sync, inspect `offlineQueueEntries` and `podRecords`.

## Judge explanation

**30 seconds:** “We turn empty return capacity into usable MSME freight through explainable constraint-based matching, then carry that decision through driver execution, proof, facility timing and a locally honest compliance dry run.”

**90 seconds:** “React/TypeScript models workflow state and constraints in the browser. It filters route, capacity, timing, appointment and physical feasibility before sending feasible candidates to a local Python OR-Tools CP-SAT solver. The result becomes a durable trip, Driver manifest, physical plan and impact view. ScenarioClock makes the demo repeatable; browser persistence makes reset/import/reload reliable.”

## Glossary

`LoadRequest`: shipment request. `RouteIntent`: planned return horizon. `Bundle`: feasible shipment combination. `CP-SAT`: constraint solver. `FleetPlan`: global non-overlapping selection. `OperationalTrip`: applied durable projection. `POD`: proof of delivery. `PreparedOpportunity`: forecast watch state, not freight. `Part B`: vehicle part of the local EWB model. `DryRunOperation`: prepared/apply local compliance action. `Dwell/detention`: facility time and modeled charge. `Rehandling`: limited cargo movement to preserve unload access.
# Audit-wave note (2026-08-21)

The Driver return-load panel is a derived view over the existing local scenario: it filters materialized open loads by reverse-corridor direction, selected vehicle capacity/body compatibility, and current cargo boundary. It does not persist a second backhaul state or convert Opportunity Intelligence forecasts into freight. Constraint-fit and rejection guidance are deterministic UI projections over the existing optimizer/loadability logic; CP-SAT selection policy is unchanged. Compliance readiness is similarly a projection over existing local documents, dry-run E-Way state, physical planning, facilities, and assignment state.
