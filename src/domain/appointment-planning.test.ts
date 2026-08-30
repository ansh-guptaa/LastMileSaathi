import { describe, expect, it } from "vitest";
import { demoLoads, plannedReturnTruck } from "./fixtures";
import { optimizeBackhaul } from "./optimizer";
import { runAppointmentBatch, runAppointmentComparison } from "./benchmark";

describe("appointment-aware planning", () => {
  it("waits for a hard confirmed slot and uses facility service duration", () => {
    const load = { ...demoLoads[0], id: "appointment-load", status: "open" as const };
    const start = load.pickupWindow.start + 90 * 60_000;
    const result = optimizeBackhaul([load], plannedReturnTruck, undefined, { appointmentConstraints: [{ appointmentId: "ap-1", loadId: load.id, kind: "pickup", status: "HARD_CONFIRMED", window: { start, end: start + 30 * 60_000 }, serviceMinutes: 20 }] });
    const pickup = result.selected?.stops.find((stop) => stop.loadId === load.id && stop.kind === "pickup");
    expect(pickup?.plannedAt).toBe(start);
  });
  it("rejects a route that cannot reach a confirmed appointment", () => {
    const load = { ...demoLoads[0], id: "late-appointment", status: "open" as const };
    const result = optimizeBackhaul([load], plannedReturnTruck, undefined, { appointmentConstraints: [{ appointmentId: "ap-2", loadId: load.id, kind: "pickup", status: "HARD_CONFIRMED", window: { start: load.pickupWindow.start, end: load.pickupWindow.start + 20 * 60_000 }, serviceMinutes: 15 }] });
    expect(result.selected).toBeUndefined();
    expect(result.rejected[0].reasons).toContain("APPOINTMENT_WINDOW_VIOLATION");
  });
  it("runs deterministic appointment-aware congestion comparisons and batches", () => {
    const high = runAppointmentComparison(42, "HIGH_CONGESTION");
    expect(high.agnostic.queueMinutes).toBeGreaterThanOrEqual(high.aware.queueMinutes);
    expect(high.planComparison.vehicleComparisons[0]).toMatchObject({ vehicleId: expect.any(String), appointmentWindow: expect.any(Object) });
    expect(high.planComparison.shipmentComparisons[0].shipmentId).toBeTruthy();
    const batch = runAppointmentBatch(42, 3);
    expect(batch.byCongestion.HIGH_CONGESTION.aware.queueMinutes.sampleCount).toBe(3);
    expect(batch.byCongestion.LOW_CONGESTION.wins.better + batch.byCongestion.LOW_CONGESTION.wins.neutral + batch.byCongestion.LOW_CONGESTION.wins.worse).toBe(3);
  });
});
