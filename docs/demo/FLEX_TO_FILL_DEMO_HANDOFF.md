# Flex-to-Fill deterministic demo handoff

## Starting point

Use the normal demo reset, then sign in as Operations. The `Bhandara Engineering · Machined brackets` shipment is intentionally rejected in the baseline scenario because its delivery window is too tight; no hidden future load is needed.

## Happy path

1. In Dispatch, run optimization and open **Flex-to-Fill**.
2. Choose Bhandara Engineering and select **Find minimum flexibility**. The evidence ladder shows `+15` still infeasible and `+30` as the first selected option in the deterministic fixture. The counterfactual is 3 → 4 selected shipments, ₹29,183 → ₹38,584 modeled carrier contribution, 12.4% → 12.3% empty running, and 11.4 → 15.2 km incremental detour.
3. Create the flexibility offer. The original load remains unchanged.
4. Log out and use the normal Shipper account. In Shipper Dashboard, review the named offer; accept or decline it. No administrator role is offered or required.
5. After acceptance, log out, return as Operations, run the normal optimizer, and inspect the selected bundle and Coalition Value panel. Expected bundle: 4 shipments, ₹38,584 contribution. Expected exact allocations: Dongargarh Agro ₹8,492; Bhandara Engineering ₹9,401; Rajnandgaon Packs ₹11,282; Bhilai Fabrications ₹9,410 (rounding reconciles to the displayed total).

## Alternate paths and guardrails

- Decline leaves the original window intact.
- Editing or cancelling the target makes an open offer stale.
- A hazardous/physical/facility-conflicted load receives no offer.
- The workflow never promises selection, a rate, a discount, a payment, or a CO2 outcome.

At roughly 390 px, check that the Flex evidence rows and Coalition Value allocations wrap inside the standard panel without horizontal scrolling.

After this sequence, the existing Dispatch map, FleetPlan/load-plan, disruption, E-Way dry-run, Driver/POD and Impact paths retain their normal demo semantics. If a local test left state behind, use **Reset demo data** and restart; it clears Flex offers and analysis as well as the broader scenario.
