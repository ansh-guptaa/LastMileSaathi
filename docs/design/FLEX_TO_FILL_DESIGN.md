# Flex-to-Fill design

## Decision contract

1. Operations can analyse only a currently rejected shipment with `DELIVERY_WINDOW_VIOLATION`.
2. The analyser tests the fixed policy ladder `15, 30, 45, 60, 90, 120` minutes by extending only the delivery-window end.
3. Any hard capacity, cargo, vehicle, physical-packing, appointment, facility, or downstream conflict is a stop condition—not a negotiable offer.
4. The first non-infeasible step is shown as evidence; Operations may create an offer, but may never rewrite the shipment window.
5. Only the Shipper can accept or decline. Acceptance changes only that persisted shipment window, invalidates the derived recommendation, and still makes no selection guarantee.
6. Normal optimization then invokes the existing `optimizeBackhaulWithGateway` CP-SAT path. The synchronous analysis is only a transparent candidate search; the gateway result is shown as authoritative counterfactual evidence.

No future load, hidden capacity, price, route, or commitment is invented. The selected vehicle, current loads, existing objective, and all existing feasibility logic remain the source of truth.

## State and invalidation

`FlexibilityOffer` persists original/proposed windows, policy minutes, explanation, timestamps, and lifecycle (`OPEN`, `ACCEPTED`, `DECLINED`, `STALE`). A shipment edit or cancellation marks an open offer stale. Acceptance clears uncommitted optimizer output; the user must run the same optimizer again. Persistence validates offer IDs, shipment references, timestamps, window order, minute values, and lifecycle enum before restore.

## Coalition Value

For the small current selected bundle, let `v(S)` be the existing route model’s modeled contribution when only coalition members `S` are supplied to that same vehicle. For a participant `i`, the UI computes the exact Shapley allocation:

`phi_i = sum over S excluding i of |S|! (n-|S|-1)! / n! × (v(S union {i}) - v(S))`.

The implementation enumerates all subsets only up to six participants; beyond that it reports unavailable rather than presenting a misleading approximation. It is a settlement conversation aid, never an optimizer input or automatic payable amount.
