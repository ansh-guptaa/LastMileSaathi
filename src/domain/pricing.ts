import type { Bundle, LoadRequest, Quote } from './types';

export const pricingAssumptions = {
  operatingCostPerKm: 34,
  handlingPerStop: 280,
  urgencyMultiplier: 0.04,
  minimumCarrierContribution: 900,
  sharedSavingsRate: 0.28
} as const;

export function quoteLoad(load: LoadRequest, bundleDetourKm: number, bundleWeightT: number): Quote {
  const weightShare = load.weightT / bundleWeightT;
  const marginalRoadCost = Math.round(bundleDetourKm * pricingAssumptions.operatingCostPerKm * weightShare + 950 + load.weightT * 180);
  const handlingCost = Math.round((load.pickupServiceMin + load.deliveryServiceMin) * 9 + pricingAssumptions.handlingPerStop);
  const urgencyCost = Math.round(load.priority * 75 * pricingAssumptions.urgencyMultiplier * 10);
  const floor = Math.round(marginalRoadCost + handlingCost + urgencyCost + pricingAssumptions.minimumCarrierContribution * weightShare);
  const sharedSavings = Math.round(load.referenceDedicatedPrice * pricingAssumptions.sharedSavingsRate);
  const shipperQuote = Math.max(floor, load.referenceDedicatedPrice - sharedSavings);
  return { loadId: load.id, marginalRoadCost, handlingCost, urgencyCost, carrierContribution: shipperQuote - marginalRoadCost - handlingCost - urgencyCost, sharedSavings: load.referenceDedicatedPrice - shipperQuote, shipperQuote };
}

export function bundleEconomics(loads: readonly LoadRequest[], detourKm: number): Pick<Bundle, 'revenue' | 'carrierCost' | 'contribution'> & { readonly quotes: readonly Quote[] } {
  const totalWeight = loads.reduce((sum, load) => sum + load.weightT, 0);
  const quotes = loads.map((load) => quoteLoad(load, detourKm, totalWeight));
  const revenue = quotes.reduce((sum, quote) => sum + quote.shipperQuote, 0);
  const carrierCost = Math.round(detourKm * pricingAssumptions.operatingCostPerKm + loads.reduce((sum, load) => sum + (load.pickupServiceMin + load.deliveryServiceMin) * 9 + pricingAssumptions.handlingPerStop, 0));
  return { quotes, revenue, carrierCost, contribution: revenue - carrierCost };
}
