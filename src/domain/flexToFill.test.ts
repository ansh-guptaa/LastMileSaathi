import { describe, expect, it } from "vitest";
import { exactShapley } from "./coalitionValue";
import { createFlexibilityOffer, findMinimumFlexibility } from "./flexToFill";
import { demoLoads, plannedReturnTruck } from "./fixtures";

describe("Flex-to-Fill", () => {
  it("finds the smallest selected delivery extension without mutating the shipment", () => {
    const original = demoLoads.find((load) => load.id === "load-late")!;
    const result = findMinimumFlexibility(demoLoads, original.id, plannedReturnTruck);
    expect(result.status).toBe("UNLOCK_FOUND");
    expect(result.minimumSuccessfulRelaxation).toBe(30);
    expect(result.testedVariants.map((item) => item.outcome)).toEqual(["INFEASIBLE", "SELECTED", "SELECTED", "SELECTED", "SELECTED", "SELECTED"]);
    expect(original.deliveryWindow.end).toBe(demoLoads.find((load) => load.id === "load-late")!.deliveryWindow.end);
  });
  it("does not offer unsafe flexibility for a hard cargo blocker", () => {
    expect(findMinimumFlexibility(demoLoads, "load-chemicals", plannedReturnTruck).status).toBe("NO_SAFE_UNLOCK");
  });
  it("creates a deterministic offer without changing the original load", () => {
    const target = demoLoads.find((load) => load.id === "load-late")!;
    const analysis = findMinimumFlexibility(demoLoads, target.id, plannedReturnTruck);
    const offer = createFlexibilityOffer(analysis, target.pickupWindow.start);
    expect(offer?.status).toBe("OPEN");
    expect(offer?.id).toBe(`flex-load-late-30-${target.pickupWindow.start}`);
    expect(offer?.originalWindow.end).toBe(target.deliveryWindow.end);
    expect(offer?.proposedWindow.end).toBe(target.deliveryWindow.end + 30 * 60_000);
    expect(target.deliveryWindow.end).toBe(demoLoads.find((load) => load.id === target.id)?.deliveryWindow.end);
    expect(createFlexibilityOffer(findMinimumFlexibility(demoLoads, "load-chemicals", plannedReturnTruck), 0)).toBeUndefined();
  });
});

describe("exact Shapley coalition value", () => {
  it("is efficient, symmetric, order invariant, and gives a dummy zero", () => {
    const value = (members: readonly string[]) => members.includes("a") ? 100 : 0;
    const first = exactShapley(["a", "b"], value);
    const second = exactShapley(["b", "a"], value);
    expect(first.allocations.reduce((sum, item) => sum + item.value, 0)).toBeCloseTo(first.total);
    expect(first.allocations).toEqual(second.allocations);
    expect(first.allocations.find((item) => item.participantId === "b")?.value).toBe(0);
    expect(exactShapley(["a"], value).allocations[0]?.value).toBe(100);
    expect(exactShapley([], () => 0).total).toBe(0);
  });
  it("handles zero, negative, and bounded coalitions without non-finite values", () => {
    const negative = exactShapley(["a", "b"], (members) => members.length ? -10 : 0);
    expect(negative.allocations.reduce((total, item) => total + item.value, 0)).toBeCloseTo(-10);
    expect(negative.allocations.every((item) => Number.isFinite(item.value))).toBe(true);
    expect(exactShapley(["a", "b", "c", "d", "e", "f", "g"], () => 0).status).toBe("FAIR_SHARE_UNAVAILABLE_FOR_LARGE_COALITION");
  });
});
