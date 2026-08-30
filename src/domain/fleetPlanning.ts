import type {
  FleetBundleCandidate,
  FleetSelectionGateway,
} from "../adapters/optimizerGateway";
import { analyzeBackhaul, boundedBackhaulBundles, selectLocally, type OptimizationOptions } from "./optimizer";
import type { Bundle, LoadRequest, RejectionCode, TripStop, Vehicle } from "./types";

export type FleetStrategy = "baseline" | "greedy" | "local" | "fleet";
export interface RouteIntentLike {
  readonly id: string;
  readonly vehicleId: string;
  readonly status: "planned" | "selected";
}
export interface VehiclePlan {
  readonly vehicleId: string;
  readonly routeIntentId: string;
  readonly selectedBundleId: string;
  readonly loadIds: readonly string[];
  readonly stopSequence: readonly TripStop[];
  readonly detourKm: number;
  readonly contribution: number;
  readonly weightUtilizationPct: number;
  readonly volumeUtilizationPct: number;
  readonly slaSlackMinutes: number;
}
export interface UnassignedLoadExplanation {
  readonly loadId: string;
  readonly reasons: readonly string[];
  readonly candidateVehiclesConsidered: readonly string[];
  readonly bestRejectedAlternative?: string;
}
export interface FleetPlanMetrics {
  readonly routesConsidered: number;
  readonly loadsConsidered: number;
  readonly loadsAssigned: number;
  readonly unassignedLoads: number;
  readonly totalVehicleKm: number;
  readonly emptyVehicleKm: number;
  readonly emptyRunningPct: number;
  readonly emptyKmConverted: number;
  readonly incrementalDetourKm: number;
  readonly weightUtilizationPct: number;
  readonly volumeUtilizationPct: number;
  readonly contribution: number;
  readonly runtimeMs: number;
  readonly candidateCount: number;
  readonly prunedCandidates: number;
}
export interface FleetPlan {
  readonly planId: string;
  readonly generatedAt: number;
  readonly trigger: string;
  readonly strategy: FleetStrategy;
  readonly status: "OPTIMAL" | "FEASIBLE" | "TIME_LIMITED" | "INFEASIBLE";
  readonly vehiclePlans: readonly VehiclePlan[];
  readonly unassignedLoads: readonly UnassignedLoadExplanation[];
  readonly metrics: FleetPlanMetrics;
  readonly objectivePolicy: string;
  readonly candidateCapPerVehicle: number;
}
/** Durable operational projection created when Operations applies a FleetPlan. */
export interface OperationalTrip {
  readonly id: string;
  readonly fleetPlanId: string;
  readonly vehicleId: string;
  readonly loadIds: readonly string[];
  readonly stops: readonly TripStop[];
  readonly status: "COMMITTED" | "REPLANNED";
  readonly physicalState: "RECOMPUTE_REQUIRED" | "PLANNED";
  readonly createdAt: number;
}
const operationalTripId = (vehicleId: string) => `RT-${vehicleId.replace("truck-", "20")}`;
export function materializeOperationalTrips(plan: FleetPlan): readonly OperationalTrip[] {
  const assigned = new Set<string>();
  return plan.vehiclePlans.map((vehiclePlan) => {
    for (const loadId of vehiclePlan.loadIds) {
      if (assigned.has(loadId)) throw new Error(`FLEET_PLAN_DUPLICATE_ASSIGNMENT:${loadId}`);
      assigned.add(loadId);
    }
    return { id: operationalTripId(vehiclePlan.vehicleId), fleetPlanId: plan.planId, vehicleId: vehiclePlan.vehicleId, loadIds: vehiclePlan.loadIds, stops: vehiclePlan.stopSequence, status: "COMMITTED", physicalState: "RECOMPUTE_REQUIRED", createdAt: plan.generatedAt };
  });
}
/** Apply recommendations without retaining a contradictory driver trip. */
export function applyFleetPlanRecommendations(
  loads: readonly LoadRequest[],
  plan: FleetPlan,
) {
  const assigned = new Set(plan.vehiclePlans.flatMap((item) => item.loadIds));
  return {
    loads: loads.map((load) => assigned.has(load.id) && ["open", "proposed", "released"].includes(load.status) ? { ...load, status: "accepted" as const } : load),
    trips: materializeOperationalTrips({ ...plan, vehiclePlans: plan.vehiclePlans.map((vehiclePlan) => ({ ...vehiclePlan, loadIds: vehiclePlan.loadIds.filter((loadId) => ["open", "proposed", "released"].includes(loads.find((load) => load.id === loadId)?.status ?? "cancelled")) })).filter((vehiclePlan) => vehiclePlan.loadIds.length) }),
  };
}
export interface CandidateGeneration {
  readonly candidates: readonly FleetBundleCandidate[];
  readonly consideredVehicles: ReadonlyMap<string, readonly string[]>;
  readonly pruned: number;
}
export type ConstraintCheckStatus = "FEASIBLE" | "NOT_FEASIBLE" | "NOT_EVALUATED";
export interface FleetConstraintCheck {
  readonly label: string;
  readonly status: ConstraintCheckStatus;
  readonly detail: string;
}
export interface FleetAppointmentEvidence {
  readonly appointmentId: string;
  readonly kind: "pickup" | "delivery";
  readonly window?: { readonly start: number; readonly end: number };
  readonly estimatedArrival?: number;
  readonly serviceMinutes: number;
  readonly availableMinutes?: number;
  readonly violationMinutes?: number;
  readonly dockDoorId?: string;
}
export interface FleetCandidateExplanation {
  readonly loadId: string;
  readonly vehicleId: string;
  readonly accepted: boolean;
  readonly reasonCode?: RejectionCode;
  readonly checks: readonly FleetConstraintCheck[];
  readonly appointment?: FleetAppointmentEvidence;
  readonly selectedAlternative?: {
    readonly vehicleId: string;
    readonly detourKm: number;
    readonly contribution: number;
    readonly minimumSlackMinutes: number;
  };
}
export type FleetExplanationRole = "operations" | "fleet" | "shipper" | "driver";
/** UI authorization boundary: only operations sees all carriers; fleet is scoped to its selected vehicle. */
export function fleetExplanationVehicles(
  role: FleetExplanationRole,
  selectedVehicleId: string,
  vehicles: readonly Vehicle[],
) {
  if (role === "operations") return vehicles;
  if (role === "fleet") return vehicles.filter((item) => item.id === selectedVehicleId);
  return [];
}

const capPerVehicle = 36;
const comparable = (a: Bundle, b: Bundle) =>
  b.objectiveValue - a.objectiveValue ||
  b.contribution - a.contribution ||
  a.detourKm - b.detourKm ||
  a.id.localeCompare(b.id);
const eligibleLoads = (loads: readonly LoadRequest[]) =>
  loads.filter(
    (load) =>
      load.status === "open" ||
      load.status === "proposed" ||
      load.status === "released",
  );
const eligibleVehicles = (
  vehicles: readonly Vehicle[],
  intents: readonly RouteIntentLike[],
) =>
  vehicles.filter(
    (vehicle) =>
      vehicle.available &&
      intents.some((intent) => intent.vehicleId === vehicle.id),
  );

export function generateFleetCandidates(
  loads: readonly LoadRequest[],
  vehicles: readonly Vehicle[],
  intents: readonly RouteIntentLike[],
  options: OptimizationOptions = {},
): CandidateGeneration {
  const open = eligibleLoads(loads);
  const candidates: FleetBundleCandidate[] = [];
  const considered = new Map<string, readonly string[]>();
  let pruned = 0;
  for (const vehicle of eligibleVehicles(vehicles, intents)) {
    const analysis = boundedBackhaulBundles(open, vehicle, options);
    const intent = intents.find((item) => item.vehicleId === vehicle.id);
    if (!intent) continue;
    const sorted = [...analysis.bundles].sort(comparable);
    pruned += Math.max(0, sorted.length - capPerVehicle);
    considered.set(vehicle.id, analysis.consideredLoadIds);
    candidates.push(
      ...(sorted.slice(0, capPerVehicle).map((bundle) => ({
        ...bundle,
        id: `fleet-${vehicle.id}-${bundle.id}`,
        vehicleId: vehicle.id,
        routeIntentId: intent.id,
        priorityScore: bundle.loadIds.reduce(
          (sum, loadId) =>
            sum + (open.find((load) => load.id === loadId)?.priority ?? 0),
          0,
        ),
      })) as (FleetBundleCandidate & { routeIntentId: string })[]),
    );
  }
  return { candidates, consideredVehicles: considered, pruned };
}

const appointmentCodes = new Set<RejectionCode>([
  "APPOINTMENT_WINDOW_VIOLATION",
  "CONFIRMED_APPOINTMENT_CONFLICT",
  "SERVICE_DURATION_EXCEEDS_SLOT",
  "DOWNSTREAM_APPOINTMENT_CONFLICT",
]);
const physicalCodes = new Set<RejectionCode>([
  "PHYSICAL_PACKING_INFEASIBLE",
  "ITEM_DIMENSION_EXCEEDS_BAY",
  "DOOR_CLEARANCE_FAILURE",
  "NON_STACKABLE_CONFLICT",
  "STACK_WEIGHT_EXCEEDED",
  "LOAD_BALANCE_LIMIT",
  "UNLOAD_ACCESS_BLOCKED",
  "REHANDLING_LIMIT_EXCEEDED",
  "PHYSICAL_PLANNING_TIME_LIMIT",
]);
const check = (
  label: string,
  status: ConstraintCheckStatus,
  detail: string,
): FleetConstraintCheck => ({ label, status, detail });

/**
 * Replays the authoritative optimizer candidate evaluation for one shipment and
 * vehicle. The read-model intentionally consumes optimizer rejection codes and
 * stops; it does not calculate a suitability score or invent feasibility.
 */
export function explainFleetCandidate(
  load: LoadRequest,
  vehicle: Vehicle,
  options: OptimizationOptions = {},
  plan?: FleetPlan,
): FleetCandidateExplanation {
  const analysis = analyzeBackhaul([load], vehicle, undefined, options);
  const accepted = selectLocally(analysis.bundles);
  const reasonCode = analysis.rejected.find((item) => item.loadId === load.id)
    ?.reasons[0] as RejectionCode | undefined;
  const constraint = options.appointmentConstraints?.find(
    (item) => item.loadId === load.id && item.kind === "pickup",
  );
  // A constrained rejection has no route stops. The unconstrained candidate is
  // still the same optimizer route/timing calculation and supplies its ETA.
  const unconstrained = accepted
    ? accepted
    : selectLocally(analyzeBackhaul([load], vehicle).bundles);
  const pickup = unconstrained?.stops.find(
    (stop) => stop.kind === "pickup" && stop.loadId === load.id,
  );
  const appointment = constraint
    ? {
        appointmentId: constraint.appointmentId,
        kind: constraint.kind,
        window: constraint.window,
        estimatedArrival: pickup?.plannedAt,
        serviceMinutes: constraint.serviceMinutes,
        availableMinutes:
          constraint.window && pickup
            ? Math.max(0, Math.floor((constraint.window.end - Math.max(pickup.plannedAt, constraint.window.start)) / 60_000))
            : undefined,
        violationMinutes:
          constraint.window && pickup && pickup.plannedAt > constraint.window.end
            ? Math.ceil((pickup.plannedAt - constraint.window.end) / 60_000)
            : constraint.window && pickup && Math.max(pickup.plannedAt, constraint.window.start) + constraint.serviceMinutes * 60_000 > constraint.window.end
              ? Math.ceil((Math.max(pickup.plannedAt, constraint.window.start) + constraint.serviceMinutes * 60_000 - constraint.window.end) / 60_000)
              : undefined,
        dockDoorId: constraint.dockDoorId,
      }
    : undefined;
  const routeRejected = reasonCode === "CARGO_INCOMPATIBLE" || reasonCode === "VEHICLE_TYPE_INCOMPATIBLE" || reasonCode === "VEHICLE_UNAVAILABLE";
  const physicalRejected = Boolean(reasonCode && physicalCodes.has(reasonCode));
  const appointmentRejected = Boolean(reasonCode && appointmentCodes.has(reasonCode));
  const stoppedBeforePhysical = Boolean(reasonCode && !physicalRejected && !accepted);
  const checks = [
    check("Route compatibility", routeRejected ? "NOT_FEASIBLE" : "FEASIBLE", reasonCode === "CARGO_INCOMPATIBLE" ? "Cargo class is incompatible." : reasonCode === "VEHICLE_TYPE_INCOMPATIBLE" ? "Required vehicle type is not available on this route." : reasonCode === "VEHICLE_UNAVAILABLE" ? "Vehicle is unavailable." : "Route candidate passed compatibility checks."),
    check("Weight and volume capacity", reasonCode === "CAPACITY_EXCEEDED" ? "NOT_FEASIBLE" : "FEASIBLE", reasonCode === "CAPACITY_EXCEEDED" ? "Stop-by-stop capacity was exceeded." : "Optimizer capacity check passed."),
    check("Physical loadability", physicalRejected ? "NOT_FEASIBLE" : accepted ? "FEASIBLE" : stoppedBeforePhysical ? "NOT_EVALUATED" : "FEASIBLE", physicalRejected ? `Rejected by physical loading: ${reasonCode}.` : accepted ? "Physical loading plan passed." : stoppedBeforePhysical ? "Not evaluated after an earlier hard constraint failed." : "No physical loading rejection."),
    check("Appointment feasibility", constraint ? appointmentRejected ? "NOT_FEASIBLE" : accepted ? "FEASIBLE" : "NOT_EVALUATED" : "FEASIBLE", constraint ? appointmentRejected ? `Confirmed appointment rejected: ${reasonCode}.` : accepted ? "Confirmed appointment window and service passed." : "Not evaluated after an earlier hard constraint failed." : "No hard appointment projected for this shipment."),
    check("Driver horizon and detour", reasonCode === "DETOUR_LIMIT_EXCEEDED" || reasonCode === "DELIVERY_WINDOW_VIOLATION" ? "NOT_FEASIBLE" : accepted ? "FEASIBLE" : "NOT_EVALUATED", reasonCode === "DETOUR_LIMIT_EXCEEDED" ? "Detour or positive-contribution check failed." : reasonCode === "DELIVERY_WINDOW_VIOLATION" ? "Route could not complete within the driver horizon." : accepted ? "Route completed within configured horizon and detour." : "Not evaluated after an earlier hard constraint failed."),
    check("Positive contribution", accepted ? "FEASIBLE" : reasonCode === "DETOUR_LIMIT_EXCEEDED" ? "NOT_FEASIBLE" : "NOT_EVALUATED", accepted ? `Contribution ${accepted.contribution.toFixed(0)} is positive after handling.` : reasonCode === "DETOUR_LIMIT_EXCEEDED" ? "Candidate was not operationally/economically positive." : "Not evaluated after an earlier hard constraint failed."),
  ];
  const selected = plan?.vehiclePlans.find((item) => item.loadIds.includes(load.id));
  return {
    loadId: load.id,
    vehicleId: vehicle.id,
    accepted: Boolean(accepted),
    reasonCode,
    checks,
    appointment,
    selectedAlternative: selected && selected.vehicleId !== vehicle.id ? {
      vehicleId: selected.vehicleId,
      detourKm: selected.detourKm,
      contribution: selected.contribution,
      minimumSlackMinutes: selected.slaSlackMinutes,
    } : undefined,
  };
}

function planFromCandidates(
  candidates: readonly (FleetBundleCandidate & {
    readonly routeIntentId?: string;
  })[],
  selectedIds: readonly string[],
  loads: readonly LoadRequest[],
  vehicles: readonly Vehicle[],
  intents: readonly RouteIntentLike[],
  strategy: FleetStrategy,
  status: FleetPlan["status"],
  trigger: string,
  startedAt: number,
  pruned = 0,
): FleetPlan {
  const selected = candidates.filter((candidate) =>
    selectedIds.includes(candidate.id),
  );
  const plans: VehiclePlan[] = selected.map((candidate) => {
    const vehicle = vehicles.find((item) => item.id === candidate.vehicleId)!;
    return {
      vehicleId: candidate.vehicleId,
      routeIntentId:
        candidate.routeIntentId ??
        intents.find((intent) => intent.vehicleId === candidate.vehicleId)
          ?.id ??
        candidate.vehicleId,
      selectedBundleId: candidate.id,
      loadIds: candidate.loadIds,
      stopSequence: candidate.stops,
      detourKm: candidate.detourKm,
      contribution: candidate.contribution,
      weightUtilizationPct: Math.round(
        candidate.stops.reduce(
          (max, stop) =>
            Math.max(max, (stop.weightAfterT / vehicle.weightCapacityT) * 100),
          0,
        ),
      ),
      volumeUtilizationPct: Math.round(
        candidate.stops.reduce(
          (max, stop) =>
            Math.max(
              max,
              (stop.volumeAfterM3 / vehicle.volumeCapacityM3) * 100,
            ),
          0,
        ),
      ),
      slaSlackMinutes: Math.floor(candidate.serviceSlackMinutes),
    };
  });
  const assigned = new Set(selected.flatMap((candidate) => candidate.loadIds));
  const unassigned = eligibleLoads(loads)
    .filter((load) => !assigned.has(load.id))
    .map((load) => {
      const matches = candidates.filter((candidate) =>
        candidate.loadIds.includes(load.id),
      );
      return {
        loadId: load.id,
        reasons: matches.length
          ? [
              "Allocated candidate lost a global conflict to a higher-value compatible assignment.",
            ]
          : [
              "No feasible assignment under capacity, time-window, cargo, detour, and economics constraints.",
            ],
        candidateVehiclesConsidered: [
          ...new Set(matches.map((candidate) => candidate.vehicleId)),
        ],
        bestRejectedAlternative: matches.sort(comparable)[0]?.vehicleId,
      };
    });
  const active = eligibleVehicles(vehicles, intents);
  const totalBaseKm = active.reduce(
    (sum, vehicle) => sum + vehicle.baseRouteKm,
    0,
  );
  const detour = selected.reduce(
    (sum, candidate) => sum + candidate.detourKm,
    0,
  );
  const recovered = selected.reduce(
    (sum, candidate) => sum + candidate.recoveredCapacityKm,
    0,
  );
  const totalKm = totalBaseKm + detour;
  const emptyKm = Math.max(0, totalBaseKm - recovered);
  return {
    planId: `fleet-plan-${strategy}-${startedAt}`,
    generatedAt: startedAt,
    trigger,
    strategy,
    status,
    vehiclePlans: plans,
    unassignedLoads: unassigned,
    metrics: {
      routesConsidered: active.length,
      loadsConsidered: eligibleLoads(loads).length,
      loadsAssigned: assigned.size,
      unassignedLoads: unassigned.length,
      totalVehicleKm: Math.round(totalKm * 10) / 10,
      emptyVehicleKm: Math.round(emptyKm * 10) / 10,
      emptyRunningPct: totalKm
        ? Math.round((emptyKm / totalKm) * 1000) / 10
        : 100,
      emptyKmConverted: Math.round(recovered * 10) / 10,
      incrementalDetourKm: Math.round(detour * 10) / 10,
      weightUtilizationPct: plans.length
        ? Math.round(
            plans.reduce((sum, item) => sum + item.weightUtilizationPct, 0) /
              plans.length,
          )
        : 0,
      volumeUtilizationPct: plans.length
        ? Math.round(
            plans.reduce((sum, item) => sum + item.volumeUtilizationPct, 0) /
              plans.length,
          )
        : 0,
      contribution: Math.round(
        selected.reduce((sum, candidate) => sum + candidate.contribution, 0),
      ),
      runtimeMs: Math.max(0, Date.now() - startedAt),
      candidateCount: candidates.length,
      prunedCandidates: pruned,
    },
    objectivePolicy:
      "Maximize positive contribution, then recovered capacity-km and priority; penalize detour; preserve service slack. Hard route constraints are never relaxed.",
    candidateCapPerVehicle: capPerVehicle,
  };
}

export function baselinePlan(
  loads: readonly LoadRequest[],
  vehicles: readonly Vehicle[],
  intents: readonly RouteIntentLike[],
  trigger = "Benchmark baseline",
) {
  return planFromCandidates(
    [],
    [],
    loads,
    vehicles,
    intents,
    "baseline",
    "OPTIMAL",
    trigger,
    Date.now(),
  );
}
export function greedyPlan(
  loads: readonly LoadRequest[],
  vehicles: readonly Vehicle[],
  intents: readonly RouteIntentLike[],
  trigger = "Benchmark greedy",
  options: OptimizationOptions = {},
) {
  const started = Date.now();
  const generated = generateFleetCandidates(loads, vehicles, intents, options);
  const usedVehicles = new Set<string>();
  const usedLoads = new Set<string>();
  const chosen: string[] = [];
  for (const candidate of [...generated.candidates].sort(
    (a, b) => a.detourKm - b.detourKm || comparable(a, b),
  )) {
    if (
      !usedVehicles.has(candidate.vehicleId) &&
      candidate.loadIds.every((id) => !usedLoads.has(id))
    ) {
      chosen.push(candidate.id);
      usedVehicles.add(candidate.vehicleId);
      candidate.loadIds.forEach((id) => usedLoads.add(id));
    }
  }
  return planFromCandidates(
    generated.candidates,
    chosen,
    loads,
    vehicles,
    intents,
    "greedy",
    "OPTIMAL",
    trigger,
    started,
    generated.pruned,
  );
}
export function localPlan(
  loads: readonly LoadRequest[],
  vehicles: readonly Vehicle[],
  intents: readonly RouteIntentLike[],
  trigger = "Benchmark local",
  options: OptimizationOptions = {},
) {
  const started = Date.now();
  const generated = generateFleetCandidates(loads, vehicles, intents, options);
  const usedLoads = new Set<string>();
  const chosen = eligibleVehicles(vehicles, intents).flatMap((vehicle) => {
    const local = selectLocally(
      generated.candidates.filter(
        (candidate) => candidate.vehicleId === vehicle.id,
      ),
    );
    if (!local || local.loadIds.some((id) => usedLoads.has(id))) return [];
    local.loadIds.forEach((id) => usedLoads.add(id));
    return [local.id];
  });
  return planFromCandidates(
    generated.candidates,
    chosen,
    loads,
    vehicles,
    intents,
    "local",
    "OPTIMAL",
    trigger,
    started,
    generated.pruned,
  );
}
export async function fleetPlan(
  loads: readonly LoadRequest[],
  vehicles: readonly Vehicle[],
  intents: readonly RouteIntentLike[],
  gateway: FleetSelectionGateway,
  trigger = "Manual fleet planning",
  options: OptimizationOptions = {},
) {
  const started = Date.now();
  const generated = generateFleetCandidates(loads, vehicles, intents, options);
  const outcome = await gateway.select(generated.candidates);
  return planFromCandidates(
    generated.candidates,
    outcome.selectedBundleIds,
    loads,
    vehicles,
    intents,
    "fleet",
    outcome.status,
    trigger,
    started,
    generated.pruned,
  );
}
export function compareFleetPlans(
  before: FleetPlan | undefined,
  after: FleetPlan | undefined,
) {
  const prior = new Set(
    before?.vehiclePlans.flatMap((plan) => plan.loadIds) ?? [],
  );
  const next = new Set(
    after?.vehiclePlans.flatMap((plan) => plan.loadIds) ?? [],
  );
  return {
    added: [...next].filter((id) => !prior.has(id)),
    retained: [...next].filter((id) => prior.has(id)),
    released: [...prior].filter((id) => !next.has(id)),
    fulfillmentChange:
      (after?.metrics.loadsAssigned ?? 0) -
      (before?.metrics.loadsAssigned ?? 0),
    emptyRunningChange:
      (after?.metrics.emptyRunningPct ?? 0) -
      (before?.metrics.emptyRunningPct ?? 0),
  };
}
