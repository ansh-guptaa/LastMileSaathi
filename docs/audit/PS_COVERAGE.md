# SW-07 problem-statement coverage

| Dimension | Rating | Evidence / limitation |
|---|---|---|
| Marketplace matching | ADEQUATE | shipper post/edit, load board, fleet tender response; no multi-tenant backend |
| Route/load optimization | STRONG | constrained deterministic candidate generation and local CP-SAT selection |
| Empty-running reduction | STRONG | explicit same-route counterfactual ledger |
| GPS | WEAK | deterministic replay only |
| e-POD | WEAK | capture UI exists; reload-safe offline queue is broken |
| Dynamic pricing | ADEQUATE | explicit synthetic tender/offers, no live rate feed |
| GST E-Way readiness | ADEQUATE | strong local dry-run/preflight boundary, no NIC integration |
| Matching efficiency | ADEQUATE | explainable optimizer/fleet planner, no production marketplace scale evidence |
| Non-technical UX | ADEQUATE | role navigation and labels are approachable; gaps/misleading controls remain |
| Compliance accuracy | ADEQUATE | source-pinned local corpus, not legal certification |
