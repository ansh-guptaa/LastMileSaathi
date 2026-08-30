# Claims and simulation audit

Good/currently honest labels include **Synthetic data**, **No live market rate**, **Estimated**, **modeled**, **dry run**, **not submitted**, and explicit local OR-Tools text.

| Claim / wording | Audit verdict |
|---|---|
| “PWA” in README | misleading: no manifest/service worker found (AUD-013) |
| “Live replay” | acceptable only as deterministic local GPS replay; not live GPS |
| “Synthetic reliability”, market history and forecast | synthetic/modelled; UI generally says so |
| EWB status | strong boundary: local, dry-run, no government acceptance |
| “Payment/settled” | UI says SETTLED_DEMO / no funds moved; acceptable |
| “Integration-ready” | must not imply connected production service; optimizer is local loopback and EWB has no credentials |

Most misleading current claim: **PWA**, because the code lacks install/offline application infrastructure and the offline mutation queue is not reload-safe.
