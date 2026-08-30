import { describe, expect, it } from 'vitest';
import { demoLoads, plannedReturnTruck } from './fixtures';
import { calculateImpact } from './impact';
import { optimizeBackhaul } from './optimizer';
import { bundleEconomics, quoteLoad } from './pricing';

describe('pricing and counterfactual integrity', () => {
  const result = optimizeBackhaul(demoLoads, plannedReturnTruck); const bundle = result.selected!;
  it('reports same-horizon baseline and separate vehicle-km change', () => {
    const impact = calculateImpact(bundle, demoLoads, plannedReturnTruck);
    expect(impact.baselineTotalKm).toBe(plannedReturnTruck.baseRouteKm);
    expect(impact.optimizedTotalKm).toBe(bundle.totalKm);
    expect(impact.totalVehicleKmChange).toBe(impact.incrementalDetourKm);
    expect(impact.dedicatedTripsAvoided).toBe(0);
    expect(impact.emptyKmConverted).not.toBe(impact.dedicatedTripsAvoided);
  });
  it('calculates empty, utilization, SLA and carrier impact from route legs', () => {
    const impact = calculateImpact(bundle, demoLoads, plannedReturnTruck);
    expect(impact.baselineEmptyKm).toBe(plannedReturnTruck.baseRouteKm);
    expect(impact.optimizedEmptyKm).toBeGreaterThan(0);
    expect(impact.optimizedEmptyRunningPct).toBeLessThan(100);
    expect(impact.weightCapacityKmUtilizationPct).toBeGreaterThan(0);
    expect(impact.volumeCapacityKmUtilizationPct).toBeGreaterThan(0);
    expect(impact.deliveryWindowCompliancePct).toBe(100);
    expect(impact.carrierContribution).toBe(bundle.contribution);
  });
  it('protects a non-negative carrier contribution and deterministic allocation', () => {
    const loads = demoLoads.filter((item) => bundle.loadIds.includes(item.id));
    const economics = bundleEconomics(loads, bundle.detourKm);
    expect(economics.contribution).toBeGreaterThan(0);
    expect(economics.quotes.reduce((sum, quote) => sum + quote.shipperQuote, 0)).toBe(economics.revenue);
    expect(quoteLoad(loads[0], bundle.detourKm, loads.reduce((sum, item) => sum + item.weightT, 0))).toEqual(quoteLoad(loads[0], bundle.detourKm, loads.reduce((sum, item) => sum + item.weightT, 0)));
  });
});
