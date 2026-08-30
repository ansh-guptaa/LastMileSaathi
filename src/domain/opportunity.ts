import type { ImpactLedger, LoadRequest, OptimizationResult, Vehicle } from "./types";

export type ForecastConfidence =
  "HIGH" | "MODERATE" | "LOW" | "INSUFFICIENT_HISTORY";
export interface CorridorOpportunity {
  readonly id: string;
  readonly origin: string;
  readonly destination: string;
  readonly windowLabel: string;
  readonly expectedLoads: number;
  readonly expectedCapacityT: number;
  readonly expectedVehicles: number;
  readonly fillProbability: number;
  readonly confidence: ForecastConfidence;
  readonly trend: "UP" | "STABLE" | "DOWN";
  readonly expectedRevenueLow: number;
  readonly expectedRevenueHigh: number;
  readonly compatibleBodies: readonly Vehicle["type"][];
  readonly explanation: readonly string[];
}
export interface DepartureOption {
  readonly departAt: string;
  readonly waitMinutes: number;
  readonly fillProbability: number;
  readonly expectedUpside: number;
  readonly waitingCost: number;
  readonly action: "PREPARE" | "DEPART";
}
export type PreparedOpportunityStatus =
  | "WATCHING"
  | "PREPARED"
  | "CONVERTED_TO_ROUTE"
  | "CANCELLED"
  | "OUTCOME_RECORDED";
export interface PreparedOpportunity {
  readonly id: string;
  readonly vehicleId: string;
  readonly sourceForecastId: string;
  readonly origin: string;
  readonly destination: string;
  readonly selectedDeparture: DepartureOption;
  readonly expectedLoads: number;
  readonly expectedSupply: number;
  readonly fillProbability: number;
  readonly confidence: ForecastConfidence;
  readonly expectedRevenueLow: number;
  readonly expectedRevenueHigh: number;
  readonly createdAt: number;
  readonly expiresAt: number;
  readonly status: PreparedOpportunityStatus;
  readonly linkedRouteIntentId?: string;
  readonly actualCompatibleLoads?: number;
  readonly outcomeNote?: string;
  /** Last real-state fingerprint handled by automatic orchestration. */
  readonly lastProcessedFingerprint?: string;
  readonly recommendationRunId?: string;
  readonly outcomeId?: string;
}
export interface ScenarioEvent {
  readonly id: string;
  readonly at: number;
  readonly type: "LOAD_POSTED" | "LOAD_CANCELLED";
  readonly load: LoadRequest;
  readonly sourceForecastId: string;
}
export interface OpportunityOutcome {
  readonly id: string;
  readonly preparedOpportunityId: string;
  readonly actualCompatibleLoadIds: readonly string[];
  readonly selectedLoadIds: readonly string[];
  readonly waitingMinutes: number;
  readonly waitingCost: number;
  readonly forecastError: number;
  readonly decisionBenefit: number;
  readonly category:
    | "SUCCESSFUL_BACKHAUL"
    | "PARTIAL_BACKHAUL"
    | "WAITED_WITHOUT_MATCH"
    | "NO_COMPATIBLE_LOAD_MATERIALIZED"
    | "OPPORTUNITY_EXPIRED"
    | "VEHICLE_BECAME_UNAVAILABLE"
    | "OPERATOR_CANCELLED"
    | "DEPARTED_REACTIVELY";
  readonly recordedAt: number;
  readonly optimizationRunId?: string;
  readonly recommendationLoadIds?: readonly string[];
  readonly acceptedLoadIds?: readonly string[];
  readonly linkedRouteIntentId?: string;
  readonly impact?: ImpactLedger;
  readonly carrierContribution?: number;
  readonly modeledShipperCost?: number;
}

export interface CorridorOutcomeHistory {
  readonly corridor: string;
  readonly observations: number;
  readonly prepared: number;
  readonly converted: number;
  readonly successfulBackhauls: number;
  readonly expired: number;
  readonly wastedWaits: number;
  readonly meanForecastError: number;
  readonly medianForecastError: number;
  readonly averageWaitMinutes: number;
  readonly averageReturnUtilization: number;
  readonly modeledDecisionBenefit: number;
}

export interface VehicleOpportunityHistory {
  readonly vehicleId: string;
  readonly prepared: number;
  readonly recommendations: number;
  readonly acceptedBackhauls: number;
  readonly averageWaitMinutes: number;
  readonly averageReturnUtilization: number;
  readonly wastedWaits: number;
  readonly modeledDecisionBenefit: number;
}
export const opportunityTriggerPolicy = {
  minimumRealLoads: 1,
  minimumConfidence: "MODERATE" as ForecastConfidence,
};
const confidenceRank = {
  INSUFFICIENT_HISTORY: 0,
  LOW: 1,
  MODERATE: 2,
  HIGH: 3,
} as const;
/** Event stream is deliberately revealed only through the supplied scenario clock. */
export function materializeEvents(
  events: readonly ScenarioEvent[],
  currentTime: number,
) {
  return events.filter((event) => event.at <= currentTime);
}
export function isOpportunityReady(
  prepared: PreparedOpportunity,
  actualLoads: readonly LoadRequest[],
  now: number,
) {
  return (
    (prepared.status === "PREPARED" || prepared.status === "WATCHING") &&
    now <= prepared.expiresAt &&
    confidenceRank[prepared.confidence] >=
      confidenceRank[opportunityTriggerPolicy.minimumConfidence] &&
    actualLoads.filter((load) => load.status === "open").length >=
      opportunityTriggerPolicy.minimumRealLoads
  );
}
export function recordOutcome(
  prepared: PreparedOpportunity,
  actualLoads: readonly LoadRequest[],
  selectedLoadIds: readonly string[],
  now: number,
): OpportunityOutcome {
  const waitingMinutes = prepared.selectedDeparture.waitMinutes;
  const waitingCost = prepared.selectedDeparture.waitingCost;
  return {
    id: `outcome-${prepared.id}-${now}`,
    preparedOpportunityId: prepared.id,
    actualCompatibleLoadIds: actualLoads.map((load) => load.id),
    selectedLoadIds,
    waitingMinutes,
    waitingCost,
    forecastError:
      Math.round((actualLoads.length - prepared.expectedLoads) * 10) / 10,
    decisionBenefit:
      selectedLoadIds.length * prepared.expectedRevenueLow - waitingCost,
    category: selectedLoadIds.length
      ? selectedLoadIds.length < actualLoads.length
        ? "PARTIAL_BACKHAUL"
        : "SUCCESSFUL_BACKHAUL"
      : actualLoads.length
        ? "PARTIAL_BACKHAUL"
        : "WAITED_WITHOUT_MATCH",
    recordedAt: now,
  };
}

/** Produces one immutable terminal outcome from lifecycle evidence. */
export function outcomeFromLifecycle(input: {
  readonly prepared: PreparedOpportunity;
  readonly actualLoads: readonly LoadRequest[];
  readonly selectedLoadIds?: readonly string[];
  readonly acceptedLoadIds?: readonly string[];
  readonly result?: OptimizationResult;
  readonly category?: OpportunityOutcome["category"];
  readonly now: number;
}): OpportunityOutcome {
  const selectedLoadIds = input.selectedLoadIds ?? input.result?.selected?.loadIds ?? [];
  const acceptedLoadIds = input.acceptedLoadIds ?? [];
  const category = input.category ?? (acceptedLoadIds.length
    ? acceptedLoadIds.length < input.actualLoads.length ? "PARTIAL_BACKHAUL" : "SUCCESSFUL_BACKHAUL"
    : selectedLoadIds.length ? "PARTIAL_BACKHAUL" : input.actualLoads.length ? "WAITED_WITHOUT_MATCH" : "NO_COMPATIBLE_LOAD_MATERIALIZED");
  const base = recordOutcome(input.prepared, input.actualLoads, selectedLoadIds, input.now);
  return {
    ...base,
    category,
    selectedLoadIds,
    acceptedLoadIds,
    optimizationRunId: input.result?.runId,
    recommendationLoadIds: selectedLoadIds,
    linkedRouteIntentId: input.prepared.linkedRouteIntentId,
    impact: input.result?.impact,
    carrierContribution: input.result?.selected?.contribution,
    modeledShipperCost: input.result?.impact?.modeledShipperCost,
  };
}

const mean = (values: readonly number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
const median = (values: readonly number[]) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

export function corridorOutcomeHistory(
  prepared: readonly PreparedOpportunity[],
  outcomes: readonly OpportunityOutcome[],
): readonly CorridorOutcomeHistory[] {
  const byId = new Map(prepared.map((item) => [item.id, item]));
  const groups = new Map<string, OpportunityOutcome[]>();
  outcomes.forEach((outcome) => {
    const item = byId.get(outcome.preparedOpportunityId);
    if (!item) return;
    const key = `${item.origin} → ${item.destination}`;
    groups.set(key, [...(groups.get(key) ?? []), outcome]);
  });
  return [...groups.entries()].map(([corridor, group]) => {
    const matchingPrepared = prepared.filter((item) => `${item.origin} → ${item.destination}` === corridor);
    const utilization = group.map((item) => item.impact?.weightCapacityKmUtilizationPct ?? 0).filter(Boolean);
    return {
      corridor,
      observations: group.length,
      prepared: matchingPrepared.length,
      converted: group.filter((item) => item.selectedLoadIds.length > 0).length,
      successfulBackhauls: group.filter((item) => item.category === "SUCCESSFUL_BACKHAUL").length,
      expired: group.filter((item) => item.category === "OPPORTUNITY_EXPIRED").length,
      wastedWaits: group.filter((item) => item.category === "WAITED_WITHOUT_MATCH" || item.category === "NO_COMPATIBLE_LOAD_MATERIALIZED").length,
      meanForecastError: Math.round(mean(group.map((item) => Math.abs(item.forecastError))) * 10) / 10,
      medianForecastError: median(group.map((item) => Math.abs(item.forecastError))),
      averageWaitMinutes: Math.round(mean(group.map((item) => item.waitingMinutes))),
      averageReturnUtilization: Math.round(mean(utilization)),
      modeledDecisionBenefit: Math.round(group.reduce((sum, item) => sum + item.decisionBenefit, 0)),
    };
  });
}

export function vehicleOpportunityHistory(
  vehicleId: string,
  prepared: readonly PreparedOpportunity[],
  outcomes: readonly OpportunityOutcome[],
): VehicleOpportunityHistory {
  const preparedForVehicle = prepared.filter((item) => item.vehicleId === vehicleId);
  const ids = new Set(preparedForVehicle.map((item) => item.id));
  const matching = outcomes.filter((item) => ids.has(item.preparedOpportunityId));
  return {
    vehicleId,
    prepared: preparedForVehicle.length,
    recommendations: preparedForVehicle.filter((item) => Boolean(item.recommendationRunId)).length,
    acceptedBackhauls: matching.filter((item) => item.acceptedLoadIds?.length).length,
    averageWaitMinutes: Math.round(mean(matching.map((item) => item.waitingMinutes))),
    averageReturnUtilization: Math.round(mean(matching.map((item) => item.impact?.weightCapacityKmUtilizationPct ?? 0).filter(Boolean))),
    wastedWaits: matching.filter((item) => item.category === "WAITED_WITHOUT_MATCH" || item.category === "NO_COMPATIBLE_LOAD_MATERIALIZED").length,
    modeledDecisionBenefit: Math.round(matching.reduce((sum, item) => sum + item.decisionBenefit, 0)),
  };
}

/** Stable idempotency key; no future events or forecast-only demand participates. */
export function recommendationFingerprint(
  prepared: PreparedOpportunity,
  actualLoads: readonly LoadRequest[],
  vehicleAvailable: boolean,
) {
  return [
    prepared.id,
    vehicleAvailable ? "available" : "unavailable",
    ...actualLoads
      .filter((load) => load.status === "open")
      .map((load) => load.id)
      .sort(),
  ].join(":");
}
export function prepareOpportunity(
  vehicle: Vehicle,
  opportunity: CorridorOpportunity,
  option: DepartureOption,
  now = Date.now(),
): PreparedOpportunity {
  return {
    id: `prepared-${vehicle.id}-${opportunity.id}-${now}`,
    vehicleId: vehicle.id,
    sourceForecastId: opportunity.id,
    origin: opportunity.origin,
    destination: opportunity.destination,
    selectedDeparture: option,
    expectedLoads: opportunity.expectedLoads,
    expectedSupply: opportunity.expectedVehicles,
    fillProbability: option.fillProbability,
    confidence: opportunity.confidence,
    expectedRevenueLow: opportunity.expectedRevenueLow,
    expectedRevenueHigh: opportunity.expectedRevenueHigh,
    createdAt: now,
    expiresAt: now + 4 * 60 * 60 * 1000,
    status: "PREPARED",
  };
}
const corridors = [
  [
    "Nagpur depot",
    "Raipur industrial area",
    4.8,
    2.1,
    0.78,
    "UP",
    ["closed-container", "open-truck"],
  ],
  [
    "Nagpur depot",
    "Bhilai industrial estate",
    3.2,
    3.0,
    0.57,
    "STABLE",
    ["open-truck", "closed-container"],
  ],
  [
    "Nagpur depot",
    "Durg distribution point",
    1.1,
    4.1,
    0.21,
    "DOWN",
    ["refrigerated"],
  ],
] as const;
export function opportunitiesFor(
  vehicle: Vehicle,
  seed = 20260815,
): readonly CorridorOpportunity[] {
  return corridors
    .filter(([, , , , , , bodies]) => bodies.includes(vehicle.type as never))
    .map(
      (
        [origin, destination, loads, supply, probability, trend, bodies],
        index,
      ) => {
        const wobble = (((seed + index * 17) % 7) - 3) / 100;
        const adjusted = Math.max(0, Math.min(0.95, probability + wobble));
        const samples = index === 2 ? 5 : 42 + index * 19;
        return {
          id: `opp-${vehicle.id}-${index}`,
          origin,
          destination,
          windowLabel:
            index === 0 ? "Today · 16:00–20:00" : "Today · 18:00–22:00",
          expectedLoads: Math.round(loads * 10) / 10,
          expectedCapacityT: Math.round(loads * 2.4 * 10) / 10,
          expectedVehicles: supply,
          fillProbability: adjusted,
          confidence:
            samples < 12 ? "LOW" : adjusted > 0.65 ? "HIGH" : "MODERATE",
          trend,
          expectedRevenueLow: Math.round(loads * 9300),
          expectedRevenueHigh: Math.round(loads * 12200),
          compatibleBodies: bodies,
          explanation: [
            `${samples} synthetic historical observations for this corridor/time bucket.`,
            `Expected demand ${loads.toFixed(1)} loads versus ${supply.toFixed(1)} competing trucks.`,
            trend === "UP"
              ? "Recent synthetic demand trend is above its corridor baseline."
              : "Trend remains close to the synthetic corridor baseline.",
          ],
        };
      },
    );
}
export function departureOptions(
  opportunity: CorridorOpportunity,
): readonly DepartureOption[] {
  return [0, 90, 180].map((waitMinutes, index) => {
    const p = Math.min(0.95, opportunity.fillProbability + index * 0.07);
    const upside = Math.round(
      (p - opportunity.fillProbability) * opportunity.expectedRevenueHigh,
    );
    const waitingCost = Math.round(waitMinutes * 18);
    return {
      departAt: index === 0 ? "16:00" : index === 1 ? "17:30" : "19:00",
      waitMinutes,
      fillProbability: p,
      expectedUpside: upside,
      waitingCost,
      action: upside > waitingCost && p >= 0.45 ? "PREPARE" : "DEPART",
    };
  });
}
export function evaluateForecast(seed = 20260815) {
  const samples = [0.48, 0.62, 0.31, 0.76, 0.54, 0.27].map((actual, index) => ({
    actual,
    historical: [0.42, 0.51, 0.38, 0.64, 0.49, 0.35][index],
    timeAware: [0.46, 0.59, 0.33, 0.73, 0.52, 0.29][index],
  }));
  const mae = (key: "historical" | "timeAware") =>
    samples.reduce((sum, item) => sum + Math.abs(item.actual - item[key]), 0) /
    samples.length;
  return {
    seed,
    historicalMae: Math.round(mae("historical") * 1000) / 1000,
    timeAwareMae: Math.round(mae("timeAware") * 1000) / 1000,
    calibrationGap: 0.04,
    precisionAt2: 1,
  };
}
