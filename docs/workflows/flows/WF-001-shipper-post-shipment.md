# WF-001 — Shipper post, edit and cancel shipment

## Purpose
Create a real local `LoadRequest` without inventing compliance data.
## Primary Role
Shipper. Supporting: Operations can view; Fleet can plan eligible freight.
## Preconditions
Canonical reset; Shipper role; Marketplace.
## Entry Point / UI Path
Marketplace → **Create shipment** → form → **Post shipment**; use **View details** to edit/cancel.
## Happy Path — Step by Step
1. Fill business, commodity, origin/destination, capacity, windows and optional package groups. `ShipmentDrawer` validates; state is unchanged on error.
2. Post. `scenario.createShipment` → `draftToLoad` appends open load and `documentReadinessForNewShipment` appends INCOMPLETE readiness; browser storage serializes v10.
3. Reload. The Marketplace displays the load; Compliance shows missing data rather than a fabricated EWB.
4. Edit mutable detail. `updateShipment` updates the load and invalidates uncommitted physical-plan versions.
5. Cancel before acceptance. `cancelShipment` sets cancelled/readiness cancelled and creates a LOAD_CANCELLED exception.
## State Transition Diagram
```mermaid
stateDiagram-v2
  [*] --> open
  open --> proposed
  proposed --> accepted
  open --> cancelled
  proposed --> cancelled
```
## Alternate / Failure / Recovery
Invalid fields give form errors; cargo dimension edits after pickup are rejected. Reset restores fixtures. Bad imports are rejected without replacing this session.
## Reload / Reset / Export
Verified browser create → reload survives after WFBUG-002 repair. Reset removes created load. Export/import carries the validated `documentReadiness` shipment key.
## Role / Mobile Notes
Only Shipper can post/edit/cancel; other roles see their projections. Drawer labels/actions were sampled at narrow width.
## Bugs Found During Verification
WFBUG-002: validator expected a nonexistent readiness `id`; fixed with shipmentId-keyed validation and regression.
## Final Verified Behavior
**REAL LOCAL PRODUCT STATE.** A new load persists and transparently enters planning/marketplace while remaining compliance-incomplete.
## Demo Value / Duration / Evidence
HIGH; ~20s; browser creation/reload and `scenarioPersistence.test.ts`. Can start reset: YES. Splice: WF-002/WF-003.
## Final Status
VERIFIED

