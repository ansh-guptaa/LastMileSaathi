import type { Bundle, LoadRequest } from '../../../domain/types';
import { pricingAssumptions } from '../../../domain/pricing';
import { labelFor, money } from '../../../shared/formatting';
import { Pill } from '../../../shared/components/Pill';

export function Economics({ bundle, loads }: { readonly bundle: Bundle; readonly loads: readonly LoadRequest[] }) {
  return <section className="economics"><div className="section-heading"><div><span className="eyebrow">Price breakdown</span><h2>Modeled pricing</h2></div><Pill tone="warning">Modeled</Pill></div>
    {bundle.explanations.map((item) => item.quote && <div className="quote-row" key={item.loadId}><div><strong>{labelFor(item.loadId.replace('load-', ''))}</strong><span>Dedicated reference: {money.format(loads.find((load) => load.id === item.loadId)?.referenceDedicatedPrice ?? 0)}</span></div><div><span>Road / handling / urgency</span><b>{money.format(item.quote.marginalRoadCost)} / {money.format(item.quote.handlingCost)} / {money.format(item.quote.urgencyCost)}</b></div><div><span>Shared saving</span><b className="saving">−{money.format(item.quote.sharedSavings)}</b></div><div><span>Recommended freight</span><b>{money.format(item.quote.shipperQuote)}</b></div></div>)}
    <div className="assumptions">Synthetic local model only: distance and detour feed road cost; service minutes feed handling; priority feeds urgency. No live fuel, toll, market, or payment data is used. {money.format(pricingAssumptions.operatingCostPerKm)}/km · {money.format(pricingAssumptions.handlingPerStop)}/stop · {money.format(pricingAssumptions.minimumCarrierContribution)} contribution pool.</div></section>;
}
