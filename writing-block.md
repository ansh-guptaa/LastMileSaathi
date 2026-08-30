# LastMileSaathi — Four-Part SIH Pitch

## Part 1 — The hook and scale of the problem  
**Presenter 1 | Slides 1–2 | 40–45 seconds**

*[Look at the judges. Do not introduce every team member. Pause after the opening line.]*

“Good morning.

**India does not have a truck shortage. India has a coordination shortage.**

Picture a truck completing a 1,000-kilometre delivery tonight. Tomorrow, it returns with empty space—while an MSME on that same corridor is desperately calling brokers and paying for another vehicle.

NITI Aayog estimates that Indian trucks travel **28 to 43 percent of their distance without any load**.

If consolidation prevents just one additional 1,000-kilometre heavy-truck journey, using the 1.42-kilogram-per-kilometre estimate in our impact model, that is approximately **1.42 tonnes of CO₂**—around **65 mature-tree-years** of absorption.

That empty truck is not carrying nothing. It is carrying **wasted money, wasted fuel and wasted air.**”

*[Change to Slide 2.]*

## Part 2 — What LastMileSaathi actually solves  
**Presenter 2 | Slides 2–3 | 40 seconds**

“That is why we built **LastMileSaathi**.

A shipper publishes a 500-to-3,000-kilogram load, while fleet operators publish available return capacity.

But our platform does much more than match point A with point B.

Our CP-SAT engine pools compatible multi-stop shipments while respecting capacity, delivery windows and maximum detours. Our 3D packing engine verifies orientation, support, axle balance and unloading order.

GST and E-Way Bill preflight checks compliance. Dock scheduling reduces warehouse waiting. GPS tracking and OTP-and-photo e-POD digitally close the trip.

So every consolidated journey is **commercially agreed, physically loadable, regulatorily ready and digitally traceable.**”

## Part 3 — Why this is not a copy  
**Presenter 3 | Slides 3–4 | 40 seconds**

“This is where LastMileSaathi is fundamentally different from a normal logistics marketplace.

A traditional marketplace asks:  
**‘Is a truck available near Point A?’**

We answer a much harder question:

**‘Can multiple MSME shipments share one returning truck, arrive on time, be loaded safely in delivery order, clear compliance and avoid warehouse queues?’**

Six connected optimization engines answer that question—routing, 3D packing, dock scheduling, GST preflight, Flex-to-Fill and corridor opportunity intelligence.

The platform uses a modular React, Node, FastAPI and PostgreSQL architecture. Its offline-first driver application and role-based access are designed specifically for unreliable connectivity and fragmented Tier-2 and Tier-3 logistics operations.”

## Part 4 — Impact and demo transition  
**Presenter 4 | Slide 5 | 35 seconds**

“The outcome is one recovered return journey:

Lower freight cost for the shipper.  
New backhaul revenue for the fleet operator.  
Less waiting for the driver.  
And fewer avoidable kilometres for India.

Our model currently targets **25 to 38 percent shipper savings** and **40 to 65 percent higher backhaul yield**. These are targets that we will validate through corridor pilots—not inflated production claims.

Trucks already generate approximately one-third of India’s transport-related CO₂ emissions, and the problem will grow with freight demand.

**We are not putting more trucks on India’s roads. We are making the kilometres already being driven productive.**

Now, let us show you one complete journey.”

# Project Showcase — 2 Minutes 15 Seconds

## 1. Shipper creates the load — 25 seconds

“This MSME needs to move a 1,500-kilogram consignment but cannot economically hire an entire truck. The shipper enters cargo dimensions, pickup, delivery, timing and GST details, then publishes the shipment.”

## 2. AI identifies the backhaul opportunity — 30 seconds

“A truck has completed its primary delivery and is returning with available capacity. LastMileSaathi detects the corridor overlap and pools compatible shipments.

Notice that this is not a simple nearest-truck match. The solver considers capacity, delivery sequence, time windows, detour and Flex-to-Fill alternatives.”

## 3. Physical and regulatory checks — 30 seconds

“Before anyone accepts the trip, our 3D engine verifies whether the cargo actually fits, maintains axle balance and keeps the correct LIFO unloading order.

Simultaneously, GST and E-Way Bill details are preflighted, and a compatible dock slot is reserved.”

## 4. Fleet and driver execution — 30 seconds

“The fleet operator receives the optimized route and quote. Once accepted, the driver gets a high-contrast mobile manifest.

During execution, the system provides GPS updates, works through low-connectivity conditions, and completes delivery using OTP, photograph and signature-based e-POD.”

## 5. Control tower and measurable result — 20 seconds

“The control tower now has one traceable journey—from shipment creation to payment reconciliation—with cost, utilization, detention and environmental impact recorded.”

# Final Closing — 10 Seconds

“LastMileSaathi does not ask India to purchase another truck to solve logistics.

**It helps India use the truck that is already coming home.**

Thank you.”