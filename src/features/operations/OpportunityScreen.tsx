import { ArrowRight, RefreshCw, Route, TrendingDown, TrendingUp } from "lucide-react";
import { useEffect, useState } from "react";
import type { ScenarioViewModel } from "../../app/scenario";
import { prepareLiveRouteIntent, subscribeToLiveOpportunities, subscribeToLiveRouteIntents } from "../../adapters/firebase/opportunities";
import type { VehicleRecord } from "../../adapters/firebase/logisticsTypes";
import type { LiveOpportunityCorridor, LiveRouteIntent } from "../../adapters/firebase/realtimeLogisticsTypes";
import { subscribeToLiveVehicles } from "../../adapters/firebase/vehicles";
import { Pill } from "../../shared/components/Pill";
import { money } from "../../shared/formatting";

const tone = (confidence: LiveOpportunityCorridor["confidence"]) =>
  confidence === "HIGH" ? "positive" : confidence === "MODERATE" ? "warning" : "info";

export function OpportunityScreen({ scenario: _scenario }: { readonly scenario: ScenarioViewModel }) {
  void _scenario;
  const [opportunities, setOpportunities] = useState<readonly LiveOpportunityCorridor[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [vehicles, setVehicles] = useState<readonly VehicleRecord[]>([]);
  const [vehicleId, setVehicleId] = useState("");
  const [intents, setIntents] = useState<readonly LiveRouteIntent[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [actionNotice, setActionNotice] = useState<string>();

  useEffect(
    () =>
      subscribeToLiveOpportunities(
        (items) => {
          setOpportunities(items);
          setSelectedId((current) => current || items[0]?.id || "");
          setLoading(false);
          setError(undefined);
        },
        (reason) => {
          setError(reason.message);
          setLoading(false);
        },
      ),
    [],
  );
  useEffect(() => subscribeToLiveVehicles((items) => { const available = items.filter((item) => item.status === "available"); setVehicles(available); setVehicleId((current) => available.some((item) => item.id === current) ? current : available[0]?.id ?? ""); }, (reason) => setError(reason.message)), []);
  useEffect(() => subscribeToLiveRouteIntents(setIntents, (reason) => setError(reason.message)), []);

  const active = opportunities.find((item) => item.id === selectedId) ?? opportunities[0];
  if (loading) {
    return <section className="panel empty-state large"><RefreshCw className="auth-spinner" /><b>Calculating live corridor demand</b><span>Reading current shipments and available trucks from PostgreSQL.</span></section>;
  }
  if (error && !active) {
    return <section className="panel empty-state large"><b>Opportunity intelligence is unavailable</b><span>{error}</span><span>No synthetic forecast has been substituted.</span></section>;
  }
  if (!active) {
    return <section className="panel empty-state large"><b>No live corridors yet</b><span>Create shipment demand to generate corridor intelligence.</span></section>;
  }

  const demandSupply = active.activeDemandLoads / Math.max(1, active.availableTruckSupply);
  const estimatedLinehaul = active.recommendedRatePerKm * 500;
  const activeIntent = intents.find((item) => item.corridorId === active.id && ["ACTIVE", "MATCHED"].includes(item.status));
  const prepare = async () => {
    if (!vehicleId) { setActionNotice("Choose an available vehicle first."); return; }
    setPreparing(true); setActionNotice(undefined);
    try { const intent = await prepareLiveRouteIntent(active.id, vehicleId); setIntents((items) => [intent, ...items.filter((item) => item.id !== intent.id)]); setActionNotice("Return corridor prepared. New matching shipper loads will trigger an alert."); }
    catch (reason) { setActionNotice(reason instanceof Error ? reason.message : "The return corridor could not be prepared."); }
    finally { setPreparing(false); }
  };
  return <>
    <div className="page-heading"><div><span className="eyebrow">PostgreSQL market signal</span><h1>Opportunity intelligence</h1><p>Corridor demand is recalculated from current shipments and vehicle availability whenever operational data changes.</p></div><Pill tone="positive">Live</Pill></div>
    {error && <div className="notice"><span>{error}</span><b>Last live snapshot shown</b></div>}
    <section className="panel opportunity-controls"><span>{opportunities.length} active corridors</span><span>{active.availableTruckSupply} currently available trucks</span><span>Updated {active.updatedAt.toDate().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span></section>
    <div className="opportunity-layout">
      <section className="panel opportunity-list"><div className="section-heading"><div><span className="eyebrow">Live corridors</span><h2>Demand and capacity</h2></div><TrendingUp size={18} /></div>{opportunities.map((item) => <button key={item.id} className={`opportunity-row ${active.id === item.id ? "active" : ""}`} onClick={() => setSelectedId(item.id)}><div><b>{item.originCity} <ArrowRight size={13} /> {item.destinationCity}</b><span>{item.activeDemandLoads} open loads · {item.availableTruckSupply} available trucks</span></div><strong>{Math.round(item.fillProbability * 100)}%</strong></button>)}</section>
      <section className="panel opportunity-detail"><div className="section-heading"><div><span className="eyebrow">Corridor health</span><h2>{active.originCity} <ArrowRight size={16} /> {active.destinationCity}</h2></div><Pill tone={tone(active.confidence)}>{active.confidence}</Pill></div><div className="opportunity-metrics"><div><span>Open demand</span><b>{active.activeDemandLoads} loads</b></div><div><span>Available supply</span><b>{active.availableTruckSupply} trucks</b></div><div><span>Demand / supply</span><b>{demandSupply.toFixed(2)}×</b></div><div><span>Fill probability</span><b>{Math.round(active.fillProbability * 100)}%</b></div><div><span>Recommended rate</span><b>{money.format(active.recommendedRatePerKm)} / km</b></div><div><span>Illustrative 500 km linehaul</span><b>{money.format(estimatedLinehaul)}</b></div></div><div className="departure-option">{active.trend === "DECLINING" ? <TrendingDown size={16} /> : <TrendingUp size={16} />}<span>{active.trend.toLowerCase()} demand · {active.sevenDayVolumeChangePct >= 0 ? "+" : ""}{active.sevenDayVolumeChangePct}% seven-day volume</span><strong>{Math.round(active.historicalCompletionRate * 100)}% completed historically</strong></div><div className="opportunity-controls"><label>Available truck<select value={vehicleId} onChange={(event) => setVehicleId(event.target.value)} disabled={!vehicles.length}>{vehicles.length ? vehicles.map((item) => <option key={item.id} value={item.id}>{item.registration} · {item.capacity.weightKg.toLocaleString("en-IN")} kg</option>) : <option value="">No available vehicle</option>}</select></label><button className="primary-button" disabled={!vehicleId || preparing || activeIntent?.status === "ACTIVE"} onClick={() => void prepare()}><Route size={16} />{activeIntent?.status === "ACTIVE" ? "Corridor prepared" : activeIntent?.status === "MATCHED" ? "Prepare again" : preparing ? "Preparing…" : "Prepare return corridor"}</button></div>{activeIntent && <p className="inline-note">{activeIntent.matchedShipmentIds.length ? `${activeIntent.matchedShipmentIds.length} incoming load${activeIntent.matchedShipmentIds.length === 1 ? "" : "s"} matched; monitoring continues until ${activeIntent.validUntil.toDate().toLocaleString()}.` : `Watching for matching shipper loads until ${activeIntent.validUntil.toDate().toLocaleString()}.`}</p>}{actionNotice && <p className="inline-note">{actionNotice}</p>}<p className="inline-note">Preparing saves a backend route intent and alerts your fleet when a matching shipper load is posted. Dispatch still requires human confirmation.</p></section>
    </div>
  </>;
}
