# Flex-to-Fill research basis

## Industry landscape, with bounded claims

The relevant Indian freight platforms publicly describe digital load marketplaces, tracking, transport management, procurement, ePOD and settlement: [BlackBuck products](https://www.blackbuck.com/company-products.html), [Freight Tiger](https://www.freighttiger.com/), and [TruckSuvidha help](https://trucksuvidha.com/Help.aspx). Freight Tiger’s public introduction also describes capacity, route and load optimization plus telematics tracking ([source](https://freighttiger.atlassian.net/wiki/spaces/FCS/pages/51314689/Freight%2BTiger%2BIntroduction)).

This establishes a competitive baseline, not a claim that competitors lack every collaboration workflow. LastMileSaathi’s differentiated demonstration is a constrained, explainable workflow for a narrowly-defined operational question: can a rejected MSME shipment become worthwhile if its shipper explicitly grants the smallest delivery-window extension?

| Publicly described baseline | BlackBuck | Freight Tiger | TruckSuvidha | LastMileSaathi demo focus |
| --- | --- | --- | --- | --- |
| Loads / marketplace | Yes | Digital freight network | Load and truck postings | Existing marketplace |
| Planning / visibility | GPS, mapping, alerts | TMS, planning, tracking | Search/filter discovery | Existing route, map and operations surfaces |
| Procurement / execution | Payments and services | Procurement, ePOD, settlement | Marketplace discovery | Existing commercial, POD and compliance flow |
| Explicit minimum consent + bounded fair-value explanation | No universal absence claim | No universal absence claim | No universal absence claim | Implemented local deterministic workflow |

## Research basis

- Horizontal freight collaboration with pickup-and-delivery time windows and fair allocation is a documented operations-research problem: [Krajewska et al., *Journal of the Operational Research Society*](https://www.tandfonline.com/doi/full/10.1057/palgrave.jors.2602489).
- A carrier-coalition study discusses Shapley value as a fair allocation approach and its computational cost: [open-access study](https://pmc.ncbi.nlm.nih.gov/articles/PMC10368763/).
- Pickup/delivery time-window constraints remain central to collaborative pickup-and-delivery formulations: [Sustainability CPDPTW study](https://www.mdpi.com/2071-1050/11/12/3492).
- Collaboration value is sensitive to flexible versus restrictive time windows: [Elting et al.](https://onlinelibrary.wiley.com/doi/full/10.1002/net.22216).

## Product translation

The implementation does not predict future demand or offer automatic discounts. It evaluates the present deterministic scenario, preserves hard safety/physical/facility constraints, and requests consent before changing a shipment’s negotiated delivery window. “Coalition Value” is an explainability calculation using the current route model—not a payment promise, settlement engine, or proof of universal fairness.

Safe claim: “Research-grounded cooperative logistics translated into an MSME-facing dynamic backhaul workflow.” Avoid: “world-first,” “industry-first,” “patented,” or any claim that a named competitor cannot offer a similar workflow.
