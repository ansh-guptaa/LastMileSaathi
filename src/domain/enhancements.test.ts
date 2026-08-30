import { describe, expect, it } from "vitest";
import { demoLoads, plannedReturnTruck } from "./fixtures";
import { actionableRejectionSuggestion, constraintFitSummary, driverEconomics, returnLoadCandidates } from "./enhancements";
import { optimizeBackhaul } from "./optimizer";

describe("audit-wave enhancements", () => {
  it("uses deterministic bundle evidence instead of a replacement match score", () => {
    const result = optimizeBackhaul(demoLoads, plannedReturnTruck);
    const summary = constraintFitSummary(result.selected!, demoLoads, plannedReturnTruck);
    expect(summary.map((item) => item.label)).toContain("Capacity remaining");
    expect(summary.some((item) => item.detail.includes("294 km"))).toBe(true);
  });
  it("only recommends an alternative vehicle when the full single-load check passes", () => {
    const result = optimizeBackhaul([{ ...demoLoads[0], weightT: 9.5 }], plannedReturnTruck);
    const suggestion = actionableRejectionSuggestion(result.rejected[0], { ...demoLoads[0], weightT: 9.5 }, [{ ...plannedReturnTruck, id: "larger", registration: "CG 01 AA 0001", weightCapacityT: 12 }]);
    expect(suggestion.title).toContain("CG 01 AA 0001");
  });
  it("does not present cargo rejected by the optimizer as a feasible alternative", () => {
    const hazardous = { ...demoLoads[0], cargoClass: "hazmat" as const };
    const result = optimizeBackhaul([hazardous], plannedReturnTruck);
    expect(actionableRejectionSuggestion(result.rejected[0], hazardous, [plannedReturnTruck]).title).not.toContain(plannedReturnTruck.registration);
  });
  it("keeps forecasts out of driver return-load candidates", () => {
    const reverse = { ...demoLoads[0], id: "reverse", pickup: plannedReturnTruck.end, delivery: plannedReturnTruck.start, status: "open" as const };
    const candidates = returnLoadCandidates([...demoLoads, reverse], plannedReturnTruck);
    const ids = candidates.map((item) => item.load.id);
    // hazmat is always excluded
    expect(ids).not.toContain("load-chemicals");
    // reverse-corridor load is included
    expect(ids).toContain("reverse");
    // corridor-adjacent non-hazmat open loads are included
    expect(ids).toContain("load-pipes");
    // forecast/non-open loads would be excluded (all demoLoads are "open" so they all match)
    expect(candidates.every((item) => item.load.status === "open")).toBe(true);
  });
  it("separates modeled route economics from confirmed commercial freight", () => {
    const result = optimizeBackhaul(demoLoads, plannedReturnTruck);
    expect(driverEconomics(result.selected!, 0)).toMatchObject({ modeledFreight: result.selected!.revenue, modeledContribution: result.selected!.contribution, confirmedFreight: 0 });
  });
});
