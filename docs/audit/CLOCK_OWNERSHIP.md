# Clock ownership

`scenarioTime` is the authoritative business clock for the deterministic demo.

| Area | Owner | Rule |
| --- | --- | --- |
| Appointment creation, confirmation, progress, risk and detention | `scenarioTime` | Never compare scenario windows to wall time. |
| Shipment-drawer default windows | `scenarioTime` | New drafts are reproducible from the scenario. |
| POD capture timestamp and offline mutation timestamp | `scenarioTime` | Evidence is ordered with the trip being demonstrated. |
| UI render / activity audit labels | Wall clock | Presentation-only; never drives a workflow decision. |
| Browser / local-storage persistence | No clock authority | Persists the supplied scenario value exactly. |

This split prevents a fixed fixture scenario from immediately becoming late or missed simply because the browser is opened on a different day.
