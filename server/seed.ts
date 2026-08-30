import { Pool } from "pg";

const pool = new Pool({ connectionString: process.env.DATABASE_URL ?? "postgresql://lastmilesaathi:local-development-only@127.0.0.1:5432/lastmilesaathi" });
const shipperId = "demo-shipper";
const fleetId = "demo-fleet";
const driverId = "demo-driver";
const shipmentId = "11111111-1111-4111-8111-111111111111";
const vehicleId = "22222222-2222-4222-8222-222222222222";

async function seed() {
  await pool.query("INSERT INTO users (id, email, display_name, role) VALUES ($1, $2, $3, $4), ($5, $6, $7, $8), ($9, $10, $11, $12) ON CONFLICT (id) DO NOTHING", [shipperId, "demo.shipper@lastmilesaathi.local", "Demo Shipper", "SHIPPER", fleetId, "demo.fleet@lastmilesaathi.local", "Demo Fleet", "FLEET_OPERATOR", driverId, "demo.driver@lastmilesaathi.local", "Demo Driver", "DRIVER"]);
  const shipment = {
    status: "manifested", pickup: { contactName: "Bhilai Fabrications", contactPhone: "9000000001", line1: "Bhilai steel cluster", city: "Bhilai", state: "Chhattisgarh", pincode: "490001", country: "IN", lat: 21.1938, lng: 81.3509, formattedAddress: "Bhilai steel cluster, Chhattisgarh" }, delivery: { contactName: "Bhandara Engineering", contactPhone: "9000000002", line1: "Bhandara industrial estate", city: "Bhandara", state: "Maharashtra", pincode: "441904", country: "IN", lat: 21.1689, lng: 79.6509, formattedAddress: "Bhandara industrial estate, Maharashtra" }, package: { type: "bulk", weightKg: 2400, lengthCm: 240, widthCm: 160, heightCm: 210, declaredValue: 14200, description: "Steel fittings", fragile: false, hazmat: false, quantity: 1 }, pricing: { estimatedCost: 14200, paymentMode: "credit" }, timing: { requestedPickupDate: "2026-08-25", requestedPickupSlot: "9-12", estimatedDeliveryDate: "2026-08-27" }, assignment: {}, label: { generated: false }, documents: [] };
  await pool.query("INSERT INTO shipments (id, awb_number, shipper_id, status, data) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO NOTHING", [shipmentId, "LMS0000000001", shipperId, "manifested", shipment]);
  const vehicle = { registration: "CG 04 LM 2207", type: "closed-container", capacity: { weightKg: 9000, volumeM3: 36 }, status: "available", route: { start: { id: "raipur", name: "Raipur industrial area", km: 0, lat: 21.2514, lng: 81.6296 }, end: { id: "nagpur", name: "Nagpur depot", km: 285, lat: 21.1458, lng: 79.0882 }, departAt: Date.now(), finishBy: Date.now() + 10 * 60 * 60_000, maxDetourKm: 32, baseRouteKm: 285 } };
  await pool.query("INSERT INTO vehicles (id, owner_id, driver_id, status, data) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO NOTHING", [vehicleId, fleetId, driverId, "available", vehicle]);
  const admin = await pool.query<{ id: string }>("SELECT id FROM users WHERE role = 'OPERATIONS_ADMIN' ORDER BY created_at LIMIT 1");
  if (admin.rowCount) await pool.query("INSERT INTO notifications (id, recipient_id, read, data) VALUES ('33333333-3333-4333-8333-333333333333', $1, false, $2) ON CONFLICT (id) DO NOTHING", [admin.rows[0].id, { type: "pickup_request", shipmentId, title: "Backend verification shipment", body: "A seeded PostgreSQL shipment is ready to review." }]);
  console.log("PostgreSQL verification data is ready.");
}

seed().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => pool.end());
