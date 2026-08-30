# Demo building blocks

| ID | Source | Verified block | Time | Result / message | Risk |
|---|---|---|---:|---|---|
| DB-01 | WF-001 | Post fragmented shipment | 20s | data becomes a real open request; documents transparently incomplete | Low |
| DB-02 | WF-003 | Run explainable optimizer | 20s | CP-SAT-selected bundle with capacity/time/rejection reasons | Low |
| DB-03 | WF-002 | Tender → offer → confirmation | 35s | human commercial decision; goods value ≠ freight rate | Medium |
| DB-04 | WF-004 | Apply FleetPlan | 20s | multiple planned bundles become durable operational trips | Low |
| DB-05 | WF-009 | Show physical plan | 15s | geometry/stack/unload constraints beyond weight-volume | Low |
| DB-06 | WF-005 | Driver manifest → offline POD → sync | 30s | field execution survives reload, then idempotently synchronizes | Medium |
| DB-07 | WF-008 | Vehicle breakdown → replan | 25s | replacement allocation and honest EWB review signal | Medium |
| DB-08 | WF-010 | Prepare/apply Part-B update | 20s | explicit local dry-run recovery, never government claim | Low |
| DB-09 | WF-007 | Prepare return opportunity → advance clock | 25s | no-lookahead forecast becomes real load only at event time | Medium |
| DB-10 | WF-011 | Impact before/after | 15s | empty-km conversion and detour are separately explained | Low |

All blocks use deterministic local state; reset before an independent run. Strongest judge-facing blocks are DB-02, DB-04, DB-05, DB-07 and DB-08.

