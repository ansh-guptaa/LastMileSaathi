import type { CargoUnit, LoadRequest, RejectionCode, TripStop, Vehicle } from './types';

export type LoadPlanStatus = 'FEASIBLE' | 'INFEASIBLE' | 'TIME_LIMITED' | 'PARTIAL_INFORMATION';
export type RehandlingPolicy = 'NO_REHANDLING' | 'LIMITED_REHANDLING';
export interface Placement { readonly unitId: string; readonly loadId: string; readonly xCm: number; readonly yCm: number; readonly zCm: number; readonly lengthCm: number; readonly widthCm: number; readonly heightCm: number; readonly weightKg: number; readonly deliveryOrder: number; readonly orientation: readonly [number, number, number]; }
export interface CommittedCargoPlacement extends Placement { readonly id: string; readonly tripId: string; readonly vehicleId: string; readonly shipmentId: string; readonly loadedAtStopId: string; readonly unloadAtStopId: string; readonly committedAt: number; readonly committedBy: string; readonly loadPlanVersionId: string; }
export interface RehandlingOperation { readonly unitId: string; readonly from: Placement; readonly to: Placement; readonly stopId: string; readonly reason: string; readonly serviceMinutes: number; readonly cost: number; }
export interface LoadStateSnapshot { readonly stopId: string; readonly activeCargoUnitIds: readonly string[]; readonly committedPlacementIds: readonly string[]; readonly newlyLoadedIds: readonly string[]; readonly unloadedIds: readonly string[]; readonly placements: readonly Placement[]; readonly weightKg: number; readonly volumeM3: number; readonly floorUtilizationPct: number; readonly balance: 'BALANCED' | 'FRONT_HEAVY' | 'REAR_HEAVY'; readonly warnings: readonly string[]; readonly rehandling: readonly RehandlingOperation[]; }
export interface LoadPlanResult { readonly status: LoadPlanStatus; readonly certainty: 'CONFIRMED' | 'PARTIAL' | 'NOT_AVAILABLE'; readonly placements: readonly Placement[]; readonly stopStates: readonly LoadStateSnapshot[]; readonly reasons: readonly RejectionCode[]; readonly warnings: readonly string[]; readonly floorUtilizationPct: number; readonly bayVolumeUtilizationPct: number; readonly payloadUtilizationPct: number; readonly balance: 'BALANCED' | 'FRONT_HEAVY' | 'REAR_HEAVY'; readonly loadingOrder: readonly string[]; readonly unloadingOrder: readonly string[]; readonly rehandling: readonly RehandlingOperation[]; readonly rehandlingCount: number; readonly addedServiceMinutes: number; readonly handlingCost: number; readonly fingerprint: string; readonly runtimeMs: number; }
export interface LoadabilityOptions { readonly stops?: readonly Pick<TripStop, 'id' | 'kind' | 'loadId'>[]; readonly committedPlacements?: readonly CommittedCargoPlacement[]; readonly policy?: RehandlingPolicy; readonly maxRehandledUnits?: number; readonly maxAdditionalServiceMinutes?: number; readonly maxHandlingCost?: number; readonly timeLimitMs?: number; }
export interface LoadPlanVersion { readonly id: string; readonly tripId: string; readonly vehicleId: string; readonly optimizationRunId?: string; readonly generatedAt: number; readonly reason: 'INITIAL_PLAN' | 'NEW_LOAD' | 'LOAD_CANCELLED' | 'PICKUP_COMMITTED' | 'STOP_SEQUENCE_CHANGED' | 'REOPTIMIZATION' | 'CARGO_DETAILS_CHANGED' | 'VEHICLE_CHANGED'; readonly policy: RehandlingPolicy; readonly result: LoadPlanResult; readonly fingerprint: string; }

const cache = new Map<string, LoadPlanResult>();
let cacheHits = 0;
export const loadabilityCacheStats = () => ({ entries: cache.size, hits: cacheHits });
export const clearLoadabilityCache = () => { cache.clear(); cacheHits = 0; };
type Expanded = CargoUnit & { readonly id: string; readonly loadId: string; readonly deliveryOrder: number };
const expand = (loads: readonly LoadRequest[], deliveryOrder: ReadonlyMap<string, number>) => loads.flatMap((load) => (load.cargoUnits ?? []).flatMap((unit) => Array.from({ length: Math.min(unit.quantity, 30) }, (_, index) => ({ ...unit, id: `${load.id}:${unit.id}:${index}`, loadId: load.id, deliveryOrder: deliveryOrder.get(load.id) ?? 999 }))));
const orientations = (unit: CargoUnit): readonly (readonly [number, number, number])[] => {
  const base: readonly [number, number, number] = [unit.lengthCm, unit.widthCm, unit.heightCm];
  if (unit.orientationPolicy === 'FIXED' || unit.orientationPolicy === 'UPRIGHT_ONLY' || unit.keepUpright) return [base, [unit.widthCm, unit.lengthCm, unit.heightCm]];
  if (unit.orientationPolicy === 'NO_SIDE_ROTATION') return [base];
  return [base, [unit.widthCm, unit.lengthCm, unit.heightCm], [unit.lengthCm, unit.heightCm, unit.widthCm], [unit.heightCm, unit.widthCm, unit.lengthCm]];
};
const overlaps = (a: Placement, b: Placement) => a.xCm < b.xCm + b.lengthCm && a.xCm + a.lengthCm > b.xCm && a.yCm < b.yCm + b.widthCm && a.yCm + a.widthCm > b.yCm && a.zCm < b.zCm + b.heightCm && a.zCm + a.heightCm > b.zCm;
const volume = (placement: Placement) => placement.lengthCm * placement.widthCm * placement.heightCm;
function deliveryOrder(loads: readonly LoadRequest[], stops?: LoadabilityOptions['stops']) {
  const order = new Map<string, number>(); let index = 0;
  for (const stop of stops ?? []) if (stop.kind === 'delivery' && stop.loadId) order.set(stop.loadId, index++);
  for (const load of loads) if (!order.has(load.id)) order.set(load.id, index++);
  return order;
}
function metrics(vehicle: Vehicle, placements: readonly Placement[]) {
  const bay = vehicle.cargoBay!; const weight = placements.reduce((sum, item) => sum + item.weightKg, 0);
  const front = placements.filter((item) => item.xCm + item.lengthCm / 2 >= bay.interiorLengthCm / 2).reduce((sum, item) => sum + item.weightKg, 0);
  const rear = weight - front; const floor = placements.reduce((sum, item) => sum + item.lengthCm * item.widthCm, 0);
  return { weight, volume: placements.reduce((sum, item) => sum + volume(item), 0), floorUtilizationPct: Math.round(floor / (bay.interiorLengthCm * bay.interiorWidthCm) * 100), bayVolumeUtilizationPct: Math.round(placements.reduce((sum, item) => sum + volume(item), 0) / (bay.interiorLengthCm * bay.interiorWidthCm * bay.interiorHeightCm) * 100), payloadUtilizationPct: Math.round(weight / bay.maxPayloadKg * 100), balance: front > bay.frontZoneMaxKg ? 'FRONT_HEAVY' as const : rear > bay.rearZoneMaxKg ? 'REAR_HEAVY' as const : 'BALANCED' as const };
}
function place(unit: Expanded, vehicle: Vehicle, existing: readonly Placement[], started: number, limit: number): { readonly placement?: Placement; readonly reason?: RejectionCode } {
  const bay = vehicle.cargoBay!;
  const xs = [...new Set([0, ...existing.map((item) => item.xCm + item.lengthCm)])].sort((a, b) => b - a);
  const ys = [...new Set([0, ...existing.map((item) => item.yCm + item.widthCm)])].sort((a, b) => a - b);
  const zs = [...new Set([0, ...existing.map((item) => item.zCm + item.heightCm)])].sort((a, b) => a - b);
  let anyDimension = false;
  for (const orientation of orientations(unit)) {
    const [lengthCm, widthCm, heightCm] = orientation;
    if (lengthCm > bay.interiorLengthCm || widthCm > bay.interiorWidthCm || heightCm > bay.interiorHeightCm || widthCm > bay.rearDoorWidthCm || heightCm > bay.rearDoorHeightCm) continue;
    anyDimension = true;
    for (const xCm of xs) for (const yCm of ys) for (const zCm of zs) {
      if (performance.now() - started > limit) return { reason: 'PHYSICAL_PLANNING_TIME_LIMIT' };
      const candidate: Placement = { unitId: unit.id, loadId: unit.loadId, xCm, yCm, zCm, lengthCm, widthCm, heightCm, weightKg: unit.weightKg, deliveryOrder: unit.deliveryOrder, orientation };
      if (xCm + lengthCm > bay.interiorLengthCm || yCm + widthCm > bay.interiorWidthCm || zCm + heightCm > bay.interiorHeightCm || existing.some((item) => overlaps(candidate, item))) continue;
      const supporting = existing.filter((item) => item.zCm + item.heightCm === zCm && item.xCm < xCm + lengthCm && item.xCm + item.lengthCm > xCm && item.yCm < yCm + widthCm && item.yCm + item.widthCm > yCm);
      if (zCm > 0 && (!unit.stackable || unit.fragile || !supporting.length || supporting.some((item) => item.weightKg + unit.weightKg > (unit.maxStackWeightKg ?? Infinity)))) continue;
      return { placement: candidate };
    }
  }
  return { reason: anyDimension ? 'PHYSICAL_PACKING_INFEASIBLE' : 'ITEM_DIMENSION_EXCEEDS_BAY' };
}
function blockedAccess(placements: readonly Placement[]) {
  for (const early of placements) for (const later of placements) {
    if (early.deliveryOrder < later.deliveryOrder && early.xCm > later.xCm && early.yCm < later.yCm + later.widthCm && later.yCm < early.yCm + early.widthCm) return { early, later };
  }
  return undefined;
}
export function loadabilityFingerprint(vehicle: Vehicle, loads: readonly LoadRequest[], options: LoadabilityOptions = {}) {
  return JSON.stringify([vehicle.id, vehicle.cargoBay, loads.map((load) => [load.id, load.cargoUnits, load.status]).sort(), options.stops?.map((stop) => [stop.id, stop.kind, stop.loadId]), options.committedPlacements?.map((item) => [item.unitId, item.xCm, item.yCm, item.zCm, item.loadPlanVersionId]).sort(), options.policy ?? 'NO_REHANDLING']);
}
export function planLoadability(vehicle: Vehicle, loads: readonly LoadRequest[], options: LoadabilityOptions = {}): LoadPlanResult {
  const started = performance.now(); const fingerprint = loadabilityFingerprint(vehicle, loads, options); const cached = cache.get(fingerprint); if (cached) { cacheHits += 1; return cached; }
  const empty = (status: LoadPlanStatus, certainty: LoadPlanResult['certainty'], warnings: readonly string[], reasons: readonly RejectionCode[] = []): LoadPlanResult => ({ status, certainty, placements: [], stopStates: [], reasons, warnings, floorUtilizationPct: 0, bayVolumeUtilizationPct: 0, payloadUtilizationPct: 0, balance: 'BALANCED', loadingOrder: [], unloadingOrder: [], rehandling: [], rehandlingCount: 0, addedServiceMinutes: 0, handlingCost: 0, fingerprint, runtimeMs: performance.now() - started });
  const bay = vehicle.cargoBay; const geometryLoads = loads.filter((load) => (load.cargoUnits?.length ?? 0) > 0);
  if (!bay || !geometryLoads.length) { const result = empty('PARTIAL_INFORMATION', 'NOT_AVAILABLE', ['Physical placement not modeled — aggregate capacity only.']); cache.set(fingerprint, result); return result; }
  const order = deliveryOrder(loads, options.stops); const byLoad = new Map(expand(loads, order).map((unit) => [unit.id, unit])); const missing = loads.filter((load) => !load.cargoUnits?.length);
  const allStops = options.stops?.filter((stop) => stop.kind === 'pickup' || stop.kind === 'delivery') ?? [...loads.map((load) => ({ id: `pickup-${load.id}`, kind: 'pickup' as const, loadId: load.id })), ...loads.map((load) => ({ id: `delivery-${load.id}`, kind: 'delivery' as const, loadId: load.id }))];
  const committed = options.committedPlacements ?? []; let active: Placement[] = committed.map((item) => ({ unitId: item.unitId, loadId: item.loadId, xCm: item.xCm, yCm: item.yCm, zCm: item.zCm, lengthCm: item.lengthCm, widthCm: item.widthCm, heightCm: item.heightCm, weightKg: item.weightKg, deliveryOrder: item.deliveryOrder, orientation: item.orientation }));
  const snapshots: LoadStateSnapshot[] = []; const reasons: RejectionCode[] = []; const warnings: string[] = missing.length ? [`Partial physical validation: ${geometryLoads.length} / ${loads.length} shipments have package dimensions.`] : []; const rehandling: RehandlingOperation[] = []; const limit = options.timeLimitMs ?? 40;
  for (const stop of allStops) {
    const activeBefore = [...active]; const newlyLoaded: string[] = []; const unloaded: string[] = [];
    if (stop.kind === 'delivery' && stop.loadId) { for (const item of active.filter((placement) => placement.loadId === stop.loadId)) unloaded.push(item.unitId); active = active.filter((placement) => placement.loadId !== stop.loadId); }
    if (stop.kind === 'pickup' && stop.loadId) {
      for (const unit of [...byLoad.values()].filter((item) => item.loadId === stop.loadId)) {
        if (active.some((item) => item.unitId === unit.id)) continue;
        const candidate = place(unit, vehicle, active, started, limit);
        if (!candidate.placement) { reasons.push(candidate.reason ?? 'PHYSICAL_PACKING_INFEASIBLE'); break; }
        active.push(candidate.placement); newlyLoaded.push(unit.id);
      }
    }
    const blocked = blockedAccess(active);
    if (blocked) {
      if ((options.policy ?? 'NO_REHANDLING') === 'LIMITED_REHANDLING') {
        const moved = blocked.later; const replacement = place(byLoad.get(moved.unitId)!, vehicle, active.filter((item) => item.unitId !== moved.unitId), started, limit);
        const limitUnits = options.maxRehandledUnits ?? 2; const limitMinutes = options.maxAdditionalServiceMinutes ?? 12; const limitCost = options.maxHandlingCost ?? 240;
        if (replacement.placement && rehandling.length + 1 <= limitUnits && (rehandling.length + 1) * 6 <= limitMinutes && (rehandling.length + 1) * 120 <= limitCost) { active = active.map((item) => item.unitId === moved.unitId ? replacement.placement! : item); rehandling.push({ unitId: moved.unitId, from: moved, to: replacement.placement, stopId: stop.id, reason: 'Preserve earlier delivery access', serviceMinutes: 6, cost: 120 }); }
        else reasons.push('REHANDLING_LIMIT_EXCEEDED');
      } else reasons.push('UNLOAD_ACCESS_BLOCKED');
    }
    const current = metrics(vehicle, active); if (current.balance !== 'BALANCED') reasons.push('LOAD_BALANCE_LIMIT');
    snapshots.push({ stopId: stop.id, activeCargoUnitIds: active.map((item) => item.unitId), committedPlacementIds: committed.filter((item) => active.some((placement) => placement.unitId === item.unitId)).map((item) => item.id), newlyLoadedIds: newlyLoaded, unloadedIds: unloaded, placements: active, weightKg: current.weight, volumeM3: current.volume / 1_000_000, floorUtilizationPct: current.floorUtilizationPct, balance: current.balance, warnings: blocked && !rehandling.length ? ['Earlier delivery cargo is blocked at the rear door.'] : [], rehandling: rehandling.filter((item) => item.stopId === stop.id) });
    if (reasons.length || performance.now() - started > limit) break;
    void activeBefore;
  }
  if (performance.now() - started > limit) reasons.push('PHYSICAL_PLANNING_TIME_LIMIT');
  const final = metrics(vehicle, active); const status: LoadPlanStatus = reasons.includes('PHYSICAL_PLANNING_TIME_LIMIT') ? 'TIME_LIMITED' : reasons.length ? 'INFEASIBLE' : missing.length ? 'PARTIAL_INFORMATION' : 'FEASIBLE';
  if (status === 'INFEASIBLE' && reasons.includes('UNLOAD_ACCESS_BLOCKED')) warnings.push('Unload access blocked; no approved rehandling is available.');
  const result: LoadPlanResult = { status, certainty: missing.length ? 'PARTIAL' : 'CONFIRMED', placements: snapshots.reduce((best, state) => state.placements.length > best.length ? state.placements : best, [] as readonly Placement[]), stopStates: snapshots, reasons: [...new Set(reasons)], warnings, floorUtilizationPct: final.floorUtilizationPct, bayVolumeUtilizationPct: final.bayVolumeUtilizationPct, payloadUtilizationPct: final.payloadUtilizationPct, balance: final.balance, loadingOrder: snapshots.flatMap((state) => state.newlyLoadedIds), unloadingOrder: snapshots.flatMap((state) => state.unloadedIds), rehandling, rehandlingCount: rehandling.length, addedServiceMinutes: rehandling.reduce((sum, item) => sum + item.serviceMinutes, 0), handlingCost: rehandling.reduce((sum, item) => sum + item.cost, 0), fingerprint, runtimeMs: performance.now() - started };
  cache.set(fingerprint, result); return result;
}
