import { Metric } from "@hackathon-os/product-ui";
import { Leaf, RefreshCw, Route, WalletCards } from "lucide-react";
import { useEffect, useState } from "react";
import { useAuth } from "../../adapters/firebase/AuthProvider";
import { subscribeToLiveImpact, type LiveImpactResponse } from "../../adapters/firebase/impactLedgers";
import type { ScenarioViewModel } from "../../app/scenario";
import { Pill } from "../../shared/components/Pill";
import { money, pct } from "../../shared/formatting";

export function ImpactScreen({ scenario }: { readonly scenario: ScenarioViewModel }) {
  const auth = useAuth(); const [impact, setImpact] = useState<LiveImpactResponse>(); const [error, setError] = useState<string>();
  const userId = scenario.role === "operations" ? "all" : auth.user?.uid;
  useEffect(() => { if (!userId) return; return subscribeToLiveImpact(userId, (value) => { setImpact(value); setError(undefined); }, (reason) => setError(reason.message)); }, [userId]);
  return <>
    <div className="page-heading"><div><span className="eyebrow">Live impact ledger</span><h1>Financial and environmental performance</h1><p>Metrics are aggregated from completed PostgreSQL truck runs, reconciled commercial records, and actual delivery outcomes.</p></div><Pill tone="positive">Backend live</Pill></div>
    {error && !impact ? <section className="panel empty-state large"><b>Impact ledger unavailable</b><span>{error}</span><span>No modeled fixture result has been substituted.</span></section> : !impact ? <section className="panel empty-state large"><RefreshCw className="auth-spinner"/><b>Calculating live impact</b><span>Reading completed runs and settlements.</span></section> : impact.summary.completedRuns === 0 ? <section className="panel empty-state large"><b>No completed runs yet</b><span>Impact appears after real shipments are delivered and their truck run is closed.</span></section> : <>
      <section className="impact-panel"><div className="section-heading"><div><span className="eyebrow">Empty-running performance</span><h2>Dedicated baseline vs completed consolidated runs</h2></div><Route size={20}/></div><div className="impact-compare"><div className="baseline"><span>BASELINE</span><strong>{impact.summary.baselineDistanceKm.toFixed(0)} km</strong><small>modeled dedicated distance for completed freight</small><div className="bar"><i style={{ width:"100%" }}/></div></div><div className="optimized"><span>ACTUAL</span><strong>{impact.summary.actualDistanceKm.toFixed(0)} km</strong><small>{impact.summary.emptyKmReduced.toFixed(0)} empty kilometres converted</small><div className="bar"><i style={{ width:`${Math.max(0,100-impact.summary.emptyKmReductionPct)}%` }}/></div></div></div></section>
      <section className="metric-grid"><Metric label="Empty-km reduction" value={pct(impact.summary.emptyKmReductionPct)} detail={`${impact.summary.emptyKmReduced.toFixed(0)} km across ${impact.summary.completedRuns} completed runs`}/><Metric label="Carbon avoided" value={`${impact.summary.carbonKgAvoided.toFixed(0)} kg CO₂e`} detail="road-freight emissions factor applied to avoided empty km"/><Metric label="Total reconciled spend" value={money.format(impact.summary.totalSpend)} detail="invoices, payments, and rate confirmations"/><Metric label="Carrier contribution" value={money.format(impact.summary.carrierContribution)} detail="completed-run revenue less carrier cost"/><Metric label="On-time delivery" value={pct(impact.summary.onTimeDeliveryPct)} detail="actual delivery outcome against promised SLA"/></section>
      <section className="panel"><div className="section-heading"><div><span className="eyebrow">Latest completed runs</span><h2>Ledger evidence</h2></div><span className="heading-actions"><Leaf size={17}/><WalletCards size={17}/></span></div><div className="load-list">{impact.entries.slice(0,20).map((entry) => <article className="document-row" key={entry.id}><div><b>{entry.runId ?? "Completed run"}</b><span>{entry.emptyKmReduced.toFixed(0)} empty km reduced · {entry.carbonKgAvoided.toFixed(1)} kg CO₂e</span></div><strong>{money.format(entry.carrierContribution)}</strong></article>)}</div></section>
    </>}
  </>;
}
