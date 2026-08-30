# WF-005 — Driver execution, offline POD and sync

## Purpose
Give the Driver a small operational manifest and durable local delivery evidence.
## Primary Role
Driver. Supporting: Fleet/Operations can project outcomes.
## Preconditions / Entry Point
Accepted selected bundle or applied FleetPlan; Driver workspace.
## Happy Path — Step by Step
1. **Confirm loaded according to plan** runs physical feasibility and commits placements where package data exists; accepted loads move to picked_up and a queue mutation is stored.
2. **Confirm delivery** moves one picked-up load to delivered and raises POD_MISSING.
3. Enter recipient and click **Capture POD**. `capturePod` requires a delivered load, stores `PodEvidence` QUEUED, resolves POD_MISSING and queues an idempotent `pod-<shipment>` mutation.
4. Reload; evidence and queue restore. Click **Sync now**; `OfflineQueuePort.syncPending` clears the queue and marks POD SYNCED.
## State Transition Diagram
```mermaid
stateDiagram-v2
 accepted --> picked_up
 picked_up --> delivered
 delivered --> POD_QUEUED
 POD_QUEUED --> POD_SYNCED
```
## Alternate / Failure / Recovery
POD before delivery or without recipient is blocked. Physical infeasibility blocks pickup. Repeated sync safely performs no duplicate mutation.
## Role / Privacy / Mobile
Driver sees manifest, readiness and action controls, not commercial/private tax editing. Narrow Driver interaction was sampled.
## Bugs Found During Verification
WFBUG-001: out-of-scope `replacement` in POD exception creation; fixed to use selected vehicle.
## Final Verified Behavior
**REAL LOCAL PRODUCT STATE; deterministic telemetry replay.** Browser verified pickup → delivery → queued POD → reload → SYNCED POD.
## Demo Value / Duration / Evidence
HIGH; ~30s; browser evidence, `reliability.test.ts` offline restore/dedup. Starts from reset: NO; follows WF-003/WF-004. 
## Final Status
VERIFIED

