import type { Bundle, ImpactLedger, LoadRequest, Vehicle } from './types';

const round = (value: number) => Math.round(value * 10) / 10;

export function calculateImpact(bundle: Bundle, loads: readonly LoadRequest[], vehicle: Vehicle): ImpactLedger {
  const selected = loads.filter((load) => bundle.loadIds.includes(load.id));
  let previousWeight = 0;
  let previousVolume = 0;
  let emptyKm = 0;
  let weightedCapacityKm = 0;
  let volumeCapacityKm = 0;
  for (const stop of bundle.stops.slice(1)) {
    if (previousWeight === 0) emptyKm += stop.legKm;
    weightedCapacityKm += stop.legKm * (previousWeight / vehicle.weightCapacityT);
    volumeCapacityKm += stop.legKm * (previousVolume / vehicle.volumeCapacityM3);
    previousWeight = stop.weightAfterT;
    previousVolume = stop.volumeAfterM3;
  }
  const onTime = bundle.stops.filter((stop) => stop.kind === 'delivery').length;
  return {
    baselineTotalKm: vehicle.baseRouteKm,
    optimizedTotalKm: round(bundle.totalKm),
    baselineEmptyKm: vehicle.baseRouteKm,
    optimizedEmptyKm: round(emptyKm),
    emptyKmConverted: round(vehicle.baseRouteKm - emptyKm),
    incrementalDetourKm: round(bundle.detourKm),
    totalVehicleKmChange: round(bundle.totalKm - vehicle.baseRouteKm),
    dedicatedTripsAvoided: 0,
    baselineEmptyRunningPct: 100,
    optimizedEmptyRunningPct: round((emptyKm / bundle.totalKm) * 100),
    weightCapacityKmUtilizationPct: round((weightedCapacityKm / bundle.totalKm) * 100),
    volumeCapacityKmUtilizationPct: round((volumeCapacityKm / bundle.totalKm) * 100),
    loadsFulfilled: selected.length,
    deliveryWindowCompliancePct: selected.length === 0 ? 0 : round((onTime / selected.length) * 100),
    carrierContribution: bundle.contribution,
    modeledShipperCost: bundle.revenue
  };
}
