# UI control audit

Interactive controls sampled across every registered screen and all roles. Significant working controls: shipment create/edit/reload; Marketplace filters; Dispatch optimizer; fleet accept; tender/offer/award/two-party confirmation; opportunity prepare/Next event; appointment request/slot; EWB dry-run controls; theme/role controls.

Findings:

- Fleet sees enabled **Apply plan** but receives permission denial (AUD-008).
- Appointment “Find next slot” fires but follows immediately with an incorrect MISSED read model (AUD-003).
- Driver POD capture fires before delivery and the screen has no evidence-history control (AUD-006).
- Import uses a browser alert, unlike normal notice/error semantics (AUD-014).
- Fleet navigation duplicates Load plan (AUD-012).

Control-state persistence is working for shipment create/edit, tender/offer/rate confirmation, selected route, and ScenarioClock advance. Export/import is not working for current session version (AUD-001).
