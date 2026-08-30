# Role and authorization matrix

Legend: V view, C create, U update, X execute, D denied/unavailable. This is a local UI/orchestration matrix, not server-grade authorization.

| Domain | Shipper | Fleet | Driver | Operations | Audit result |
|---|---|---|---|---|---|
| Shipment | V/C/U/cancel own UI | D nav | D | V | client-side role checks |
| Fleet/RouteIntent | D | V/U | D | V/U | fleet policy path used |
| Single optimization | D | review/accept | D | X | ops runs, fleet accepts |
| Fleet plan | D | V/X, Apply visibly denied | D | V/X/apply | control mismatch AUD-008 |
| Commercial | V/C/award/confirm | V/offer/confirm/invoice | D | limited dispute/settle | browser tender/offer/confirm verified |
| Facility | V/request | V/request/operate | V only | V/request/operate | clock defect applies to all |
| Driver/POD | D | D | V/X | V | POD lifecycle defect |
| Compliance | own projection | transport projection | readiness only | full UI | frozen local policy tested separately |
| Benchmark/Impact | D | D | D | V/X | local app only |
| Scenario/export/theme | menu exposed to all roles | menu exposed to all roles | menu exposed to all roles | menu exposed to all roles | export/import P0 affects all |

Privacy evidence: Driver browser navigation contains no compliance payload/economic analysis. Fleet browser hides goods tax values. Service enforcement is not independently authoritative because all state is client-local.
