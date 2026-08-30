# Last Mile Saathi: Application Structure & Workflow

The Last Mile Saathi application uses a centralized state engine (the "Scenario") that connects different personas (Roles) and views (Tabs or Surfaces). Changes made in one tab directly impact the data and options available in others.

This document explains every tab, its features, and how it relates to the rest of the application.

---

## 1. Marketplace & Shipper Tools

These tabs focus on generating and managing the demand (freight) that needs to be moved.

### **Shipment Marketplace** (`marketplace`)
- **Features:** This is the load board where shippers create, view, and manage shipment requests (freight). It includes package geometry (dimensions, weight) and time window constraints.
- **Relationship:** Shipments created here become the input for the **Dispatch** optimizer and **Fleet Planning**. If a shipment lacks physical dimensions, the **Load Plan** tab will warn about "Partial physical validation."

### **Shipper Dashboard** (`dashboard`)
- **Features:** A high-level overview for shippers to track their active shipments, see what is in transit, and view consolidation impact projections.
- **Relationship:** It aggregates data from the **Marketplace** and pulls simulation metrics from **Impact** to show shippers the value of the platform.

### **Commercial Workflow** (`commercial`)
- **Features:** Manages the financial lifecycle of a shipment: opening tenders, submitting offers, confirming rates, and generating/settling invoices.
- **Relationship:** Once a load from the **Marketplace** is assigned to a vehicle in **Dispatch**, it moves into the commercial contracting phase here.

---

## 2. Fleet & Resource Management

These tabs are focused on the supply side: the vehicles, their availability, and route planning.

### **Fleet & Routes** (`fleet`)
- **Features:** Allows fleet operators to view all available vehicles, toggle their availability, and declare "Route Intents" (e.g., this truck is returning from Raipur to Nagpur today).
- **Relationship:** The route intent defined here is the foundational constraint for the **Dispatch** tab. The optimizer will only search for shipments that fit the route and vehicle selected here.

### **Facilities & Appointments** (`facilities`)
- **Features:** Manages physical warehouse locations, operating hours, dock doors, and loading/unloading appointments.
- **Relationship:** When the optimizer runs in **Dispatch** or **Fleet Planning**, it checks these facility constraints to ensure the truck won't arrive when the warehouse is closed or the dock is full.

---

## 3. Operations & Dispatch (The Core Engine)

These tabs are where supply (vehicles) and demand (shipments) are matched together.

### **Dispatch & Scenario** (`dispatch`)
- **Features:** The control center. You select a vehicle (with its route intent) and run the optimization engine. It attempts to pack as many compatible shipments into the vehicle as possible while respecting time windows and detours.
- **Relationship:** This is the glue. It takes supply from **Fleet**, demand from **Marketplace**, constraints from **Facilities**, and generates a result that feeds into **Impact**, **Load Plan**, and **Driver**.

### **Fleet Planning** (`fleet-planning`)
- **Features:** Similar to Dispatch, but operates at a macro level. Instead of optimizing one truck at a time, it evaluates multiple vehicles and unassigned shipments simultaneously to generate a global fleet plan.
- **Relationship:** Once a global plan is accepted here, it assigns loads to specific vehicles, which can then be individually managed in **Dispatch** and executed in **Driver**.

### **Opportunity Intelligence** (`opportunities`)
- **Features:** Forecasts future backhaul opportunities along specific corridors based on historical data and current open loads.
- **Relationship:** Helps the **Fleet** role decide where to send trucks by highlighting routes with high predicted demand, before that demand even materializes in the **Marketplace**.

### **Benchmark Lab** (`benchmark`)
- **Features:** An evaluation tool for operations managers to compare different optimization strategies (e.g., greedy vs. fleet optimizer) on the same scenario.
- **Relationship:** Strictly analytical. It uses the data from the **Marketplace** and **Fleet** to grade the efficiency of the underlying algorithms.

---

## 4. Execution & Analytics

These tabs handle what happens *after* an optimized plan is created.

### **Physical Loading (Load Plan)** (`load-plan`)
- **Features:** A 3D/2D visualizer that calculates exactly how boxes should be packed into the selected truck. It generates stop-by-stop loading and unloading instructions (LIFO - Last In, First Out).
- **Relationship:** Depends entirely on the output of **Dispatch**. If the optimizer assigns 5 shipments, the load planner calculates if they physically fit in the cargo bay geometry defined in **Fleet**.

### **Trip Impact** (`impact`)
- **Features:** Analytics dashboard showing the efficiency gains of the current plan. Calculates empty kilometers saved, weight/volume utilization, and modeled financial contribution.
- **Relationship:** Compares the "planned empty return" (from **Fleet**) against the "consolidated route" (from **Dispatch**) to prove business value.

### **E-Way Bill Compliance** (`compliance`)
- **Features:** A preflight check for government e-way bill generation. It simulates the consolidation of multiple shipments into a single legal transit document (EWB Part-B).
- **Relationship:** Validates the plan created in **Dispatch**. If shipments lack GSTIN or invoice data in the **Marketplace**, this tab will flag them as blocked.

### **Exceptions & Replanning** (`exceptions`)
- **Features:** Simulates real-world problems like a vehicle breakdown, a delayed pickup, or a cancelled load.
- **Relationship:** When an exception is triggered here, it breaks the current plan and forces the user to go back to **Dispatch** to re-run the optimizer and find a new solution.

### **Activity Center** (`activity`)
- **Features:** An audit log of every major action taken in the scenario (optimizations run, intents saved, PODs captured).
- **Relationship:** Tracks the historical flow of data across all other tabs.

---

## 5. On the Ground

### **Driver Workspace** (`driver`)
- **Features:** Simulates the mobile app used by the truck driver. Shows the next stop, GPS coordinates, allows capturing Proof of Delivery (POD), reporting loading issues, and searching for spontaneous return loads.
- **Relationship:** The driver executes the instructions generated by the **Load Plan** (e.g., which boxes to unload). Capturing a POD here updates the shipment status in the **Marketplace** and resolves pending synchronization **Exceptions**.

---

## The Complete Data Flow Loop

1. **Demand & Supply Definition:** Shippers create loads (`Marketplace`). Carriers declare vehicle routes (`Fleet`).
2. **Matching:** Operations runs the optimizer (`Dispatch` / `Fleet Planning`).
3. **Validation:** The plan is checked for physical fit (`Load Plan`) and legal readiness (`Compliance`).
4. **Execution:** The driver performs the route and captures signatures (`Driver`).
5. **Disruption:** If reality fails, exceptions are logged (`Exceptions`), triggering a re-plan.
6. **Settlement:** Once delivered, financial invoices are generated (`Commercial`).
7. **Review:** Efficiency is analyzed (`Impact` / `Benchmark`).
