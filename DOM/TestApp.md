# LastMileSaathi — Complete Step-by-Step Manual Verification Guide

This guide provides step-by-step instructions with the exact **Email & Password** credentials to test and verify every feature across all **4 role portals** in your browser.

---

## 🔑 Login Credentials Quick Reference

| Persona / Role | Email (Login ID) | Password | Target Features to Verify |
|---|---|---|---|
| **1. Shipper** | `shipper.test@lastmilesaathi.local` | `TestPassword@123` | Marketplace, Shipment Creation Wizard, Dock Scheduling, Live Impact Ledger ($21.7\%$ Empty-Km Reduction) |
| **2. Fleet Operator** | `fleet.test@lastmilesaathi.local` | `TestPassword@123` | LGD Administrative Cascade, Smart Dispatch Solver, 8-Stop Leaflet Map, 3D Physical Load Plan, Opportunity Intelligence (27 Corridors) |
| **3. Driver** | `driver.test@lastmilesaathi.local` | `TestPassword@123` | Driver Console Manifest, Stop Progression (`LOADED` $\to$ `IN_TRANSIT` $\to$ `DELIVERED`), SHA-256 e-POD Sealing |
| **4. Operations Admin** | `ops.test@lastmilesaathi.local` | `TestPassword@123` | Global Dispatch Board, GSTN v1.03 E-Way Bill Preflight (43/43 Tests), Benchmark Stress Lab, Role-Gated Chat |

---

## 📋 Prerequisites: Starting the Application
Make sure your development server is running in terminal:
```bash
npm run dev
```
Open **`http://localhost:5173/`** in Chrome or your favorite browser.

---

## 🚀 Step-by-Step Verification Protocol

---

### Step 1: Verify the Shipper Portal (`SHIPPER WORKSPACE`)

1. **Log In:**
   - Go to `http://localhost:5173/`.
   - Enter Email: `shipper.test@lastmilesaathi.local`
   - Enter Password: `TestPassword@123`
   - Click **"Log in with email"**.

2. **Verify Shipper Dashboard (`Dashboard` Tab):**
   - Click the **"Dashboard"** button on the left sidebar.
   - **What to observe:** Active order counters, return corridor status indicators, and live green status badge (*"Live operations data connected"*).

3. **Verify Shipment Creation Wizard (`Marketplace` Tab):**
   - Click **"Marketplace"** on the left sidebar.
   - Click the **"Create shipment"** button in the top right.
   - **Step 1:** Select Origin (`Raipur`) and Destination (`Nagpur`). Click **"Next step"**.
   - **Step 2:** Enter Business Name (e.g., `Bhilai Fabrications`), Commodity (`Steel Castings`), and Weight ($2000\text{ kg}$). Click **"Next step"**.
   - **Step 3:** Review the route benchmark price ($\text{₹}35,620$) and click **"Post for quotes"**.
   - **What to observe:** The drawer closes, and the newly generated AWB (e.g. `LMS0000000355`) appears in the Marketplace list with status `Open`.

4. **Verify Warehouse Dock Scheduling (`Warehouse Scheduling` Tab):**
   - Click **"Warehouse Scheduling"** on the left sidebar.
   - In the facility dropdown, select **"Raipur Logistics Park 1 · Raipur"**.
   - **What to observe:** 7 live loading bay statuses (`BAY-01` to `BAY-07`), dwell timers, and active truck queues.

5. **Verify the Live Impact Ledger (`Impact` Tab):**
   - Click **"Impact"** on the left sidebar.
   - **What to observe:**
     - **Baseline Distance:** `1,937 km` (modeled dedicated charter baseline)
     - **Actual Distance:** `1,517 km` (actual consolidated backhaul run)
     - **Empty-km Reduction:** `21.7%` (`420 km` converted into revenue freight)
     - **Carbon Avoided:** `344 kg CO₂e` ($0.82\text{ kg CO}_2\text{e/km}$ emissions factor)
     - **On-Time Delivery:** `100.0%`
     - **Ledger Evidence:** Timestamped completed run records.

6. **Log Out:**
   - Click your account menu icon in the top right corner.
   - Click **"Log out"**.

---

### Step 2: Verify the Fleet Operator Portal (`FLEET OPERATOR WORKSPACE`)

1. **Log In:**
   - Enter Email: `fleet.test@lastmilesaathi.local`
   - Enter Password: `TestPassword@123`
   - Click **"Log in with email"**.

2. **Verify 3-Tier LGD Administrative Cascade (`Manage fleets` Tab):**
   - Click **"Manage fleets"** on the left sidebar.
   - Under **Origin Route**, test the 3-tier dropdown cascade:
     - Select State: `Chhattisgarh` $\to$ District: `Raipur` $\to$ Subdistrict: `Raipur`.
   - Under **Destination Route**, test the cascade:
     - Select State: `Maharashtra` $\to$ District: `Nagpur` $\to$ Subdistrict: `Nagpur (Urban)`.
   - **What to observe:** Dynamic population of districts and subdistricts based on the Government of India Local Government Directory (LGD).

3. **Verify Smart Dispatch & Route Map (`Smart Dispatch` Tab):**
   - Click **"Smart Dispatch"** on the left sidebar.
   - In the **Plan** selector, select the retained confirmed plan.
   - **What to observe:**
     - **Weight Used:** `89%` ($8,900\text{ kg} / 10,000\text{ kg}$ on truck `CG 04 LM 8899`)
     - **Volume Used:** `18%` ($29.2\text{ m}^3 / 30\text{ m}^3$)
     - **Interactive Leaflet Map:** Full OpenStreetMap canvas displaying the multi-drop polyline route across 8 waypoints (Urla $\to$ Butibori $\to$ Bhilai $\to$ Bhandara $\to$ Durg $\to$ Hingna $\to$ Rajnandgaon $\to$ Kalamna).

4. **Verify 3D Physical Load Plan Studio (`Load plan` Tab):**
   - Click **"Load plan"** on the left sidebar.
   - Select Vehicle: `CG 04 LM 8899 · on_trip`.
   - **What to observe:**
     - **Payload Use:** `89%` | **Volume Use:** `18%` | **Axle Balance:** `FRONT HEAVY` / `BALANCED`
     - **Cargo Bay Projection:** 2D/3D physical layout showing color-coded unit placement coordinates ($x, y$) adhering to Last-In First-Out (LIFO) loading logic.
     - **Loading Instructions:** Step-by-step loading sequence guide for warehouse loading crews.

5. **Verify Opportunity Intelligence (`Opportunity intelligence` Tab):**
   - Click **"Opportunity intelligence"** on the left sidebar.
   - **What to observe:** 27 active Indian freight corridors (Bhilai $\to$ Bhandara, Jaipur $\to$ Ahmedabad, Raipur $\to$ Nagpur, Delhi $\to$ Chennai, etc.) with real-time supply/demand ratios, fill probability %, and spot rate recommendations ($\text{₹}93\text{ / km}$).

6. **Log Out:**
   - Click top right account icon $\to$ Click **"Log out"**.

---

### Step 3: Verify the Driver Portal (`DRIVER WORKSPACE`)

1. **Log In:**
   - Enter Email: `driver.test@lastmilesaathi.local`
   - Enter Password: `TestPassword@123`
   - Click **"Log in with email"**.

2. **Verify Driver Manifest & Route Map (`Driver` Tab):**
   - Click **"Driver"** on the left sidebar.
   - In the **Assigned run** dropdown, select `7dcabd13` / `947abe58` (`CG 04 LM 8899`).
   - **What to observe:** Active trip itinerary, remaining route distance (`1,517 km`), and live Leaflet route map with pickup and delivery stop pins.

3. **Verify Multi-Stop Manifest & Stop Progression:**
   - Click the **"Shipments (4)"** tab inside the driver console.
   - **What to observe:** All 4 assigned shipments (`LMS0000000801`-`804`) with interactive stop status buttons (`Mark loaded` $\to$ `Start transit` $\to$ `Mark delivered`).

4. **Verify Electronic Proof of Delivery (e-POD):**
   - Scroll down to the **"Cryptographic proof of delivery"** form.
   - Select a delivered shipment from the dropdown.
   - Enter **Recipient Name** (e.g., `Suresh Sharma`) and **Delivery Note**.
   - **What to observe:** The form validates recipient details and prepares server-side SHA-256 cryptographic hashing to seal the delivery proof.

5. **Log Out:**
   - Click top right account icon $\to$ Click **"Log out"**.

---

### Step 4: Verify the Operations Admin Portal (`OPERATIONS ADMIN WORKSPACE`)

1. **Log In:**
   - Enter Email: `ops.test@lastmilesaathi.local`
   - Enter Password: `TestPassword@123`
   - Click **"Log in with email"**.

2. **Verify Global Dispatch Board (`Dispatch` Tab):**
   - Click **"Dispatch"** on the left sidebar.
   - **What to observe:** Summary counters: `61 open shipments`, `64 available vehicles`, `0 exceptions`, and active fleet schedule cards.

3. **Verify GSTN v1.03 E-Way Bill Compliance Dry-Run (`E-way dry run` Tab):**
   - Click **"E-way dry run"** on the left sidebar.
   - **What to observe:**
     - **Frozen GSTN Engine Profile:** `NIC_EWB_V1_03_2026_08`
     - **6-Pillar Readiness Scorecard:** Vehicle, Goods Document, E-Way Bill, Loadability, Facility, and Tracking Readiness.
     - **Consolidated Transporter Trip Sheet Generation.**

4. **Verify Benchmark Lab & 43-Test Preflight Engine (`Benchmark lab` Tab):**
   - Click **"Benchmark lab"** on the left sidebar.
   - Click the **"Run benchmark"** button.
   - **What to observe:** Monte Carlo stress simulation across Low, Medium, and High liquidity tiers, and 43/43 deterministic preflight corpus test cases verified with **0 false accepts and 0 false rejects**.

5. **Verify Activity Center Audit Trail (`Activity center` Tab):**
   - Click **"Activity center"** on the left sidebar.
   - **What to observe:** Chronological, immutable audit records of all system events (benchmarks run, dispatch plans confirmed, shipments manifested).

6. **Verify Role-Gated In-App Chat (`Chat` Tab):**
   - Click **"Chat"** on the left sidebar.
   - Click on contact **"Ansh Gupta (SHIPPER)"**.
   - Select shipment context attachment `LMS0000000354`.
   - Type a message and click **"Send"**.
   - **What to observe:** Real-time message delivery bubble with timestamp and shipment AWB link.

---

## 🎥 Video Demonstrations
If you want to view pre-recorded walkthroughs of these exact steps, watch the `.webm` recordings in the `DOM/` folder:
- `DOM/01_shipper_portal_walkthrough.webm`
- `DOM/02_fleet_operator_portal_walkthrough.webm`
- `DOM/03_driver_portal_walkthrough.webm`
- `DOM/04_operations_admin_portal_walkthrough.webm`
