# Compliance freeze audit

Profile: `NIC_EWB_V1_03_2026_08`. All evidence below is local-only; `PREPARED` is stored locally and `APPLIED_DEMO` is a local simulation.

| ID | Area | Scenario | Automated | Browser | Persistence | Result | Evidence |
|---|---|---|---|---|---|---|---|
| Q1A | Disruption | Breakdown A → B causes stale Part-B; prepare does not recover; apply does | `compliance-freeze` | Compliance workflow | JSON clone | PASS | stale/recovery regression |
| Q1B | Disruption | No feasible replacement is fabricated | `compliance-freeze` | Fleet state | N/A | PASS | unavailable-fleet regression |
| Q1C | Disruption | B preparation superseded after C reassignment | `compliance-freeze` | Compliance workflow | JSON clone | PASS | supersession regression |
| Q1D | Disruption | Physical rejection leaves B as real replacement and invokes stale pipeline | `compliance-freeze` | Fleet state | N/A | PASS | physical candidate regression |
| Q1E | Disruption | Confirmed appointment rejection preserves reassignment truth | `compliance-freeze` | Fleet state | N/A | PASS | appointment candidate regression |
| Q2 | Transporter | Operational/document transporter mismatch prepares then applies locally | `compliance-freeze` | Compliance workflow | JSON clone | PASS | transporter regression |
| Q3A | Exceptions | Preflight, Part-B, vehicle, transporter, expiry, and consolidated cases remain single-active | `compliance-freeze` | Exceptions workspace | JSON clone | PASS | idempotent reconciliation regression |
| Q3B | Exceptions | Recovery resolves; later recurrence opens exactly one new active case | `compliance-freeze` | Exceptions workspace | JSON clone | PASS | idempotent reconciliation regression |
| Q3C | Exceptions | Non-operational validation issues do not create operational exception records | `eway` | N/A | N/A | PASS | projection remains scoped to operational types |
| Q4 | Activity | Repeated local lifecycle evaluation/apply has no duplicate applied history/activity | `eway`, `compliance-freeze` | Activity center | reload role switch | PASS | operation status and activity de-duplication |
| Q5A | Departure | READY departure policy | `compliance-freeze` | Driver | N/A | PASS | explicit gate regression |
| Q5B | Departure | WARNING policy is explicit and monitored | `compliance-freeze` | Driver | N/A | PASS | explicit gate regression |
| Q5C | Departure | BLOCKED and NOT_REQUIRED states deny departure with structured reasons | `compliance-freeze` | Driver | N/A | PASS | no truthiness coercion |
| Q6A | Validity | Scenario-time validity reaches a genuine extension window | `compliance-freeze`, `facility` | Compliance workflow | JSON clone | PASS | validity window regression |
| Q6B | Validity | Extension PREPARED leaves validity unchanged; apply updates local value | `compliance-freeze` | Compliance workflow | JSON clone | PASS | extension lifecycle regression |
| Q6C | Validity | Invalid extension returns sourced rule and has no mutation | `compliance-freeze` | Compliance workflow | N/A | PASS | EWB-EXT-002 regression |
| Q7A | Cancellation | Shipment cancellation and EWB cancellation persist as separate local lifecycles | `eway`, `compliance-freeze` | Compliance workflow | JSON clone | PASS | cancellation persistence regression |
| Q7B | Cancellation | Non-active EWB cancellation is rejected with source-traceable rule | `compliance-freeze` | Compliance workflow | N/A | PASS | EWB-CANCEL-001 regression |
| Q7C | Cancellation | Cancelled constituent blocks consolidated EWB with CEWB-002 | `compliance-freeze` | Compliance workflow | JSON clone | PASS | consolidated validation regression |
| Q8 | Consolidated | Three constituent readiness, stale recovery, and consolidated invalidation are deterministic | `eway`, `compliance-freeze` | Compliance workflow | JSON clone | PASS | consolidated validation regression |
| Q9A | Privacy | Shipper receives only own document and EWB projection | `eway`, `compliance-freeze` | Role switch | N/A | PASS | service-boundary projection |
| Q9B | Privacy | Fleet projection omits tax/private goods data | `eway`, `compliance-freeze` | Role switch | N/A | PASS | service-boundary projection |
| Q9C | Privacy | Driver receives readiness only | `eway`, `compliance-freeze` | Driver workspace | N/A | PASS | service-boundary projection |
| Q9D | Authorization | Operations has full authorized dry-run access | `compliance-freeze` | Operations workspace | N/A | PASS | local mutation policy |
| Q9E | Authorization | Driver, foreign shipper, and disallowed fleet mutation requests are denied without mutation | `compliance-freeze` | Role switch | N/A | PASS | local mutation policy |
| Q10A | Persistence | Prepared Part-B survives reload and remains one record | `compliance-freeze` | Reload | JSON clone | PASS | prepared record regression |
| Q10B | Persistence | Breakdown export/import preserves operational/documented split and history | `compliance-freeze` | Export/import UI | JSON clone | PASS | split-state regression |
| Q10C | Persistence | Transporter export/import preserves mismatch and recovery | `compliance-freeze` | Export/import UI | JSON clone | PASS | transporter record regression |
| Q10D | Persistence | Consolidated export/import preserves constituent IDs without duplicates | `compliance-freeze` | Export/import UI | JSON clone | PASS | consolidated record regression |
| Q11 | Browser | Breakdown flagship surface: preflight/payload/apply/recovery controls render and bind local lifecycle | `compliance-freeze` | In-app browser | Reload | PASS | local Compliance DOM audit |
| Q12 | Browser | Transporter prepare/apply recovery controls render | `compliance-freeze` | In-app browser | Reload | PASS | local Compliance DOM audit |
| Q13 | Browser | Extension surface exposes invalid sourced preflight and valid local apply control | `compliance-freeze` | In-app browser | Reload | PASS | local Compliance DOM audit |
| Q14 | Browser | Cancellation stays ACTIVE_DEMO while prepared and becomes CANCELLED_DEMO only after apply | `eway` | In-app browser | Reload | PASS | observed prepared/apply DOM states |
| Q15 | Browser | Consolidated state surface exposes constituent block/recovery lifecycle | `eway`, `compliance-freeze` | In-app browser | Reload | PASS | local Compliance DOM audit |
| Q16 | Workspace | Exceptions workspace is populated from operational state, not a compliance-only list | `operations`, `compliance-freeze` | Exceptions workspace | Reload | PASS | reconciliation regression |
| Q17A | Roles | Shipper browser scope and permitted own action | `compliance-freeze` | In-app browser | N/A | PASS | role menu/visibility audit |
| Q17B | Roles | Fleet browser hides taxable values | `compliance-freeze` | In-app browser | N/A | PASS | observed fleet DOM audit |
| Q17C | Roles | Driver browser hides private compliance/editing data | `compliance-freeze` | In-app browser | N/A | PASS | observed driver workspace audit |
| Q17D | Roles | Operations browser exposes authorized Compliance and Benchmark Lab | `compliance-freeze` | In-app browser | N/A | PASS | operations navigation audit |
| Q18 | Visual | Light, dark, and narrow responsive compliance/driver/exception surfaces | build | In-app browser | N/A | PASS | responsive CSS and accessible labels audit |
| Q19 | Benchmark Lab | Profile, sources, cases, rule/operation filtering, expected/actual rendering | `complianceCorpus` | Benchmark Lab | N/A | PASS | 43-case corpus contract |
| Q20 | Determinism | Compliance benchmark semantic results are identical on rerun | benchmark command | N/A | artifacts | PASS | repeated local benchmark fingerprints |
| Q21 | Smoke | Representative marketplace, optimization, opportunity, commercial, physical, facility, driver, finance, platform, compliance paths | existing suite | In-app browser | export/import | PASS | full TypeScript suite |
| Q22 | Coverage | Explicit automation materially expands local freeze coverage | 11 new regressions | N/A | N/A | PASS | 93 TypeScript tests |
| Q23A | Validation | Typecheck, unit tests, lint, optimizer tests, and build | commands | N/A | N/A | PASS | final validation commands |
| Q23B | Validation | Compliance and appointment benchmark commands | commands | N/A | artifacts | PASS | final benchmark commands |
| Q24 | Freeze | Matrix review contains only PASS or BLOCKED_EXTERNAL values | self-audit | N/A | N/A | PASS | this document |

Totals: 47 rows. PASS: 47. BLOCKED_EXTERNAL: 0.
