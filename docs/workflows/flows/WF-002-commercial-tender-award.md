# WF-002 — Commercial tender, offer and two-party rate confirmation

## Purpose
Keep a human freight-rate agreement separate from automated matching and goods value.
## Primary Role
Shipper/Fleet. Supporting: Operations audit.
## Preconditions / Entry Point
Open load; Commercial screen. Shipper opens limited tender; Fleet has eligible selected vehicle.
## Happy Path — Step by Step
1. Shipper clicks **Open limited tender**. `createTender` writes a scenario-time expiry and eligible vehicle list.
2. Fleet opens Commercial, enters freight-only amount and **Submit offer**. `submitOffer` creates a submitted offer and moves tender to offers received.
3. Shipper selects the tender, accepts offer, then confirms as shipper. `awardOffer` and `createRateConfirmation` create a pending confirmation.
4. Fleet confirms as carrier. `confirmRate` changes it and tender to CONFIRMED. UI says operational acceptance remains separate.
## State Transition Diagram
```mermaid
stateDiagram-v2
 OPEN --> OFFERS_RECEIVED
 OFFERS_RECEIVED --> AWARDED
 AWARDED --> CONFIRMATION_PENDING
 CONFIRMATION_PENDING --> CONFIRMED
 OPEN --> EXPIRED
```
## Alternate / Failure / Recovery
Fleet can withdraw/counter; Shipper can reject/counter/reopen expiry. Award is blocked if vehicle readiness is blocked. Invoice creation requires confirmed rate and synced POD; dispute/resolution/DEMO settlement are local state only.
## Persistence / Roles
Tender, offer, confirmation and invoice validate against load/vehicle references. Driver has no Commercial navigation. No live price, payment, or settlement occurs.
## Final Verified Behavior
**REAL LOCAL PRODUCT STATE; modeled price context.** Browser executed open → offer → award → both confirmations.
## Demo Value / Duration / Evidence
HIGH; ~35s; `commercial.test.ts`, browser result shows “Rate confirmed by both parties.” Start reset: YES; follows WF-001 or precedes WF-003.
## Final Status
VERIFIED

