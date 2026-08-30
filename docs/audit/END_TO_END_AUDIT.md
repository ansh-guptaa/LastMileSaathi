# LastMileSaathi end-to-end product audit

Audit date: 2026-08-16. Scope was observation, browser execution, source tracing, and validation commands only. **No product feature, policy, compliance, optimizer, or Hackathon OS code was changed in this audit.**

## 1. Executive verdict

**Not ready for an uninterrupted SIH-quality end-to-end demo without a focused fix pass.** The product has unusually strong local optimization, simulation disclosure, commercial handoff, and compliance dry-run foundations. Two P0 persistence failures and five P1 journey breaks mean a presenter can reach convincing screens, but cannot honestly rely on reset, export/import, appointment progression, or offline POD recovery.

Readiness: **READY-FOR-FIX-PASS: YES; ready for final submission: NO.**

## 2. Repository baseline

- Repository root: `/Users/anshalankarpatil/Documents/last-mile-saathi`.
- Branch: `main`; **no commits / no resolvable HEAD SHA**. Every repository path was already untracked at audit start, so cleanliness cannot be established from Git.
- Package manager: npm (`package-lock.json`).
- App entry: `src/main.tsx` → `src/app/App.tsx`.
- Session key/schema: `last-mile-saathi-session-v2`, written as version 10.
- Test suites: 17 TypeScript Vitest files / 93 tests; Python OR-Tools: 4 tests.
- Python service: `services/optimizer/server.py`, launched by `npm run dev` on loopback port 8787.
- Registered routes/screens: Dispatch, Exceptions, Marketplace, Fleet, Driver, Activity, Fleet planning, Opportunities, Commercial, Load plan, Facilities, Benchmark Lab, Impact, E-way dry run.
- Hackathon OS sibling: `/Users/anshalankarpatil/Documents/hack-os`, `main` at `06a51e2108315f40b59c2afeba5613d064e10c98`; status was clean. Project uses declared `file:../hack-os/packages/*` dependencies.

## 3. Methodology and executed journeys

The intended full dev path (`npm run dev`) was launched: Vite and the local Python CP-SAT service both started. The browser journey was continuous after one starting reset:

1. Shipper: created `Audit Shipper` shipment, reloaded and confirmed it persisted; edited commodity and reloaded again.
2. Commercial: opened tender, Fleet submitted offer, Shipper awarded, Shipper/Fleet confirmed rate; commercial state separated itself from operational acceptance.
3. Operations/Fleet: ran actual loopback optimizer, inspected selected bundle and structured rejection reasons, then Fleet accepted the bundle.
4. Driver: verified assigned manifest and movement-ready display; captured a queued POD, reloaded, then observed sync report zero restored updates (defect evidence).
5. Opportunity: observed pre-event forecast boundary, prepared it, advanced ScenarioClock, and confirmed a real ScenarioEvent materialized a load.
6. Facility: requested a slot and confirmed it; it immediately appeared MISSED (defect evidence).
7. Fleet planning: generated a plan; Fleet’s visible Apply plan action was denied.
8. Responsive sample: 390px Fleet and Driver DOM widths equalled viewport; no horizontal page overflow on those two samples.

Compliance was kept frozen. Its pre-existing dedicated freeze audit remains the representative evidence for local EWB preflight/dry-run lifecycle.

## 4. Runtime architecture verdict

See [RUNTIME_PATHS.md](RUNTIME_PATHS.md). The real optimizer path uses a local HTTP call to Python OR-Tools CP-SAT; the browser did not use a selection mock. The main integrity weakness is a giant React scenario composition layer that mixes raw local persistence, synthetic clock, wall clock, UI role checks, activity, and every feature’s state. This creates the observed persistence and clock seams.

## 5–13. Subsystem verdicts

| Area | Verdict | Evidence and limiting condition |
|---|---|---|
| Single-trip optimizer | Strong local demo capability | Actual CP-SAT service run; candidate reasons visible; no silent fallback found. It needs the loopback service. |
| Fleet planner | Partially verified | CP-SAT proposal works; apply is role/control-confused and does not form a full execution commitment. |
| Physical loadability | Adequate local model | Tests cover package constraints/commitments; browser fixture trip was aggregate-only, so physical placement was explicitly not modeled. |
| Facility | Broken for demo continuity | Slot lifecycle mixes clocks and immediately becomes MISSED. |
| Opportunity intelligence | Strong simulation-only capability | Event gating/materialization worked; synthetic forecast boundary is disclosed. |
| Commercial | Adequate | Tender → offer → award → two-party confirmation worked and freight was kept separate from goods value. Invoice/POD completion is blocked by POD defect. |
| Driver/POD | Broken for reliable demo | Manifest/telemetry render; pre-delivery POD and reload-safe offline queue fail. |
| Compliance | Adequate local dry-run | Existing freeze verifies local semantics; never a government integration. New freight/document linkage is missing. |
| Impact | Mathematically coherent for its chosen baseline | Same-horizon ledger labels modeled/estimated results and does not claim avoided dedicated trips. |

## 14. Persistence and schema verdict

**Fail.** The app persists a v10 envelope but rejects v10 on import. Reset omits compliance state. Offline queue is in memory while count/POD state persists, producing a false “0 updates synchronized” after reload. See AUD-001, 002, and 004.

## 15–25. Product-quality verdicts

| Area | Verdict |
|---|---|
| Role/privacy | Local projections are sensible; not a server authorization boundary. Fleet/driver privacy samples passed. |
| UI controls | Major controls fired; three controls lead to misleading/broken outcomes (facility, POD, fleet Apply). |
| Responsive/mobile | Basic sampled widths pass; field reliability fails because POD/offline state is not reliable. |
| Accessibility | Accessible names/roles were generally present in sampled browser DOM; no complete keyboard/focus audit or WCAG claim. Import alerts and notice-only errors need attention. |
| Security/privacy | No raw HTML or real credentials found; shallow import/client-only role boundary is not production security. |
| Benchmarks | Compliance and appointment CLI are reproducible; fleet/opportunity/physical have no package CLI benchmark command. |
| Claims | Mostly honest synthetic/local labels; “PWA” overclaims. |
| Architecture | High coupling in `scenario.ts`; clock/persistence boundaries are demonstrably fragile. |
| Performance | Build emitted 488.15 kB JS (142.86 kB gzip) and completed in 141ms local cache; appointment benchmark 456ms. No pathological UI loop observed. |
| Documentation/clean environment | Basic setup and local optimizer startup are documented and worked; README inaccurately says refresh resets persisted state and calls the project PWA. |
| Hackathon OS boundary | Original sibling repository remained clean; declared package reuse is intentional. Runtime still depends on a sibling local file dependency, so a clean install requires that workspace layout. |

## 26. Benchmark integrity and validation

- `npm run typecheck`: PASS.
- `npm test`: PASS — 17 files, **93 tests**.
- `npm run lint`: PASS.
- `npm run optimizer:test`: PASS — **4 tests**.
- `npm run build`: PASS — 1,982 modules; JS 488.15 kB / 142.86 kB gzip.
- `npm run benchmark:appointments`: PASS — 90 paired comparisons; artifact written.
- `npm run benchmark:compliance` twice: PASS — 43/43, 0 false accepts/rejects, 18/18 rules, 6/6 operations; semantically identical outputs.

Only appointment and compliance have package CLI benchmark scripts. Fleet, opportunity, and physical benchmarks exist as domain/UI functions but lack equivalent reproducible package commands.

## 27. Defect count and top findings

Counts: **P0 2; P1 5; P2 4; P3/P4 4.** The authoritative list is [DEFECT_REGISTER.md](DEFECT_REGISTER.md).

Top 10:

1. P0 — own v10 export cannot import.
2. P0 — offline queue vanishes on reload while counter persists.
3. P1 — appointment becomes MISSED immediately due to clock split.
4. P1 — reset leaks compliance state.
5. P1 — newly created freight has no compliance/document projection.
6. P1 — POD allowed before delivery and not visibly auditable.
7. P1 — default new shipment uses wall-clock dates against a fixed ScenarioClock trip.
8. P2 — visible Fleet Apply plan action is denied.
9. P2 — role enforcement is client-side orchestration, not a service boundary.
10. P2 — fleet-plan application is a proposal/status mutation, not a full operational assignment cascade.

## 28. Verified strengths

1. Actual browser path invokes the Python OR-Tools CP-SAT service.
2. Structured optimizer rejections are visible in Dispatch.
3. Single-trip accepted bundle reaches Driver manifest.
4. Shipment create/edit persistence works locally.
5. Tender/offer/award/two-party rate confirmation works visibly by role.
6. Goods invoice and carrier rate language remain separate.
7. Opportunity forecast is visibly distinguished from real materialized loads.
8. Compliance dry-run boundaries are explicit and frozen.
9. Impact ledger separates empty-km conversion, detour, and vehicle-km change.
10. Sampled fleet/driver mobile DOM did not overflow horizontally.

## 29. Problem-statement, differentiator, and demo feasibility

See [PS_COVERAGE.md](PS_COVERAGE.md). Strongest differentiators are explainable local CP-SAT backhaul construction, physical/appointment-aware constraints, honest counterfactual impact, and local compliance disruption handling. They are understandable quickly, but cannot all be safely shown in four minutes until P0/P1 flows are fixed.

A four-minute demo can presently show: baseline → optimizer → accepted Driver manifest → commercial confirmation → impact → local compliance. Do **not** rely on export/import, facility lifecycle, reload of queued POD, or a newly posted shipment joining the fixed route without a fix pass.

## 30. Readiness ratings (0–10)

| Rating | Score | Reason |
|---|---:|---|
| Functional completeness | 7 | Broad feature surface exists, with major lifecycle gaps. |
| Cross-module correctness | 4 | Clock, reset, new-document, plan and offline seams break continuity. |
| Demo reliability | 4 | Strong curated path, but P0/P1 failures are easy to trigger. |
| Problem-statement coverage | 7 | Good breadth, weak real GPS/e-POD/production integration. |
| Optimization credibility | 8 | Real local CP-SAT boundary and visible constraints. |
| Compliance credibility | 7 | Strong local dry-run disclosure; not certification/integration. |
| UX quality | 6 | Clear primary screens, but role/control mismatches and stale status harm trust. |
| Mobile/field usability | 4 | Layout sample passes, offline POD continuity does not. |
| Role/privacy safety | 5 | Sensible local projection, no authoritative backend boundary. |
| Persistence reliability | 2 | Self-import and offline recovery are broken. |
| Benchmark credibility | 6 | Two deterministic CLI benchmarks; others lack CLI parity. |
| Claim honesty | 7 | Most boundaries explicit; PWA wording should be removed. |
| Maintainability | 4 | Monolithic orchestration and clock duplication. |
| Submission readiness | 4 | Requires P0/P1 focused repair and rerun audit. |

## 31. Exact fix order (do not implement in this audit)

### Wave A — P0 blockers

1. **Schema/import contract (AUD-001).** Files: `product.ts`, `scenario.ts`, import tests. Independent. Verify browser export→import, v10 fixture, references/IDs.
2. **Offline queue/POD persistence (AUD-002).** Files: `adapters/hackos.ts`, `scenario.ts`, Driver/Commercial tests. Depends on schema contract. Verify queued reload, repeated sync, POD history, invoice gate.

### Wave B — P1 demo-critical

3. **One ScenarioClock for facility lifecycle (AUD-003).** `scenario.ts`, `FacilitiesScreen.tsx`, facility tests. Independent after persistence. Verify confirm/arrival/queue/dwell/reload.
4. **Deterministic reset (AUD-004).** `scenario.ts`, browser reset regression. Verify compliance/opportunity/POD/full snapshot reset.
5. **New freight lifecycle coherence (AUD-005, AUD-007).** shipment/document/scenario/optimizer boundaries. Verify creation→planable schedule or explicit reason→compliance applicability.
6. **POD execution state/history (AUD-006).** Driver/workflow/Commercial tests. Verify no pre-delivery capture, evidence survives reload and sync.

### Wave C — P2 polish/integrity

7. Align Fleet Apply control with authorization (AUD-008).
8. Make assignment/apply semantics and invalidation explicit (AUD-010).
9. Stabilize activity identity and document client-only authorization (AUD-009/011).
10. Add reproducible CLI entry points/artifact policy for fleet, opportunity and physical benchmarks.

### Wave D — optional/post-SIH

11. Navigation cleanup, error accessibility, PWA wording/service-worker decision, and scenario orchestration decomposition (AUD-012–015).

Not worth fixing before SIH: production government/network integrations, real GPS, payments, legal EWB certification, multi-tenant server security, and a large architecture rewrite. Document these as external/local-demo boundaries instead.

## 32. Audit artifacts

- [Feature inventory](FEATURE_INVENTORY.md)
- [Runtime paths](RUNTIME_PATHS.md)
- [State invalidation map](STATE_INVALIDATION_MAP.md)
- [Impact integrity](IMPACT_INTEGRITY.md)
- [Benchmark audit](BENCHMARK_AUDIT.md)
- [Role matrix](ROLE_MATRIX.md)
- [Control audit](CONTROL_AUDIT.md)
- [Security/privacy](SECURITY_PRIVACY.md)
- [Claims audit](CLAIMS_AUDIT.md)
- [Architecture findings](ARCHITECTURE_FINDINGS.md)
- [Problem-statement coverage](PS_COVERAGE.md)
- [Verified capabilities](VERIFIED_CAPABILITIES.md)
- [Defect register](DEFECT_REGISTER.md)

## 33. Final conclusion

The audit did not become a feature-development pass. Hackathon OS remained unchanged. External-only limitations remain: no production NIC/GST, GPS, price, payment, cloud sync, or live marketplace service. The product is a credible local prototype with a focused, finite repair path—not yet a reliable continuous end-to-end SIH submission demo.

**READY-FOR-FIX-PASS: YES**
