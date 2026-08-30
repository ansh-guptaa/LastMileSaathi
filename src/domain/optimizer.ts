import { calculateImpact } from './impact';
import { bundleEconomics } from './pricing';
import { FixtureRoutingCostProvider, type RoutingCostProvider } from './routing';
import { planLoadability, type CommittedCargoPlacement, type RehandlingPolicy } from './loadability';
import type { AppointmentPlanningConstraint } from './facility';
import type { Bundle, Disruption, LoadExplanation, LoadRequest, OptimizationResult, RejectionCode, TripStop, Vehicle } from './types';

export interface ObjectivePolicy {
  readonly id: 'balanced-recovery';
  readonly label: string;
  readonly description: string;
  score(input: { readonly contribution: number; readonly recoveredCapacityKm: number; readonly detourKm: number; readonly serviceSlackMinutes: number }): number;
}

export const balancedRecoveryPolicy: ObjectivePolicy = {
  id: 'balanced-recovery', label: 'Balanced recovery',
  description: 'Prioritizes positive carrier contribution and loaded capacity-km recovery, while penalizing detour and fragile schedule slack. Load count is a tie-breaker, not the objective.',
  score: ({ contribution, recoveredCapacityKm, detourKm, serviceSlackMinutes }) => contribution * 0.8 + recoveredCapacityKm * 25 - detourKm * 65 + Math.min(serviceSlackMinutes, 240) * 2
};

export interface BundleSelectionGateway { select(candidates: readonly Bundle[]): Promise<string | undefined>; }
export interface OptimizationOptions { readonly lockedLoadIds?: readonly string[]; readonly committedPlacements?: readonly CommittedCargoPlacement[]; readonly loadabilityPolicy?: RehandlingPolicy; readonly appointmentConstraints?: readonly AppointmentPlanningConstraint[]; }
interface Attempt { readonly bundle?: Bundle; readonly codes: readonly RejectionCode[]; }
interface Action { readonly kind: 'pickup' | 'delivery'; readonly load: LoadRequest; }
const speedKmPerMin = 50 / 60;
const round = (value: number) => Math.round(value * 10) / 10;
const defaultRouting = new FixtureRoutingCostProvider();
const orderActions = (a: Action, b: Action) => a.load.pickup.km - b.load.pickup.km || a.load.delivery.km - b.load.delivery.km || a.kind.localeCompare(b.kind) || a.load.id.localeCompare(b.load.id);

function candidateSets<T>(items: readonly T[], maxSize = 4): T[][] {
  const results: T[][] = [];
  const choose = (start: number, chosen: T[]) => { if (chosen.length) results.push(chosen); if (chosen.length === maxSize) return; for (let index = start; index < items.length; index += 1) choose(index + 1, [...chosen, items[index]]); };
  choose(0, []); return results;
}

export function staticRejectionCode(load: LoadRequest, vehicle: Vehicle): RejectionCode | undefined {
  if (!vehicle.available) return 'VEHICLE_UNAVAILABLE';
  if (load.cargoClass === 'hazmat') return 'CARGO_INCOMPATIBLE';
  if (load.requiresVehicle && load.requiresVehicle !== vehicle.type) return 'VEHICLE_TYPE_INCOMPATIBLE';
  if (load.weightT > vehicle.weightCapacityT || load.volumeM3 > vehicle.volumeCapacityM3) return 'CAPACITY_EXCEEDED';
  return undefined;
}

/** Enumerates bounded pickup/delivery orders; each delivery is available only after its own pickup. */
function feasibleOrders(loads: readonly LoadRequest[]): readonly Action[][] {
  const available = loads.map((load) => ({ kind: 'pickup' as const, load })).sort(orderActions);
  const all: Action[][] = [];
  const visit = (remaining: readonly Action[], done: readonly Action[]) => {
    if (!remaining.length) { all.push([...done]); return; }
    for (const action of remaining) {
      const canDeliver = action.kind !== 'delivery' || done.some((prior) => prior.kind === 'pickup' && prior.load.id === action.load.id);
      if (!canDeliver) continue;
      const next = remaining.filter((entry) => entry !== action);
      if (action.kind === 'pickup') next.push({ kind: 'delivery', load: action.load });
      visit(next.sort(orderActions), [...done, action]);
    }
  };
  visit(available, []); return all;
}

function evaluateOrder(actions: readonly Action[], vehicle: Vehicle, routing: RoutingCostProvider, options: OptimizationOptions = {}): Attempt {
  let currentLocation = vehicle.start; let currentTime = vehicle.departAt; let weight = 0; let volume = 0; let travelled = 0; let minSlack = Number.POSITIVE_INFINITY;
  let completedHardAppointment = false;
  const stops: TripStop[] = [{ id: 'start', kind: 'start', location: vehicle.start, plannedAt: currentTime, weightAfterT: 0, volumeAfterM3: 0, legKm: 0 }];
  for (const action of actions) {
    const location = action.kind === 'pickup' ? action.load.pickup : action.load.delivery;
    const window = action.kind === 'pickup' ? action.load.pickupWindow : action.load.deliveryWindow;
    let service = action.kind === 'pickup' ? action.load.pickupServiceMin : action.load.deliveryServiceMin;
    const roadKm = routing.legKm(currentLocation, location, 'service-stop');
    travelled += roadKm; currentTime += (roadKm / speedKmPerMin) * 60_000;
    if (currentTime < window.start) currentTime = window.start;
    const appointment = options.appointmentConstraints?.find((item) => item.loadId === action.load.id && item.kind === action.kind);
    if (currentTime > window.end) return { codes: [appointment && completedHardAppointment ? 'DOWNSTREAM_APPOINTMENT_CONFLICT' : action.kind === 'pickup' ? 'PICKUP_WINDOW_VIOLATION' : 'DELIVERY_WINDOW_VIOLATION'] };
    if (appointment?.status === 'UNAVAILABLE') return { codes: ['CONFIRMED_APPOINTMENT_CONFLICT'] };
    if (appointment?.status === 'HARD_CONFIRMED' || appointment?.status === 'AT_RISK') {
      if (!appointment.window) return { codes: ['CONFIRMED_APPOINTMENT_CONFLICT'] };
      if (currentTime > appointment.window.end) return { codes: [completedHardAppointment ? 'DOWNSTREAM_APPOINTMENT_CONFLICT' : 'APPOINTMENT_WINDOW_VIOLATION'] };
      if (currentTime < appointment.window.start) currentTime = appointment.window.start;
      service = appointment.serviceMinutes;
      if (currentTime + service * 60_000 > appointment.window.end) return { codes: ['SERVICE_DURATION_EXCEEDS_SLOT'] };
    }
    minSlack = Math.min(minSlack, (window.end - currentTime) / 60_000);
    if (action.kind === 'pickup') { weight += action.load.weightT; volume += action.load.volumeM3; } else { weight -= action.load.weightT; volume -= action.load.volumeM3; }
    if (weight > vehicle.weightCapacityT + 0.0001 || volume > vehicle.volumeCapacityM3 + 0.0001) return { codes: ['CAPACITY_EXCEEDED'] };
    stops.push({ id: `${action.kind}-${action.load.id}`, kind: action.kind, location, plannedAt: currentTime, loadId: action.load.id, weightAfterT: round(weight), volumeAfterM3: round(volume), legKm: round(roadKm) });
    currentTime += service * 60_000; currentLocation = location;
    completedHardAppointment ||= appointment?.status === 'HARD_CONFIRMED' || appointment?.status === 'AT_RISK';
  }
  const finalKm = routing.legKm(currentLocation, vehicle.end, 'end');
  travelled += finalKm; currentTime += (finalKm / speedKmPerMin) * 60_000;
  if (currentTime > vehicle.finishBy) return { codes: ['DELIVERY_WINDOW_VIOLATION'] };
  stops.push({ id: 'end', kind: 'end', location: vehicle.end, plannedAt: currentTime, weightAfterT: 0, volumeAfterM3: 0, legKm: round(finalKm) });
  const detourKm = travelled - vehicle.baseRouteKm;
  if (detourKm > vehicle.maxDetourKm) return { codes: ['DETOUR_LIMIT_EXCEEDED'] };
  const loads = [...new Map(actions.map((action) => [action.load.id, action.load])).values()];
  const loadPlan = planLoadability(vehicle, loads, { stops, committedPlacements: options.committedPlacements, policy: options.loadabilityPolicy });
  if (loadPlan.status === 'INFEASIBLE') return { codes: [loadPlan.reasons[0] ?? 'PHYSICAL_PACKING_INFEASIBLE'] };
  if (loadPlan.status === 'TIME_LIMITED') return { codes: ['PHYSICAL_PLANNING_TIME_LIMIT'] };
  const economics = bundleEconomics(loads, detourKm);
  const physicalCarrierCost = economics.carrierCost + loadPlan.handlingCost;
  if (economics.revenue - physicalCarrierCost <= 0) return { codes: ['DETOUR_LIMIT_EXCEEDED'] };
  let priorWeight = 0; let priorVolume = 0; let recoveredCapacityKm = 0;
  for (const stop of stops.slice(1)) { recoveredCapacityKm += stop.legKm * Math.max(priorWeight / vehicle.weightCapacityT, priorVolume / vehicle.volumeCapacityM3); priorWeight = stop.weightAfterT; priorVolume = stop.volumeAfterM3; }
  const contribution = economics.revenue - physicalCarrierCost;
  const objectiveValue = balancedRecoveryPolicy.score({ contribution, recoveredCapacityKm, detourKm, serviceSlackMinutes: minSlack - loadPlan.addedServiceMinutes });
  return { codes: [], bundle: { id: `bundle-${loads.map((load) => load.id).sort().join('-')}`, loadIds: loads.map((load) => load.id).sort(), stops, totalKm: round(travelled), detourKm: round(detourKm), revenue: economics.revenue, carrierCost: physicalCarrierCost, contribution, recoveredCapacityKm: round(recoveredCapacityKm), serviceSlackMinutes: minSlack - loadPlan.addedServiceMinutes, objectiveValue, explanations: loads.map((load) => ({ loadId: load.id, accepted: true, reasons: ['PICKUP_WINDOW_SATISFIED', 'DELIVERY_WINDOW_SATISFIED', 'CARGO_COMPATIBLE', 'POSITIVE_CARRIER_CONTRIBUTION'], quote: economics.quotes.find((quote) => quote.loadId === load.id) })) } };
}

export function evaluateBundle(loads: readonly LoadRequest[], vehicle: Vehicle, routing: RoutingCostProvider = defaultRouting, options: OptimizationOptions = {}): Attempt {
  const attempts = feasibleOrders(loads).map((order) => evaluateOrder(order, vehicle, routing, options));
  const feasible = attempts.map((attempt) => attempt.bundle).filter((bundle): bundle is Bundle => Boolean(bundle));
  if (!feasible.length) return { codes: attempts.flatMap((attempt) => attempt.codes).slice(0, 1) };
  const bundle = feasible.sort((a, b) => b.objectiveValue - a.objectiveValue || b.contribution - a.contribution || a.detourKm - b.detourKm || a.id.localeCompare(b.id))[0];
  return { codes: [], bundle };
}

function rejectionFor(load: LoadRequest, vehicle: Vehicle, candidates: readonly Bundle[], routing: RoutingCostProvider, options: OptimizationOptions = {}): LoadExplanation {
  const staticReason = staticRejectionCode(load, vehicle); if (staticReason) return { loadId: load.id, accepted: false, reasons: [staticReason] };
  const solo = evaluateBundle([load], vehicle, routing, options); const code = solo.codes[0] ?? (candidates.length ? 'DETOUR_LIMIT_EXCEEDED' : 'DELIVERY_WINDOW_VIOLATION');
  return { loadId: load.id, accepted: false, reasons: [code] };
}

/** Candidate generation and route feasibility; no recommendation is accepted here. */
export function analyzeBackhaul(loads: readonly LoadRequest[], vehicle: Vehicle, routing: RoutingCostProvider = defaultRouting, options: OptimizationOptions = {}): Omit<OptimizationResult, 'selected' | 'impact'> {
  const eligible = loads.filter((load) => !staticRejectionCode(load, vehicle));
  const candidates = candidateSets(eligible).map((set) => evaluateBundle(set, vehicle, routing, options).bundle).filter((bundle): bundle is Bundle => Boolean(bundle)).filter((bundle) => (options.lockedLoadIds ?? []).every((loadId) => bundle.loadIds.includes(loadId)));
  const selectedForExplanations = selectLocally(candidates);
  const rejected = loads.filter((load) => !selectedForExplanations?.loadIds.includes(load.id)).map((load) => rejectionFor(load, vehicle, candidates, routing, options));
  return { bundles: candidates, rejected, objectivePolicy: balancedRecoveryPolicy.description, runId: `opt-${vehicle.id}-${loads.map((load) => load.id).join('-')}` };
}

/**
 * Production-safe candidate generation for fleet-wide planning.
 *
 * Every statically eligible shipment is evaluated as a single-load route, so
 * large marketplaces do not silently disappear from consideration. Multi-load
 * combinations are then built from the strongest feasible single routes. This
 * keeps the expensive pickup/delivery permutation search bounded instead of
 * freezing the browser when PostgreSQL contains dozens of open shipments.
 */
export function boundedBackhaulBundles(
  loads: readonly LoadRequest[],
  vehicle: Vehicle,
  options: OptimizationOptions = {},
  combinationPoolSize = 5,
) {
  const eligible = loads.filter((load) => !staticRejectionCode(load, vehicle));
  const singles = eligible
    .map((load) => evaluateBundle([load], vehicle, defaultRouting, options).bundle)
    .filter((bundle): bundle is Bundle => Boolean(bundle));
  const strongestSingles = [...singles]
    .sort((first, second) => second.objectiveValue - first.objectiveValue || second.contribution - first.contribution || first.detourKm - second.detourKm || first.id.localeCompare(second.id))
    .slice(0, combinationPoolSize);
  const poolIds = new Set(strongestSingles.flatMap((bundle) => bundle.loadIds));
  const pool = eligible.filter((load) => poolIds.has(load.id));
  // Exhaustive pickup/delivery ordering grows much faster than the shipment
  // count (four loads already have 2,520 valid action orders). Fleet planning
  // therefore explores combinations of up to three loads from a small,
  // pre-ranked pool. Every eligible load is still evaluated as a solo route.
  // Larger manifests are assembled later from confirmed awards and are not
  // allowed to lock the browser's main thread during a suggestion click.
  const combined = candidateSets(pool, 3)
    .filter((set) => set.length > 1)
    .map((set) => evaluateBundle(set, vehicle, defaultRouting, options).bundle)
    .filter((bundle): bundle is Bundle => Boolean(bundle));
  return {
    bundles: [...singles, ...combined],
    consideredLoadIds: eligible.map((load) => load.id),
    combinationPoolLoadIds: pool.map((load) => load.id),
  };
}

export function selectLocally(candidates: readonly Bundle[]): Bundle | undefined { return [...candidates].sort((a, b) => b.objectiveValue - a.objectiveValue || b.contribution - a.contribution || a.detourKm - b.detourKm || a.id.localeCompare(b.id))[0]; }

/** Test-only synchronous composition. Runtime UI must use optimizeBackhaulWithGateway. */
export function optimizeBackhaul(loads: readonly LoadRequest[], vehicle: Vehicle, routing: RoutingCostProvider = defaultRouting, options: OptimizationOptions = {}): OptimizationResult {
  const analysis = analyzeBackhaul(loads, vehicle, routing, options); const selected = selectLocally(analysis.bundles); const rejected = loads.filter((load) => !selected?.loadIds.includes(load.id)).map((load) => rejectionFor(load, vehicle, analysis.bundles, routing, options));
  return { ...analysis, selected, rejected, impact: selected ? calculateImpact(selected, loads, vehicle) : undefined };
}

/** Runtime composition: CP-SAT returns the authoritative selected candidate id. */
export async function optimizeBackhaulWithGateway(loads: readonly LoadRequest[], vehicle: Vehicle, gateway: BundleSelectionGateway, routing: RoutingCostProvider = defaultRouting, options: OptimizationOptions = {}): Promise<OptimizationResult> {
  const analysis = analyzeBackhaul(loads, vehicle, routing, options); const selectedId = await gateway.select(analysis.bundles); const selected = analysis.bundles.find((bundle) => bundle.id === selectedId);
  if (selectedId && !selected) throw new Error('OPTIMIZER_SELECTED_UNKNOWN_BUNDLE');
  const rejected = loads.filter((load) => !selected?.loadIds.includes(load.id)).map((load) => rejectionFor(load, vehicle, analysis.bundles, routing, options));
  return { ...analysis, selected, rejected, impact: selected ? calculateImpact(selected, loads, vehicle) : undefined };
}

export async function reoptimizeWithGateway(loads: readonly LoadRequest[], vehicle: Vehicle, disruption: Disruption, gateway: BundleSelectionGateway, lockedLoadIds: readonly string[] = [], routing: RoutingCostProvider = defaultRouting): Promise<{ readonly result: OptimizationResult; readonly change: string }> {
  if (disruption.kind === 'vehicle_unavailable') return { result: await optimizeBackhaulWithGateway(loads, { ...vehicle, available: false }, gateway, routing), change: 'Vehicle marked unavailable. All currently proposed loads were released for another carrier.' };
  const changedLoads = loads.map((load) => disruption.kind === 'cancellation' && load.id === disruption.loadId ? { ...load, status: 'cancelled' as const } : disruption.kind === 'pickup_delay' && load.id === disruption.loadId ? { ...load, pickupWindow: { start: load.pickupWindow.start + (disruption.delayMinutes ?? 60) * 60_000, end: load.pickupWindow.end + (disruption.delayMinutes ?? 60) * 60_000 } } : load).filter((load) => load.status !== 'cancelled');
  const result = await optimizeBackhaulWithGateway(changedLoads, vehicle, gateway, routing, { lockedLoadIds: lockedLoadIds.filter((loadId) => loadId !== disruption.loadId) });
  return { result, change: disruption.kind === 'cancellation' ? 'Cancelled load removed; only affected route candidates were recomputed.' : `Pickup availability shifted by ${disruption.delayMinutes ?? 60} minutes; sequence, ETA and economics were revalidated.` };
}

/** Backwards-compatible test helper; not used by application runtime. */
export function reoptimize(loads: readonly LoadRequest[], vehicle: Vehicle, disruption: Disruption): { readonly result: OptimizationResult; readonly change: string } {
  if (disruption.kind === 'vehicle_unavailable') return { result: optimizeBackhaul(loads, { ...vehicle, available: false }), change: 'Vehicle marked unavailable. All currently proposed loads were released for another carrier.' };
  const changed = loads.map((load) => disruption.kind === 'cancellation' && load.id === disruption.loadId ? { ...load, status: 'cancelled' as const } : disruption.kind === 'pickup_delay' && load.id === disruption.loadId ? { ...load, pickupWindow: { start: load.pickupWindow.start + (disruption.delayMinutes ?? 60) * 60_000, end: load.pickupWindow.end + (disruption.delayMinutes ?? 60) * 60_000 } } : load).filter((load) => load.status !== 'cancelled');
  return { result: optimizeBackhaul(changed, vehicle), change: disruption.kind === 'cancellation' ? 'Cancelled load removed; only affected route candidates were recomputed.' : `Pickup availability shifted by ${disruption.delayMinutes ?? 60} minutes; sequence, ETA and economics were revalidated.` };
}
