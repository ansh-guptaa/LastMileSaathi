# Deferred product ideas

These are intentional boundary decisions, not missing placeholders.

- Secure AI copilot, voice extraction, and document OCR: require a server-side provider boundary and user-approved credentials.
- Government E-Way/e-invoice, payments, and production identity: require regulated external integrations and cannot be truthfully simulated as live.
- Live GPS, weather, disaster, toll, and market pricing: require telemetry/provider data. The local deterministic replay and modeled prices remain clearly labeled.
- Trust scoring, claims, fraud, and historical dashboards: require real history/evidence; synthetic history would be misleading.
- Tile-backed Leaflet map: not added because the existing local SVG visual remains available offline and does not imply live routing.
- Micro-hub, EV, multimodal, and generic marketplace expansion: do not strengthen the current SW-07 return-load workflow enough for this pass.
