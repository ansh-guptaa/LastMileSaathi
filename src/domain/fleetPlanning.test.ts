import { describe, expect, it } from "vitest";
import { fleetSeed } from "../app/product";
import { demoLoads } from "./fixtures";
import {
  baselinePlan,
  fleetPlan,
  generateFleetCandidates,
  greedyPlan,
  localPlan,
  explainFleetCandidate,
  fleetExplanationVehicles,
} from "./fleetPlanning";
import type {
  FleetBundleCandidate,
  FleetSelectionGateway,
} from "../adapters/optimizerGateway";


const intents = fleetSeed.map((vehicle) => ({
  id: `intent-${vehicle.id}`,
  vehicleId: vehicle.id,
  status: "selected" as const,
}));
describe("fleet-wide candidate planning", () => {
  it("generates bounded candidates only for available vehicle routes", () => {
    const generated = generateFleetCandidates(demoLoads, fleetSeed, intents);
    expect(
      generated.candidates.every(
        (candidate) =>
          fleetSeed.find((vehicle) => vehicle.id === candidate.vehicleId)
            ?.available,
      ),
    ).toBe(true);
    expect(generated.candidates.length).toBeLessThanOrEqual(
      fleetSeed.filter((vehicle) => vehicle.available).length * 36,
    );
  });
  it("keeps large live marketplaces bounded while considering every eligible shipment", () => {
    const loads = Array.from({ length: 60 }, (_, index) => ({
      ...demoLoads[0],
      id: `live-open-${index}`,
      priority: index % 10,
    }));
    const generated = generateFleetCandidates(
      loads,
      [fleetSeed[0]],
      [intents[0]],
    );
    expect(generated.candidates.length).toBeGreaterThan(0);
    expect(generated.candidates.length).toBeLessThanOrEqual(36);
    expect(new Set(generated.consideredVehicles.get(fleetSeed[0].id))).toEqual(
      new Set(loads.map((load) => load.id)),
    );
    expect(generated.candidates.every((candidate) => candidate.loadIds.length <= 3)).toBe(true);
  });
  it.each([
    ["greedy", greedyPlan],
    ["independent local", localPlan],
  ] as const)(
    "keeps each load and vehicle unique in %s assignment",
    (_, planFor) => {
      const plan = planFor(demoLoads, fleetSeed, intents);
      const ids = plan.vehiclePlans.flatMap((vehicle) => vehicle.loadIds);
      expect(new Set(ids).size).toBe(ids.length);
      expect(
        new Set(plan.vehiclePlans.map((vehicle) => vehicle.vehicleId)).size,
      ).toBe(plan.vehiclePlans.length);
    },
  );
  it("does not plan cancelled or immutable loads and preserves baseline accounting", () => {
    const loads = [
      ...demoLoads,
      { ...demoLoads[0], id: "cancelled", status: "cancelled" as const },
      { ...demoLoads[1], id: "accepted", status: "accepted" as const },
    ];
    const plan = localPlan(loads, fleetSeed, intents);
    const assigned = plan.vehiclePlans.flatMap((vehicle) => vehicle.loadIds);
    expect(assigned).not.toContain("cancelled");
    expect(assigned).not.toContain("accepted");
    expect(baselinePlan(loads, fleetSeed, intents).metrics.loadsAssigned).toBe(
      0,
    );
  });
  it("keeps accepted and picked-up commitments out of a global fleet proposal", async () => {
    const locked = [
      { ...demoLoads[0], id: "accepted", status: "accepted" as const },
      { ...demoLoads[1], id: "picked-up", status: "picked_up" as const },
      ...demoLoads.slice(2),
    ];
    const gateway = {
      select: async (candidates: readonly { readonly id: string }[]) => ({
        selectedBundleIds: candidates.map((candidate) => candidate.id),
        status: "OPTIMAL" as const,
      }),
    } as FleetSelectionGateway;
    const plan = await fleetPlan(locked, fleetSeed, intents, gateway);
    const assigned = plan.vehiclePlans.flatMap((vehicle) => vehicle.loadIds);
    expect(assigned).not.toContain("accepted");
    expect(assigned).not.toContain("picked-up");
  });
  it("reports global conflict rather than silently assigning a load twice", async () => {
    const gateway = {
      select: async (candidates: readonly FleetBundleCandidate[]) => {
        const usedLoads = new Set<string>();
        const usedVehicles = new Set<string>();
        const selectedBundleIds = candidates
          .filter((candidate) => {
            if (
              usedVehicles.has(candidate.vehicleId) ||
              candidate.loadIds.some((id) => usedLoads.has(id))
            )
              return false;
            usedVehicles.add(candidate.vehicleId);
            candidate.loadIds.forEach((id) => usedLoads.add(id));
            return true;
          })
          .map((candidate) => candidate.id);
        return { selectedBundleIds, status: "OPTIMAL" as const };
      },
    } as FleetSelectionGateway;
    const plan = await fleetPlan(demoLoads, fleetSeed, intents, gateway);
    const assigned = plan.vehiclePlans.flatMap((vehicle) => vehicle.loadIds);
    expect(new Set(assigned).size).toBe(assigned.length);
    expect(plan.unassignedLoads.every((load) => load.reasons.length > 0)).toBe(
      true,
    );
  });
  it("exposes a rejected appointment candidate from optimizer output with timing evidence", () => {
    const load = { ...demoLoads[0], id: "explain-appointment", status: "open" as const };
    const start = load.pickupWindow.start;
    const explanation = explainFleetCandidate(load, fleetSeed[0], {
      appointmentConstraints: [{ appointmentId: "appointment-explain", loadId: load.id, kind: "pickup", status: "HARD_CONFIRMED", window: { start, end: start + 20 * 60_000 }, serviceMinutes: 15 }],
    });
    expect(explanation.accepted).toBe(false);
    expect(explanation.reasonCode).toBe("APPOINTMENT_WINDOW_VIOLATION");
    expect(explanation.appointment).toMatchObject({ appointmentId: "appointment-explain", window: { start, end: start + 20 * 60_000 }, estimatedArrival: expect.any(Number) });
    expect(explanation.checks.find((item) => item.label === "Appointment feasibility")?.status).toBe("NOT_FEASIBLE");
  });
  it("preserves service-duration rejection rather than inventing an appointment score", () => {
    const load = { ...demoLoads[0], id: "explain-service", status: "open" as const };
    const start = load.pickupWindow.start + 90 * 60_000;
    const explanation = explainFleetCandidate(load, fleetSeed[0], {
      appointmentConstraints: [{ appointmentId: "appointment-service", loadId: load.id, kind: "pickup", status: "HARD_CONFIRMED", window: { start, end: start + 10 * 60_000 }, serviceMinutes: 30 }],
    });
    expect(explanation.reasonCode).toBe("SERVICE_DURATION_EXCEEDS_SLOT");
    expect(explanation.appointment?.availableMinutes).toBeLessThan(explanation.appointment?.serviceMinutes ?? 0);
  });
  it("scopes candidate explanations to the role without exposing carrier economics to shippers or drivers", () => {
    expect(fleetExplanationVehicles("operations", fleetSeed[0].id, fleetSeed)).toHaveLength(fleetSeed.length);
    expect(fleetExplanationVehicles("fleet", fleetSeed[0].id, fleetSeed).map((item) => item.id)).toEqual([fleetSeed[0].id]);
    expect(fleetExplanationVehicles("shipper", fleetSeed[0].id, fleetSeed)).toEqual([]);
    expect(fleetExplanationVehicles("driver", fleetSeed[0].id, fleetSeed)).toEqual([]);
  });
});
