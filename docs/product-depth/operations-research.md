# Operational-depth research

Reviewed August 2026: Uber Freight TMS material, project44 exception-management material, FourKites visibility guidance, Freight Tiger control-tower guidance, Onfleet POD support, Locus delivery-integration material, and public Fleetx/Shipsy product material.

## What credible operational products have in common

- An exception is a deviation from the plan, not a generic alert. It carries context, a priority, an owner/state, and a concrete recovery action. project44 describes the lifecycle as detection, classification, notification, resolution, then analysis; its collaboration guidance also stresses visible acknowledgement to avoid duplicate work.
- Control towers focus attention with ETA/SLA and route-deviation context. Uber Freight and Freight Tiger both position current ETA, route deviations, and actionable alerts together rather than as disconnected dashboards.
- POD is evidence, not merely a status transition. Onfleet supports attached photos and a recipient signature, while Locus documents recipient, timestamp, proof image URL/signature and exception/recovery action as practical delivery event data.
- Carrier visibility needs operational facts and an auditable history, not an opaque score. FourKites ties exception history to carrier conversations and performance improvement.
- Indian visibility products such as Freight Tiger expose document/route alerts, including e-way-bill expiry. This project therefore treats vehicle insurance, permit and driver licence as reviewable demo metadata, not legal validation or an invented regulatory block.

## Product decision for LastMileSaathi

The smallest credible layer is a deterministic exception desk tied to the existing trip state and re-optimizer; explainable schedule ETA/slack; local POD evidence metadata; a readiness summary based on explicitly selected documents; and one shared activity history. There is no ML ETA, telematics claim, legal certification, or automatic remediation.

Sources: [Uber Freight TMS control tower](https://insights.uberfreight.com/hubfs/UF%20TMS%20eBook%201.pdf?hsLang=en), [project44 exception events](https://www.project44.com/resources/what-is-an-exception-event-in-supply-chain-management/), [FourKites exception management](https://www.fourkites.com/blogs/how-to-effectively-managing-exceptions-with-ocean-visibility/), [Freight Tiger visibility alerts](https://www.freighttiger.com/visibility-for-logistics-service-providers/), [Onfleet proof of delivery](https://support.onfleet.com/hc/en-us/articles/10348848090644-Proof-of-Delivery), [Locus delivery event integration fields](https://locus.sh/blogs/how-it-teams-evaluate-api-integrations-for-logistics-platforms/).
