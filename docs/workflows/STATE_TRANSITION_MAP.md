# State transition map

| Model | Valid transitions / actor | Invalid or guarded behavior | Downstream effect |
|---|---|---|---|
| Shipment | open → proposed → accepted → picked_up → delivered; Shipper may cancel mutable work | accepted/picked-up/delivered cancellation is not applied | planning, load plan, POD/invoice eligibility |
| Tender/offer | Shipper opens/awards/rejects; Fleet submits/counters/withdraws; clock expires | role and status guards | RateConfirmation |
| Rate confirmation | pending shipper/carrier → confirmed | both parties required | invoice may be created only after synced POD |
| FleetPlan | generated → Operations applies | Fleet can inspect/generate but cannot apply | OperationalTrip and physical plan |
| OperationalTrip | COMMITTED or REPLANNED | duplicate load assignment rejected at materialization/import | Driver projection |
| Appointment | REQUESTED → CONFIRMED → ARRIVED → WAITING → AT_DOCK → LOADING/UNLOADING → COMPLETED | `transitionAppointment` rejects invalid sequence | constraint, dwell/detention, exception |
| POD | none → QUEUED → SYNCED | delivery and recipient required; repeated queue key is idempotent | invoice gate and POD_MISSING resolution |
| EWB dry run | DRAFT/preflight → PREPARED operation → APPLIED_DEMO | PREPARED alone never mutates document lifecycle | readiness/exception/departure gate |
| Invoice/dispute | DRAFT → SUBMITTED → APPROVED or DISPUTED → RESOLVED → SETTLED_DEMO | synced POD/rate confirmation gate; no real money movement | commercial read model |
| Opportunity | PREPARED → WATCHING → outcome or converted/cancelled | forecast cannot be optimized as a load | event-materialized LoadRequest only |

