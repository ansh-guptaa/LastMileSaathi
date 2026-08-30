import { describe, expect, it } from "vitest";
import { facilitySeed, plannedReturnTruck, demoLoads, detentionPolicySeed } from "./fixtures";
import { dwell, findSlots, serviceDuration, transitionAppointment, type FacilityAppointment } from "./facility";

const facility = facilitySeed[0];
const appointment = (overrides: Partial<FacilityAppointment> = {}): FacilityAppointment => ({ id: "appointment-a", facilityId: facility.id, dockDoorId: facility.dockDoors[0].id, shipmentIds: [demoLoads[0].id], tripId: "trip-a", stopId: "pickup-a", vehicleId: plannedReturnTruck.id, appointmentType: "PICKUP", requestedWindow: demoLoads[0].pickupWindow, expectedArrival: demoLoads[0].pickupWindow.start, status: "REQUESTED", priority: 1, createdBy: "ops-a", createdAt: 1, updatedAt: 1, ...overrides });

describe("facility appointments", () => {
  it("allocates compatible parallel dock slots without same-dock overlap", () => {
    const service = serviceDuration(facility, "PICKUP", [demoLoads[0]]);
    const slots = findSlots({ facility, appointments: [appointment({ status: "CONFIRMED", confirmedWindow: { start: demoLoads[0].pickupWindow.start, end: demoLoads[0].pickupWindow.start + service.totalMinutes * 60_000 } })], vehicle: plannedReturnTruck, loads: [demoLoads[0]], type: "PICKUP", requestedWindow: demoLoads[0].pickupWindow, expectedArrival: demoLoads[0].pickupWindow.start, serviceMinutes: service.totalMinutes });
    expect(slots.length).toBeGreaterThan(0);
    expect(slots[0].dockDoorId).toBe(facility.dockDoors[1].id);
  });
  it("enforces lifecycle transitions and computes explicit dwell/detention", () => {
    const confirmed = transitionAppointment(appointment(), "CONFIRMED", 2, { confirmedWindow: demoLoads[0].pickupWindow });
    expect(() => transitionAppointment(confirmed, "LOADING", 3)).toThrow("INVALID_APPOINTMENT_TRANSITION");
    const metrics = dwell(appointment({ status: "COMPLETED", actualArrival: 0, dockAssignedAt: 20 * 60_000, serviceStartedAt: 25 * 60_000, serviceCompletedAt: 85 * 60_000, departedAt: 105 * 60_000 }), detentionPolicySeed, 105 * 60_000);
    expect(metrics).toMatchObject({ gateToDockMinutes: 20, serviceMinutes: 60, totalMinutes: 105, chargeableMinutes: 45, modeledDetention: 375 });
  });
  it("excludes carrier-caused modeled detention", () => {
    expect(dwell(appointment({ status: "COMPLETED", actualArrival: 0, departedAt: 180 * 60_000, delayReason: "CARRIER_LATE" }), detentionPolicySeed, 180 * 60_000)).toMatchObject({ eligible: false, modeledDetention: 0 });
  });
});
