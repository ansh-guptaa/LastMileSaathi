# Workflow fix log

## WFBUG-001 — POD capture raised a runtime error

- Workflow: WF-005; severity: P1.
- Symptom/reproduction: after a legitimate Driver delivery, Capture POD tried to create an offline-sync exception using `replacement`, which only exists inside disruption replanning.
- Root cause: an accidental cross-workflow variable reference in `src/app/scenario.ts`.
- Fix: use the current assigned `selectedVehicle` for the POD exception.
- Regression/evidence: `reliability.test.ts` covers offline queue restore/idempotency; browser executed pickup → delivery → POD → reload → Sync and showed queued then SYNCED evidence.
- Reload/persistence: PASS. Final status: FIXED.

## WFBUG-002 — New shipment state was rejected on reload

- Workflow: WF-001 / WF-013; severity: P1.
- Symptom/reproduction: create a valid Shipper shipment, reload; startup reported `IMPORT_SCHEMA_INVALID: documentReadiness[0].id` and recovered to baseline.
- Root cause: `ShipmentDocumentReadiness` is keyed by `shipmentId`, but generic import validation required a nonexistent `id`.
- Fix: validate shipment readiness by `shipmentId`, preserve reference checks, and reject duplicate readiness entries.
- Files: `src/app/scenarioPersistence.ts`, `src/app/scenarioPersistence.test.ts`, `README.md`.
- Regression: dedicated serialization round-trip and duplicate test; browser creation/reload now retains the shipment with no recovery notice.
- Browser/reload/persistence: PASS. Final status: FIXED.

