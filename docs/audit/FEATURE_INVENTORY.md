# Feature inventory

Statuses distinguish tested behavior from code presence. “Simulation only” means local deterministic state, not an external integration.

| Feature | Domain / orchestration | UI entry | Persistence / tests | Role boundary | Status |
|---|---|---|---|---|---|
| Shipment create/edit/cancel | `product.ts`, `workflow.ts`, `scenario.ts` | Marketplace + drawer | `loads`; product/workflow tests; browser create/edit/reload | Shipper UI guard | PARTIALLY_VERIFIED — new default dates are outside fixed scenario |
| Marketplace/filter/detail | `LoadRequest` read model | Marketplace | `loads`; browser tested | Shipper/ops navigation | VERIFIED |
| Single-trip optimizer | `optimizer.ts` → `OrToolsSelectionGateway` | Dispatch | `result/history`; optimizer/runtime tests; browser tested | Operations run, fleet accepts | VERIFIED, local Python required |
| Fleet CP-SAT plan | `fleetPlanning.ts` → fleet gateway | Fleet planning | `fleetPlans/proposedFleetPlan`; unit tests/browser run | Fleet can run; ops applies | PARTIALLY_VERIFIED — Apply is visibly denied to fleet |
| Route intent/fleet availability | scenario + fleet domain | Fleet & routes | `routeIntents/fleet`; browser selection | Fleet | VERIFIED as local demo state |
| Physical loadability/commitment | `loadability.ts` | Load plan, driver note | `committedPlacements/loadPlanVersions`; tests | Fleet/driver projection | PARTIALLY_VERIFIED — aggregate legacy load is intentionally not geometrically modeled |
| Facilities/appointments/dwell | `facility.ts` | Facilities | `appointments`; tests/browser request/slot | Shipper/fleet/ops | BROKEN — wall-clock and ScenarioClock conflict |
| Opportunity intelligence | `opportunity.ts`, scenario events | Opportunity intelligence | prepared/outcomes/events; tests/browser materialization | Fleet/ops | VERIFIED as synthetic no-lookahead simulation |
| Commercial tender→rate confirmation | `commercial.ts` | Commercial | tenders/offers/confirmations/invoices; tests/browser route | Shipper/fleet/ops | PARTIALLY_VERIFIED — rate handoff works; execution/invoice linkage not fully audited |
| Driver/GPS/POD/offline | adapters + scenario | Driver | telemetry, podRecords, offlineCount; browser | Driver | BROKEN — queue lost after reload; POD pre-delivery allowed |
| Exceptions/activity | `operations.ts`, scenario | Exceptions/Activity | exceptions/activity; tests | Fleet/ops | PARTIALLY_VERIFIED — client-local idempotency only |
| EWB local dry-run | `eway.ts` | E-way dry run | draft/history/operations/consolidated; freeze tests | scoped projections | VERIFIED local-only per freeze; not government integration |
| Impact/economics | `impact.ts`, `pricing.ts` | Impact | result impact; tests | Operations | VERIFIED as modeled counterfactual |
| Benchmark Lab | `benchmark.ts`, corpus/export modules | Benchmark Lab | artifacts and state; tests/scripts | Operations | PARTIALLY_VERIFIED — only appointment/compliance CLI scripts exist |
| Themes/role switch/export-import | app shell/scenario | Account menu | theme/session | all roles | BROKEN for v10 export/import; theme listener exists |

External boundaries: OR-Tools is a local loopback Python HTTP process; Hackathon OS imports are local sibling `file:` dependencies; routing, GPS, prices, facilities, forecasts, payment, POD sync and EWB operations are synthetic or deterministic local simulation.
