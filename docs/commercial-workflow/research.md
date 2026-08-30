# Commercial workflow research

## Systems studied

- [Uber Freight Exchange](https://www.uberfreight.com/en-US/carrier-services/freight-bidding-exchange) combines carrier invitations, bid terms and self-service spot bidding. Its useful pattern for LastMileSaathi is a centralized, time-bound offer workflow; its broad contract-procurement scope is intentionally out of scope.
- [Freight Tiger Procurement](https://qa-ft-static-website.freighttiger.com/freight-procurement/) combines digital indents with real-time bidding for contracted and spot transporters. This directly supports a small, known eligible-carrier set for Indian spot freight.
- [DAT Private Network](https://www.dat.com/load-boards/private-network) and [Priority Booking](https://www.dat.com/load-boards/priority-booking) show the value of offering freight directly to trusted partners and controlling who can see each offer.
- [DAT RateView](https://www.dat.com/rateview/tab-dat-load-boards) distinguishes rate intelligence from a negotiated commercial commitment. DAT also emphasizes carrier qualification and transparent negotiation, rather than selecting only the lowest rate.

## Patterns adopted

1. A shipper opens a short-horizon direct offer or limited spot tender only to operationally eligible fleet vehicles.
2. Offers have a validity deadline, a traceable counter-offer chain, and explicit withdrawal/rejection/expiry states.
3. The shipper compares price alongside pickup/delivery commitments, readiness, route alignment and clearly labelled synthetic operational history.
4. Awarding is manual and revalidates shipment, vehicle, capacity, feasibility and readiness. A commercial award does not accept a trip.
5. A durable rate confirmation captures what both sides confirmed. Delivery plus synchronized POD then gates invoice submission.
6. Historical commercial context is labelled **Synthetic demo history** and is a reference only—not a live market rate.

## Patterns rejected

- Public anonymous auction mechanics and automatic lowest-bid awards: unsuitable for a small MSME carrier network and weak on operational controls.
- Annual RFP/routing-guide functionality: disproportionate to the short-horizon backhaul workflow.
- Treating optimizer contribution or modeled PriceEngine output as a binding rate: it is shown only as a reference estimate.
- Payments, wallets, escrow, bank details or settlement integrations: the product models settlement state only.

## Fit for LastMileSaathi

The chosen workflow keeps the three decisions separate: the optimizer establishes feasible capacity, procurement establishes an agreed price, and existing carrier acceptance/trip execution establishes physical commitment. This makes fast spot backhaul negotiations auditable without claiming a live market or bypassing operational constraints.
