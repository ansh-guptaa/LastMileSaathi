# Workflow execution matrix

| Workflow | Role | Happy path | Alternate/error path | Reload / reset / import | Mobile | Fixed bugs | Final result |
|---|---|---|---|---|---|---|---|
| WF-001 | Shipper | Create/edit/cancel | invalid form; immutable cargo edit rejected | created shipment reload; reset baseline; export/import validator | sampled narrow form | WFBUG-002 | PASS |
| WF-002 | Shipper/Fleet | tender → offer → award → both confirm | reject, counter, withdraw, expiry | persisted commercial entities validate | standard responsive layout | — | PASS |
| WF-003 | Operations/Fleet | optimize → accept | structured no-feasible/rejection reasons; optimizer unavailable notice | selected state persists | sampled | — | PASS |
| WF-004 | Operations | plan → inspect → apply | no mutable assignments gives honest notice | operational trips reload | sampled | — | PASS |
| WF-005 | Driver | pickup → delivery → POD → sync | premature POD blocked; repeat sync empty | queued evidence restores, then syncs | sampled narrow driver | WFBUG-001 | PASS |
| WF-006 | permitted roles | request → slot → facility state machine | no slot / invalid transition | appointment and scenario time persist | sampled | — | PASS |
| WF-007 | Fleet/Ops | prepare → event → local optimizer | cancel/expiry/unavailable vehicle | prepared/outcome persists | sampled | — | PASS |
| WF-008 | Operations | vehicle unavailable → replacement replan | cancellation/delay/no feasible result | replacement manifest reloads | sampled | — | PASS |
| WF-009 | Fleet/Ops | package plan/commitment | dimensions, stack, door, balance rejection | plan versions persist | sampled | — | PASS |
| WF-010 | Operations | preflight → prepare → apply | invalid/stale/block departure | dry-run records persist | sampled narrow compliance | — | PASS |
| WF-011/012 | Operations | exception/impact/benchmark read models | unauthorized action denied | summaries persist/reset | sampled | — | PASS |
| WF-013 | All | export/reset/import and role/theme change | malformed, enum, broken ref, future schema reject non-destructively | explicitly exercised | sampled | WFBUG-002 | PASS |

Evidence: browser checks on 2026-08-16 plus TypeScript/Python regression suite. “Mobile sampled” means controls were inspected around 390 px; it is not a claim of formal accessibility or device certification.

