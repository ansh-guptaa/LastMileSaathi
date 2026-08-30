import { Box, RefreshCw, Scale, Truck } from "lucide-react";
import { useEffect, useState } from "react";
import type { ScenarioViewModel } from "../../app/scenario";
import { subscribeToLiveLoadPlans } from "../../adapters/firebase/loadPlans";
import type { VehicleRecord } from "../../adapters/firebase/logisticsTypes";
import type { LiveLoadPlan } from "../../adapters/firebase/realtimeLogisticsTypes";
import { generateLiveRunPlan, subscribeToLiveTruckRuns } from "../../adapters/firebase/truckRuns";
import { subscribeToLiveVehicles } from "../../adapters/firebase/vehicles";
import { Pill } from "../../shared/components/Pill";

const colors = ["#2f7d73", "#4567b7", "#bc7b2a", "#914f85", "#62722d"];

function LoadPlan3D({ plan, bayLength, bayWidth, bayHeight }: { readonly plan: LiveLoadPlan; readonly bayLength: number; readonly bayWidth: number; readonly bayHeight: number }) {
  const project = (xCm: number, yCm: number, zCm: number) => ({ x: 220 + xCm / bayLength * 420 - yCm / bayWidth * 170, y: 365 - xCm / bayLength * 120 - yCm / bayWidth * 80 - zCm / Math.max(1, bayHeight) * 170 });
  const points = (...items: readonly { readonly x: number; readonly y: number }[]) => items.map((item) => `${item.x},${item.y}`).join(" ");
  const floor = [project(0, 0, 0), project(bayLength, 0, 0), project(bayLength, bayWidth, 0), project(0, bayWidth, 0)];
  return <svg className="load-plan-3d" viewBox="0 0 760 430" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Three-dimensional cargo placement in the truck bay">
    <polygon className="load-plan-3d__floor" points={points(...floor)} />
    <text x={floor[0].x - 20} y={floor[0].y + 28}>Cab / front axle</text><text x={floor[2].x - 20} y={floor[2].y - 18}>Rear door</text>
    {plan.placements.map((item, index) => {
      const bottom = [project(item.xCm, item.yCm, item.zCm), project(item.xCm + item.lengthCm, item.yCm, item.zCm), project(item.xCm + item.lengthCm, item.yCm + item.widthCm, item.zCm), project(item.xCm, item.yCm + item.widthCm, item.zCm)];
      const top = bottom.map((point) => project(0, 0, item.heightCm + item.zCm).y - project(0, 0, item.zCm).y + point.y).map((y, pointIndex) => ({ x: bottom[pointIndex].x, y }));
      const fill = colors[index % colors.length]; const label = top.reduce((sum, point) => ({ x: sum.x + point.x / 4, y: sum.y + point.y / 4 }), { x: 0, y: 0 });
      return <g key={item.unitId}><polygon points={points(top[0], top[1], top[2], top[3])} fill={fill} /><polygon points={points(bottom[0], bottom[1], top[1], top[0])} fill={fill} opacity=".78" /><polygon points={points(bottom[1], bottom[2], top[2], top[1])} fill={fill} opacity=".55" /><text x={label.x} y={label.y} textAnchor="middle">{item.sequenceOrder}</text></g>;
    })}
  </svg>;
}

export function LoadPlanScreen({ scenario: _scenario }: { readonly scenario: ScenarioViewModel }) {
  void _scenario;
  const [vehicles, setVehicles] = useState<readonly VehicleRecord[]>([]);
  const [vehicleId, setVehicleId] = useState("");
  const [plans, setPlans] = useState<readonly LiveLoadPlan[]>([]);
  const [versionId, setVersionId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [activeRunId, setActiveRunId] = useState<string>();
  const [generating, setGenerating] = useState(false);

  useEffect(
    () => subscribeToLiveVehicles(
      (items) => {
        setVehicles(items);
        setVehicleId((current) => current || items[0]?.id || "");
        setLoading(false);
      },
      (reason) => { setError(reason.message); setLoading(false); },
    ),
    [],
  );
  useEffect(() => {
    if (!vehicleId) return;
    return subscribeToLiveLoadPlans(
      vehicleId,
      (items) => {
        setPlans(items);
        setVersionId((current) => items.some((item) => item.id === current) ? current : items[0]?.id ?? "");
        setError(undefined);
      },
      (reason) => setError(reason.message),
    );
  }, [vehicleId]);
  useEffect(() => subscribeToLiveTruckRuns(
    (items) => setActiveRunId(items.find((item) => item.vehicleId === vehicleId && item.status === "EN_ROUTE")?.id),
    (reason) => setError(reason.message),
  ), [vehicleId]);

  const vehicle = vehicles.find((item) => item.id === vehicleId);
  const plan = plans.find((item) => item.id === versionId) ?? plans[0];
  const bayLength = vehicle?.capacity.lengthCm || Math.max(400, ...((plan?.placements ?? []).map((item) => item.xCm + item.lengthCm)));
  const bayWidth = vehicle?.capacity.widthCm || Math.max(200, ...((plan?.placements ?? []).map((item) => item.yCm + item.widthCm)));
  const bayHeight = vehicle?.capacity.heightCm || Math.max(200, ...((plan?.placements ?? []).map((item) => item.zCm + item.heightCm)));
  const recordedAxleTotal = (plan?.frontAxleWeightKg ?? 0) + (plan?.rearAxleWeightKg ?? 0);
  const displayedAxleBalance = plan && recordedAxleTotal > 0
    ? (plan.frontAxleWeightKg ?? 0) / recordedAxleTotal > .58 ? "FRONT_HEAVY" : (plan.rearAxleWeightKg ?? 0) / recordedAxleTotal > .58 ? "REAR_HEAVY" : plan.axleBalance
    : plan?.axleBalance;
  const generate = async () => {
    if (!activeRunId) return;
    setGenerating(true); setError(undefined);
    try { await generateLiveRunPlan(activeRunId); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to generate the trip and physical load plan."); }
    finally { setGenerating(false); }
  };

  if (loading) return <section className="panel empty-state large"><RefreshCw className="auth-spinner" /><b>Loading live vehicle plans</b><span>Reading fleet and retained physical-plan versions from PostgreSQL.</span></section>;
  if (error && !vehicle) return <section className="panel empty-state large"><b>Load plans are unavailable</b><span>{error}</span><span>No browser fixture has been substituted.</span></section>;
  if (!vehicle) return <section className="panel empty-state large"><b>No backend vehicle is available</b><span>Add a vehicle or assign one to this driver before generating a physical plan.</span></section>;

  return <>
    <div className="page-heading"><div><span className="eyebrow">Retained physical loading</span><h1>Load plan</h1><p>Every version shown here is linked to a PostgreSQL vehicle and truck run. Dispatch confirmation automatically creates the first version.</p></div><Pill tone="positive">Live</Pill></div>
    {error && <div className="notice"><span>{error}</span><b>Live backend</b></div>}
    <section className="panel opportunity-controls"><label><Truck size={16} />Vehicle<select value={vehicle.id} onChange={(event) => { setVehicleId(event.target.value); setPlans([]); setVersionId(""); }}>{vehicles.map((item) => <option key={item.id} value={item.id}>{item.registration} · {item.status}</option>)}</select></label>{plans.length > 0 && <label>Retained version<select value={plan?.id ?? ""} onChange={(event) => setVersionId(event.target.value)}>{plans.map((item) => <option key={item.id} value={item.id}>Version {item.version} · {item.status} · {item.createdAt.toDate().toLocaleString()}</option>)}</select></label>}{activeRunId && <button type="button" className="action-button action-button--primary" disabled={generating} onClick={() => void generate()}>{generating ? "Generating compliant plan…" : plan ? "Regenerate balanced 3D plan" : "Generate trip & 3D load plan"}</button>}</section>
    {plan ? <>
      <section className="panel opportunity-metrics"><div><span>Status</span><b>{plan.status.replaceAll("_", " ")}</b></div><div><span>Payload use</span><b>{plan.weightUtilizationPct}%</b></div><div><span>Volume use</span><b>{plan.volumeUtilizationPct}%</b></div><div><span>Axle balance</span><b>{displayedAxleBalance?.replaceAll("_", " ")}</b></div><div><span>Rehandling</span><b>{plan.rehandlingCount}</b></div></section>
      <section className="panel"><div className="section-heading"><div><span className="eyebrow">Cargo bay projection</span><h2>{vehicle.registration} · version {plan.version}</h2></div><Box size={18} /></div><p className="inline-note"><b>Cab/front axle is on the left; rear door is on the right.</b> Lower delivery numbers stay nearest the rear door, while later drops go toward the cab—so unloading follows LIFO without rehandling.</p><div className="live-load-bay" style={{ aspectRatio: `${bayLength} / ${bayWidth}` }}>{plan.placements.map((item, index) => <div className="live-load-unit" title={`${item.unitId} · ${item.weightKg} kg`} key={item.unitId} style={{ left: `${item.xCm / bayLength * 100}%`, top: `${item.yCm / bayWidth * 100}%`, width: `${Math.min(100, item.lengthCm / bayLength * 100)}%`, height: `${Math.min(100, item.widthCm / bayWidth * 100)}%`, background: colors[index % colors.length] }}><b>{item.sequenceOrder}</b><span>{item.shipmentId.slice(0, 8)}</span></div>)}</div></section>
      <section className="panel"><div className="section-heading"><div><span className="eyebrow">3D packaging view</span><h2>Stacking and axle distribution</h2></div><Scale size={18} /></div><LoadPlan3D plan={plan} bayLength={bayLength} bayWidth={bayWidth} bayHeight={bayHeight} /><div className="axle-balance-grid"><div><span>Front axle</span><b>{(plan.frontAxleWeightKg ?? 0).toLocaleString("en-IN")} / {(plan.frontAxleLimitKg ?? 0).toLocaleString("en-IN")} kg</b></div><div><span>Rear axle</span><b>{(plan.rearAxleWeightKg ?? 0).toLocaleString("en-IN")} / {(plan.rearAxleLimitKg ?? 0).toLocaleString("en-IN")} kg</b></div><strong className={displayedAxleBalance === "BALANCED" ? "positive" : "warning"}>{displayedAxleBalance?.replaceAll("_", " ")}</strong></div></section>
      <section className="panel"><div className="section-heading"><div><span className="eyebrow">Driver sequence</span><h2>Loading instructions</h2></div><Scale size={18} /></div><ol>{plan.loadingInstructions.map((instruction) => <li key={instruction}>{instruction}</li>)}</ol></section>
      <section className="panel"><div className="section-heading"><div><span className="eyebrow">Audit history</span><h2>{plans.length} retained version{plans.length === 1 ? "" : "s"}</h2></div></div><div className="load-list">{plans.map((item) => <button className={`opportunity-row ${item.id === plan.id ? "active" : ""}`} key={item.id} onClick={() => setVersionId(item.id)}><span><b>Version {item.version}</b><small>{item.createdAt.toDate().toLocaleString()} · {item.generatedBy.replaceAll("_", " ")}</small></span><strong>{item.status.replaceAll("_", " ")}</strong></button>)}</div></section>
    </> : <section className="panel empty-state large"><b>No retained load plan for {vehicle.registration}</b><span>{activeRunId ? "Use Generate trip & 3D load plan above to calculate package placement, loading sequence, and axle balance for this active trip." : "Create a truck trip first; its physical load plan will then be stored here."}</span></section>}
  </>;
}
