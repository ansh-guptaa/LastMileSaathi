import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, it } from "vitest";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";

const emulatorReady = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const suite = emulatorReady ? describe : describe.skip;
let environment: RulesTestEnvironment;
const profile = (uid: string, role = "SHIPPER") => ({ uid, email: `${uid}@example.com`, displayName: uid, role, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
const shipment = (id: string, shipperId: string, status = "manifested", assignment: Record<string, string> = {}) => ({
  id, shipperId, status,
  pickup: { line1: "Pickup", city: "Bhilai", state: "Chhattisgarh", pincode: "490001", country: "IN", lat: 21.19, lng: 81.35, formattedAddress: "Bhilai" },
  delivery: { line1: "Delivery", city: "Nagpur", state: "Maharashtra", pincode: "440001", country: "IN", lat: 21.15, lng: 79.08, formattedAddress: "Nagpur" },
  package: { type: "parcel", weightKg: 120, lengthCm: 100, widthCm: 80, heightCm: 70, declaredValue: 12000, description: "Fittings", fragile: false, hazmat: false, quantity: 1 },
  pricing: { estimatedCost: 12000, paymentMode: "credit" },
  timing: { requestedPickupDate: "2026-08-15", requestedPickupSlot: "9-12" },
  assignment, awbNumber: "LMS0000000001", label: { generated: false }, documents: [], createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
});

suite("Firestore user-profile security rules", () => {
  beforeAll(async () => {
    environment = await initializeTestEnvironment({ projectId: "last-mile-saathi-rules", firestore: { rules: readFileSync("firestore.rules", "utf8") } });
    await environment.withSecurityRulesDisabled(async (context) => {
      await Promise.all([
        setDoc(doc(context.firestore(), "users/user-b"), profile("user-b")),
        setDoc(doc(context.firestore(), "users/fleet-a"), profile("fleet-a", "FLEET_OPERATOR")),
        setDoc(doc(context.firestore(), "users/driver-a"), profile("driver-a", "DRIVER")),
        setDoc(doc(context.firestore(), "shipments/manifested-a"), shipment("manifested-a", "user-b")),
        setDoc(doc(context.firestore(), "shipments/driver-a"), shipment("driver-a", "user-b", "pickup_confirmed", { driverId: "driver-a", fleetOperatorId: "fleet-a" })),
      ]);
    });
  });
  afterAll(async () => environment.cleanup());
  it("denies unauthenticated reads and writes", async () => {
    const db = environment.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, "users/user-a")));
    await assertFails(setDoc(doc(db, "users/user-a"), profile("user-a")));
  });
  it("isolates users and permits a name-only self update", async () => {
    const db = environment.authenticatedContext("user-a", { email: "user-a@example.com" }).firestore();
    await assertSucceeds(setDoc(doc(db, "users/user-a"), profile("user-a")));
    await assertSucceeds(getDoc(doc(db, "users/user-a")));
    await assertFails(getDoc(doc(db, "users/user-b")));
    await assertSucceeds(updateDoc(doc(db, "users/user-a"), { displayName: "Updated", updatedAt: serverTimestamp() }));
  });
  it("rejects immutable identity/role changes, admin creation, and unknown collections", async () => {
    const db = environment.authenticatedContext("user-a", { email: "user-a@example.com" }).firestore();
    await assertFails(updateDoc(doc(db, "users/user-a"), { role: "OPERATIONS_ADMIN" }));
    await assertFails(updateDoc(doc(db, "users/user-a"), { email: "changed@example.com" }));
    await assertFails(updateDoc(doc(db, "users/user-a"), { uid: "user-b" }));
    const adminAttempt = environment.authenticatedContext("admin-attempt", { email: "admin-attempt@example.com" }).firestore();
    await assertFails(setDoc(doc(adminAttempt, "users/admin-attempt"), profile("admin-attempt", "OPERATIONS_ADMIN")));
    await assertFails(setDoc(doc(db, "shipments/should-not-exist"), { example: true }));
  });
  it("enforces shipment ownership, marketplace access, and assigned-driver tracking", async () => {
    const shipperDb = environment.authenticatedContext("user-a", { email: "user-a@example.com" }).firestore();
    await assertSucceeds(setDoc(doc(shipperDb, "shipments/shipper-a"), shipment("shipper-a", "user-a", "draft")));
    await assertFails(setDoc(doc(shipperDb, "shipments/not-owned"), shipment("not-owned", "user-b")));
    const fleetDb = environment.authenticatedContext("fleet-a", { email: "fleet-a@example.com" }).firestore();
    await assertSucceeds(getDoc(doc(fleetDb, "shipments/manifested-a")));
    await assertFails(getDoc(doc(fleetDb, "shipments/shipper-a")));
    const driverDb = environment.authenticatedContext("driver-a", { email: "driver-a@example.com" }).firestore();
    await assertSucceeds(setDoc(doc(driverDb, "shipments/driver-a/tracking/event-a"), { timestamp: serverTimestamp(), status: "picked_up", location: { lat: 21.19, lng: 81.35, formattedAddress: "Bhilai" }, description: "Picked up", updatedBy: "driver-a", role: "driver" }));
    await assertFails(setDoc(doc(driverDb, "shipments/manifested-a/tracking/event-b"), { timestamp: serverTimestamp(), status: "picked_up", location: { lat: 21.19, lng: 81.35, formattedAddress: "Bhilai" }, description: "Picked up", updatedBy: "driver-a", role: "driver" }));
  });
  it("shares a shipment-scoped warehouse booking only with authorized participants", async () => {
    const shipperDb = environment.authenticatedContext("user-b", { email: "user-b@example.com" }).firestore();
    const booking = doc(shipperDb, "shipments/manifested-a/appointments/booking-a");
    await assertSucceeds(setDoc(booking, {
      shipmentId: "manifested-a", facilityId: "bhilai", tripId: "trip-a", stopId: "pickup-a", vehicleId: "vehicle-a",
      appointmentType: "PICKUP", requestedWindow: { start: 1, end: 2 }, expectedArrival: 1, status: "REQUESTED",
      priority: 2, createdBy: "user-b", createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
    const fleetDb = environment.authenticatedContext("fleet-a", { email: "fleet-a@example.com" }).firestore();
    await assertSucceeds(getDoc(doc(fleetDb, "shipments/manifested-a/appointments/booking-a")));
    await assertSucceeds(updateDoc(doc(fleetDb, "shipments/manifested-a/appointments/booking-a"), { status: "CONFIRMED", updatedAt: serverTimestamp() }));
    const outsiderDb = environment.authenticatedContext("driver-a", { email: "driver-a@example.com" }).firestore();
    await assertFails(getDoc(doc(outsiderDb, "shipments/manifested-a/appointments/booking-a")));
  });
});
