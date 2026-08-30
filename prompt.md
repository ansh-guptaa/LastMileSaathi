# 🚀 LastMileSaathi Production Overhaul Prompt

*You are an expert full-stack developer and system architect specializing in logistics, supply chain, and e-commerce platforms like Delhivery and Ekart. Your task is to overhaul the "LastMileSaathi" demo app into a production-grade, Pan-India logistics platform.*

## Context
The current app is a localized, deterministic demo (Raipur–Nagpur corridor) that uses browser storage and predefined fixtures. We are throwing out the local fixtures and pivoting to a real-time, Pan-India platform powered by a production-ready backend (Firebase/PostgreSQL).

## Core Objectives & Architecture Overhaul

### 1. Database & Backend Transition
- **Goal:** Replace all local browser persistence with a real-time database (PostgreSQL via Supabase or Firebase Firestore).
- **Tasks:**
  - Design a robust schema for Users (Shipper, Fleet, Driver, Admin), Consignments/Loads, Vehicles, and Tracking Events.
  - Implement secure API routes (or Firestore rules) for CRUD operations.
  - Migrate away from `src/domain/fixtures.ts` to dynamic backend queries.

### 2. Pan-India Dynamic Location & Map Integration
- **Goal:** Allow shippers to manually enter exact pickup and drop-off addresses anywhere in India.
- **Tasks:**
  - Integrate Google Maps API or Mapbox for address autocomplete, reverse geocoding (auto-detect location), and displaying interactive maps for pickup/drop locations.
  - Replace the fixed list of hubs/depots with a dynamic address model containing coordinates (lat/lng), street, city, state, and pin code.
  - Allow specifying whether the pickup is a standard address, a warehouse, or a specific dock, with custom instructions for each.

### 3. Advanced Scheduling & Negotiation Workflow
- **Goal:** Provide highly customizable timing controls and a robust negotiation process between Shipper and Fleet Operator.
- **Tasks:**
  - Implement a calendar/time-picker UI for Shippers to request specific pickup dates and time windows.
  - Build a negotiation state machine: 
    - `REQUESTED` -> `FLEET_PROPOSED_CHANGE` -> `SHIPPER_MODIFIED` -> `CONFIRMED`.
  - Provide a UI for Fleet Managers to view the requested address and time, and either accept or counter-propose a new time/date.

### 4. Granular Tracking & E-Commerce Style Updates
- **Goal:** Mimic the detailed tracking visibility of Delhivery/Ekart.
- **Tasks:**
  - Create a `TrackingEvents` table/collection to log every state change.
  - Add statuses: `Manifested`, `Pickup Scheduled`, `Picked Up`, `In Transit`, `Arrived at Hub`, `Out for Delivery`, `Delivered`, `Exception`.
  - Provide Driver and Fleet Operator interfaces to manually log these updates or trigger them via GPS geofencing.
  - Build a customer-facing "Tracking Timeline" UI for the Shipper to see every update in real-time.

### 5. Pricing & Manual Controls
- **Goal:** Give manual control over pricing, overriding the automated CP-SAT optimizer when necessary.
- **Tasks:**
  - Add a manual override interface where Fleet Operators and Admins can define the final negotiated freight price.
  - Ensure the billing module reflects custom manual prices rather than purely algorithm-derived rates.

## Execution Steps for the AI

1. **Step 1: Database Setup & Schema Design**
   - Provide the SQL schema (if Postgres) or NoSQL data modeling structure (if Firebase).
   - Write the backend integration layer in `src/adapters/api.ts` to replace local storage.

2. **Step 2: Maps Integration & Address Input**
   - Build a `LocationPicker` component using Maps SDK.
   - Update `LoadRequest` forms to accept dynamic addresses.

3. **Step 3: Negotiation Engine & UI**
   - Update the Fleet Operator dashboard to show incoming requests with address/time.
   - Add the counter-offer modal and status update hooks.

4. **Step 4: Tracking Timeline System**
   - Build a vertical tracking timeline UI (similar to e-commerce apps).
   - Add the driver update action buttons ("Mark Picked Up", "Mark Delivered").

**Execute this plan methodically, starting with Step 1, ensuring all types and backend logic strictly adhere to production standards without relying on static demo fixtures.**
