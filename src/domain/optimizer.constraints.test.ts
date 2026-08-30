import { describe, expect, it } from 'vitest';
import { demoLoads, plannedReturnTruck } from './fixtures';
import { balancedRecoveryPolicy, evaluateBundle, optimizeBackhaul } from './optimizer';
import type { LoadRequest, Location } from './types';

const base = demoLoads[0];
const load = (id: string, change: Partial<LoadRequest> = {}): LoadRequest => ({ ...base, id, status: 'open', ...change });
const loc = (id: string, km: number): Location => ({ id, name: id, km, lat: 0, lng: 0 });

describe('optimizer constraint integrity', () => {
  it('rejects weight and volume independently', () => {
    expect(evaluateBundle([load('heavy', { weightT: 9.1 })], plannedReturnTruck).codes).toContain('CAPACITY_EXCEEDED');
    expect(evaluateBundle([load('bulky', { weightT: 1, volumeM3: 36.1 })], plannedReturnTruck).codes).toContain('CAPACITY_EXCEEDED');
  });
  it('rejects pickup and delivery time windows', () => {
    expect(evaluateBundle([load('pickup-tight', { pickupWindow: { start: plannedReturnTruck.departAt, end: plannedReturnTruck.departAt + 60_000 } })], plannedReturnTruck).codes).toContain('PICKUP_WINDOW_VIOLATION');
    expect(evaluateBundle([load('delivery-tight', { deliveryWindow: { start: plannedReturnTruck.departAt, end: plannedReturnTruck.departAt + 60_000 } })], plannedReturnTruck).codes).toContain('DELIVERY_WINDOW_VIOLATION');
  });
  it('rejects cargo, truck type, detour and availability conflicts', () => {
    expect(optimizeBackhaul([load('hazmat', { cargoClass: 'hazmat' })], plannedReturnTruck).rejected[0].reasons).toContain('CARGO_INCOMPATIBLE');
    expect(optimizeBackhaul([load('refrigerated', { requiresVehicle: 'refrigerated' })], plannedReturnTruck).rejected[0].reasons).toContain('VEHICLE_TYPE_INCOMPATIBLE');
    expect(evaluateBundle([load('no-detour')], { ...plannedReturnTruck, maxDetourKm: 0 }).codes).toContain('DETOUR_LIMIT_EXCEEDED');
    expect(optimizeBackhaul([load('unavailable')], { ...plannedReturnTruck, available: false }).rejected[0].reasons).toContain('VEHICLE_UNAVAILABLE');
  });
  it('enforces pickup before matching delivery and capacity on every route edge', () => {
    const result = optimizeBackhaul(demoLoads, plannedReturnTruck);
    const stops = result.selected!.stops;
    for (const included of result.selected!.loadIds) expect(stops.findIndex((stop) => stop.id === `pickup-${included}`)).toBeLessThan(stops.findIndex((stop) => stop.id === `delivery-${included}`));
    expect(stops.every((stop) => stop.weightAfterT <= plannedReturnTruck.weightCapacityT && stop.volumeAfterM3 <= plannedReturnTruck.volumeCapacityM3)).toBe(true);
  });
  it('finds an alternate valid pickup order when route order changes feasibility', () => {
    const first = load('a', { pickup: loc('p1', 10), delivery: loc('d1', 35), pickupWindow: { start: plannedReturnTruck.departAt, end: plannedReturnTruck.departAt + 2 * 60 * 60_000 }, deliveryWindow: { start: plannedReturnTruck.departAt, end: plannedReturnTruck.departAt + 5 * 60 * 60_000 } });
    const second = load('b', { pickup: loc('p2', 20), delivery: loc('d2', 25), pickupWindow: { start: plannedReturnTruck.departAt, end: plannedReturnTruck.departAt + 3 * 60 * 60_000 }, deliveryWindow: { start: plannedReturnTruck.departAt, end: plannedReturnTruck.departAt + 4 * 60 * 60_000 } });
    expect(evaluateBundle([first, second], { ...plannedReturnTruck, end: loc('end', 40), baseRouteKm: 40, maxDetourKm: 20 }).bundle?.loadIds).toHaveLength(2);
  });
  it('is deterministic and does not duplicate a shipment', () => {
    const first = optimizeBackhaul(demoLoads, plannedReturnTruck); const second = optimizeBackhaul(demoLoads, plannedReturnTruck);
    expect(first.selected?.id).toBe(second.selected?.id);
    expect(new Set(first.selected?.loadIds).size).toBe(first.selected?.loadIds.length);
  });
  it('uses balanced recovery instead of raw shipment count', () => {
    const threeTiny = balancedRecoveryPolicy.score({ contribution: 1_500, recoveredCapacityKm: 5, detourKm: 8, serviceSlackMinutes: 20 });
    const twoEconomic = balancedRecoveryPolicy.score({ contribution: 8_000, recoveredCapacityKm: 25, detourKm: 5, serviceSlackMinutes: 90 });
    expect(twoEconomic).toBeGreaterThan(threeTiny);
  });
});
