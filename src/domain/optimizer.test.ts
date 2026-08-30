import { describe, expect, it } from 'vitest';
import { demoLoads, plannedReturnTruck } from './fixtures';
import { optimizeBackhaul, reoptimize } from './optimizer';
import { runDeterministicBenchmark } from './benchmark';

describe('bounded backhaul optimizer', () => {
  it('constructs a valid multi-load bundle while preserving route constraints', () => {
    const result = optimizeBackhaul(demoLoads, plannedReturnTruck);
    expect(result.selected?.loadIds).toEqual(expect.arrayContaining(['load-pipes', 'load-packaging', 'load-grain']));
    expect(result.rejected.find((item) => item.loadId === 'load-chemicals')?.reasons).toContain('CARGO_INCOMPATIBLE');
    expect(result.rejected.find((item) => item.loadId === 'load-late')?.reasons).toContain('DELIVERY_WINDOW_VIOLATION');
    expect(result.selected?.stops.every((stop) => stop.weightAfterT <= plannedReturnTruck.weightCapacityT && stop.volumeAfterM3 <= plannedReturnTruck.volumeCapacityM3)).toBe(true);
    expect(result.impact?.incrementalDetourKm).toBeGreaterThan(0);
  });

  it('releases a cancelled load and recomputes the affected bundle', () => {
    const { result } = reoptimize(demoLoads, plannedReturnTruck, { kind: 'cancellation', loadId: 'load-packaging' });
    expect(result.selected?.loadIds).not.toContain('load-packaging');
    expect(result.selected?.loadIds).toContain('load-pipes');
  });

  it('recomputes pickup-delay feasibility and releases all loads when the vehicle is unavailable', () => {
    const delayed = reoptimize(demoLoads, plannedReturnTruck, { kind: 'pickup_delay', loadId: 'load-packaging', delayMinutes: 90 });
    const unavailable = reoptimize(demoLoads, plannedReturnTruck, { kind: 'vehicle_unavailable' });
    expect(delayed.change).toContain('Pickup availability shifted');
    expect(unavailable.result.selected).toBeUndefined();
    expect(unavailable.result.rejected.every((item) => item.reasons.includes('VEHICLE_UNAVAILABLE'))).toBe(true);
  });

  it('produces a reproducible benchmark summary', () => {
    const first = runDeterministicBenchmark();
    const second = runDeterministicBenchmark();
    expect(first.seed).toBe(second.seed);
    expect(first.selectedLoads).toBe(second.selectedLoads);
    expect(first.emptyRunningPct).toBe(second.emptyRunningPct);
    expect(first.valid).toBe(true);
  });
});
