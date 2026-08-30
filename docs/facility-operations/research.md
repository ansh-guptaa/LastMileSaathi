# Facility operations research

This demo models a facility as a finite set of compatible dock doors, with a requested/confirmed appointment window and recorded execution timestamps. It does not represent a warehouse-management, gate-RFID, GPS, or IoT integration.

- [SAP Dock Appointment Scheduling](https://help.sap.com/docs/business-network-freight-collaboration/administration-shipper/dock-appointment-scheduling) describes location setup, carrier self-booking, appointment management, and the waiting-time/dock-utilization goals of appointment scheduling.
- [SAP TM appointments](https://help.sap.com/docs/SAP_TRANSPORTATION_MANAGEMENT/54cf405c9d9e4c96bf091967ea29d6a7/8801fb80fc064064bc2cc915681f1f99.html) treats an appointment window as a hard scheduling constraint when acceptable loading/unloading times cannot meet it.
- [SAP EWM dock appointment model](https://help.sap.com/docs/SAP_SUPPLY_CHAIN_MANAGEMENT/b4445d4e55b1401e967967e590639f75/17b4982fbef411da2b24000f20dac9ef.html?version=7.0.2) distinguishes planned and executed processing times and prevents more than one active appointment at a physical dock.
- [Oracle Dock Manager](https://docs.oracle.com/en/cloud/saas/transportation/26c/otmol/warehouse_flow_mgmt/manage_appointments.htm) supports manually scheduling, adjusting, removing, and blocking appointment slots.

## Chosen bounded formulation

For each request, the scheduler enumerates ten-minute starts across compatible, open doors. It rejects any interval that overlaps a non-terminal appointment at that door. It ranks remaining slots by ETA wait, then downstream slack, making the recommendation visible rather than an opaque score. Service duration is the deterministic facility base plus package-count and existing physical rehandling minutes.

Confirmed slots are intended as route constraints; execution records arrival, check-in, dock/service timestamps, and departure. Dwell is decomposed into gate-to-dock, service, post-service, and total time. Detention is a modeled commercial term with explicit free time, rate, rounding, exclusions, and evidence—not a statutory rate or legal liability decision.
