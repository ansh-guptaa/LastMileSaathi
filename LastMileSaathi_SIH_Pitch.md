# LastMileSaathi — SIH Pitch Script (4–5 minutes)

**Use this for slides 2–5 only.** The timings are guides; do not narrate a product demo.

## Part 1 — Proposed Solution (about 65 seconds)

Tier-2 and Tier-3 MSMEs often ship only 500 to 3,000 kilograms. Because those loads do not fill a truck, they can pay 30 to 45 percent more per tonne-kilometre. Meanwhile, trucks frequently return with unused capacity or run empty. Calls, brokers, and manual coordination cannot reliably balance detours, delivery windows, cargo dimensions, dock availability, and GST documentation.

LastMileSaathi turns that fragmented process into one shared freight ecosystem. A shipper publishes a load, a fleet operator makes unused return-route capacity available, the driver receives a simple digital manifest, and the operations team gets a live control layer. Our solution does more than find a nearby load. It makes every consolidated run commercially negotiated, physically loadable, regulatorily pre-cleared, and digitally closed.

Our core combines CP-SAT multi-stop pooling, 3D packing with axle balance and LIFO sequencing, dock-slot scheduling, GST preflight, live GPS, and electronic proof of delivery. LastMileSaathi converts empty miles into a reliable, compliant opportunity for all four stakeholders.

## Part 2 — Technical Approach (about 80 seconds)

Our technical approach is a closed-loop shipment lifecycle, not just a matching screen. The shipper enters cargo, route, timing, and commercial details, and the marketplace publishes the load. Our Python Google OR-Tools CP-SAT solver then identifies compatible backhaul bundles under four hard constraints: weight and volume capacity, pickup-before-delivery precedence, delivery windows, and maximum detour.

Once the operator selects a bundle, the platform validates whether it can travel. The 3D packing engine checks orientation, stacking support, and axle balance, then creates a LIFO loading plan so earlier-delivery cargo is not trapped. The dock engine reserves a compatible slot and flags detention risk. In parallel, the GST engine validates GSTIN, HSN, PIN, vehicle details, and Part-A and Part-B information before departure.

For execution, the driver uses a high-contrast mobile PWA with one-tap milestones, GPS, and OTP, photo, and signature e-POD. Completion releases the truck for its next opportunity. React and TypeScript, Node and PostgreSQL, Python FastAPI, and Firebase JWT with role-based access support the platform. Our reports record 159 passing tests, strict TypeScript checks, and a solver budget of two seconds or less.

## Part 3 — Feasibility and Viability (about 70 seconds)

We designed LastMileSaathi for practical Tier-2 and Tier-3 constraints. The modular stack allows the matching, compliance, and execution layers to evolve independently. Connectivity is often weak, so the driver experience is offline-first: events queue locally and synchronise when connectivity returns. Large, high-contrast actions, camera e-POD, and automatic GPS sync minimise typing.

We have explicit controls for consolidation risks. CP-SAT controls multi-stop decisions; 3D packing prevents loading failures; dock scheduling reduces four-to-eight-hour waiting risk; GSTN v1.03 preflight reduces compliance rejection; and Flex-to-Fill can propose voluntary 15-to-120-minute delivery-window adjustments when a load is nearly feasible.

Our simulation targets are 25 to 38 percent lower LTL freight cost for MSMEs and 40 to 65 percent higher backhaul yield for operators. A 3.5 to 5 percent commission on confirmed freight gives the platform a clear transaction model, with immediate ROI possible on a successful return trip.

## Part 4 — Impact and Benefits (about 65 seconds)

The impact is economic, operational, and environmental. In benchmark simulations, LastMileSaathi targets a 72 to 88 percent reduction in empty-running kilometres. For every vehicle-kilometre avoided, it estimates 1.42 kilograms of CO2 savings. Pilots will validate this through match rate, vehicle fill, detour, empty kilometres avoided, on-time delivery, and E-Way Bill accuracy.

For MSMEs, this means lower freight costs, better visibility, and access to consolidated transport without booking a full truck. For fleet operators, it means improved utilisation and better earnings on return journeys. For drivers, planned docks and digital manifests mean less idle time and clearer workdays. For operations teams, it means exceptions, compliance, and planning are visible in one control tower.

Unlike traditional phone-led trucking and metro-focused aggregators, LastMileSaathi combines combinatorial pooling with physical loadability, dock management, compliance, and driver-first execution for regional MSME corridors. Our rollout path is simple: validate one high-friction corridor, onboard MSMEs and verified return trucks, prove the metrics, then replicate the playbook across industrial clusters. LastMileSaathi is not only filling a truck; it is building the trusted operating layer from spare capacity to compliant delivery. Thank you.
