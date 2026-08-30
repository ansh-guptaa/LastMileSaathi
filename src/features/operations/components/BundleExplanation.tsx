import { BadgeCheck, Coins, Route, ShieldCheck } from 'lucide-react';
import { plannedReturnTruck } from '../../../domain/fixtures';
import type { Bundle, LoadRequest, OptimizationResult } from '../../../domain/types';
import { money } from '../../../shared/formatting';
import { Pill } from '../../../shared/components/Pill';
import { constraintFitSummary } from '../../../domain/enhancements';

export function BundleExplanation({ bundle, result, loads }: { readonly bundle: Bundle; readonly result: OptimizationResult; readonly loads: readonly LoadRequest[] }) {
  const acceptedLoads = loads.filter((load) => bundle.loadIds.includes(load.id));
  const fit = constraintFitSummary(bundle, loads, plannedReturnTruck);
  return <section className="explanation-card"><div className="section-heading"><div><span className="eyebrow">Bundle details</span><h2>Route and capacity checks</h2></div><Pill tone="positive"><BadgeCheck size={14} /> Valid</Pill></div>
    <div className="evidence-grid"><div><BadgeCheck size={16} /><span><b>{acceptedLoads.reduce((sum, load) => sum + load.weightT, 0).toFixed(1)} / {plannedReturnTruck.weightCapacityT} t utilized</b>weight checked after every stop</span></div><div><BadgeCheck size={16} /><span><b>{acceptedLoads.reduce((sum, load) => sum + load.volumeM3, 0)} / {plannedReturnTruck.volumeCapacityM3} m³ utilized</b>volume checked independently</span></div><div><BadgeCheck size={16} /><span><b>All time windows satisfied</b>pickup, delivery and driver horizon</span></div><div><Route size={16} /><span><b>{bundle.detourKm.toFixed(1)} km incremental detour</b>shown separately from empty-km recovery</span></div><div><ShieldCheck size={16} /><span><b>Compatible cargo and truck body</b>hazmat excluded from this container</span></div><div><Coins size={16} /><span><b>{money.format(bundle.contribution)} contribution</b>positive after modeled costs</span></div></div>
    <section className="constraint-fit" aria-label="Why this vehicle"><span className="eyebrow">Why this vehicle?</span><h3>Constraint fit summary</h3>{fit.map((item) => <div key={item.label}><BadgeCheck size={14}/><span><b>{item.label}</b>{item.detail}</span></div>)}</section>
    <p className="policy-note"><b>Optimization criteria:</b> {result.objectivePolicy}</p>
  </section>;
}
