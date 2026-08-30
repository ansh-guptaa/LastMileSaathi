# Verified capabilities

| Capability | Evidence in this audit | Roles / persistence | Boundary / demo suitability |
|---|---|---|---|
| Shipment posting and editing | Browser create → reload; edit → reload | Shipper; local session | good for demo |
| Commercial rate negotiation | Browser tender → fleet offer → shipper award → both confirmations | Shipper/Fleet; local session | synthetic spot procurement, good slice |
| CP-SAT single-trip selection | Actual `npm run dev` stack and browser Dispatch run; reasons visible | Ops/Fleet; local session | local loopback service, strong demo |
| Driver assignment/manifest | Fleet acceptance made manifest visible to Driver | Driver; local session | deterministic replay, good visual |
| Opportunity no-lookahead handoff | Browser pre-event boundary and Next event materialization | Fleet/Ops; local session | synthetic but honest |
| Fleet plan proposal | Browser planner generated assignments/unassigned view | Fleet/Ops; local session | apply semantics limited |
| Compliance local dry-run | Existing freeze plus source review | scoped roles/local session | strong simulation-only capability |
| Impact counterfactual | source/tests and selected-plan UI | Operations; derived result | estimated, well labelled |
| Theme listener / responsive basic layout | system theme code and 390px browser width had no horizontal overflow on sampled Fleet/Driver | all roles | basic readiness only |
