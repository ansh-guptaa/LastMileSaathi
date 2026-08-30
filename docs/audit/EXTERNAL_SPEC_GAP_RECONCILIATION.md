# External spec gap reconciliation

Reviewed 2026-08-21 against the current browser-local React/TypeScript scenario and local Python CP-SAT service. The supplied external prompt and master README are input documents, not implementation authority; the audit-driven enhancement request is authoritative.

| Proposal | External status | Actual pre-pass state | Decision | Implemented? | Reason / evidence |
| --- | --- | --- | --- | --- | --- |
| Shipment dimensions, count/type, stackability, fragility | Enhance | `CargoUnit` and shipment drawer already store, validate, persist, and use package geometry in loadability | Already implemented | Existing | `src/domain/types.ts`, `src/domain/loadability.ts`, `ShipmentDrawer.tsx` |
| Hazmat/body compatibility | Enhance | Cargo class/body feasibility already gates the optimizer; hazmat is explicitly incompatible with the seeded container | Already implemented | Existing | `src/domain/optimizer.ts` |
| Extra decorative shipment fields | Enhance | Insurance/value/humidity would not currently feed any workflow or trusted model | Deferred by boundary | No | Avoid dead persisted data and false compliance claims |
| Driver return-load CTA | Build | Opportunity state existed but Driver had no direct projection | Valid gap | Yes | Shows only materialized, reverse-corridor open loads; forecasts remain separate |
| Driver earnings | Build | No concise driver economics view | Valid gap | Yes | Displays modeled bundle economics only, not an agreed rate or payment |
| Counterfactual impact | Enhance | Impact ledger and card already existed | Partially implemented | Yes | Prominent WITH/WITHOUT comparison now preserves empty-km vs vehicle-km distinction |
| Explainable match score | Enhance | Bundle checks existed | Partially implemented | Yes | Constraint fit summary; no percentage or replacement objective was added |
| Failed-match guidance | Enhance | Rejection codes existed | Partially implemented | Yes | Alternative is named only after full single-load feasibility validates it |
| Leaflet/live map | Enhance | Dependency-free SVG corridor and deterministic telemetry replay existed | Valid, bounded enhancement | Yes | Leaflet + OpenStreetMap tile layer renders existing route/stop/replay state; a tile-error fallback keeps the local corridor view and labels replay honestly |
| Tracking claim clarity | Enhance | UI said “Live replay” | Valid defect | Yes | Now consistently calls it a deterministic/local replay |
| Shipper history dashboard | Build | No real historical data | Valid, narrowed enhancement | Yes | New Shipper Dashboard is current-state-only, scoped to the demo shipper/local created loads, and reads existing scenario KPIs/impact without fabricated history |
| Compliance cockpit | Enhance | Frozen E-Way readiness and documents existed | Partially implemented | Yes | New projection uses existing local readiness only; no legal/government claim |
| Dynamic pricing | Enhance | Deterministic pricing components existed | Partially implemented | Yes | Exposes road/handling/urgency and labels local model limits |
| Live AI, OCR, payment, government/GPS/weather integrations | Build | No secure backend/provider integration | Partially implemented | Yes, local OCR/extraction only | PDF.js native text and bundled browser Tesseract OCR provide real local extraction with review-before-apply; payment, government, GPS, weather, and hosted AI remain absent |

## Hackathon OS component decision (final demo wave)

The following packages were inspected in the sibling Hackathon OS workspace without modifying any of its source. None offered a browser-portable Leaflet renderer or self-contained OCR processor suitable for direct reuse: `@hackathon-os/document-intelligence`, `@hackathon-os/file-media-kit`, and `@hackathon-os/vision-kit` depend on server-side persistence/contracts and require a configured processor; `@hackathon-os/geo-ops` is a Turf/persistence domain package rather than a UI map. Reusing them would have created external workspace or service dependencies, so the demo instead uses standard browser-safe dependencies (`react-leaflet`, `pdfjs-dist`, `tesseract.js`) and bundles its English OCR model. Existing vendored `@hackathon-os/auth-policy` and `@hackathon-os/product-ui` remain the only Hackathon OS runtime dependencies.
