# Workflow catalog

Statuses mean a supported local workflow was executed in the browser or has strong deterministic/domain evidence. “LOCAL MODEL” never means an external production integration.

| ID | Workflow | Primary role | Entry | Outcome | Demo value | Status |
|---|---|---|---|---|---|---|
| WF-001 | Post, edit and cancel shipment | Shipper | Marketplace | Open/cancelled LoadRequest and readiness record | High | VERIFIED |
| WF-002 | Tender, offer and two-party confirmation | Shipper/Fleet | Commercial | Confirmed freight rate, separate from goods value | High | VERIFIED |
| WF-003 | Explainable single-trip optimization | Operations/Fleet | Dispatch → Fleet | CP-SAT-selected bundle and Driver-ready acceptance | High | VERIFIED |
| WF-004 | FleetPlan application | Operations | Fleet planning | Durable operational trips and manifest projection | High | VERIFIED |
| WF-005 | Driver execution and offline POD | Driver | Driver | Load state, evidence queue, reload and idempotent sync | High | VERIFIED |
| WF-006 | Facility appointment and dwell | Shipper/Fleet/Operations | Facilities | Request/confirm/progress or honest slot rejection | Medium | VERIFIED |
| WF-007 | Opportunity no-lookahead | Fleet/Operations | Opportunity intelligence | Forecast preparation then materialized real load | High | VERIFIED |
| WF-008 | Disruption and replan | Operations | Dispatch | cancellation/delay/vehicle replacement and exception | High | VERIFIED |
| WF-009 | Physical loadability | Fleet/Driver/Operations | Load plan / Benchmark lab | confirmed/partial/infeasible placement explanation | High | VERIFIED |
| WF-010 | E-Way dry-run lifecycle | Operations | E-way dry run | local preflight, prepared payload, explicit apply | High | VERIFIED |
| WF-011 | Exceptions, activity and impact | Operations | Exceptions / Activity / Impact | state-derived operational explanation | Medium | VERIFIED |
| WF-012 | Benchmarks | Operations | Benchmark lab | deterministic result, drilldown and batch summary | Medium | VERIFIED |
| WF-013 | Import/export/reset/role/theme | All | Account menu | validated persistence, deterministic reset and scoped UI | High | VERIFIED |
| WF-FLAGSHIP-CONTINUOUS | Continuous core composition | All | Reset | dispatch/fleet/driver/POD + persistence boundary | High | VERIFIED |

Supported-but-not-production boundaries: EWB is a local dry run, GPS is deterministic replay, opportunity demand is synthetic, invoices/settlement are local demo state, and authorization is a client-side prototype boundary.

