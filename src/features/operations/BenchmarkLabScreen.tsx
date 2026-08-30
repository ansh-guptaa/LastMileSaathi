import { ActionButton } from "@hackathon-os/product-ui";
import { BarChart3, DatabaseZap, Play } from "lucide-react";
import { useState } from "react";
import type { ScenarioViewModel } from "../../app/scenario";
import type { FacilityCongestion, Liquidity, OpportunityMetrics, PhysicalBenchmarkScenarioType } from "../../domain/benchmark";
import type { FleetPlan } from "../../domain/fleetPlanning";
import { money } from "../../shared/formatting";
import { complianceCorpus, runComplianceCorpus } from "../../domain/complianceCorpus";
import { ewayComplianceProfile } from "../../domain/eway";
import { noScrollWheel } from "../../shared/noScrollWheel";
import { localApi } from "../../adapters/local/api";


const labels = {
  baseline: "No consolidation",
  greedy: "Greedy / first feasible",
  local: "Independent local",
  fleet: "Fleet optimizer",
} as const;
const rows: readonly [string, (plan: FleetPlan) => string | number][] = [
  ["Loads assigned", (plan) => plan.metrics.loadsAssigned],
  ["Empty running", (plan) => `${plan.metrics.emptyRunningPct.toFixed(1)}%`],
  ["Detour", (plan) => `${plan.metrics.incrementalDetourKm.toFixed(1)} km`],
  ["Contribution", (plan) => money.format(plan.metrics.contribution)],
  ["Runtime", (plan) => `${plan.metrics.runtimeMs} ms`],
  ["Status", (plan) => plan.status],
];
const opportunityRows: readonly [string, keyof OpportunityMetrics][] = [
  ["Total vehicle km", "totalVehicleKm"], ["Empty vehicle km", "emptyVehicleKm"], ["Empty running", "emptyRunningPct"], ["Empty km converted", "emptyKmConverted"], ["Waiting minutes", "waitingMinutes"], ["Waiting cost", "waitingCost"], ["Loads fulfilled", "loadsFulfilled"], ["Weight utilization", "weightUtilization"], ["Volume utilization", "volumeUtilization"], ["Detour", "detourKm"], ["Carrier contribution", "carrierContribution"], ["Modeled shipper cost", "modeledShipperCost"], ["SLA", "sla"], ["Modeled decision benefit", "decisionBenefit"],
];

export function BenchmarkLabScreen({
  scenario,
}: {
  readonly scenario: ScenarioViewModel;
}) {
  const [seed, setSeed] = useState(20260815);
  const [liquidity, setLiquidity] = useState<Liquidity>("medium");
  const [physicalScenario, setPhysicalScenario] = useState<PhysicalBenchmarkScenarioType>("CONSTRAINED");
  const [congestion, setCongestion] = useState<FacilityCongestion>("HIGH_CONGESTION");
  const [appointmentTab, setAppointmentTab] = useState<"overview" | "vehicles" | "shipments" | "timeline" | "tradeoffs">("overview");
  const [complianceOperation, setComplianceOperation] = useState<string>("GENERATE");
  const [complianceCaseId, setComplianceCaseId] = useState<string>();
  const [seeding, setSeeding] = useState(false);
  const [seedFeedback, setSeedFeedback] = useState<string>();
  const complianceResults = runComplianceCorpus();
  const shownCompliance = complianceResults.filter((item) => item.operation === complianceOperation);
  const selectedCompliance = complianceResults.find((item) => item.id === complianceCaseId);
  const result = scenario.benchmark;
  const comparison = scenario.opportunityComparison;
  const batch = scenario.opportunityBatch;

  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">Evaluation</span>
          <h1>Benchmark lab</h1>
          <p>
            Compare strategies on exactly the same deterministic fleet scenario.
          </p>
        </div>
        <div className="heading-actions">
          <ActionButton onPress={() => void scenario.runBenchmark(seed, liquidity)} disabled={scenario.optimizing}><Play size={16} /> Run benchmark</ActionButton>
          <ActionButton tone="quiet" disabled={seeding} onPress={() => { setSeeding(true); setSeedFeedback(undefined); void localApi<{ readonly records: Record<string, string> }>("/admin/seed", { method: "POST", timeoutMs: 120_000 }).then((result) => setSeedFeedback(`Live seed complete: ${Object.values(result.records).reduce((sum, value) => sum + Number(value), 0).toLocaleString("en-IN")} PostgreSQL records verified.`)).catch((reason) => setSeedFeedback(reason instanceof Error ? reason.message : "Seed failed.")).finally(() => setSeeding(false)); }}><DatabaseZap size={16} />{seeding ? "Seeding…" : "Seed 1,000+ live records"}</ActionButton>
        </div>
      </div>
      {seedFeedback && <div className="notice"><span>{seedFeedback}</span><b>Operations seed</b></div>}
      <section className="panel benchmark-controls">
        <label>
          Seed
          <input
            type="number"
            value={seed}
            onChange={(event) => setSeed(Number(event.target.value))}
            {...noScrollWheel}
          />
        </label>
        <label>
          Liquidity
          <select
            value={liquidity}
            onChange={(event) => setLiquidity(event.target.value as Liquidity)}
          >
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
        </label>
        <span>
          Fixture scale: 5 vehicles ·{" "}
          {liquidity === "low" ? 10 : liquidity === "medium" ? 14 : 18} loads
        </span>
      </section>
      <section className="panel benchmark-table"><div className="section-heading"><div><span className="eyebrow">E-Way Bill preflight</span><h2>Curated source-profile corpus</h2></div></div><p className="inline-note">{ewayComplianceProfile.id} · source snapshot {ewayComplianceProfile.sourceSnapshotDate} · {complianceResults.filter((item) => item.actual === item.expectedResult).length}/{complianceResults.length} matched · false accepts {complianceResults.filter((item) => item.expectedResult === "INVALID" && item.actual === "VALID").length} · false rejects {complianceResults.filter((item) => item.expectedResult === "VALID" && item.actual === "INVALID").length}.</p><div className="heading-actions">{[...new Set(complianceCorpus.map((item) => item.operation))].map((operation) => <button key={operation} onClick={() => setComplianceOperation(operation)}>{operation.replaceAll("_", " ")}</button>)}</div><div className="load-list">{shownCompliance.map((item) => <button className="opportunity-row" key={item.id} onClick={() => setComplianceCaseId(item.id)}><span><b>{item.id}</b><small>{item.description}</small></span><strong>{item.expectedResult} / {item.actual}</strong></button>)}</div>{selectedCompliance && <div className="candidate-explanation"><b>{selectedCompliance.description}</b><span>Expected: {selectedCompliance.expectedResult} · actual: {selectedCompliance.actual}</span><span>Rules: {selectedCompliance.expectedRuleIds.join(", ") || "valid path"} · source: {selectedCompliance.sourceRefs.join(", ")} · origin: {selectedCompliance.ruleOrigin}</span></div>}</section>
      <section className="panel benchmark-controls">
        <div><span className="eyebrow">Physical loadability</span><h2>Aggregate capacity vs physical packing</h2><p className="inline-note">Same synthetic vehicles, shipment totals and stop sequence. Only package geometry, access, stacking and balance checks differ.</p></div>
        <label>Scenario<select value={physicalScenario} onChange={(event) => setPhysicalScenario(event.target.value as PhysicalBenchmarkScenarioType)}>{["EASY","MIXED","CONSTRAINED","MULTI_PICKUP","COMMITTED"].map((value) => <option key={value}>{value}</option>)}</select></label>
        <ActionButton onPress={() => scenario.runPhysicalBenchmark(seed, physicalScenario)} disabled={scenario.optimizing}><Play size={16} /> Run physical comparison</ActionButton>
      </section>
      {scenario.physicalBenchmark && <><section className="panel benchmark-table"><table><thead><tr><th>Metric</th><th>Actual result</th></tr></thead><tbody>
        <tr><th>Bundles evaluated</th><td>{scenario.physicalBenchmark.bundlesEvaluated}</td></tr><tr><th>Aggregate-feasible</th><td>{scenario.physicalBenchmark.aggregateFeasibleBundles}</td></tr><tr><th>Physically confirmed</th><td>{scenario.physicalBenchmark.physicallyConfirmedBundles}</td></tr><tr><th>Rejected after packing</th><td>{scenario.physicalBenchmark.physicallyRejectedBundles}</td></tr><tr><th>Partial / unknown</th><td>{scenario.physicalBenchmark.partialBundles}</td></tr><tr><th>P50 / P95 packing runtime</th><td>{scenario.physicalBenchmark.p50PackingRuntimeMs.toFixed(2)} ms / {scenario.physicalBenchmark.p95PackingRuntimeMs.toFixed(2)} ms</td></tr><tr><th>Cache hit rate</th><td>{(scenario.physicalBenchmark.cacheHitRate * 100).toFixed(0)}%</td></tr><tr><th>Confirmed floor / volume / payload utilization</th><td>{scenario.physicalBenchmark.meanFloorUtilizationPct.toFixed(1)}% / {scenario.physicalBenchmark.meanVolumeUtilizationPct.toFixed(1)}% / {scenario.physicalBenchmark.meanPayloadUtilizationPct.toFixed(1)}%</td></tr>
      </tbody></table></section>
      <section className="panel"><div className="section-heading"><div><span className="eyebrow">Packing rejection reasons</span><h2>Aggregate says yes / physical says no</h2></div></div><div className="load-list">{Object.entries(scenario.physicalBenchmark.reasonCounts).map(([reason,count]) => <div className="load-row" key={reason}><b>{reason.replaceAll("_"," ")}</b><strong>{count}</strong></div>)}{scenario.physicalBenchmark.examples.map((example) => <button className="opportunity-row" key={example.shipmentIds.join()} onClick={() => scenario.setSurface("load-plan")}><span><b>{example.shipmentIds.join(", ")}</b><small>{example.result.reasons.join(", ") || example.result.status}</small></span><strong>Inspect plan</strong></button>)}</div></section></>}
      <section className="panel benchmark-controls"><div><span className="eyebrow">Appointment-aware operations</span><h2>Facility capacity at planning time</h2><p className="inline-note">Agnostic planning sees the same future execution events but does not use confirmed slots while selecting a route. Aware planning uses only confirmed constraints known at planning time.</p></div><label>Congestion<select value={congestion} onChange={(event) => setCongestion(event.target.value as FacilityCongestion)}><option value="LOW_CONGESTION">Low congestion</option><option value="MEDIUM_CONGESTION">Medium congestion</option><option value="HIGH_CONGESTION">High congestion</option></select></label><ActionButton onPress={() => scenario.runAppointmentComparison(seed, congestion)}><Play size={16} /> Run comparison</ActionButton><ActionButton tone="quiet" onPress={() => scenario.runAppointmentBatch(seed)}>Run batch · 6 × 3</ActionButton></section>
      {scenario.appointmentComparison && <section className="panel benchmark-table"><div className="section-heading"><div><span className="eyebrow">{scenario.appointmentComparison.congestion.replace("_"," ")}</span><h2>Appointment-agnostic vs aware</h2></div><span>{scenario.appointmentComparison.runtimeMs.toFixed(1)} ms</span></div><table><thead><tr><th>Metric</th><th>Agnostic</th><th>Aware</th></tr></thead><tbody>{([["Missed appointments","missedAppointments"],["Queue time","queueMinutes"],["Facility dwell","dwellMinutes"],["Modeled detention","modeledDetention"],["SLA","slaCompliancePct"],["Detour","detourKm"],["Carrier contribution","carrierContribution"]] as const).map(([label,key]) => <tr key={key}><th>{label}</th><td>{scenario.appointmentComparison!.agnostic[key]}{["queueMinutes","dwellMinutes"].includes(key) ? " min" : key === "slaCompliancePct" ? "%" : ""}</td><td>{scenario.appointmentComparison!.aware[key]}{["queueMinutes","dwellMinutes"].includes(key) ? " min" : key === "slaCompliancePct" ? "%" : ""}</td></tr>)}</tbody></table><p className="inline-note">{scenario.appointmentComparison.tradeoff}</p><div className="heading-actions" role="tablist" aria-label="Appointment plan drilldown">{(["overview","vehicles","shipments","timeline","tradeoffs"] as const).map((tab) => <button role="tab" aria-selected={appointmentTab === tab} key={tab} onClick={() => setAppointmentTab(tab)}>{tab[0].toUpperCase() + tab.slice(1)}</button>)}</div>{appointmentTab === "overview" && <p className="inline-note">{scenario.appointmentComparison.planComparison.explanation}</p>}{appointmentTab === "vehicles" && scenario.appointmentComparison.planComparison.vehicleComparisons.map((vehicle) => <div className="prepared-opportunity" key={vehicle.vehicleId}><b>{vehicle.vehicleId} · {vehicle.changed ? "Changed" : "Unchanged"}</b><span>Agnostic loads: {vehicle.agnosticAssignment.join(", ") || "none"} · aware loads: {vehicle.awareAssignment.join(", ") || "none"}</span><span>{vehicle.reasonCodes.join(", ") || "No appointment conflict"} · detour Δ {vehicle.detourDeltaKm.toFixed(1)} km · queue Δ {vehicle.waitDeltaMinutes} min · contribution Δ ₹{vehicle.contributionDelta}</span><div className="appointment-window"><b>Appointment window</b><span>{new Date(vehicle.appointmentWindow.start).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})} ├──────────┤ {new Date(vehicle.appointmentWindow.end).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</span><span>Agnostic ETA {vehicle.agnosticArrival ? new Date(vehicle.agnosticArrival).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"}) : "not assigned"} · Aware ETA {vehicle.awareArrival ? new Date(vehicle.awareArrival).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"}) : "not assigned"}</span></div></div>)}{appointmentTab === "shipments" && scenario.appointmentComparison.planComparison.shipmentComparisons.map((shipment) => <div className="load-row" key={shipment.shipmentId}><span><b>{shipment.shipmentId}</b><small>Agnostic: {shipment.agnosticVehicleId ?? "unassigned"} · aware: {shipment.awareVehicleId ?? "unassigned"}</small></span><strong>{shipment.reasonCodes.join(", ") || "UNCHANGED"}</strong></div>)}{appointmentTab === "timeline" && scenario.appointmentComparison.planComparison.vehicleComparisons.map((vehicle) => <div className="form-grid" key={vehicle.vehicleId}><div><b>Agnostic timeline</b>{vehicle.agnosticTimeline.map((event) => <p className="inline-note" key={event.label}>{new Date(event.at).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})} · {event.label} · {event.detail}</p>)}</div><div><b>Aware timeline</b>{vehicle.awareTimeline.map((event) => <p className="inline-note" key={event.label}>{new Date(event.at).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})} · {event.label} · {event.detail}</p>)}</div></div>)}{appointmentTab === "tradeoffs" && <p className="inline-note">Queue Δ {scenario.appointmentComparison.planComparison.metricDelta.queueMinutes} min · detour Δ {scenario.appointmentComparison.planComparison.metricDelta.detourKm.toFixed(1)} km · missed appointments Δ {scenario.appointmentComparison.planComparison.metricDelta.missedAppointments} · contribution Δ ₹{scenario.appointmentComparison.planComparison.metricDelta.contribution}.</p>}</section>}
      {scenario.appointmentBatch && <section className="panel benchmark-table"><div className="section-heading"><div><span className="eyebrow">Multi-seed congestion</span><h2>{scenario.appointmentBatch.seedCount} seeds per congestion class</h2></div></div><table><thead><tr><th>Congestion</th><th>Queue mean / median / p90</th><th>Aware wins / neutral / worse</th><th>Inspect actual seed</th></tr></thead><tbody>{(["LOW_CONGESTION","MEDIUM_CONGESTION","HIGH_CONGESTION"] as const).map((level) => { const item = scenario.appointmentBatch!.byCongestion[level]; const seedFor = (kind: "better" | "neutral" | "worse") => item.comparisons.find((comparison) => { const value = comparison.agnostic.queueMinutes - comparison.aware.queueMinutes + (comparison.agnostic.missedAppointments - comparison.aware.missedAppointments) * 30; return kind === "better" ? value > 10 : kind === "worse" ? value < -10 : Math.abs(value) <= 10; }); return <tr key={level}><th>{level.replace("_"," ")}</th><td>{item.agnostic.queueMinutes.mean.toFixed(1)} / {item.agnostic.queueMinutes.median.toFixed(1)} / {item.agnostic.queueMinutes.p90.toFixed(1)} min → {item.aware.queueMinutes.mean.toFixed(1)} / {item.aware.queueMinutes.median.toFixed(1)} / {item.aware.queueMinutes.p90.toFixed(1)} min</td><td>{item.wins.better} / {item.wins.neutral} / {item.wins.worse}</td><td><span className="heading-actions">{(["better","neutral","worse"] as const).map((kind) => { const example = seedFor(kind); return example ? <button key={kind} onClick={() => scenario.runAppointmentComparison(example.seed, level)}>View {kind}</button> : <span key={kind}>No {kind}</span>; })}</span></td></tr>; })}</tbody></table></section>}
      <section className="panel benchmark-controls">
        <div><span className="eyebrow">Opportunity intelligence</span><h2>Reactive vs Pre-emptive</h2><p className="inline-note">Both policies use the same deterministic event stream, road matrix, constraints, economics and optimizer. Pre-emptive may only see forecast at time zero; neither sees future actual loads.</p></div>
        <ActionButton onPress={() => void scenario.runOpportunityComparison(seed, liquidity)} disabled={scenario.optimizing}><Play size={16} /> Run comparison</ActionButton>
        <ActionButton tone="quiet" onPress={() => void scenario.runOpportunityBatch(seed)} disabled={scenario.optimizing}>Run batch · 10 × 3</ActionButton>
      </section>
      {comparison && <>
        <section className="panel benchmark-context"><BarChart3 size={18} /><span>Single scenario · seed {comparison.scenario.seed} · {comparison.scenario.liquidity} liquidity · <b>{comparison.classification.replaceAll("_", " ")}</b>. Materiality tolerance: ₹500 modeled decision benefit.</span></section>
        <section className="panel benchmark-table"><table><thead><tr><th>Metric</th><th>Reactive</th><th>Pre-emptive</th></tr></thead><tbody>{opportunityRows.map(([label, key]) => <tr key={key}><th>{label}</th><td>{key.includes("cost") || key.includes("Contribution") || key.includes("Benefit") ? money.format(comparison.reactive.metrics[key]) : comparison.reactive.metrics[key]}{["emptyRunningPct", "weightUtilization", "volumeUtilization", "sla"].includes(key) ? "%" : ""}</td><td>{key.includes("cost") || key.includes("Contribution") || key.includes("Benefit") ? money.format(comparison.preemptive.metrics[key]) : comparison.preemptive.metrics[key]}{["emptyRunningPct", "weightUtilization", "volumeUtilization", "sla"].includes(key) ? "%" : ""}</td></tr>)}</tbody></table></section>
        <section className="benchmark-takeaway"><b>Forecast quality vs operational value</b><span>Forecast quality: load-count MAE {comparison.forecastQuality.loadCountMae.toFixed(1)}, classification {comparison.forecastQuality.opportunityClassificationAccurate ? "correct" : "incorrect"}, calibration gap {comparison.forecastQuality.calibrationGap.toFixed(2)}. Operational value is reported separately above; waiting and negative tradeoffs remain visible.</span></section>
      </>}
      {batch && <section className="panel benchmark-table"><div className="section-heading"><div><span className="eyebrow">Aggregate results</span><h2>{batch.seedCount} seeds × LOW / MEDIUM / HIGH</h2></div></div><table><thead><tr><th>Liquidity</th><th>Pre-emptive better</th><th>Neutral</th><th>Pre-emptive worse</th><th>Empty-running mean / p10 / p90</th><th>Decision benefit mean / median</th></tr></thead><tbody>{(["low", "medium", "high"] as const).map((level) => { const item = batch.byLiquidity[level]; const stats = item.preemptive.emptyRunningPct; const benefit = item.preemptive.decisionBenefit; return <tr key={level}><th>{level.toUpperCase()}</th><td>{item.wins.better}</td><td>{item.wins.neutral}</td><td>{item.wins.worse}</td><td>{stats.mean.toFixed(1)}% / {stats.p10.toFixed(1)}% / {stats.p90.toFixed(1)}%</td><td>{money.format(benefit.mean)} / {money.format(benefit.median)}</td></tr>; })}</tbody></table><p className="inline-note">Every batch metric retains sample count, mean, median, p10 and p90 in the persisted summary; seed drilldown is available through the retained comparison list.</p></section>}
      {result ? (
        <>
          <section className="panel benchmark-context">
            <BarChart3 size={18} />
            <span>
              Seed {result.scenario.seed} · {result.scenario.liquidity}{" "}
              liquidity · same vehicles, loads, constraints and accounting for
              every strategy.
            </span>
          </section>
          <section className="panel benchmark-table">
            <table>
              <thead>
                <tr>
                  <th>Metric</th>
                  {Object.entries(labels).map(([key, label]) => (
                    <th key={key}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(([label, value]) => (
                  <tr key={label}>
                    <th>{label}</th>
                    {Object.keys(labels).map((key) => (
                      <td key={key}>
                        {value(result.plans[key as keyof typeof labels])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <section className="benchmark-takeaway">
            <b>What changed</b>
            <span>
              Fleet optimizer assigned{" "}
              {result.plans.fleet.metrics.loadsAssigned -
                result.plans.greedy.metrics.loadsAssigned >=
              0
                ? "+"
                : ""}
              {result.plans.fleet.metrics.loadsAssigned -
                result.plans.greedy.metrics.loadsAssigned}{" "}
              loads versus greedy, with{" "}
              {(
                result.plans.fleet.metrics.emptyRunningPct -
                result.plans.greedy.metrics.emptyRunningPct
              ).toFixed(1)}{" "}
              percentage-point empty-running change.
            </span>
          </section>
        </>
      ) : (
        <section className="empty-state large">
          <b>No benchmark result yet</b>
          <span>
            Run a deterministic scenario to compare baselines and the global
            fleet allocation.
          </span>
        </section>
      )}
    </>
  );
}
