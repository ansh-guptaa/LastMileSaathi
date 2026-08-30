import { describe, expect, it } from "vitest";
import { OfflineQueuePort } from "../adapters/hackos";
import { demoLoads, plannedReturnTruck } from "../domain/fixtures";
import { appointmentRisk, transitionAppointment, type FacilityAppointment } from "../domain/facility";
import { applyFleetPlanRecommendations, materializeOperationalTrips, type FleetPlan } from "../domain/fleetPlanning";
import { deserializeScenario, serializeScenario } from "./scenarioPersistence";

const at = 1_800_000_000_000;
const appointment = (): FacilityAppointment => ({ id: "appointment-1", facilityId: "facility-1", shipmentIds: [demoLoads[0].id], tripId: "trip-1", stopId: "stop-1", vehicleId: plannedReturnTruck.id, appointmentType: "PICKUP", requestedWindow: { start: at + 60_000, end: at + 3_600_000 }, expectedArrival: at + 120_000, status: "REQUESTED", priority: 2, createdBy: "ops-a", createdAt: at, updatedAt: at });
const plan: FleetPlan = { planId: "plan-1", generatedAt: at, trigger: "test", strategy: "fleet", status: "OPTIMAL", vehiclePlans: [{ vehicleId: plannedReturnTruck.id, routeIntentId: "route-1", selectedBundleId: "bundle-1", loadIds: [demoLoads[0].id], stopSequence: [], detourKm: 1, contribution: 1, weightUtilizationPct: 1, volumeUtilizationPct: 1, slaSlackMinutes: 1 }], unassignedLoads: [], metrics: { routesConsidered: 1, loadsConsidered: 1, loadsAssigned: 1, unassignedLoads: 0, totalVehicleKm: 1, emptyVehicleKm: 0, emptyRunningPct: 0, emptyKmConverted: 0, incrementalDetourKm: 1, weightUtilizationPct: 1, volumeUtilizationPct: 1, contribution: 1, runtimeMs: 1, candidateCount: 1, prunedCandidates: 0 }, objectivePolicy: "test", candidateCapPerVehicle: 1 };

describe("repair-pass reliability regressions", () => {
  it("restores pending offline mutations after a reload", () => {
    const queue = new OfflineQueuePort(); queue.enqueue("pod", "pod-load-1", at);
    const restored = new OfflineQueuePort(queue.snapshot());
    expect(restored.count()).toBe(1); expect(restored.snapshot()[0].createdAt).toBe(at);
  });
  it("deduplicates offline mutations and clears only after sync", () => {
    const queue = new OfflineQueuePort(); expect(queue.enqueue("delivery", "delivery-1", at)).toBe(true); expect(queue.enqueue("delivery", "delivery-1", at)).toBe(false);
    expect(queue.syncPending()).toHaveLength(1); expect(queue.count()).toBe(0);
  });
  it("round-trips current persisted state and rejects dangling queue records", () => {
    const raw = serializeScenario({ loads: [demoLoads[0]], fleet: [plannedReturnTruck], offlineQueueEntries: [{ id: "pod-1", kind: "pod", createdAt: at, idempotencyKey: "pod-1" }] });
    expect(deserializeScenario(raw)?.version).toBe(10);
    expect(deserializeScenario(serializeScenario({ loads: [demoLoads[0]], fleet: [plannedReturnTruck], offlineQueueEntries: [{ id: "bad", kind: "x", createdAt: at, idempotencyKey: "bad" }] }))).toBeUndefined();
  });
  it("keeps a newly confirmed appointment confirmed at the scenario clock", () => {
    const confirmed = transitionAppointment(appointment(), "CONFIRMED", at, { dockDoorId: "dock-1", confirmedWindow: { start: at + 60_000, end: at + 3_600_000 } });
    expect(appointmentRisk(confirmed, at)).toBe("CONFIRMED");
    expect(appointmentRisk(confirmed, at + 4_300_000)).toBe("MISSED");
  });
  it("applies fleet recommendations as operational trips without a stale manifest gap", () => {
    const application = applyFleetPlanRecommendations(demoLoads, plan);
    expect(application.loads.find((load) => load.id === demoLoads[0].id)?.status).toBe("accepted");
    expect(application.trips).toMatchObject([{ vehicleId: plannedReturnTruck.id, loadIds: [demoLoads[0].id], status: "COMMITTED", physicalState: "RECOMPUTE_REQUIRED" }]);
  });
  it("rejects duplicate operational assignments and preserves immutable freight", () => {
    expect(() => materializeOperationalTrips({ ...plan, vehiclePlans: [...plan.vehiclePlans, { ...plan.vehiclePlans[0], vehicleId: "truck-02" }] })).toThrow("FLEET_PLAN_DUPLICATE_ASSIGNMENT");
    const locked = applyFleetPlanRecommendations([{ ...demoLoads[0], status: "picked_up" as const }], plan);
    expect(locked.loads[0].status).toBe("picked_up");
    expect(locked.trips).toEqual([]);
  });
});
