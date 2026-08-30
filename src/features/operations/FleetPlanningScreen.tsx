import { CheckCircle2, MapPinned, Play, Route, Truck } from "lucide-react";
import { useEffect, useState } from "react";
import { CircleMarker, MapContainer, Polyline, Popup, TileLayer } from "react-leaflet";
import type { ScenarioViewModel } from "../../app/scenario";
import {
  confirmLiveDispatchPlan,
  suggestLiveDispatchPlan,
  subscribeToLiveDispatchPlans,
  type DispatchVehiclePlan,
  type LiveDispatchPlan,
} from "../../adapters/firebase/dispatchPlans";
import { Pill } from "../../shared/components/Pill";
import { BaseMap } from "../../shared/components/BaseMap";
import { generateLiveRunPlan, subscribeToLiveTruckRuns } from "../../adapters/firebase/truckRuns";
import type { LiveTruckRun } from "../../adapters/firebase/realtimeLogisticsTypes";

function Donut({ label, value }: { readonly label: string; readonly value: number }) {
  const safe = Math.max(0, Math.min(100, value));
  return <div className="capacity-donut-wrap"><div className="capacity-donut" style={{ background: `conic-gradient(var(--accent) ${safe}%, var(--border-subtle) 0)` }}><div><b>{safe}%</b><span>used</span></div></div><span>{label}</span></div>;
}

function DispatchMap({ plan }: { readonly plan: DispatchVehiclePlan }) {
  const route = plan.stops.map((stop) => [stop.address.lat, stop.address.lng] as [number, number]);
  if (!route.length) return <BaseMap className="fleet-route-map" message="Every shipment on this truck has been delivered. The map is ready for its next plan." />;
  return <div className="fleet-route-map"><MapContainer key={plan.id} center={route[0]} zoom={6} scrollWheelZoom className="leaflet-map"><TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" /><Polyline positions={route} pathOptions={{ color: "#A27B5C", weight: 5 }} />{plan.stops.map((stop, index) => <CircleMarker key={stop.stopId} center={[stop.address.lat, stop.address.lng]} radius={8} pathOptions={{ color: stop.type === "PICKUP" ? "#A27B5C" : "#2C3639", fillColor: stop.type === "PICKUP" ? "#A27B5C" : "#2C3639", fillOpacity: .92 }}><Popup><b>{index + 1}. {stop.type === "PICKUP" ? "Pickup" : "Delivery"}</b><br />{stop.address.formattedAddress}<br /><small>{stop.shipmentId}</small></Popup></CircleMarker>)}</MapContainer></div>;
}

export function FleetPlanningScreen({ scenario }: { readonly scenario: ScenarioViewModel }) {
  const [plans, setPlans] = useState<readonly LiveDispatchPlan[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [vehicleId, setVehicleId] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [activeRuns, setActiveRuns] = useState<readonly LiveTruckRun[]>([]);

  useEffect(
    () => subscribeToLiveDispatchPlans(
      (items) => {
        setPlans(items);
        const viable = items.filter((item) => item.vehiclePlans.length > 0);
        setSelectedPlanId((current) => viable.some((item) => item.id === current) ? current : viable[0]?.id ?? "");
        setLoading(false);
        setError(undefined);
      },
      (reason) => { setError(reason.message); setLoading(false); },
    ),
    [],
  );
  useEffect(() => subscribeToLiveTruckRuns(
    (items) => setActiveRuns(items.filter((item) => item.status === "EN_ROUTE")),
    (reason) => setError(reason.message),
  ), []);

  const viablePlans = plans.filter((item) => item.vehiclePlans.length > 0);
  const plan = viablePlans.find((item) => item.id === selectedPlanId) ?? viablePlans[0];
  const selectedVehicle = plan?.vehiclePlans.find((item) => item.vehicleId === vehicleId) ?? plan?.vehiclePlans[0];
  const suggest = async () => {
    setBusy(true); setError(undefined); setNotice(undefined);
    try {
      const created = await suggestLiveDispatchPlan();
      setPlans((items) => [created, ...items.filter((item) => item.id !== created.id)]);
      if (created.vehiclePlans.length) { setSelectedPlanId(created.id); setVehicleId(created.vehiclePlans[0].vehicleId); }
      setNotice(created.metrics.shipmentsAssigned ? `${created.metrics.shipmentsAssigned} shipments matched across ${created.metrics.vehiclesUsed} trucks. Review the route, then confirm the proposal.` : "No new proposal was created: awarded shipments need an available truck. Active trips remain unchanged and appear above.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Dispatch planning failed."); }
    finally { setBusy(false); }
  };
  const confirm = async () => {
    if (!plan) return;
    setBusy(true); setError(undefined); setNotice(undefined);
    try {
      const result = await confirmLiveDispatchPlan(plan.id);
      setNotice(`${result.runs.length} truck run${result.runs.length === 1 ? "" : "s"} created. Drivers can now open their live manifests.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Dispatch confirmation failed."); }
    finally { setBusy(false); }
  };
  const generateActiveRunPlan = async (run: LiveTruckRun) => {
    setBusy(true); setError(undefined); setNotice(undefined);
    try {
      const result = await generateLiveRunPlan(run.id);
      setNotice(`Route with ${run.shipmentIds.length} shipment${run.shipmentIds.length === 1 ? "" : "s"} and physical load-plan version created (${result.route.totalDistanceKm} km).`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to generate the active trip plan."); }
    finally { setBusy(false); }
  };

  return <>
    <div className="page-heading"><div><span className="eyebrow">PostgreSQL smart dispatch</span><h1>Plan awarded shipments across available trucks</h1><p>Generate live plan evaluates price-awarded, pickup-scheduled shipments against currently available trucks. It creates a reviewable proposal only; active trips are never changed until you explicitly confirm a new proposal.</p></div><div className="heading-actions"><button className="action-button action-button--primary" title="Create a new, unconfirmed proposal for eligible shipments and available trucks" disabled={busy} onClick={() => void suggest()}><Play size={16} />{busy ? "Planning…" : "Generate live plan"}</button>{plan?.status === "PLANNED" && plan.vehiclePlans.length > 0 && <button className="action-button" disabled={busy} onClick={() => void confirm()}><CheckCircle2 size={16} />Confirm runs</button>}</div></div>
    {error && <div className="notice"><span>{error}</span><b>No local fallback used</b></div>}
    {notice && <div className="notice"><span>{notice}</span><b>Live backend</b></div>}
    {activeRuns.length > 0 && <section className="panel simple-list-panel"><div className="section-heading"><div><span className="eyebrow">Active truck trips</span><h2>{activeRuns.length} trip{activeRuns.length === 1 ? "" : "s"} already dispatched</h2></div><Truck size={18} /></div><p className="inline-note">Active trucks are intentionally excluded from a new optimization. Generate or refresh their route and 3D loading plan here instead.</p>{activeRuns.map((run) => <div key={run.id}><div><b>{run.shipmentIds.length} shipment{run.shipmentIds.length === 1 ? "" : "s"} on active run</b><span>{run.stops.length ? `${run.stops.length} routed stops · ${run.totalDistanceKm} km` : "Route has not been generated yet."}</span></div><div className="heading-actions"><button className="action-button action-button--primary" disabled={busy} onClick={() => void generateActiveRunPlan(run)}>{busy ? "Generating…" : run.stops.length ? "Refresh route & 3D load plan" : "Generate route & 3D load plan"}</button><button className="action-button" onClick={() => scenario.setSurface("load-plan")}>Open load plan</button></div></div>)}</section>}
    {loading ? <section className="panel empty-state large"><b>Loading dispatch history</b><span>Reading retained plans from PostgreSQL.</span></section> : plan ? <>
      <section className="planning-summary smart-dispatch-summary"><div><span>Shipments considered</span><b>{plan.metrics.shipmentsConsidered}</b></div><div><span>Trucks considered</span><b>{plan.metrics.vehiclesConsidered}</b></div><div><span>Shipments assigned</span><b>{plan.metrics.shipmentsAssigned}</b></div><div><span>Status</span><b>{plan.status.replaceAll("_", " ")}</b></div></section>
      <div className="smart-dispatch-layout"><section className="panel smart-truck-list"><div className="section-heading"><div><span className="eyebrow">Saved proposals</span><h2>Select a route proposal</h2></div><Truck size={18} /></div><label>Proposal history<select value={plan.id} onChange={(event) => { setSelectedPlanId(event.target.value); setVehicleId(""); }}>{viablePlans.map((item) => <option key={item.id} value={item.id}>{new Date(item.createdAt).toLocaleString()} · {item.status} · {item.metrics.shipmentsAssigned} shipments</option>)}</select></label><p className="inline-note">This field only lets you inspect saved, feasible proposals. It does not change a truck or start a trip.</p>{plan.vehiclePlans.map((item) => <button key={item.vehicleId} className={`smart-truck-card ${selectedVehicle?.vehicleId === item.vehicleId ? "active" : ""}`} onClick={() => setVehicleId(item.vehicleId)}><Truck size={18} /><div><b>{item.registration}</b><span>{item.shipmentIds.length} shipments · {item.totalDistanceKm} km</span></div><span className="smart-truck-card__status">View route</span></button>)}</section>
      <section className="panel smart-dispatch-detail">{selectedVehicle ? <><div className="section-heading"><div><span className="eyebrow">{selectedVehicle.registration}</span><h2>Live multi-shipment route</h2></div><Pill tone={plan.status === "CONFIRMED" ? "positive" : "warning"}>{plan.status}</Pill></div><DispatchMap plan={selectedVehicle} /><div className="capacity-donuts"><Donut label="Weight" value={selectedVehicle.weightUtilizationPct} /><Donut label="Space" value={selectedVehicle.volumeUtilizationPct} /></div><div className="suggested-loads"><b>Stop sequence</b>{selectedVehicle.stops.map((stop, index) => <div key={stop.stopId}><span>{index + 1}. {stop.type === "PICKUP" ? "Pickup" : "Deliver"} · {stop.address.formattedAddress}</span><small>{stop.shipmentId} · {stop.legDistanceKm} km leg</small></div>)}</div></> : <><div className="section-heading"><div><span className="eyebrow">Route map</span><h2>No route to display</h2></div><Route size={22} /></div><BaseMap message="Generate a plan after shipments are awarded and trucks are available." /></>}</section></div>
      {plan.unassignedShipmentIds.length > 0 && <section className="panel simple-list-panel"><div className="section-heading"><div><span className="eyebrow">Needs another option</span><h2>{plan.unassignedShipmentIds.length} shipments stayed unassigned</h2></div><MapPinned size={18} /></div><p className="inline-note">At the time this proposal was created, no eligible available truck had enough capacity for these shipments. They remain unassigned; no shipment was changed.</p></section>}
    </> : <><section className="panel empty-state"><b>No feasible saved proposal</b><span>{plans.length ? "Earlier empty planning attempts are hidden because they did not assign a truck. Generate live plan after an awarded shipment and an available truck exist." : "Generate live plan to create an unconfirmed route proposal for awarded shipments and available trucks."}</span></section><section className="panel"><BaseMap message="A feasible proposal will show its route here. Active trips are listed above." /></section></>}
  </>;
}
