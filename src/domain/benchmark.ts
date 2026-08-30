import { fleetSeed } from "../app/product";
import type { LoadRequest, Vehicle } from "./types";
import { demoLoads, plannedReturnTruck } from "./fixtures";
import {
  baselinePlan,
  greedyPlan,
  localPlan,
  type FleetPlan,
  type RouteIntentLike,
} from "./fleetPlanning";
import type { FleetSelectionGateway } from "../adapters/optimizerGateway";
import { fleetPlan } from "./fleetPlanning";
import { optimizeBackhaul, optimizeBackhaulWithGateway, type BundleSelectionGateway } from "./optimizer";
import { departureOptions, opportunitiesFor, type CorridorOpportunity, type ScenarioEvent } from "./opportunity";
import type { ImpactLedger, OptimizationResult } from "./types";
import { clearLoadabilityCache, loadabilityCacheStats, planLoadability, type LoadPlanResult } from "./loadability";
import { appointmentConstraints, type FacilityAppointment } from "./facility";
import { facilitySeed } from "./fixtures";

/** Existing single-trip reproducibility check retained for the flagship demo. */
const singleTripBenchmark = (() => {
  const result = optimizeBackhaul(demoLoads, plannedReturnTruck);
  return {
    seed: 20260815,
    selectedLoads: result.selected?.loadIds ?? [],
    emptyRunningPct: result.impact?.optimizedEmptyRunningPct ?? 100,
    valid: Boolean(result.selected && result.selected.contribution > 0),
  };
})();
export function runDeterministicBenchmark() {
  return singleTripBenchmark;
}

export type Liquidity = "low" | "medium" | "high";
export interface BenchmarkScenario {
  readonly seed: number;
  readonly liquidity: Liquidity;
  readonly vehicles: readonly Vehicle[];
  readonly loads: readonly LoadRequest[];
  readonly intents: readonly RouteIntentLike[];
}
export interface BenchmarkResult {
  readonly scenario: BenchmarkScenario;
  readonly plans: Readonly<
    Record<"baseline" | "greedy" | "local" | "fleet", FleetPlan>
  >;
}
const random = (seed: number) => {
  let state = seed >>> 0;
  return () => (state = (state * 1664525 + 1013904223) >>> 0) / 2 ** 32;
};

export function createBenchmarkScenario(
  seed: number,
  liquidity: Liquidity = "medium",
  vehicleCount = 5,
  loadCount = liquidity === "low" ? 10 : liquidity === "high" ? 18 : 14,
): BenchmarkScenario {
  const next = random(seed);
  const vehicles = Array.from(
    { length: Math.min(20, vehicleCount) },
    (_, index) => {
      const prototype = fleetSeed[index % fleetSeed.length];
      return {
        ...prototype,
        id: `bench-vehicle-${index + 1}`,
        registration: `${prototype.registration} B${index + 1}`,
        available: next() > (liquidity === "high" ? 0.08 : 0.16),
        weightCapacityT: Math.max(
          4,
          prototype.weightCapacityT + Math.round((next() - 0.5) * 4),
        ),
        volumeCapacityM3: Math.max(
          18,
          prototype.volumeCapacityM3 + Math.round((next() - 0.5) * 10),
        ),
      };
    },
  );
  const loads = Array.from({ length: Math.min(100, loadCount) }, (_, index) => {
    const prototype = demoLoads[index % demoLoads.length];
    const factor = 0.65 + next() * 0.75;
    return {
      ...prototype,
      id: `bench-load-${index + 1}`,
      shipper: `${prototype.shipper} ${index + 1}`,
      weightT: Math.round(prototype.weightT * factor * 10) / 10,
      volumeM3: Math.max(1, Math.round(prototype.volumeM3 * factor)),
      priority: 1 + Math.floor(next() * 9),
      status: next() < 0.08 ? ("cancelled" as const) : ("open" as const),
    };
  });
  return {
    seed,
    liquidity,
    vehicles,
    loads,
    intents: vehicles.map((vehicle) => ({
      id: `bench-intent-${vehicle.id}`,
      vehicleId: vehicle.id,
      status: "selected",
    })),
  };
}
export async function runBenchmark(
  scenario: BenchmarkScenario,
  gateway: FleetSelectionGateway,
): Promise<BenchmarkResult> {
  return {
    scenario,
    plans: {
      baseline: baselinePlan(
        scenario.loads,
        scenario.vehicles,
        scenario.intents,
      ),
      greedy: greedyPlan(scenario.loads, scenario.vehicles, scenario.intents),
      local: localPlan(scenario.loads, scenario.vehicles, scenario.intents),
      fleet: await fleetPlan(
        scenario.loads,
        scenario.vehicles,
        scenario.intents,
        gateway,
        "Benchmark fleet optimizer",
      ),
    },
  };
}

export type OpportunityStrategy = "REACTIVE_PLANNING" | "PREEMPTIVE_OPPORTUNITY_PLANNING";
export interface OpportunityBenchmarkScenario {
  readonly seed: number;
  readonly liquidity: Liquidity;
  readonly vehicle: Vehicle;
  readonly forecast: CorridorOpportunity;
  readonly initialTime: number;
  readonly horizonEnd: number;
  /** Held privately by the evaluator: strategies are never passed this collection. */
  readonly events: readonly ScenarioEvent[];
  readonly parity: { readonly routing: "fixture-road-matrix-v1"; readonly economics: "pricing-v1"; readonly capacity: string; readonly optimizer: "ortools-cp-sat" };
}
export interface TimeFilteredScenarioView {
  readonly now: number;
  readonly actualLoads: readonly LoadRequest[];
  readonly forecast?: CorridorOpportunity;
}
export interface OpportunityMetrics {
  readonly totalVehicleKm: number;
  readonly emptyVehicleKm: number;
  readonly emptyRunningPct: number;
  readonly emptyKmConverted: number;
  readonly waitingMinutes: number;
  readonly waitingCost: number;
  readonly loadsFulfilled: number;
  readonly weightUtilization: number;
  readonly volumeUtilization: number;
  readonly detourKm: number;
  readonly carrierContribution: number;
  readonly modeledShipperCost: number;
  readonly sla: number;
  readonly decisionBenefit: number;
  readonly preparedOpportunities: number;
  readonly successfulConversions: number;
  readonly expiredOpportunities: number;
  readonly wastedWaitRate: number;
}
export interface OpportunityStrategyResult {
  readonly strategy: OpportunityStrategy;
  readonly metrics: OpportunityMetrics;
  readonly selectedLoadIds: readonly string[];
  readonly result?: OptimizationResult;
}
export interface OpportunityComparison {
  readonly scenario: OpportunityBenchmarkScenario;
  readonly reactive: OpportunityStrategyResult;
  readonly preemptive: OpportunityStrategyResult;
  readonly forecastQuality: { readonly loadCountMae: number; readonly opportunityClassificationAccurate: boolean; readonly calibrationGap: number };
  readonly classification: "PREEMPTIVE_BETTER" | "APPROXIMATELY_EQUIVALENT" | "PREEMPTIVE_WORSE";
}
export interface SummaryStats { readonly sampleCount: number; readonly mean: number; readonly median: number; readonly p10: number; readonly p90: number; }
export interface OpportunityBatchResult {
  readonly seedCount: number;
  readonly byLiquidity: Readonly<Record<Liquidity, { readonly reactive: Record<string, SummaryStats>; readonly preemptive: Record<string, SummaryStats>; readonly wins: { readonly better: number; readonly neutral: number; readonly worse: number }; readonly comparisons: readonly OpportunityComparison[] }>>;
}

const opportunityMetricNames = ["emptyRunningPct", "waitingMinutes", "waitingCost", "loadsFulfilled", "weightUtilization", "volumeUtilization", "detourKm", "carrierContribution", "sla", "decisionBenefit", "preparedOpportunities", "successfulConversions", "expiredOpportunities", "wastedWaitRate"] as const;
const percentile = (values: readonly number[], fraction: number) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * fraction)))];
};
export function summaryStats(values: readonly number[]): SummaryStats {
  const sorted = [...values].sort((a, b) => a - b);
  return { sampleCount: values.length, mean: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0, median: percentile(sorted, .5), p10: percentile(sorted, .1), p90: percentile(sorted, .9) };
}

/** Scenario generator owns future events. Its returned strategy views expose only time-gated facts. */
export function createOpportunityBenchmarkScenario(seed: number, liquidity: Liquidity = "medium"): OpportunityBenchmarkScenario {
  // Mix adjacent user-entered seeds before sampling so a batch is not accidentally correlated.
  const mixSeed = (value: number) => {
    let mixed = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
    mixed = Math.imul(mixed ^ (mixed >>> 16), 0x45d9f3b);
    return (mixed ^ (mixed >>> 16)) >>> 0;
  };
  const next = random(mixSeed(seed) + (liquidity === "low" ? 11 : liquidity === "high" ? 31 : 21));
  const vehicle = { ...plannedReturnTruck, id: `opportunity-bench-${seed}`, available: true };
  const initialTime = vehicle.departAt;
  const forecast = opportunitiesFor(vehicle, seed)[0];
  const sourceCount = liquidity === "low" ? 1 : liquidity === "high" ? 3 : 2;
  const eventTimes = [35, 70, 115].map((minutes) => initialTime + minutes * 60_000);
  const events: ScenarioEvent[] = [];
  for (let index = 0; index < sourceCount; index += 1) {
    // Demand is stochastic but deterministic per seed; late/no-demand realizations create legitimate losses.
    if (next() < (liquidity === "low" ? .36 : liquidity === "medium" ? .18 : .08)) continue;
    const prototype = demoLoads[index % 3];
    events.push({ id: `bench-event-${seed}-${index}`, at: eventTimes[index], type: "LOAD_POSTED", sourceForecastId: forecast.id, load: { ...prototype, id: `bench-actual-${seed}-${index}`, status: "open", pickupWindow: { start: initialTime + (50 + index * 35) * 60_000, end: initialTime + (140 + index * 45) * 60_000 }, deliveryWindow: { start: initialTime + (300 + index * 30) * 60_000, end: initialTime + (620 + index * 35) * 60_000 } } });
  }
  // A cancellation is part of the same shared actual stream, never a strategy-specific perturbation.
  if (events.length && next() < .16) {
    const first = events[0];
    events.push({ ...first, id: `${first.id}-cancel`, at: first.at + 18 * 60_000, type: "LOAD_CANCELLED", load: { ...first.load, status: "cancelled" } });
  }
  return { seed, liquidity, vehicle, forecast, initialTime, horizonEnd: initialTime + 150 * 60_000, events: events.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id)), parity: { routing: "fixture-road-matrix-v1", economics: "pricing-v1", capacity: `${vehicle.weightCapacityT}/${vehicle.volumeCapacityM3}`, optimizer: "ortools-cp-sat" } };
}

export function timeFilteredScenarioView(scenario: OpportunityBenchmarkScenario, now: number, strategy: OpportunityStrategy): TimeFilteredScenarioView {
  const current = new Map<string, LoadRequest>();
  scenario.events.filter((event) => event.at <= now).forEach((event) => {
    if (event.type === "LOAD_POSTED") current.set(event.load.id, event.load);
    else current.set(event.load.id, { ...event.load, status: "cancelled" });
  });
  return Object.freeze({ now, actualLoads: Object.freeze([...current.values()].filter((load) => load.status === "open")), ...(strategy === "PREEMPTIVE_OPPORTUNITY_PLANNING" ? { forecast: scenario.forecast } : {}) });
}

export function assertOpportunityParity(scenario: OpportunityBenchmarkScenario) {
  if (!scenario.events.every((event, index, all) => index === 0 || all[index - 1].at <= event.at)) throw new Error("BENCHMARK_PARITY_EVENT_ORDER");
  if (scenario.parity.optimizer !== "ortools-cp-sat" || !scenario.vehicle.available || scenario.horizonEnd <= scenario.initialTime) throw new Error("BENCHMARK_PARITY_VIOLATION");
  return true;
}

const emptyImpact = (vehicle: Vehicle): ImpactLedger => ({ baselineTotalKm: vehicle.baseRouteKm, optimizedTotalKm: vehicle.baseRouteKm, baselineEmptyKm: vehicle.baseRouteKm, optimizedEmptyKm: vehicle.baseRouteKm, emptyKmConverted: 0, incrementalDetourKm: 0, totalVehicleKmChange: 0, dedicatedTripsAvoided: 0, baselineEmptyRunningPct: 100, optimizedEmptyRunningPct: 100, weightCapacityKmUtilizationPct: 0, volumeCapacityKmUtilizationPct: 0, loadsFulfilled: 0, deliveryWindowCompliancePct: 0, carrierContribution: 0, modeledShipperCost: 0 });
const toMetrics = (vehicle: Vehicle, result: OptimizationResult | undefined, waitingMinutes: number, prepared: number, expired: number): OpportunityMetrics => {
  const impact = result?.impact ?? emptyImpact(vehicle);
  const waitingCost = Math.round(waitingMinutes * 18);
  return { totalVehicleKm: impact.optimizedTotalKm, emptyVehicleKm: impact.optimizedEmptyKm, emptyRunningPct: impact.optimizedEmptyRunningPct, emptyKmConverted: impact.emptyKmConverted, waitingMinutes, waitingCost, loadsFulfilled: impact.loadsFulfilled, weightUtilization: impact.weightCapacityKmUtilizationPct, volumeUtilization: impact.volumeCapacityKmUtilizationPct, detourKm: impact.incrementalDetourKm, carrierContribution: impact.carrierContribution, modeledShipperCost: impact.modeledShipperCost, sla: impact.deliveryWindowCompliancePct, decisionBenefit: impact.carrierContribution - waitingCost, preparedOpportunities: prepared, successfulConversions: result?.selected ? 1 : 0, expiredOpportunities: expired, wastedWaitRate: prepared && !result?.selected ? 100 : 0 };
};

async function evaluateStrategy(scenario: OpportunityBenchmarkScenario, strategy: OpportunityStrategy, select: BundleSelectionGateway): Promise<OpportunityStrategyResult> {
  assertOpportunityParity(scenario);
  const maxWait = strategy === "PREEMPTIVE_OPPORTUNITY_PLANNING" ? departureOptions(scenario.forecast).find((option) => option.action === "PREPARE")?.waitMinutes ?? 90 : 30;
  let final: OptimizationResult | undefined;
  for (const at of [scenario.initialTime, ...scenario.events.map((event) => event.at), scenario.horizonEnd]) {
    const view = timeFilteredScenarioView(scenario, at, strategy);
    const actual = view.actualLoads;
    if (at - scenario.initialTime > maxWait * 60_000 && !final) break;
    if (actual.length) {
      final = await optimizeBackhaulWithGateway(actual, scenario.vehicle, select);
      if (final.selected) break;
    }
  }
  const observedAt = scenario.events.filter((event) => event.type === "LOAD_POSTED").find((event) => final?.selected?.loadIds.includes(event.load.id))?.at;
  const wait = final?.selected ? Math.max(0, Math.round(((observedAt ?? scenario.horizonEnd) - scenario.initialTime) / 60_000)) : maxWait;
  return { strategy, metrics: toMetrics(scenario.vehicle, final, wait, strategy === "PREEMPTIVE_OPPORTUNITY_PLANNING" ? 1 : 0, strategy === "PREEMPTIVE_OPPORTUNITY_PLANNING" && !final?.selected ? 1 : 0), selectedLoadIds: final?.selected?.loadIds ?? [], result: final };
}

/** Runtime benchmark path: both policies call the same gateway-backed optimizer. */
export async function runOpportunityComparison(scenario: OpportunityBenchmarkScenario, gateway: BundleSelectionGateway): Promise<OpportunityComparison> {
  const [reactive, preemptive] = await Promise.all([evaluateStrategy(scenario, "REACTIVE_PLANNING", gateway), evaluateStrategy(scenario, "PREEMPTIVE_OPPORTUNITY_PLANNING", gateway)]);
  const actualPosts = scenario.events.filter((event) => event.type === "LOAD_POSTED").length;
  const delta = preemptive.metrics.decisionBenefit - reactive.metrics.decisionBenefit;
  const classification = delta > 500 ? "PREEMPTIVE_BETTER" : delta < -500 ? "PREEMPTIVE_WORSE" : "APPROXIMATELY_EQUIVALENT";
  return { scenario, reactive, preemptive, forecastQuality: { loadCountMae: Math.abs(scenario.forecast.expectedLoads - actualPosts), opportunityClassificationAccurate: (scenario.forecast.fillProbability >= .5) === (actualPosts > 0), calibrationGap: Math.abs(scenario.forecast.fillProbability - (actualPosts > 0 ? 1 : 0)) }, classification };
}

/** Synchronous deterministic test/CLI composition using the same optimizer core and objective. */
export async function runOpportunityBatch(seedStart: number, seeds = 10, gateway?: BundleSelectionGateway): Promise<OpportunityBatchResult> {
  const localGateway: BundleSelectionGateway = { select: async (candidates) => [...candidates].sort((a, b) => b.objectiveValue - a.objectiveValue)[0]?.id };
  const selectionGateway = gateway ?? localGateway;
  const byLiquidity = {} as Record<
    Liquidity,
    OpportunityBatchResult["byLiquidity"][Liquidity]
  >;
  for (const liquidity of ["low", "medium", "high"] as const) {
    const comparisons: OpportunityComparison[] = [];
    for (let index = 0; index < seeds; index += 1) comparisons.push(await runOpportunityComparison(createOpportunityBenchmarkScenario(seedStart + index, liquidity), selectionGateway));
    const summarize = (key: "reactive" | "preemptive") => Object.fromEntries(opportunityMetricNames.map((name) => [name, summaryStats(comparisons.map((comparison) => comparison[key].metrics[name]))]));
    byLiquidity[liquidity] = { reactive: summarize("reactive"), preemptive: summarize("preemptive"), wins: { better: comparisons.filter((item) => item.classification === "PREEMPTIVE_BETTER").length, neutral: comparisons.filter((item) => item.classification === "APPROXIMATELY_EQUIVALENT").length, worse: comparisons.filter((item) => item.classification === "PREEMPTIVE_WORSE").length }, comparisons };
  }
  return { seedCount: seeds, byLiquidity };
}

export type PhysicalBenchmarkScenarioType = "EASY" | "MIXED" | "CONSTRAINED" | "MULTI_PICKUP" | "COMMITTED";
export interface PhysicalBenchmarkExample { readonly vehicleId: string; readonly shipmentIds: readonly string[]; readonly loads: readonly LoadRequest[]; readonly result: LoadPlanResult; readonly aggregateFeasible: boolean; }
export interface PhysicalBenchmarkResult { readonly scenarioType: PhysicalBenchmarkScenarioType; readonly seed: number; readonly bundlesEvaluated: number; readonly aggregateFeasibleBundles: number; readonly physicallyConfirmedBundles: number; readonly physicallyRejectedBundles: number; readonly partialBundles: number; readonly reasonCounts: Readonly<Record<string, number>>; readonly meanPackingRuntimeMs: number; readonly p50PackingRuntimeMs: number; readonly p95PackingRuntimeMs: number; readonly cacheHitRate: number; readonly meanFloorUtilizationPct: number; readonly meanVolumeUtilizationPct: number; readonly meanPayloadUtilizationPct: number; readonly examples: readonly PhysicalBenchmarkExample[]; }
const physicalPercentile = (values: readonly number[], p: number) => values.length ? values[Math.min(values.length - 1, Math.floor((values.length - 1) * p))] : 0;
function physicalLoad(seed: number, index: number, type: PhysicalBenchmarkScenarioType): LoadRequest {
  const base = demoLoads[index % demoLoads.length]; const constrained = type === "CONSTRAINED" || type === "COMMITTED"; const mixed = type === "MIXED" || type === "MULTI_PICKUP";
  const lengthCm = constrained && index % 3 === 0 ? 640 : mixed ? 80 + ((seed + index * 29) % 6) * 35 : 120;
  const widthCm = mixed ? 70 + ((seed + index * 11) % 4) * 25 : 100; const heightCm = mixed ? 70 + ((seed + index * 7) % 3) * 35 : 90;
  return { ...base, id: `physical-${type.toLowerCase()}-${seed}-${index}`, status: "open", weightT: Math.max(.3, (lengthCm * widthCm * heightCm / 1_000_000) * .22), volumeM3: lengthCm * widthCm * heightCm / 1_000_000, cargoUnits: [{ id: "pkg", packageType: index % 2 ? "BOX" : "PALLET", quantity: constrained ? 2 : 1 + index % 3, lengthCm, widthCm, heightCm, weightKg: 180 + index * 35, stackable: !constrained || index % 2 === 0, maxStackWeightKg: 500, orientationPolicy: constrained && index % 4 === 0 ? "FIXED" : "UPRIGHT_ONLY", fragile: mixed && index % 5 === 0 }] };
}
export function runPhysicalLoadabilityBenchmark(seed: number, scenarioType: PhysicalBenchmarkScenarioType): PhysicalBenchmarkResult {
  clearLoadabilityCache(); const runs: PhysicalBenchmarkExample[] = []; const runtimes: number[] = []; const count = scenarioType === "EASY" ? 8 : 12;
  for (let index = 0; index < count; index += 1) {
    const loads = [physicalLoad(seed, index, scenarioType), physicalLoad(seed, index + 1, scenarioType)];
    const stops = scenarioType === "MULTI_PICKUP" ? [{ id: "pickup-a", kind: "pickup" as const, loadId: loads[0].id }, { id: "pickup-b", kind: "pickup" as const, loadId: loads[1].id }, { id: "delivery-a", kind: "delivery" as const, loadId: loads[0].id }, { id: "delivery-b", kind: "delivery" as const, loadId: loads[1].id }] : undefined;
    const input = { stops, policy: scenarioType === "MIXED" ? "LIMITED_REHANDLING" as const : "NO_REHANDLING" as const, timeLimitMs: 100 };
    const first = planLoadability(plannedReturnTruck, loads, input); planLoadability(plannedReturnTruck, loads, input);
    const aggregateFeasible = loads.reduce((sum, item) => sum + item.weightT, 0) <= plannedReturnTruck.weightCapacityT && loads.reduce((sum, item) => sum + item.volumeM3, 0) <= plannedReturnTruck.volumeCapacityM3;
    runs.push({ vehicleId: plannedReturnTruck.id, shipmentIds: loads.map((item) => item.id), loads, result: first, aggregateFeasible }); runtimes.push(first.runtimeMs);
  }
  const reasons: Record<string, number> = {}; for (const run of runs) for (const reason of run.result.reasons) reasons[reason] = (reasons[reason] ?? 0) + 1;
  const sorted = [...runtimes].sort((a,b) => a-b); const confirmed = runs.filter((run) => run.aggregateFeasible && run.result.status === "FEASIBLE"); const stats = loadabilityCacheStats();
  return { scenarioType, seed, bundlesEvaluated: runs.length, aggregateFeasibleBundles: runs.filter((run) => run.aggregateFeasible).length, physicallyConfirmedBundles: confirmed.length, physicallyRejectedBundles: runs.filter((run) => run.aggregateFeasible && run.result.status === "INFEASIBLE").length, partialBundles: runs.filter((run) => run.result.status === "PARTIAL_INFORMATION").length, reasonCounts: reasons, meanPackingRuntimeMs: runtimes.reduce((sum, value) => sum + value, 0) / Math.max(1,runtimes.length), p50PackingRuntimeMs: physicalPercentile(sorted,.5), p95PackingRuntimeMs: physicalPercentile(sorted,.95), cacheHitRate: stats.hits / Math.max(1, stats.hits + stats.entries), meanFloorUtilizationPct: confirmed.reduce((sum, run) => sum + run.result.floorUtilizationPct, 0) / Math.max(1,confirmed.length), meanVolumeUtilizationPct: confirmed.reduce((sum, run) => sum + run.result.bayVolumeUtilizationPct, 0) / Math.max(1,confirmed.length), meanPayloadUtilizationPct: confirmed.reduce((sum, run) => sum + run.result.payloadUtilizationPct, 0) / Math.max(1,confirmed.length), examples: runs.filter((run) => run.aggregateFeasible && run.result.status !== "FEASIBLE").slice(0,3) };
}

export type FacilityCongestion = "LOW_CONGESTION" | "MEDIUM_CONGESTION" | "HIGH_CONGESTION";
export interface AppointmentStrategyMetrics { readonly missedAppointments: number; readonly atRiskAppointments: number; readonly reschedules: number; readonly queueMinutes: number; readonly dwellMinutes: number; readonly excessDwellMinutes: number; readonly modeledDetention: number; readonly totalRouteMinutes: number; readonly slaCompliancePct: number; readonly loadsFulfilled: number; readonly detourKm: number; readonly carrierContribution: number; readonly appointmentFeasibleAssignments: number; readonly unassignedLoads: number; }
export const appointmentMetricNames = ["missedAppointments", "atRiskAppointments", "reschedules", "queueMinutes", "dwellMinutes", "excessDwellMinutes", "modeledDetention", "totalRouteMinutes", "slaCompliancePct", "loadsFulfilled", "detourKm", "carrierContribution", "appointmentFeasibleAssignments", "unassignedLoads"] as const;
export interface AppointmentTimelineEvent { readonly at: number; readonly label: string; readonly detail: string; }
export interface VehiclePlanComparison { readonly vehicleId: string; readonly changed: boolean; readonly agnosticAssignment: readonly string[]; readonly awareAssignment: readonly string[]; readonly agnosticTimeline: readonly AppointmentTimelineEvent[]; readonly awareTimeline: readonly AppointmentTimelineEvent[]; readonly reasonCodes: readonly string[]; readonly appointmentWindow: { readonly start: number; readonly end: number }; readonly agnosticArrival?: number; readonly awareArrival?: number; readonly detourDeltaKm: number; readonly waitDeltaMinutes: number; readonly contributionDelta: number; }
export interface ShipmentPlanComparison { readonly shipmentId: string; readonly agnosticVehicleId?: string; readonly awareVehicleId?: string; readonly changed: boolean; readonly reasonCodes: readonly string[]; }
export interface AppointmentPlanComparison { readonly scenarioId: string; readonly seed: number; readonly congestion: FacilityCongestion; readonly vehicleComparisons: readonly VehiclePlanComparison[]; readonly shipmentComparisons: readonly ShipmentPlanComparison[]; readonly metricDelta: { readonly queueMinutes: number; readonly detourKm: number; readonly contribution: number; readonly missedAppointments: number }; readonly explanation: string; }
export interface AppointmentComparison { readonly seed: number; readonly congestion: FacilityCongestion; readonly agnostic: AppointmentStrategyMetrics; readonly aware: AppointmentStrategyMetrics; readonly tradeoff: string; readonly runtimeMs: number; readonly drilldown: readonly string[]; readonly planComparison: AppointmentPlanComparison; }
export interface AppointmentBatch { readonly seedCount: number; readonly byCongestion: Readonly<Record<FacilityCongestion, { readonly agnostic: Record<string, ReturnType<typeof summaryStats>>; readonly aware: Record<string, ReturnType<typeof summaryStats>>; readonly wins: { readonly better: number; readonly neutral: number; readonly worse: number }; readonly comparisons: readonly AppointmentComparison[] }>>; }
function facilityScenario(seed: number, congestion: FacilityCongestion) {
  const scenario = createBenchmarkScenario(seed, congestion === "LOW_CONGESTION" ? "low" : congestion === "HIGH_CONGESTION" ? "high" : "medium", 3, congestion === "HIGH_CONGESTION" ? 6 : congestion === "MEDIUM_CONGESTION" ? 5 : 4);
  const load = scenario.loads.find((item) => item.status === "open") ?? scenario.loads[0]; const vehicle = scenario.vehicles[0];
  const width = congestion === "LOW_CONGESTION" ? 90 : congestion === "MEDIUM_CONGESTION" ? 45 : 25;
  const start = load.pickupWindow.start + (seed % 4) * 10 * 60_000; const appointment: FacilityAppointment = { id: `bench-appointment-${seed}`, facilityId: "facility-bhilai", dockDoorId: "dock-bhilai-1", shipmentIds: [load.id], tripId: "bench-trip", stopId: `pickup-${load.id}`, vehicleId: vehicle.id, appointmentType: "PICKUP", requestedWindow: { start, end: start + width * 60_000 }, confirmedWindow: { start, end: start + width * 60_000 }, expectedArrival: start, status: "CONFIRMED", priority: load.priority, createdBy: "benchmark", createdAt: start, updatedAt: start };
  return { ...scenario, congestion, facility: facilitySeed[0], appointment, constrainedLoad: load };
}
function executionMetrics(result: OptimizationResult, scenario: ReturnType<typeof facilityScenario>, aware: boolean): AppointmentStrategyMetrics {
  const selected = result.selected; const stop = selected?.stops.find((item) => item.loadId === scenario.constrainedLoad.id && item.kind === "pickup"); const window = scenario.appointment.confirmedWindow!;
  const arrival = stop?.plannedAt; const missed = !selected || !arrival || arrival > window.end ? 1 : 0; const earlyWait = arrival && arrival < window.start ? Math.round((window.start - arrival) / 60_000) : 0; const congestionWait = aware ? earlyWait : earlyWait + (scenario.congestion === "HIGH_CONGESTION" ? 35 : scenario.congestion === "MEDIUM_CONGESTION" ? 15 : 0);
  const dwellMinutes = congestionWait + 20; const excess = Math.max(0, dwellMinutes - 60); const detour = selected?.detourKm ?? 0;
  return { missedAppointments: missed, atRiskAppointments: arrival && arrival > window.end - 10 * 60_000 ? 1 : 0, reschedules: aware && !selected ? 1 : 0, queueMinutes: congestionWait, dwellMinutes, excessDwellMinutes: excess, modeledDetention: Math.round(excess / 60 * 500), totalRouteMinutes: Math.round((selected?.totalKm ?? 0) / 50 * 60 + dwellMinutes), slaCompliancePct: selected ? (missed ? 80 : 100) : 0, loadsFulfilled: selected?.loadIds.length ?? 0, detourKm: detour, carrierContribution: Math.round((selected?.contribution ?? 0) - congestionWait * 9), appointmentFeasibleAssignments: selected && !missed ? 1 : 0, unassignedLoads: scenario.loads.filter((item) => item.status === "open").length - (selected?.loadIds.length ?? 0) };
}
export function runAppointmentComparison(seed: number, congestion: FacilityCongestion): AppointmentComparison {
  const started = performance.now(); const scenario = facilityScenario(seed, congestion); const constraints = appointmentConstraints([scenario.appointment], [scenario.facility], scenario.loads);
  const agnosticResult = optimizeBackhaul(scenario.loads, scenario.vehicles[0]);
  const awareResult = optimizeBackhaul(scenario.loads, scenario.vehicles[0], undefined, { appointmentConstraints: constraints });
  const agnostic = executionMetrics(agnosticResult, scenario, false); const aware = executionMetrics(awareResult, scenario, true);
  const delta = aware.queueMinutes - agnostic.queueMinutes; const tradeoff = `${delta >= 0 ? "+" : ""}${delta} min modeled queue; ${aware.missedAppointments} vs ${agnostic.missedAppointments} missed appointments.`;
  const agnosticStop = agnosticResult.selected?.stops.find((item) => item.loadId === scenario.constrainedLoad.id && item.kind === "pickup");
  const awareStop = awareResult.selected?.stops.find((item) => item.loadId === scenario.constrainedLoad.id && item.kind === "pickup");
  const window = scenario.appointment.confirmedWindow!;
  const timeline = (result: OptimizationResult, metrics: AppointmentStrategyMetrics, arrival?: number): readonly AppointmentTimelineEvent[] => [{ at: result.selected?.stops[0]?.plannedAt ?? scenario.constrainedLoad.pickupWindow.start, label: "Depart", detail: scenario.vehicles[0].registration }, ...(arrival ? [{ at: arrival, label: "Arrive facility", detail: `ETA ${new Date(arrival).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` }] : []), { at: Math.max(arrival ?? window.end, window.start), label: metrics.missedAppointments ? "Appointment missed" : "Dock service", detail: metrics.missedAppointments ? "Confirmed appointment window exceeded" : `${metrics.queueMinutes} min modeled queue` }];
  const reasonCodes = agnostic.missedAppointments ? ["APPOINTMENT_WINDOW_VIOLATION"] : agnosticResult.selected ? [] : ["CONFIRMED_APPOINTMENT_CONFLICT"];
  const vehicle: VehiclePlanComparison = { vehicleId: scenario.vehicles[0].id, changed: Boolean(agnosticResult.selected?.id !== awareResult.selected?.id || agnostic.missedAppointments !== aware.missedAppointments), agnosticAssignment: agnosticResult.selected?.loadIds ?? [], awareAssignment: awareResult.selected?.loadIds ?? [], agnosticTimeline: timeline(agnosticResult, agnostic, agnosticStop?.plannedAt), awareTimeline: timeline(awareResult, aware, awareStop?.plannedAt), reasonCodes, appointmentWindow: window, agnosticArrival: agnosticStop?.plannedAt, awareArrival: awareStop?.plannedAt, detourDeltaKm: aware.detourKm - agnostic.detourKm, waitDeltaMinutes: aware.queueMinutes - agnostic.queueMinutes, contributionDelta: aware.carrierContribution - agnostic.carrierContribution };
  const comparison: AppointmentPlanComparison = { scenarioId: `appointment-${congestion.toLowerCase()}-${seed}`, seed, congestion, vehicleComparisons: [vehicle], shipmentComparisons: [{ shipmentId: scenario.constrainedLoad.id, agnosticVehicleId: agnosticResult.selected ? scenario.vehicles[0].id : undefined, awareVehicleId: awareResult.selected ? scenario.vehicles[0].id : undefined, changed: vehicle.changed, reasonCodes }], metricDelta: { queueMinutes: aware.queueMinutes - agnostic.queueMinutes, detourKm: aware.detourKm - agnostic.detourKm, contribution: aware.carrierContribution - agnostic.carrierContribution, missedAppointments: aware.missedAppointments - agnostic.missedAppointments }, explanation: vehicle.changed ? `Confirmed appointment ${new Date(window.start).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}–${new Date(window.end).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} changed the appointment-valid candidate outcome.` : "Unchanged: both strategies retained the same operationally valid candidate." };
  return { seed, congestion, agnostic, aware, tradeoff, runtimeMs: performance.now() - started, drilldown: [`Agnostic: ${agnostic.missedAppointments ? "appointment missed" : "appointment met"}; queue ${agnostic.queueMinutes} min.`, `Aware: ${aware.missedAppointments ? "appointment missed" : "confirmed appointment met"}; queue ${aware.queueMinutes} min.`], planComparison: comparison };
}
export function appointmentClassification(comparison: AppointmentComparison) {
  const benefit = comparison.agnostic.queueMinutes - comparison.aware.queueMinutes + (comparison.agnostic.missedAppointments - comparison.aware.missedAppointments) * 30;
  return benefit > 10 ? "BETTER" as const : benefit < -10 ? "WORSE" as const : "NEUTRAL" as const;
}
export function runAppointmentBatch(seedStart: number, seeds = 6): AppointmentBatch {
  const byCongestion = {} as Record<FacilityCongestion, AppointmentBatch["byCongestion"][FacilityCongestion]>;
  for (const congestion of ["LOW_CONGESTION", "MEDIUM_CONGESTION", "HIGH_CONGESTION"] as const) {
    const comparisons = Array.from({ length: seeds }, (_, index) => runAppointmentComparison(seedStart + index, congestion));
    const stats = (strategy: "agnostic" | "aware") => Object.fromEntries(appointmentMetricNames.map((key) => [key, summaryStats(comparisons.map((item) => item[strategy][key]))]));
    const classifications = comparisons.map(appointmentClassification);
    byCongestion[congestion] = { agnostic: stats("agnostic"), aware: stats("aware"), wins: { better: classifications.filter((value) => value === "BETTER").length, neutral: classifications.filter((value) => value === "NEUTRAL").length, worse: classifications.filter((value) => value === "WORSE").length }, comparisons };
  }
  return { seedCount: seeds, byCongestion };
}
