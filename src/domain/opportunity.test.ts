import { describe, expect, it } from "vitest";
import { plannedReturnTruck } from "./fixtures";
import { demoLoads } from "./fixtures";
import {
  departureOptions,
  evaluateForecast,
  opportunitiesFor,
  isOpportunityReady,
  materializeEvents,
  prepareOpportunity,
  recommendationFingerprint,
  recordOutcome,
  outcomeFromLifecycle,
  corridorOutcomeHistory,
  vehicleOpportunityHistory,
} from "./opportunity";
describe("opportunity intelligence", () => {
  it("is deterministic and body-compatible", () => {
    const first = opportunitiesFor(plannedReturnTruck);
    expect(first).toEqual(opportunitiesFor(plannedReturnTruck));
    expect(
      first.every((item) =>
        item.compatibleBodies.includes(plannedReturnTruck.type),
      ),
    ).toBe(true);
  });
  it("recommends waiting only when modeled upside exceeds cost", () => {
    for (const option of departureOptions(
      opportunitiesFor(plannedReturnTruck)[0],
    ))
      if (option.action === "PREPARE")
        expect(option.expectedUpside).toBeGreaterThan(option.waitingCost);
  });
  it("reports held-out baseline evaluation", () =>
    expect(evaluateForecast().timeAwareMae).toBeLessThan(
      evaluateForecast().historicalMae,
    ));
  it("hides future real loads until their deterministic timestamp", () => {
    const load = { ...demoLoads[0], id: "actual" };
    const events = [
      {
        id: "e1",
        at: 100,
        type: "LOAD_POSTED" as const,
        load,
        sourceForecastId: "f",
      },
    ];
    expect(materializeEvents(events, 99)).toEqual([]);
    expect(materializeEvents(events, 100)).toHaveLength(1);
  });
  it("requires a real materialized load before a prepared forecast is ready", () => {
    const opportunity = opportunitiesFor(plannedReturnTruck)[0];
    const prepared = prepareOpportunity(
      plannedReturnTruck,
      opportunity,
      departureOptions(opportunity)[1],
      0,
    );
    expect(isOpportunityReady(prepared, [], 1)).toBe(false);
    expect(isOpportunityReady(prepared, [demoLoads[0]], 1)).toBe(true);
    expect(recordOutcome(prepared, [], [], 2).category).toBe(
      "WAITED_WITHOUT_MATCH",
    );
  });
  it("uses only real open load ids and vehicle availability in its idempotency fingerprint", () => {
    const opportunity = opportunitiesFor(plannedReturnTruck)[0];
    const prepared = prepareOpportunity(plannedReturnTruck, opportunity, departureOptions(opportunity)[1], 0);
    const one = recommendationFingerprint(prepared, [{ ...demoLoads[0], id: "actual-one" }], true);
    expect(one).toBe(recommendationFingerprint(prepared, [{ ...demoLoads[0], id: "actual-one" }], true));
    expect(one).not.toBe(recommendationFingerprint(prepared, [{ ...demoLoads[0], id: "actual-two" }], true));
    expect(one).not.toBe(recommendationFingerprint(prepared, [{ ...demoLoads[0], id: "actual-one" }], false));
    expect(recommendationFingerprint(prepared, [{ ...demoLoads[0], id: "cancelled", status: "cancelled" }], true)).not.toContain("cancelled");
  });
  it("records exactly one terminal-shaped outcome with authoritative result references", () => {
    const opportunity = opportunitiesFor(plannedReturnTruck)[0];
    const prepared = prepareOpportunity(plannedReturnTruck, opportunity, departureOptions(opportunity)[1], 0);
    const outcome = outcomeFromLifecycle({ prepared, actualLoads: [demoLoads[0]], selectedLoadIds: [demoLoads[0].id], acceptedLoadIds: [demoLoads[0].id], category: "SUCCESSFUL_BACKHAUL", now: 100 });
    expect(outcome).toMatchObject({ category: "SUCCESSFUL_BACKHAUL", selectedLoadIds: [demoLoads[0].id], acceptedLoadIds: [demoLoads[0].id] });
    expect(outcome.waitingCost).toBe(prepared.selectedDeparture.waitingCost);
  });
  it("aggregates persisted outcomes by corridor and vehicle without arbitrary scores", () => {
    const opportunity = opportunitiesFor(plannedReturnTruck)[0];
    const prepared = prepareOpportunity(plannedReturnTruck, opportunity, departureOptions(opportunity)[1], 0);
    const outcome = outcomeFromLifecycle({ prepared, actualLoads: [], category: "NO_COMPATIBLE_LOAD_MATERIALIZED", now: 100 });
    const corridor = corridorOutcomeHistory([prepared], [outcome])[0];
    expect(corridor).toMatchObject({ observations: 1, prepared: 1, wastedWaits: 1 });
    expect(vehicleOpportunityHistory(plannedReturnTruck.id, [prepared], [outcome])).toMatchObject({ prepared: 1, wastedWaits: 1 });
  });
});
