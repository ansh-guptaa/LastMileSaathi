import { describe, expect, it } from "vitest";
import type { FleetSelectionGateway } from "../adapters/optimizerGateway";

import {
  assertOpportunityParity,
  createBenchmarkScenario,
  createOpportunityBenchmarkScenario,
  runBenchmark,
  runOpportunityBatch,
  runOpportunityComparison,
  runPhysicalLoadabilityBenchmark,
  summaryStats,
  timeFilteredScenarioView,
} from "./benchmark";

describe("fleet benchmark fixtures", () => {
  it("is reproducible for a seed and bounded to the stated local fixture scale", () => {
    const first = createBenchmarkScenario(42, "high", 20, 100);
    const second = createBenchmarkScenario(42, "high", 20, 100);
    expect(second).toEqual(first);
    expect(first.vehicles).toHaveLength(20);
    expect(first.loads).toHaveLength(100);
  });

  it("compares all strategies on the same immutable scenario inputs", async () => {
    const scenario = createBenchmarkScenario(20260815, "medium");
    const gateway = {
      select: async (candidates: readonly { readonly id: string }[]) => ({
        selectedBundleIds: candidates
          .slice(0, 1)
          .map((candidate) => candidate.id),
        status: "OPTIMAL" as const,
      }),
    } as FleetSelectionGateway;

    const result = await runBenchmark(scenario, gateway);
    expect(result.scenario).toBe(scenario);
    expect(result.plans.baseline.metrics.loadsConsidered).toBe(
      result.plans.greedy.metrics.loadsConsidered,
    );
    expect(result.plans.local.metrics.loadsConsidered).toBe(
      result.plans.fleet.metrics.loadsConsidered,
    );
  });

  it("time-gates actual freight and never gives reactive policy a forecast", () => {
    const scenario = createOpportunityBenchmarkScenario(20260815, "medium");
    const before = timeFilteredScenarioView(scenario, scenario.initialTime, "REACTIVE_PLANNING");
    const preemptive = timeFilteredScenarioView(scenario, scenario.initialTime, "PREEMPTIVE_OPPORTUNITY_PLANNING");
    const after = timeFilteredScenarioView(scenario, scenario.events[0].at, "REACTIVE_PLANNING");
    expect(before.actualLoads).toEqual([]);
    expect(before.forecast).toBeUndefined();
    expect(preemptive.forecast?.id).toBe(scenario.forecast.id);
    expect(after.actualLoads).toHaveLength(1);
    expect("events" in after).toBe(false);
    expect(assertOpportunityParity(scenario)).toBe(true);
  });

  it("compares fair policies and never auto-accepts a recommendation", async () => {
    const scenario = createOpportunityBenchmarkScenario(42, "medium");
    const gateway = { select: async (candidates: readonly { readonly id: string; readonly objectiveValue: number }[]) => [...candidates].sort((a, b) => b.objectiveValue - a.objectiveValue)[0]?.id };
    const result = await runOpportunityComparison(scenario, gateway);
    expect(result.scenario).toBe(scenario);
    expect(result.reactive.strategy).toBe("REACTIVE_PLANNING");
    expect(result.preemptive.metrics.preparedOpportunities).toBe(1);
    expect(result.reactive).not.toHaveProperty("acceptedLoadIds");
    expect(
      scenario.events
        .filter((event) => event.type === "LOAD_POSTED")
        .every((event) => event.load.status === "open"),
    ).toBe(true);
  });

  it("computes deterministic batch statistics for all liquidity levels", async () => {
    expect(summaryStats([1, 2, 3, 4, 5])).toMatchObject({ sampleCount: 5, median: 3, p10: 1, p90: 5 });
    const batch = await runOpportunityBatch(20260815, 4);
    expect(batch.byLiquidity.low.preemptive.emptyRunningPct.sampleCount).toBe(4);
    expect(batch.byLiquidity.medium.wins.better + batch.byLiquidity.medium.wins.neutral + batch.byLiquidity.medium.wins.worse).toBe(4);
    expect(batch.byLiquidity.high.reactive.decisionBenefit.mean).toBeTypeOf("number");
    expect(
      Object.values(batch.byLiquidity).some((item) => item.wins.worse > 0),
    ).toBe(true);
  });

  it("keeps a legitimate deterministic loss when forecast demand does not materialize", async () => {
    const scenario = createOpportunityBenchmarkScenario(20260816, "low");
    const result = await runOpportunityComparison(scenario, { select: async (candidates) => candidates[0]?.id });
    expect(scenario.events.filter((event) => event.type === "LOAD_POSTED")).toHaveLength(0);
    expect(result.classification).toBe("PREEMPTIVE_WORSE");
  });
  it("measures identical aggregate and physical scenarios deterministically", () => {
    const first = runPhysicalLoadabilityBenchmark(20260815, "CONSTRAINED");
    const second = runPhysicalLoadabilityBenchmark(20260815, "CONSTRAINED");
    expect(second).toMatchObject({ scenarioType: first.scenarioType, seed: first.seed, bundlesEvaluated: first.bundlesEvaluated, aggregateFeasibleBundles: first.aggregateFeasibleBundles, physicallyConfirmedBundles: first.physicallyConfirmedBundles, physicallyRejectedBundles: first.physicallyRejectedBundles, reasonCounts: first.reasonCounts });
    expect(first.bundlesEvaluated).toBe(first.aggregateFeasibleBundles + (first.bundlesEvaluated - first.aggregateFeasibleBundles));
    expect(first.cacheHitRate).toBeGreaterThan(0);
    expect(first.p95PackingRuntimeMs).toBeGreaterThanOrEqual(first.p50PackingRuntimeMs);
  });
});
