# 🚚 LastMileSaathi

### **AI-Optimized Multi-Modal Freight Consolidation Platform for Tier-2/3 Logistics**
*Smart India Hackathon (SIH) | Problem ID: SW-07 | Theme: Transportation & Logistics | Category: Software*

---

## 🌟 Overview

**LastMileSaathi** is an enterprise-grade, real-time freight consolidation platform engineered to eliminate structural logistics inefficiencies across India's Tier-2 and Tier-3 industrial corridors.

In India, MSMEs and small manufacturers pay up to **30%–45% higher freight rates** per tonne-kilometre because commercial trucks frequently return empty (*deadheading*) or under-utilized on backhaul routes. LastMileSaathi bridges this gap by unifying **Shippers**, **Fleet Operators**, **Drivers**, and **Operations Administrators** into an algorithmic marketplace powered by:
- 🧠 **Google OR-Tools CP-SAT Combinatorial Optimization** for multi-stop route and backhaul pooling.
- 📦 **3D Geometric Bin Packing & Axle Load Balance Engine** for physical truck loadability.
- 🏭 **Warehouse Dock Slot Scheduling & Detention Minimization Engine**.
- 📜 **GST E-Way Bill Compliance Preflight Engine (GSTN API v1.03 Rules Engine)**.
- 📍 **Real-Time GPS Telemetry, Role-Gated WhatsApp-Style In-App Chat, and Cryptographic e-POD Capture**.

---

## 🚀 Quick Start & Running Locally

### 1. Prerequisites
- **Node.js**: v20+ and npm
- **Python**: v3.12+ (managed with `uv`)
- **Docker Desktop**: for local PostgreSQL 16

### 2. Installation & Setup

```bash
# 1. Install Node dependencies & build local packages
npm install

# 2. Set up the Python virtual environment & OR-Tools CP-SAT optimizer
npm run setup:optimizer

# 3. Start local PostgreSQL 16 database
npm run db:up

# 4. Seed 1,000+ realistic Pan-India logistics records (Users, Facilities, Trucks, Shipments, Runs)
npm run db:seed

# 5. Start the full development stack (Vite + Express API + Python Optimizer)
npm run dev
```

Visit the local URL output by Vite (typically `http://localhost:5173`).

---

## 🧩 Four Interconnected User Portals

```
 ┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
 │                                       PRESENTATION TIER                                          │
 │  ┌──────────────────┐  ┌──────────────────┐  ┌──────────────────┐  ┌──────────────────────────┐ │
 │  │  Shipper Portal  │  │  Fleet Operator  │  │  Driver Console  │  │ Operations Administrator │ │
 │  │ (React/TS/Vite)  │  │ (React/TS/Vite)  │  │ (Mobile PWA/Pill)│  │ (Live Control Tower)    │ │
 │  └────────┬─────────┘  └────────┬─────────┘  └────────┬─────────┘  └────────────┬─────────────┘ │
 └───────────┼─────────────────────┼─────────────────────┼─────────────────────────┼────────────────┘
```

### 1. 📦 Shipper Portal
- **Flipkart-Style 5-Step Shipment Creator:** Pan-India address autocompletion, cargo dimensions ($L \times W \times H\text{ cm}$), volumetric weight, HSN, declared value, and instant AWB/shipping label generation.
- **Bilateral Time & Rate Negotiation:** Propose, counter-offer, and accept freight rates and pickup/delivery windows through a formal state machine (`REQUESTED` $\rightarrow$ `PROPOSED` $\rightarrow$ `CONFIRMED`).
- **Warehouse Dock Scheduling:** Reserve loading/unloading bays with real-time dock availability and truck arrival countdowns.
- **Vertical Tracking Timeline:** Granular milestone tracking with live map rendering.
- **Impact & Economics:** Reconciled logistics spend, vehicle-km saved, and carbon offset tracking.

### 2. 🚛 Fleet Operator Portal
- **Smart Dispatch (AI Fleet Planning):** Live fleet registry (`AVAILABLE`, `ON_TRIP`, `MAINTENANCE`) with one-click **"Auto-Suggest Shipments"** running OR-Tools backhaul pooling.
- **Opportunity Intelligence:** Dynamic corridor supply/demand forecasting, live fill probability %, and spot ₹/km recommendations.
- **3D Load Plan Studio:** Spatial 3D cargo bay visualization, axle balance validation (front vs rear load distribution), and automated LIFO loading sequence generation.
- **Warehouse Dock Management:** Review bay bookings, track queue progression (`ARRIVED`, `WAITING`, `AT_DOCK`, `LOADING`), and monitor detention risk.

### 3. 🚗 Driver Console (Mobile & PWA-Optimized)
- **Multi-Stop Run Manifest:** Sequenced pickup and drop stops with turn-by-turn addresses and cargo manifests.
- **One-Touch Stop Progression:** `[ REACHED PICKUP ]` $\rightarrow$ `[ LOADED ]` $\rightarrow$ `[ IN TRANSIT ]` $\rightarrow$ `[ DELIVERED ]`.
- **Live GPS Telemetry Sync:** Active location streaming to shipper tracking and central control tower.
- **Electronic Proof of Delivery (e-POD):** Digital on-screen signature, photo upload, and OTP verification.
- **Automated Truck Release:** Single click releases vehicle as `AVAILABLE` at the destination city upon final delivery.

### 4. 🎛️ Operations Administrator (Control Tower)
- **Global Live Dispatch Board:** Real-time visibility across all active shipments, unassigned loads, and fleet runs.
- **Exception & Escalation Feed:** Live alerts for transit delays, dock detention risks, and cargo mismatches.
- **GST E-Way Bill Compliance Preflight Studio:** Automated validation against GSTN v1.03 rules with consolidated E-Way bill generation.
- **Benchmark Lab:** Monte Carlo stress-testing across liquidity tiers (Low, Medium, High).

### 💬 Role-Gated WhatsApp-Style Chat
- Integrated real-time messaging between **Shipper $\leftrightarrow$ Fleet Operator $\leftrightarrow$ Driver**.
- Communication threads are strictly role-gated and linked to active AWB consignments with persistent history.

---

## ⚙️ Platform Architecture & Tech Stack

| Layer | Technology / Implementation |
|---|---|
| **Frontend SPA** | React 18, TypeScript (Strict Mode), Vite, Tailwind-compatible CSS Variables, Lucide Icons |
| **Backend API** | Node.js, Express 5.x, PostgreSQL Connection Pooling (`pg`), Zod validation |
| **Relational Database** | PostgreSQL 16 (Docker Compose / Railway-ready) with normalized tables and JSONB indexing |
| **Optimization Microservice** | Python 3.12, Google OR-Tools CP-SAT 9.8, FastAPI / Uvicorn |
| **Authentication & RBAC** | Firebase Authentication with JWT token verification and PolicyAuthorizer |
| **OCR & Document Extraction** | Browser-native PDF text parser + Tesseract.js WASM for client-side invoice OCR |
| **UI Components & Auth Policy** | Vendored `@hackathon-os/product-ui` and `@hackathon-os/auth-policy` |

---

## 🧮 6-Pillar Optimization Engine

1. **Multi-Stop Route Selection Solver (OR-Tools CP-SAT):**
   $$\max \quad \sum_{i \in \text{Selected}} \Big( 0.8 \cdot \text{Contribution}_i + 25 \cdot \text{RecoveredCapacityKm}_i - 65 \cdot \text{DetourKm}_i + 2 \cdot \min(\text{SlackMinutes}_i, 240) \Big)$$
2. **3D Geometric Bin Packing & Axle Balance Engine:** Validates box overlap, support surfaces, and axle weight limits ($\text{Weight}_{\text{front}} \le \text{Rating}_{\text{frontAxle}}$).
3. **Warehouse Dock Slot Scheduling & Detention Engine:** Minimizes dock turnaround time and gate queues.
4. **GST E-Way Bill Compliance Preflight Engine:** Validates GSTINs, PIN distances, HSN codes, and statutory validity periods ($\lceil \text{Distance} / 200\text{ km} \rceil\text{ days}$).
5. **Flex-to-Fill Voluntary Relaxation Engine:** Tests $+15\text{ to }+120\text{ min}$ delivery extensions to convert near-miss loads into booked revenue.
6. **Opportunity Intelligence & Corridor Forecasting Engine:** Computes live backhaul fill probabilities and dynamic rate cards.

---

## 🧪 Quality Gates & Testing

Run the full automated test suite before committing:

```bash
# Typecheck TypeScript across client and server
npm run typecheck

# Run domain unit and integration tests (Vitest)
npm test

# Run Python OR-Tools solver unit tests
npm run optimizer:test

# Run ESLint validation
npm run lint

# Run Monte Carlo benchmarks
npm run benchmark:appointments
npm run benchmark:compliance
```

---

## 📁 Repository Structure

```
├── server/                    # PostgreSQL schema, Express REST API & seed script
│   ├── index.ts               # Express server with JWT auth & endpoints
│   ├── schema.sql             # Relational schema (shipments, runs, docks, chats)
│   └── seed.ts                # Database seeder
├── services/optimizer/        # Python Google OR-Tools CP-SAT selection service
│   ├── selection_solver.py    # Bounded CP-SAT formulation & scoring
│   └── server.py              # HTTP optimizer gateway
├── src/
│   ├── adapters/              # Firebase, PostgreSQL API, and Optimizer gateways
│   ├── app/                   # App navigation, scenario state, product config
│   ├── domain/                # Pure business logic (optimizer, 3D packing, E-Way, dock)
│   ├── features/              # Feature modules (marketplace, fleet, driver, operations, chat)
│   └── shared/                # Common UI components, formatting, and utilities
├── vendor/                    # Vendored Hackathon OS packages
└── docs/                      # Technical reports, setup guides, and references
```

---

## 📄 License & Academic Attribution
Developed for the **Smart India Hackathon (SIH)** under **Problem ID: SW-07**.  
For the complete technical report, see [LASTMILESAATHI_MASTER_REPORT.md](LASTMILESAATHI_MASTER_REPORT.md) or [LASTMILESAATHI_MASTER_REPORT.txt](LASTMILESAATHI_MASTER_REPORT.txt).
