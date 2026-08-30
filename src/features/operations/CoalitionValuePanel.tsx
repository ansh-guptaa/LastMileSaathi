import { exactShapley } from "../../domain/coalitionValue";
import { optimizeBackhaul } from "../../domain/optimizer";
import type { ScenarioViewModel } from "../../app/scenario";
import { money } from "../../shared/formatting";

/**
 * The scalar v(S) is the modelled contribution from optimising only members
 * of S on the current vehicle. This is explainability, never a payment order.
 */
export function CoalitionValuePanel({ scenario }: { readonly scenario: ScenarioViewModel }) {
  const selected = scenario.result?.selected;
  if (!selected) return null;
  const loads = scenario.loads.filter((load) => selected.loadIds.includes(load.id));
  const byId = new Map(loads.map((load) => [load.id, load]));
  const value = (members: readonly string[]) => optimizeBackhaul(loads.filter((load) => members.includes(load.id)), scenario.selectedVehicle).selected?.contribution ?? 0;
  const allocation = exactShapley(loads.map((load) => load.id), value);
  return <section className="panel coalition-panel"><div className="section-heading"><div><span className="eyebrow">Coalition Value</span><h2>Explainable shared-value view</h2></div><b>{money.format(allocation.total)}</b></div><p>Each contribution is the exact marginal value across every ordering of this small selected coalition. It is decision support only; commercial settlement still requires agreement.</p>{allocation.status === "READY" ? <div className="coalition-allocations">{allocation.allocations.map((item) => <div key={item.participantId}><span>{byId.get(item.participantId)?.shipper ?? item.participantId}</span><b>{money.format(item.value)}</b></div>)}</div> : <p>Fair-share calculation is unavailable for large coalitions; the bundle remains optimizable.</p>}<small>v(S): current route-model contribution for coalition S. Exact enumeration is capped at six participants.</small></section>;
}
