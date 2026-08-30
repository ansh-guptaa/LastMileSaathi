# Website surface map

Runtime entry is `src/main.tsx` → `src/app/App.tsx` → `src/app/routes.tsx`. Navigation is role-scoped in `src/app/AppNavigation.tsx`; there is no URL router.

| Surface | Source | Reachable roles | Main actions | State / downstream |
|---|---|---|---|---|
| Dispatch | `features/operations/DispatchScreen.tsx` | Operations | Run optimizer; cancel/delay/unavailable replan | `loads`, result, exceptions, load-plan history → Fleet/Driver/Impact |
| Marketplace | `features/marketplace/MarketplaceScreen.tsx` | Shipper, Operations | Create, edit, cancel, inspect | `loads`, new-shipment readiness → Commercial/Compliance/Planning |
| Fleet & routes | `features/fleet/FleetScreen.tsx` | Fleet, Operations | Select vehicle, change availability, save route intent, accept bundle | `fleet`, `routeIntents`, selected result → Driver |
| Driver | `features/driver/DriverScreen.tsx` | Driver, Operations | Telemetry, pickup, delivery, POD, sync, mismatch report | load status, committed placement, POD queue, exceptions |
| Fleet planning | `features/operations/FleetPlanningScreen.tsx` | Fleet, Operations | Generate, explain, Operations apply | FleetPlan → operational trips → Driver/Load plan |
| Opportunities | `features/operations/OpportunityScreen.tsx` | Fleet, Operations | Prepare forecast, return intent, advance scenario time, cancel | prepared opportunity → real event → optimizer outcome |
| Commercial | `features/commercial/CommercialScreen.tsx` | Shipper, Fleet, Operations | Tender, offer/counter/withdraw, award, confirm, invoice/dispute | tender/offer/rate/invoice state |
| Load plan | `features/fleet/LoadPlanScreen.tsx` | Fleet, Driver, Operations | Inspect package placement/stop states | derived and versioned physical-plan state |
| Facilities | `features/operations/FacilitiesScreen.tsx` | Shipper, Fleet, Driver, Operations | Request/slot/arrival/check-in/dock/service | appointment, exception, detention adjustment |
| Exceptions | `features/operations/ExceptionsScreen.tsx` | Fleet, Operations | Filter, acknowledge, act, resolve | authoritative `TripException` store |
| Activity | `features/operations/ActivityScreen.tsx` | Operations | Inspect audit trail | `activity` read model |
| Compliance | `features/compliance/ComplianceScreen.tsx` | Operations (mutate); projections by role | Preflight, prepare/apply local dry-run, consolidated EWB | goods/EWB/dry-run/exception state |
| Impact | `features/impact/ImpactScreen.tsx` | Operations | Inspect current bundle comparison | derived impact ledger |
| Benchmark lab | `features/operations/BenchmarkLabScreen.tsx` | Operations | Fleet, physical, appointment, opportunity and compliance evaluation | persisted benchmark result summaries |

Global account menu: role switch, light/dark/system, export/import and Reset. It persists only app scenario state; theme is separate UI preference.

