# ⚡ LastMileSaathi — Real-Time PostgreSQL Backend & Production Data Overhaul Prompt

> **Core Architecture Clarification:**  
> **We are NOT replacing PostgreSQL.** The platform uses **PostgreSQL 16** (via Docker Compose / `pg` client in `server/index.ts`) as its primary relational database and **Express API** on port `8788`, authenticated with **Firebase Auth JWT tokens**.  
> This prompt instructs the agent/Codex to **retain and expand the existing PostgreSQL schema** (`server/schema.sql`), add the missing relational tables/endpoints, eliminate client-side mock fallbacks, and expand `server/seed.ts` with **1,000+ realistic Pan-India records directly in PostgreSQL**.

---

## PART 0 — ARCHITECTURAL AUDIT & CURRENT LIMITATIONS

### 0.1 Summary of State & Limitations

| Section / App | Feature / Tab | Current Limitation | Target Real-Time Architecture |
|---|---|---|---|
| **Shipper** | **Warehouse Scheduling** | Warehouses, docks, capacity, and timeline are static seeds in `fixtures.ts`. Appointments only sync if shipment has a backend ID; otherwise silently falls back to local data. | Dynamic Firestore/Postgres `facilities` and `dockDoors` collections with live capacity calculations, real-time slot booking, and bidirectional truck arrival sync. |
| **Shipper & Ops** | **Impact & Economics** | Computed in frontend in-memory (`src/domain/impact.ts`) using current scenario snapshot. No live fuel, operating cost, carrier settlement, or historical business tracking. | Server-persisted `trips` & `invoices` ledger that aggregates real-time fuel, distance reduction, carbon offsets, and carrier contribution from completed runs. |
| **Fleet Operator** | **Smart Dispatch (Fleet Planning)** | Vehicle availability is local React state; optimizer runs client-side/locally; recommendations are stored in ephemeral workspace state rather than normalized backend tables. | Backend-native dispatch service persisting `fleet_plans` and `vehicle_plans` with real-time vehicle status tracking (`AVAILABLE`, `ASSIGNED`, `IN_TRANSIT`). |
| **Fleet Operator & Ops** | **Opportunity Intelligence** | Forecasts are deterministic static fixtures in `opportunity.ts`. Fill probabilities and corridor trends do not learn from actual marketplace transactions. | Dynamic corridor intelligence engine calculating live fill probabilities, expected supply/demand, and price corridors from historical and active `shipments` data. |
| **Fleet Operator & Driver** | **Load Plan (3D Physical Stacking)** | Placements and 3D bounding boxes are calculated in-memory; plan versions revert when scenario reloads; physical truck geometries are only partially validated. | Persisted `load_plans` collection storing 3D box placements `(x, y, z, orientation)`, axle weight distributions, loading/unloading orders, and rehandling instructions. |
| **Fleet Operator & Shipper** | **Warehouse Scheduling** | Polling every 3s via `localApi()`; no push events; dock door availability is hardcoded. | Real-time `onSnapshot` / WebSocket push stream for dock door state changes, queue progression, detention risk, and cargo-ready handoffs. |
| **Driver** | **Shipment & Route Execution** | Multi-shipment assignments revert to demo trucks; GPS telemetry is simulated/deterministic; truck release logic depends on local state. | Live `truck_runs` collection linked to assigned drivers and vehicles; real GPS telemetry streaming with reverse geocoding; cryptographic POD and automated truck release. |
| **All Apps** | **Data Consistency & Seed Data** | Static fixtures with ~5 loads, 1 corridor (Raipur–Nagpur), and 7 depot points. | **1,000+ realistic Pan-India data points** covering all major freight corridors, vehicle classes, warehouse facilities, invoices, and shipment lifecycle states. |

---

## PART 1 — POSTGRESQL SCHEMA EXPANSION & REST/SSE ENDPOINTS

Retain and extend the existing PostgreSQL schema (`server/schema.sql`) and Express server (`server/index.ts`).

### 1.1 PostgreSQL Tables to Add / Extend (`server/schema.sql`)

```sql
-- Live Warehouse & Depot Master Data
CREATE TABLE IF NOT EXISTS facilities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL CHECK (type IN ('WAREHOUSE', 'FULFILLMENT_CENTER', 'CROSS_DOCK', 'FACTORY')),
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Live Loading/Unloading Dock Bays
CREATE TABLE IF NOT EXISTS dock_doors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  facility_id UUID NOT NULL REFERENCES facilities(id) ON DELETE CASCADE,
  door_number TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('AVAILABLE', 'OCCUPIED', 'MAINTENANCE', 'RESERVED')),
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Persisted 3D Physical Load Plans
CREATE TABLE IF NOT EXISTS load_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id UUID REFERENCES truck_runs(id) ON DELETE CASCADE,
  vehicle_id TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL CHECK (status IN ('FEASIBLE', 'INFEASIBLE', 'REQUIRES_OVERRIDE')),
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Live Opportunity Forecasting Corridors
CREATE TABLE IF NOT EXISTS opportunity_corridors (
  id TEXT PRIMARY KEY,
  origin_city TEXT NOT NULL,
  destination_city TEXT NOT NULL,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Impact and Financial Carbon/Empty-Running Ledgers
CREATE TABLE IF NOT EXISTS impact_ledgers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL REFERENCES users(id),
  run_id UUID REFERENCES truck_runs(id),
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### 1.2 Express REST & Real-Time Endpoints (`server/index.ts`)

Add the corresponding endpoints in Express:
- `GET /v1/facilities` & `GET /v1/facilities/:id/docks` (Live warehouse & dock status)
- `POST /v1/facilities/:id/appointments` & `PATCH /v1/facilities/:id/appointments/:appId`
- `GET /v1/load-plans/:vehicleId` & `POST /v1/load-plans` (Save/fetch 3D load plan versions)
- `GET /v1/opportunities` & `GET /v1/opportunities/:id` (Live dynamic corridor trends)
- `GET /v1/impact/:userId` (Live carbon & carrier economics ledger)
- `GET /v1/events` (Server-Sent Events / SSE stream or WebSocket for push-based real-time state changes)


### 1.2 TypeScript Domain Definitions

Create `src/adapters/firebase/realtimeLogisticsTypes.ts`:

```typescript
import type { Timestamp } from "firebase/firestore";

export interface LiveFacility {
  readonly id: string;
  readonly name: string;
  readonly code: string;
  readonly type: "WAREHOUSE" | "FULFILLMENT_CENTER" | "CROSS_DOCK" | "FACTORY";
  readonly address: {
    readonly line1: string;
    readonly city: string;
    readonly state: string;
    readonly pincode: string;
    readonly lat: number;
    readonly lng: number;
  };
  readonly totalBays: number;
  readonly operatingHours: { readonly openHour: number; readonly closeHour: number };
  readonly averageTurnaroundMinutes: number;
  readonly contactPhone: string;
  readonly isActive: boolean;
  readonly createdAt: Timestamp;
}

export interface LiveDockDoor {
  readonly id: string;
  readonly facilityId: string;
  readonly doorNumber: string;
  readonly type: "GENERAL" | "REEFER" | "HEAVY_CARGO" | "EXPRESS";
  readonly supportedVehicleTypes: readonly ("open-truck" | "closed-container" | "refrigerated")[];
  readonly status: "AVAILABLE" | "OCCUPIED" | "MAINTENANCE" | "RESERVED";
  readonly currentVehicleId?: string;
  readonly currentAppointmentId?: string;
}

export interface LiveFacilityAppointment {
  readonly id: string;
  readonly facilityId: string;
  readonly dockDoorId?: string;
  readonly shipmentIds: readonly string[];
  readonly runId?: string;
  readonly vehicleId?: string;
  readonly driverId?: string;
  readonly type: "PICKUP" | "DELIVERY";
  readonly requestedWindow: { readonly start: Timestamp; readonly end: Timestamp };
  readonly confirmedWindow?: { readonly start: Timestamp; readonly end: Timestamp };
  readonly expectedArrival: Timestamp;
  readonly actualArrival?: Timestamp;
  readonly checkInAt?: Timestamp;
  readonly serviceStartedAt?: Timestamp;
  readonly serviceCompletedAt?: Timestamp;
  readonly departedAt?: Timestamp;
  readonly status: "REQUESTED" | "CONFIRMED" | "ARRIVED" | "WAITING" | "AT_DOCK" | "LOADING" | "UNLOADING" | "COMPLETED" | "MISSED" | "RESCHEDULE_REQUIRED" | "CANCELLED";
  readonly delayReason?: string;
  readonly detentionMinutes: number;
  readonly estimatedCost: number;
  readonly updatedAt: Timestamp;
}

export interface LiveLoadPlan {
  readonly id: string;
  readonly runId: string;
  readonly vehicleId: string;
  readonly version: number;
  readonly status: "FEASIBLE" | "INFEASIBLE" | "REQUIRES_OVERRIDE";
  readonly placements: readonly {
    readonly unitId: string;
    readonly shipmentId: string;
    readonly xCm: number;
    readonly yCm: number;
    readonly zCm: number;
    readonly lengthCm: number;
    readonly widthCm: number;
    readonly heightCm: number;
    readonly weightKg: number;
    readonly orientation: [number, number, number];
    readonly sequenceOrder: number;
  }[];
  readonly axleBalance: "BALANCED" | "FRONT_HEAVY" | "REAR_HEAVY";
  readonly volumeUtilizationPct: number;
  readonly weightUtilizationPct: number;
  readonly rehandlingCount: number;
  readonly loadingInstructions: readonly string[];
  readonly generatedBy: "AUTO_SOLVER" | "MANUAL_DISPATCH";
  readonly createdAt: Timestamp;
}

export interface LiveTruckRun {
  readonly id: string;
  readonly vehicleId: string;
  readonly driverId: string;
  readonly fleetOperatorId: string;
  readonly shipmentIds: readonly string[];
  readonly status: "PLANNED" | "DISPATCHED" | "EN_ROUTE" | "COMPLETED" | "CANCELLED";
  readonly stops: readonly {
    readonly stopId: string;
    readonly type: "PICKUP" | "DELIVERY" | "DEPOT";
    readonly shipmentId?: string;
    readonly facilityId?: string;
    readonly address: { readonly formattedAddress: string; readonly lat: number; readonly lng: number };
    readonly plannedEta: Timestamp;
    readonly actualArrival?: Timestamp;
    readonly status: "PENDING" | "ARRIVED" | "COMPLETED" | "SKIPPED";
  }[];
  readonly totalDistanceKm: number;
  readonly emptyRunningDistanceKm: number;
  readonly revenue: number;
  readonly carrierCost: number;
  readonly currentGps?: { readonly lat: number; readonly lng: number; readonly speedKmh: number; readonly heading: number; readonly updatedAt: Timestamp };
  readonly startedAt?: Timestamp;
  readonly completedAt?: Timestamp;
}

export interface LiveOpportunityCorridor {
  readonly id: string; // e.g. "MUMBAI_DELHI"
  readonly originCity: string;
  readonly destinationCity: string;
  readonly activeDemandLoads: number;
  readonly availableTruckSupply: number;
  readonly fillProbability: number;
  readonly confidence: "HIGH" | "MODERATE" | "LOW";
  readonly recommendedRatePerKm: number;
  readonly trend: "SURGING" | "STABLE" | "DECLINING";
  readonly historicalCompletionRate: number;
  readonly updatedAt: Timestamp;
}
```

---

## PART 2 — 1,000+ REAL-TIME PRODUCTION DATA SEED ENGINE

Create a high-performance backend seeding script (`scripts/seedProductionData.ts` or `src/adapters/firebase/seedProductionData.ts`) that provisions **1,000+ interconnected, realistic Pan-India records**.

### 2.1 Geographic Coverage & Distribution

The dataset must reflect real Indian freight logistics hubs and national highways:
1. **Tier-1 Hubs (Metros):** Delhi-NCR, Mumbai-MMR, Bengaluru, Chennai, Kolkata, Hyderabad, Pune, Ahmedabad.
2. **Tier-2 Logistics Corridors:** Raipur, Nagpur, Indore, Surat, Jaipur, Lucknow, Ludhiana, Guwahati, Visakhapatnam, Kochi.
3. **Key Corridors:**
   - Western Corridor: Mumbai ↔ Ahmedabad ↔ Delhi (NH48)
   - Central Spine: Raipur ↔ Nagpur ↔ Hyderabad (NH53 / NH44)
   - Southern Corridor: Bengaluru ↔ Chennai ↔ Kochi (NH44 / NH544)
   - Eastern Corridor: Kolkata ↔ Patna ↔ Delhi (NH19)

### 2.2 Seed Data Breakdown (1,000+ Records)

| Category | Record Count | Attributes & Variations |
|---|---|---|
| **Users** | **50 Users** | 20 Shippers (FMCG, Pharma, Auto, Agro, Textiles), 15 Fleet Operators (5–50 truck fleets), 12 Verified Drivers, 3 Operations Admins. |
| **Warehouses & Facilities** | **40 Facilities** | Spread across all 18 major cities; includes Warehouses, Inland Container Depots (ICD), Cold Storages, and Cross-Docks with 4–12 dock doors each. |
| **Dock Doors** | **250 Dock Doors** | Real-time door status (`AVAILABLE`, `OCCUPIED`, `MAINTENANCE`), vehicle restrictions (Reefer, Open Truck, 40ft Container). |
| **Vehicles (Fleet)** | **120 Vehicles** | Open-body 10-wheeler (16T), Closed 32ft Container (7.5T), Tata 407 (2.5T), Reefer (6T). Real RC numbers, fitness/permit dates, and current GPS coordinates. |
| **Shipments** | **350 Shipments** | Covering all lifecycle states: `manifested` (60), `pickup_scheduled` (40), `picked_up` (40), `in_transit` (70), `at_hub` (30), `out_for_delivery` (30), `delivered` (60), `exception`/`rto` (20). Real weights (100kg to 14T), dimensions, cargo classes (food, hazmat, fragile), declared values, and AWB numbers (`LMS...`). |
| **Warehouse Appointments** | **200 Appointments** | Slotted across today and the next 7 days, including active `AT_DOCK`, `LOADING`, `WAITING`, and `COMPLETED` appointments with real detention/dwell calculations. |
| **Truck Runs & Dispatches** | **80 Active/Historical Runs** | Multi-stop pickup/drop bundles linking 2–5 shipments per truck with optimized stop sequences and real telemetry tracks. |
| **3D Load Plans** | **80 Load Plans** | Complete 3D geometric placement matrices for cargo packages inside vehicle cargo bays with axle load balance metrics. |
| **Opportunity Corridors** | **50 Corridors** | Live supply/demand metrics, fill probability calculations (35% to 94%), average spot rates (₹32–₹95/km). |
| **Tracking Events & Telemetry** | **500+ Events** | Timestamped GPS breadcrumbs, status transitions, signature/photo POD URLs, and exception notes. |
| **Rate Cards & Invoices** | **120 Commercial Records** | Pan-India city-pair rate cards, generated invoices (`INV-2026-...`), disputed/settled records. |

### 2.3 One-Click Seed Runner

Expand `server/seed.ts` and expose both an npm script and an in-app button in **Operations Admin**:
```bash
npm run db:seed
```
The script will connect directly to PostgreSQL, insert the 1,000+ relational records across all tables, and trigger live updates across all connected clients.


---

## PART 3 — SHIPPER APP: REAL-TIME OVERHAUL

### 3.1 Real-Time Warehouse Scheduling
1. **Live Facility Selection:** Replace `scenario.facilities` fallback with `subscribeToFacilities()`.
2. **Dynamic Dock Bay Timeline:** Render live dock doors fetched directly from `facilities/{id}/dockDoors`. Show real-time occupied vs available slots.
3. **Push-Based Appointment Booking:**
   - Shippers request pickup/delivery dock slots with preferred time windows.
   - Saves to `facilityAppointments` collection.
   - Instantly updates the facility's live timeline across all connected Fleet Operators and Operations screens without page reload.
4. **Live Truck Arrival Progress:**
   - Display dynamic status badges: `EN ROUTE (ETA 14:20)` → `ARRIVED AT GATE` → `AT DOCK BAY 4` → `LOADING (45%)` → `DEPARTED`.
   - Real-time dwell and detention cost counter updating every 60 seconds if truck wait exceeds free window (e.g. >45 mins).

### 3.2 Real-Time Impact & Financial Analytics
1. **Server-Persisted Carbon & Empty-Km Ledger:**
   - Replace in-memory `calculateImpact()` with real-time aggregation from the user's completed `truckRuns` and `shipments`.
2. **Live Metrics Dashboard:**
   - **Empty-Kilometre Reduction (%):** Calculated from consolidated multi-stop routes vs single dedicated trips.
   - **Carrier Contribution & Total Spend (₹):** Live reconciled spend from awarded rate confirmations and settled invoices.
   - **On-Time Delivery Window Compliance (%):** Computed from actual tracking delivery timestamps vs promised delivery SLAs.

---

## PART 4 — FLEET OPERATOR APP: REAL-TIME OVERHAUL

### 4.1 Backend-Native Smart Dispatch
1. **Live Vehicle Availability Registry:**
   - Vehicle cards reflect real-time operational status (`AVAILABLE` vs `ON_TRIP` vs `MAINTENANCE`).
   - When a truck finishes its run or POD is completed, its status automatically switches to `AVAILABLE` at its current GPS location.
2. **Server-Side Dispatch & Optimization Engine:**
   - When the user clicks **"Auto-Suggest Shipments"**, send the active fleet and available unassigned shipments to the optimizer endpoint or Firestore transaction.
   - Persist the resulting bundle into a backend `truckRuns` record with status `PLANNED`.
3. **Dispatch Confirmation:**
   - Accepting a dispatch plan marks the selected shipments as `pickup_scheduled`, assigns the `fleetOperatorId` and `driverId`, and creates the driver's trip manifest in the database.

### 4.2 Real-Time Opportunity Intelligence
1. **Live Corridor Forecasting:**
   - Compute corridor fill probability and expected load volumes from real active shipments and historical completions rather than static math.
2. **Corridor Trend Engine:**
   - Calculate 7-day rolling volume velocity (e.g., *Raipur → Nagpur volume up 18% today*).
3. **Prepared Opportunity Execution:**
   - Preparing a return corridor saves an active `routeIntent` to the backend.
   - Automatically matches incoming shipper postings matching that corridor and sends instant in-app alerts.

### 4.3 Normalized 3D Load Plan System
1. **Persistent 3D Placement Matrix:**
   - When a load plan is generated, save the full `Placement[]` array `(x, y, z, length, width, height, weight, orientation)` to `loadPlans/{planId}`.
2. **Axle Load & Balance Engine:**
   - Validate front-axle vs rear-axle weight distribution against the vehicle's specific `cargoBay` technical ratings.
3. **Live Rehandling & Loading Sequence:**
   - Generate Last-In-First-Out (LIFO) loading instructions based on the driver's stop sequence (`Stop 1 Delivery` loaded last at the rear door).
   - Flag physical rehandling warnings if inner cargo is blocked by other pallets.

---

## PART 5 — DRIVER APP: REAL-TIME EXECUTION & TELEMETRY

### 5.1 Multi-Stop Run Manifest
1. **Live Trip Manifest:**
   - Subscribes to `truckRuns` where `driverId === currentUid` and `status !== 'COMPLETED'`.
   - Displays sequenced pickup and drop stops with real address details, contact numbers, and cargo quantities.
2. **Step-by-Step Status Transitions:**
   - Action buttons write directly to `shipments/{id}/tracking/` subcollection and update `truckRuns`:
     - `REACHED_PICKUP` → `LOADING_COMPLETE` → `IN_TRANSIT` → `REACHED_DESTINATION` → `DELIVERED`.
3. **Cryptographic Proof of Delivery (POD):**
   - Upload recipient signature (canvas data URL / image) and photo evidence directly to Firestore/Storage.
   - Trigger OTP verification for high-value consignments.

### 5.2 Live GPS Tracking & Automated Truck Release
1. **GPS Telemetry Streaming:**
   - Capture device coordinates via Geolocation API (with auto-fallback to route-path interpolation if GPS is unavailable).
   - Write position updates to `vehicles/{vehicleId}.currentLocation` and `truckRuns/{runId}.currentGps`.
2. **Automated Truck Release:**
   - When the final delivery stop is completed and warehouse docks are cleared, clicking **"Close Run"** automatically:
     - Marks `truckRun` as `COMPLETED`.
     - Marks vehicle as `AVAILABLE` at the final delivery city.
     - Releases the driver for the next assignment.
     - Generates final carrier payment and impact ledger records.

---

## PART 6 — CROSS-APP REAL-TIME SYNCHRONIZATION

### 6.1 Zero-Mock Fallback Policy
- **Eliminate Static Demo Fallbacks:** Remove all conditional fallbacks that secretly substitute `fixtures.ts` when backend calls fail.
- **Explicit Loading & Error States:** If the backend is connecting or empty, show sleek glassmorphism skeleton loaders or meaningful empty states (`No active shipments on this corridor. Create one or run the 1,000-point seed`).

### 6.2 Real-Time Event Bus
- Implement Firestore `onSnapshot` listeners across all active view models.
- When an action is taken on one screen (e.g. Driver marks package as `DELIVERED`), the Shipper's tracking timeline, the Fleet Operator's active run card, and the Operations Admin dispatch board must update **instantly in real time without refreshing the page**.

---

## PART 7 — STEP-BY-STEP IMPLEMENTATION & VERIFICATION ORDER

Execute the implementation in this exact sequence:

1. **Step 1: Type Definitions & Data Layer**
   - Create `src/adapters/firebase/realtimeLogisticsTypes.ts`.
   - Update `src/adapters/firebase/facilities.ts`, `loadPlans.ts`, `truckRuns.ts`, and `opportunities.ts` with real-time subscription and mutation methods.
2. **Step 2: 1,000+ Production Data Seed Script**
   - Create `scripts/seedProductionData.ts` with 1,000+ realistic Pan-India records.
   - Add npm script `"seed:backend": "vite-node scripts/seedProductionData.ts"` and an in-app **"⚡ Seed 1,000+ Live Records"** button in Operations Admin.
3. **Step 3: Shipper App Real-Time Integration**
   - Wire `FacilitiesScreen.tsx` to live warehouse & dock collections.
   - Wire `ImpactScreen.tsx` to live run impact ledgers.
4. **Step 4: Fleet Operator Real-Time Integration**
   - Wire `FleetPlanningScreen.tsx` (Smart Dispatch) to live vehicle state and backend `truckRuns`.
   - Wire `OpportunityScreen.tsx` to live marketplace corridor calculations.
   - Wire `LoadPlanScreen.tsx` to persisted `loadPlans`.
5. **Step 5: Driver App Real-Time Execution**
   - Wire `DriverScreen.tsx` to live `truckRuns`, active GPS coordinates, and real POD persistence.
6. **Step 6: Operations & Cross-App Verification**
   - Test simultaneous multi-role sessions (Shipper + Fleet + Driver open in separate browser windows).
   - Verify that updates made by the Driver reflect instantaneously on the Shipper's tracking timeline and Fleet Operator's dashboard.
7. **Step 7: Quality & Build Checks**
   - Run `npm run typecheck` to confirm zero TypeScript compilation errors.
   - Run `npm run test` to verify all domain unit tests pass.

---

## VERIFICATION CHECKLIST

- [ ] `npm run seed:backend` populates 1,000+ records across all collections with zero errors.
- [ ] Shipper Warehouse Scheduling displays live dock doors, allows real slot bookings, and tracks truck progress in real time.
- [ ] Shipper Impact screen reflects live distance, spend, and carbon metrics from actual completed runs.
- [ ] Fleet Smart Dispatch suggests feasible bundles using live available vehicles and saves normalized `truckRuns`.
- [ ] Fleet Opportunity Intelligence reflects live marketplace corridor supply/demand trends.
- [ ] Fleet Load Plan persists 3D package coordinates, validates axle weights, and preserves versions.
- [ ] Driver manifest loads active multi-stop runs, accepts real GPS tracking, uploads POD, and releases vehicle upon run closure.
- [ ] All static mock fallbacks removed — zero silent fixture dependencies.
- [ ] Real-time updates propagate across open client sessions within <500ms.
- [ ] `npm run typecheck` passes with zero errors.
