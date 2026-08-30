import { describe, expect, it } from 'vitest';
import { plannedReturnTruck, demoLoads } from './fixtures';
import { clearLoadabilityCache, loadabilityCacheStats, loadabilityFingerprint, planLoadability } from './loadability';
const unit = (overrides = {}) => ({ id: 'u', quantity: 1, lengthCm: 120, widthCm: 100, heightCm: 100, weightKg: 400, packageType: 'PALLET' as const, stackable: true, orientationPolicy: 'UPRIGHT_ONLY' as const, ...overrides });
const physical = (id: string, cargoUnits = [unit()]) => ({ ...demoLoads[0], id, cargoUnits });
describe('loadability engine', () => {
 it('packs deterministically inside bay bounds and caches the fingerprint', () => { clearLoadabilityCache(); const load = physical('p1'); const first = planLoadability(plannedReturnTruck, [load]); expect(first.status).toBe('FEASIBLE'); expect(first.placements[0]).toMatchObject({ xCm: 0, yCm: 0 }); expect(planLoadability(plannedReturnTruck, [load])).toBe(first); expect(loadabilityFingerprint(plannedReturnTruck,[load])).not.toBe(loadabilityFingerprint(plannedReturnTruck,[physical('p2')])); });
 it('rejects dimensions and orientation constrained cargo', () => { expect(planLoadability(plannedReturnTruck,[physical('long',[unit({ lengthCm: 700 })])]).reasons).toContain('ITEM_DIMENSION_EXCEEDS_BAY'); expect(planLoadability(plannedReturnTruck,[physical('tall',[unit({ heightCm: 300, orientationPolicy: 'FIXED' })])]).status).toBe('INFEASIBLE'); });
 it('enforces conservative stacking, balance, and unload access', () => { const nonstack = planLoadability(plannedReturnTruck,[physical('n',[unit({ lengthCm: 400, widthCm: 200, heightCm: 180, stackable:false }),unit({ id:'u2', lengthCm:400,widthCm:200,heightCm:180,stackable:false })])]); expect(nonstack.status).toBe('INFEASIBLE'); const heavy = planLoadability(plannedReturnTruck,[physical('h',[unit({ weightKg: 5000 })])]); expect(heavy.reasons).toContain('LOAD_BALANCE_LIMIT'); const multi = planLoadability(plannedReturnTruck,[physical('a'), physical('b')]); expect(multi.unloadingOrder).toHaveLength(2); });
 it('keeps old aggregate-only loads supported with partial certainty', () => expect(planLoadability(plannedReturnTruck,[demoLoads[0]]).status).toBe('PARTIAL_INFORMATION'));
 it('evolves active cargo at each multi-pickup stop and preserves committed cargo', () => {
   const a = physical('a',[unit({ lengthCm: 300, widthCm: 100 })]); const b = physical('b',[unit({ lengthCm: 250, widthCm: 100 })]);
   const stops = [{ id:'pa',kind:'pickup' as const,loadId:'a'},{id:'pb',kind:'pickup' as const,loadId:'b'},{id:'da',kind:'delivery' as const,loadId:'a'},{id:'db',kind:'delivery' as const,loadId:'b'}];
   const first = planLoadability(plannedReturnTruck,[a,b],{stops});
   expect(first.stopStates.map((state) => state.activeCargoUnitIds.length)).toEqual([1,2,1,0]);
   const fixed = first.stopStates[0].placements[0];
   const committed = { ...fixed, id:'commit-a', tripId:'trip-a', vehicleId:plannedReturnTruck.id, shipmentId:'a', loadedAtStopId:'pa', unloadAtStopId:'da', committedAt:1, committedBy:'driver-a', loadPlanVersionId:'v1' };
   const next = planLoadability(plannedReturnTruck,[a,b],{stops, committedPlacements:[committed]});
   expect(next.stopStates[0].placements.find((item) => item.unitId === fixed.unitId)).toMatchObject({ xCm: fixed.xCm, yCm: fixed.yCm });
 });
 it('rejects incremental freight that cannot coexist around fixed cargo and invalidates cache inputs', () => {
   clearLoadabilityCache(); const a = physical('a',[unit({ lengthCm: 500,widthCm:235, orientationPolicy:'FIXED' })]); const b = physical('b',[unit({ lengthCm: 200,widthCm:235, orientationPolicy:'FIXED' })]); const base = planLoadability(plannedReturnTruck,[a]);
   const fixed = { ...base.placements[0], id:'commit-a', tripId:'trip-a', vehicleId:plannedReturnTruck.id, shipmentId:'a', loadedAtStopId:'pa', unloadAtStopId:'da', committedAt:1, committedBy:'driver-a', loadPlanVersionId:'v1' };
   const blocked = planLoadability(plannedReturnTruck,[a,b],{committedPlacements:[fixed]});
   expect(blocked.status).toBe('INFEASIBLE'); expect(loadabilityCacheStats().hits).toBeGreaterThanOrEqual(0);
   expect(loadabilityFingerprint(plannedReturnTruck,[a],{committedPlacements:[fixed]})).not.toBe(loadabilityFingerprint(plannedReturnTruck,[a],{committedPlacements:[{...fixed,xCm:1}]}));
 });
});
