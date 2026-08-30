# Flex-to-Fill implementation audit

## Implemented scope

- `src/domain/flexToFill.ts`: deterministic minimum-window analysis, hard-blocker rejection, and consent-offer model.
- `src/app/scenario.ts`: role-gated Operations analysis, Shipper-only consent, persistence, stale-offer invalidation, and authoritative CP-SAT gateway counterfactual.
- `src/features/operations/FlexToFillPanel.tsx`: evidence and offer creation.
- `src/features/marketplace/ShipperDashboardScreen.tsx`: Shipper offer review/accept/decline.
- `src/domain/coalitionValue.ts` and Operations panel: bounded exact Shapley allocation from existing route-model contribution.
- `src/app/scenarioPersistence.ts`: validation of persisted offer records.

## Security and truthfulness checks

Operations cannot accept an offer or silently update a delivery window. Shippers cannot create a flexibility offer. `OPERATIONS_ADMIN` is not introduced to the public workflow. The system does not relax hard capacity/cargo/physical/facility constraints, does not fabricate future demand, and does not make payment, discount, selection, or emissions promises.

## Automated evidence

Focused domain tests assert the deterministic target’s minimum `+30` minute selection, hard-blocker refusal, Shapley efficiency/order invariance/dummy behavior, and empty coalition handling. The final suite recorded 141 passing tests (3 intentionally skipped), TypeScript and lint passed, the 13-case optimizer suite passed, and production build passed with only the pre-existing chunk-size advisory. The appointment benchmark completed its 90 deterministic comparisons; both compliance benchmark runs matched all 43 expected outcomes with zero false accepts and zero false rejects.

## Authenticated browser evidence

Using the real local Firebase demo accounts, Operations ran the baseline (3 selected shipments, ₹29,183 contribution), analysed `Bhandara Engineering · Machined brackets`, and received an authoritative CP-SAT evidence ladder: `+15` infeasible; `+30` selected. Operations created the offer without changing the load. The real Shipper account saw the offer, accepted it, and the `ACCEPTED` offer survived reload. Returning to the real Operations account and using the normal optimization control produced a 4-shipment bundle at ₹38,584 contribution, including Bhandara Engineering, with an exact four-party Coalition Value panel. The cargo-incompatible chemical rejection was not offered flexibility.

The negative paths were also exercised after a local reset: Shipper decline produced a persisted `DECLINED` offer with the original shipment constraint intact. A newly created open offer was then invalidated by the real Fleet availability control and appeared to the Shipper as `STALE`, with no acceptance action. This check found and repaired a reset-state defect: reset now clears Flex offer/analysis state, and repeat offers have a scenario-time-qualified ID while equivalent open offers remain deduplicated.

The browser viewport control did not apply its requested 390 px override in this environment (reported width remained 1280 px), so this audit does not claim a browser-verified narrow viewport; the responsive rules were added and the override was reset.
