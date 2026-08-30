# 🚀 LastMileSaathi — Production-Grade Overhaul Prompt

> **Context for the AI agent:** You are overhauling "LastMileSaathi", currently a deterministic local demo for consolidating fragmented MSME loads on a hardcoded Raipur–Nagpur corridor. The codebase uses React+TypeScript (Vite), a vendored `@hackathon-os/product-ui` library, Firebase Auth (already integrated for login/signup via `src/adapters/firebase/`), and a local Python OR-Tools CP-SAT optimizer. All operational state lives in browser `localStorage` and is seeded from static fixtures in `src/domain/fixtures.ts`. Your job is to transform this into a **production-grade, pan-India logistics platform** comparable to Delhivery, Ekart, Dunzo, and Porter — with a **real backend**, **real-time data**, **maps**, and **every e-commerce logistics feature** that currently exists in those platforms but is missing here.

---

## PART 0 — MANDATORY: Understand the Current Architecture Before Changing Anything

Read and fully internalize every file listed below. Do NOT start coding until you understand the data flow.

### Current State

| Layer | Files | What It Does Now | What's Wrong |
|---|---|---|---|
| **Domain Types** | `src/domain/types.ts` | Defines `LoadRequest`, `Vehicle`, `Location`, `Bundle`, `OptimizationResult` etc. | `Location` uses a linear `km` field (distance from Raipur). No real addresses. Pickup/delivery are fixed depot IDs from a hardcoded list of 7 locations. |
| **Fixtures** | `src/domain/fixtures.ts` | Seeds 5 demo loads and 1 truck on the Raipur–Nagpur corridor. All timestamps are `Date.parse("2026-08-15T...")`. | Everything is static. No user-created data. The `locationChoices` in `src/app/product.ts` is literally `Object.values(locations)` — 7 fixed points. |
| **Scenario State** | `src/app/scenario.ts` (2385 lines) | A giant React hook (`useScenario`) that holds ALL app state in `useState` calls and persists to `localStorage`. Contains methods for shipments, optimization, fleet planning, commercial, compliance, appointments, e-way bills, etc. | No backend. Everything resets on clear. No multi-user. No real-time sync. |
| **Product Config** | `src/app/product.ts` | `ShipmentDraft` type, `locationChoices`, fleet seed (5 trucks), compliance document seed, role definitions. | `locationChoices = Object.values(locations)` — only 7 fixed corridor points. |
| **Navigation** | `src/app/navigation.ts` | Defines 17 "surfaces" (pages). Roles see filtered subsets of these. | No URL routing. All tab-switching is in-memory state. |
| **Firebase** | `src/adapters/firebase/` | Auth (login/signup/role), profile CRUD on Firestore `users` collection. Already works. | Only stores user profiles. No operational data in Firestore. |
| **Features (UI)** | `src/features/marketplace/`, `fleet/`, `driver/`, `operations/`, `commercial/`, `compliance/`, `impact/`, `profile/` | Rich UI for each role. Shipper creates shipments via `ShipmentDrawer`. Fleet quotes. Driver captures POD. Operations dispatches. | All wired to local `useScenario` state. Shipment creation uses fixed location dropdowns. No maps, no address input, no real tracking. |
| **Optimizer** | `services/optimizer/server.py` + `src/adapters/optimizerGateway.ts` | Local Python OR-Tools CP-SAT solver for load selection. | Only needed for algorithmic route optimization — keep but make it optional for manual workflows. |

### Current User Roles & What They Can Do

| Role | Current Capabilities | What's Missing vs Delhivery/Ekart |
|---|---|---|
| **Shipper** | Create shipment (from fixed locations), set pickup/delivery windows, upload documents, view optimization results, manage commercial quotes. | No free-form address entry. No map. No real-time tracking timeline. No pickup scheduling negotiation. No package dimensions form like Flipkart. No shipment labels/AWB generation. No rate calculator. No bulk upload. |
| **Fleet Operator** | View available loads, submit manual price quotes, manage fleet vehicles, set route intents, run optimizer suggestions. | No incoming pickup request notifications. No accept/reject/counter-propose workflow for timing. No live driver location view. No earnings dashboard. No vehicle maintenance tracking. |
| **Driver** | View assigned trip manifest, advance telemetry, capture POD (photo + signature), report loading issues. | No GPS location sharing. No turn-by-turn navigation. No status update buttons ("Reached pickup", "Loading", "In transit", "Reached delivery"). No OTP-based delivery verification. No earnings view. |
| **Operations/Admin** | Full visibility into dispatch, exceptions, fleet planning, compliance, e-way bills, benchmark lab, impact analytics. | No real-time dashboard with live shipment counts. No SLA monitoring. No customer escalation management. No payment reconciliation. |

---

## PART 1 — Backend (Firebase Firestore — FREE TIER)

Firebase is already integrated for Auth. Extend it to store ALL operational data.

### 1.1 Firestore Collections Schema

Design and implement the following Firestore collections. Use the existing Firebase project (`lastmilesaathi-d2ed6`).

```
users/{uid}
  - uid, email, displayName, role, phone, companyName, gstin,
  - address: { line1, line2, city, state, pincode, lat, lng }
  - createdAt, updatedAt

shipments/{shipmentId}
  - id (auto-generated)
  - shipperId (uid of the creating shipper)
  - status: "draft" | "manifested" | "pickup_scheduled" | "pickup_confirmed" |
            "picked_up" | "in_transit" | "at_hub" | "out_for_delivery" |
            "delivered" | "cancelled" | "rto" | "exception"
  - pickup: { contactName, contactPhone, line1, line2, landmark, city, state,
              pincode, lat, lng, instructions }
  - delivery: { contactName, contactPhone, line1, line2, landmark, city, state,
                pincode, lat, lng, instructions }
  - package: { type ("document"|"parcel"|"bulk"), weight (kg), length, width,
               height (cm), declaredValue (₹), description, fragile, hazmat,
               quantity, hsn }
  - pricing: { estimatedCost, agreedPrice, paymentMode ("prepaid"|"cod"|"credit"),
               codAmount }
  - timing: {
      requestedPickupDate, requestedPickupSlot ("9-12"|"12-3"|"3-6"|custom),
      confirmedPickupDate, confirmedPickupSlot,
      estimatedDeliveryDate, actualDeliveryDate
    }
  - assignment: { fleetOperatorId, vehicleId, driverId, assignedAt }
  - awbNumber (auto-generated tracking number like "LMS" + 10-digit)
  - label: { generated (bool), url }
  - documents: [{ type, url, uploadedAt }]
  - createdAt, updatedAt

shipments/{shipmentId}/tracking/{eventId}
  - timestamp
  - status (same enum as shipment.status)
  - location: { lat, lng, address }
  - description ("Package picked up from sender", "In transit to Nagpur hub", etc.)
  - updatedBy (uid)
  - role ("driver"|"fleet"|"system")
  - photo (optional URL)
  - signature (optional URL)
  - otp (optional — for delivery verification)

shipments/{shipmentId}/negotiations/{negotiationId}
  - type: "pickup_time" | "price" | "delivery_time"
  - initiatedBy (uid)
  - initiatedByRole
  - proposedValue (the date/time/price being proposed)
  - currentValue (the existing date/time/price)
  - status: "pending" | "accepted" | "counter_proposed" | "rejected"
  - counterValue (if counter-proposed)
  - message (optional note)
  - createdAt, respondedAt

vehicles/{vehicleId}
  - ownerId (fleet operator uid)
  - registration, type, make, model, year
  - capacity: { weightKg, volumeM3, lengthCm, widthCm, heightCm }
  - status: "available" | "on_trip" | "maintenance" | "inactive"
  - currentLocation: { lat, lng, updatedAt }
  - documents: [{ type, number, expiryDate, url }]
  - driverId (assigned driver)

drivers/{driverId}
  - userId (uid)
  - fleetOperatorId
  - name, phone, licenseNumber, licenseExpiry
  - currentLocation: { lat, lng, updatedAt }
  - status: "available" | "on_trip" | "offline"
  - rating, totalTrips, totalKm

rates/{rateId}
  - fleetOperatorId
  - fromCity, toCity (or fromPincode, toPincode)
  - vehicleType
  - ratePerKm, baseRate, minCharge
  - validFrom, validTo

notifications/{notificationId}
  - recipientId (uid)
  - type: "pickup_request" | "quote_received" | "time_negotiation" |
          "shipment_update" | "payment_received" | "exception"
  - shipmentId
  - title, body
  - read (bool)
  - createdAt
```

### 1.2 Firestore Security Rules

Write comprehensive security rules:
- Shippers can only read/write their own shipments.
- Fleet operators can read shipments assigned to them or unassigned "manifested" shipments.
- Drivers can read shipments assigned to them and write tracking events.
- Only the shipment creator or assigned fleet can write to negotiations.
- Admin/operations can read everything.

### 1.3 Data Access Layer

Create `src/adapters/firebase/shipments.ts`, `vehicles.ts`, `tracking.ts`, `negotiations.ts`, `notifications.ts`, `rates.ts` with:
- Typed CRUD functions
- Real-time `onSnapshot` listeners for live updates
- Proper error handling
- Offline persistence enabled

### 1.4 Migration from localStorage

- Create a new `useFirestoreScenario` hook that replaces `useScenario` from `src/app/scenario.ts`.
- Wire all existing UI components to use Firestore data instead of local state.
- Keep the optimizer service as-is but make it work with Firestore data.

---

## PART 2 — Pan-India Location System with Maps

### 2.1 Replace Fixed Locations

- **Delete** the dependency on `locations` from `src/domain/fixtures.ts` for shipment creation.
- **Replace** `locationChoices` in `src/app/product.ts` with a dynamic system.
- **Update** `Location` interface in `src/domain/types.ts`:

```typescript
interface Address {
  line1: string;
  line2?: string;
  landmark?: string;
  city: string;
  state: string;
  pincode: string;
  country: "IN";
  lat: number;
  lng: number;
  formattedAddress: string; // from geocoder
  placeId?: string; // Google Maps place ID
}
```

### 2.2 Build AddressPicker Component

Create `src/shared/components/AddressPicker.tsx`:
- Google Maps Autocomplete (restricted to India)
- "Use my current location" button (browser Geolocation API → reverse geocode)
- Manual entry fallback (line1, line2, city, state, pincode)
- Pin-on-map fine-tuning (draggable marker)
- Save frequently used addresses
- Display selected location on an embedded map

### 2.3 Build ShipmentMap Component

Create `src/shared/components/ShipmentMap.tsx`:
- Show pickup (green marker) and delivery (red marker) on a Google Map
- Draw route line between them
- Show estimated distance and travel time
- Used in: Shipment creation form, Shipment details page, Fleet operator view, Driver navigation

### 2.4 Google Maps Setup

- Use Google Maps JavaScript API (free tier: $200/month credit = ~28,000 map loads)
- Store API key in `.env.local` as `VITE_GOOGLE_MAPS_KEY`
- Use `@react-google-maps/api` or `@vis.gl/react-google-maps` library

---

## PART 3 — E-Commerce Grade Shipment Creation (Shipper Flow)

### 3.1 Redesign ShipmentDrawer → Multi-Step Shipment Form

Replace the current `ShipmentDrawer.tsx` with a full-page multi-step form like Flipkart seller panel:

**Step 1: Pickup Address**
- AddressPicker component (autocomplete + current location + manual)
- Contact name, phone number
- Pickup instructions (gate number, floor, business hours)
- "Save this address for future use" checkbox

**Step 2: Delivery Address**
- Same AddressPicker component
- Contact name, phone number
- Delivery instructions
- Map showing both pickup and delivery with route

**Step 3: Package Details**
- Package type: Document / Parcel / Bulk
- Dimensions: Length × Width × Height (cm)
- Weight (kg) — with auto-calculated volumetric weight
- Declared value (₹) — for insurance
- Description / commodity name
- Quantity
- Special handling: Fragile ☐ | Hazmat ☐ | Temperature-sensitive ☐ | Keep upright ☐
- HSN code (optional, for e-way bill)
- Upload product images

**Step 4: Schedule & Pricing**
- Preferred pickup date (date picker)
- Preferred pickup slot: Morning (9–12) / Afternoon (12–3) / Evening (3–6) / Custom
- Delivery urgency: Standard (3–5 days) / Express (1–2 days) / Same Day
- Auto-calculated estimated price based on distance, weight, volume, urgency
- Payment mode: Prepaid / COD / Credit (30-day)
- COD amount (if applicable)
- Manual price override (shipper can set their budget)

**Step 5: Review & Confirm**
- Summary card with all details
- Map preview
- Price breakdown
- "Edit" links back to each step
- "Create Shipment" button → writes to Firestore → generates AWB number → shows success screen with tracking number and option to print label

### 3.2 AWB Number Generation

- Format: `LMS` + 10-digit auto-incrementing number (e.g., `LMS0000000001`)
- Store a counter in Firestore `counters/awb` document
- Use Firestore transaction to ensure uniqueness

### 3.3 Shipping Label Generation

- Generate a printable shipping label with:
  - AWB number + barcode
  - Sender name, address, phone
  - Receiver name, address, phone
  - Package weight/dimensions
  - Payment mode badge
  - QR code linking to tracking page
- Use a library like `jspdf` or `html2canvas` for PDF generation

### 3.4 Bulk Shipment Upload

- CSV/Excel upload for creating multiple shipments
- Template download link
- Validation and error reporting per row
- Progress bar for large uploads

---

## PART 4 — Pickup Scheduling & Time Negotiation Engine

### 4.1 Negotiation State Machine

```
SHIPPER_REQUESTS_PICKUP (date + time slot)
    ↓
FLEET_OPERATOR_VIEWS_REQUEST
    ↓ (three options)
    ├→ ACCEPT → status = "pickup_confirmed"
    ├→ COUNTER_PROPOSE (new date/time) → SHIPPER_REVIEWS
    │      ↓ (three options)
    │      ├→ ACCEPT_COUNTER → status = "pickup_confirmed"
    │      ├→ MODIFY_AGAIN → back to FLEET_OPERATOR_VIEWS
    │      └→ REJECT → status = "pickup_cancelled"
    └→ REJECT → shipper can re-request with different fleet
```

### 4.2 UI Components

**Shipper Side:**
- "Schedule Pickup" button on each manifested shipment
- Date picker + time slot selector
- View negotiation history
- Accept/Reject counter-proposals

**Fleet Operator Side:**
- "Incoming Pickup Requests" section in Fleet dashboard
- Show shipment details + pickup address on map
- Accept / Counter-propose / Reject buttons
- Counter-propose modal with alternate date/time picker + reason text

**Notifications:**
- Real-time in-app notifications (bell icon with badge count)
- Each negotiation step triggers a notification to the other party
- Notification center page showing all notifications

### 4.3 Price Negotiation (Same Pattern)

- Fleet operator can propose a price for any unassigned shipment
- Shipper can accept, reject, or counter-offer
- Same state machine as time negotiation but for price
- Show negotiation history on shipment details

---

## PART 5 — Granular Tracking System (Like Delhivery)

### 5.1 Tracking Status Flow

```
Manifested → Pickup Scheduled → Pickup Confirmed → Picked Up →
In Transit → [At Hub (optional)] → Out for Delivery → Delivered
                                                    ↘ Exception
                                                    ↘ RTO (Return to Origin)
```

### 5.2 Driver Update Interface

Add to `DriverScreen.tsx`:
- **"Update Status" panel** with big action buttons:
  - "Reached Pickup Location" → prompts photo of location
  - "Loading Complete" → prompts package count verification
  - "Departed for Delivery"
  - "Reached Delivery Location"
  - "Delivered" → requires: OTP from receiver OR signature OR photo of delivered package
  - "Exception" → dropdown: Wrong address / Customer unavailable / Package damaged / Refused delivery / Other
- Each status update:
  - Writes to `shipments/{id}/tracking/` subcollection
  - Updates `shipments/{id}.status`
  - Captures current GPS location automatically
  - Sends notification to shipper
  - Optional photo upload

### 5.3 Shipper Tracking View

Build a **vertical timeline component** (`src/shared/components/TrackingTimeline.tsx`):
- Each event shows: icon, status, description, timestamp, location
- Color-coded: Green (completed) → Blue (current) → Gray (upcoming)
- Animated transitions when new events arrive
- Show mini-map with driver's last known location
- "Share tracking link" button
- Estimated delivery countdown

### 5.4 Public Tracking Page

- Route: `/track/{awbNumber}` (or in-app tracking search)
- No login required
- Shows timeline + map + ETA
- Similar to https://www.delhivery.com/track

---

## PART 6 — Fleet Operator Dashboard Overhaul

### 6.1 New Sections for Fleet Tab

**Available Shipments (Marketplace)**
- Show all unassigned "manifested" shipments in the fleet operator's serviceable area
- Filter by: origin city, destination city, package type, weight range, date range
- Sort by: price, distance, date
- "Bid / Quote" button on each

**My Pickups**
- Today's scheduled pickups with addresses + map
- Status: Pending / En Route / Completed
- Assign driver dropdown
- "Navigate" button (opens Google Maps directions)

**Active Shipments**
- All shipments currently being transported by this fleet
- Live driver location on map
- Status progress bar
- SLA timer (time remaining to deliver)

**Earnings & Payments**
- Total earnings this month
- Payment status per shipment (Pending / Processed / Settled)
- Invoice generation
- Payment history

### 6.2 Vehicle Management

Enhance `ManageFleetScreen.tsx`:
- Add/edit vehicle with: make, model, year, registration, capacity
- Upload vehicle documents (RC, insurance, permit, fitness)
- Document expiry alerts
- Maintenance schedule tracking
- Assign/unassign drivers

### 6.3 Driver Management

New screen `ManageDriversScreen.tsx`:
- Add/edit drivers with: name, phone, license, Aadhaar
- Upload driver documents
- View driver location on map
- Driver availability toggle
- Trip history per driver
- Performance metrics (on-time %, customer rating)

---

## PART 7 — Complete Feature Parity with E-Commerce Logistics

These features exist in Delhivery/Ekart/Porter but are completely missing from the current app:

### 7.1 Rate Calculator
- Public-facing widget: "Get a shipping quote"
- Input: origin pincode, destination pincode, weight, dimensions
- Output: estimated price for Standard / Express / Same Day
- Use distance matrix API + configured rate cards

### 7.2 Shipment Returns (RTO)
- "Return to Origin" flow when delivery fails
- Driver marks exception → auto-triggers RTO
- Shipper can manually request return
- Return tracking (reverse timeline)
- RTO charges

### 7.3 Cash on Delivery (COD) Management
- COD amount collection by driver
- COD remittance tracking to shipper
- COD reconciliation reports

### 7.4 Proof of Delivery (POD)
- Enhance existing POD capture:
  - OTP verification (send OTP to receiver's phone)
  - Digital signature on screen
  - Photo of package at doorstep
  - Photo of ID proof (optional)
- POD viewable by shipper in shipment details

### 7.5 Exception & Escalation Management
- Auto-escalation rules: If no pickup within 24h of confirmed time → escalate
- Customer (shipper) can raise a ticket/complaint
- Ticket management UI for operations
- SLA-based priority (P1: 4h, P2: 12h, P3: 24h)

### 7.6 Reports & Analytics Dashboard
- Shipment volume trends (daily/weekly/monthly)
- Delivery success rate
- Average delivery time
- Top corridors (most shipped routes)
- Revenue reports
- Exception reports
- Export to CSV/PDF

### 7.7 Settings & Configuration
- Serviceable pincode management (for fleet operators)
- Rate card configuration
- Notification preferences
- API key management (for future API access)
- Account settings (change password, update profile)

### 7.8 Multi-Language Support
- Hindi and English toggle (India-first)
- All UI strings through i18n

---

## PART 8 — Navigation & Tab Restructuring

### 8.1 New Navigation Structure

Update `src/app/navigation.ts` and the sidebar/tab rendering logic:

**Shipper Tabs:**
1. Dashboard (shipment summary stats, recent shipments, quick actions)
2. Create Shipment (the new multi-step form)
3. My Shipments (list with filters, search by AWB)
4. Track Shipment (AWB lookup → timeline view)
5. Quotes & Payments (existing commercial, enhanced)
6. Reports
7. Settings / Profile

**Fleet Operator Tabs:**
1. Dashboard (today's pickups, active shipments, earnings summary)
2. Available Shipments (marketplace of unassigned loads)
3. My Shipments (assigned to this fleet)
4. Manage Vehicles
5. Manage Drivers
6. Earnings & Payments
7. Rate Configuration
8. Settings / Profile

**Driver Tabs:**
1. Today's Tasks (pickup and delivery stops)
2. Active Trip (map + navigation + status updates)
3. Earnings
4. Profile / Documents

**Operations/Admin Tabs:**
1. Live Dashboard (real-time shipment counts, exceptions, SLA)
2. All Shipments (global view with advanced filters)
3. Fleet Management (all fleet operators)
4. Exception Management
5. Payment Reconciliation
6. Analytics & Reports
7. System Configuration

---

## PART 9 — Technical Implementation Order

Execute in this exact sequence to avoid breaking the app at any step:

### Phase 1: Foundation (Do First)
1. Set up Firestore collections and security rules
2. Create the data access layer (`src/adapters/firebase/shipments.ts` etc.)
3. Add Google Maps API key to `.env.local` and create the `AddressPicker` component
4. Create the new `Address` type and update `Location` interface

### Phase 2: Core Shipment Flow
5. Build the multi-step shipment creation form (replace `ShipmentDrawer`)
6. Implement AWB generation and label printing
7. Build the tracking timeline component
8. Wire shipper "My Shipments" to Firestore with real-time listeners

### Phase 3: Fleet & Driver
9. Build the pickup request / negotiation system
10. Add driver status update buttons and GPS tracking
11. Build fleet operator's "Incoming Requests" and "Active Shipments" views
12. Implement vehicle and driver management screens

### Phase 4: Polish & Parity
13. Add rate calculator, COD management, RTO flow
14. Build the reports/analytics dashboard
15. Add notifications system
16. Restructure all navigation tabs per role
17. Add bulk upload, saved addresses, settings

### Phase 5: Keep What Works
18. Keep the OR-Tools optimizer but wire it to Firestore data
19. Keep the existing e-way bill dry-run feature
20. Keep the benchmark lab and impact analytics
21. Keep Firebase Auth as-is (it already works perfectly)

---

## PART 10 — Critical Constraints

1. **Do NOT break Firebase Auth.** It already works. Only extend Firestore usage.
2. **Use Firebase free tier (Spark plan) features only.** Firestore, Auth, Hosting are free. Do NOT use Cloud Functions (requires Blaze plan). All logic runs client-side or in the existing Python service.
3. **Keep the glassmorphism dark-mode design system.** All new UI must match the existing `src/styles.css` design language (CSS variables, rounded corners, subtle borders, `.panel` class).
4. **Keep `@hackathon-os/product-ui`** components (`ActionButton`, etc.) for consistency.
5. **Google Maps API key is user-provided** in `.env.local`. The app must gracefully degrade if no key is present (show manual address form only).
6. **No SSR.** This is a Vite SPA. Keep it client-side rendered.
7. **Preserve all existing tests.** Add new tests for new features.
8. **TypeScript strict mode.** No `any` types. All interfaces must be explicitly typed.

---

## SUMMARY OF EVERY NEW FEATURE TO ADD

| # | Feature | Exists in Delhivery? | Exists in Current App? | Priority |
|---|---|---|---|---|
| 1 | Free-form address entry (any location in India) | ✅ | ❌ | P0 |
| 2 | Google Maps autocomplete + current location | ✅ | ❌ | P0 |
| 3 | Map showing pickup & delivery route | ✅ | ❌ | P0 |
| 4 | Multi-step shipment creation (like Flipkart) | ✅ | ❌ | P0 |
| 5 | Package dimensions & weight form | ✅ | Partial | P0 |
| 6 | AWB number auto-generation | ✅ | ❌ | P0 |
| 7 | Shipping label with barcode/QR | ✅ | ❌ | P1 |
| 8 | Pickup date/time scheduling | ✅ | ❌ | P0 |
| 9 | Time negotiation (shipper ↔ fleet) | ✅ | ❌ | P0 |
| 10 | Price negotiation (shipper ↔ fleet) | ✅ | Partial | P1 |
| 11 | Real-time tracking timeline | ✅ | ❌ | P0 |
| 12 | Driver status update buttons | ✅ | Partial | P0 |
| 13 | GPS location capture per event | ✅ | ❌ | P1 |
| 14 | OTP-based delivery verification | ✅ | ❌ | P1 |
| 15 | Proof of delivery (photo + signature) | ✅ | Partial | P1 |
| 16 | In-app notifications | ✅ | ❌ | P1 |
| 17 | Rate calculator | ✅ | ❌ | P2 |
| 18 | COD management | ✅ | ❌ | P2 |
| 19 | Return to Origin (RTO) | ✅ | ❌ | P2 |
| 20 | Bulk shipment upload (CSV) | ✅ | ❌ | P2 |
| 21 | Saved addresses | ✅ | ❌ | P2 |
| 22 | Exception/escalation management | ✅ | Partial | P2 |
| 23 | Reports & analytics | ✅ | Partial | P2 |
| 24 | Vehicle document management | ✅ | Partial | P2 |
| 25 | Driver management screen | ✅ | ❌ | P2 |
| 26 | Earnings dashboard (fleet/driver) | ✅ | ❌ | P2 |
| 27 | Firestore backend (replace localStorage) | N/A | ❌ | P0 |
| 28 | Tab restructuring per role | N/A | Partial | P1 |
| 29 | Public tracking page | ✅ | ❌ | P2 |
| 30 | Multi-language (Hindi/English) | ✅ | ❌ | P3 |

**Total: 30 features. 8 are P0 (must have), 9 are P1 (should have), 10 are P2 (nice to have), 3 are P3 (future).**

---

*This prompt is exhaustive. Execute it phase by phase. After each phase, verify the app still runs and all existing features work. Do not proceed to the next phase until the current one is stable.*
