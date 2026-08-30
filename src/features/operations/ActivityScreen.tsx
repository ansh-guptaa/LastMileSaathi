import { ActionButton } from "@hackathon-os/product-ui";
import { Activity, History, Play } from "lucide-react";
import type { ScenarioViewModel } from "../../app/scenario";
import { compareRuns } from "../../app/product";
import { money } from "../../shared/formatting";

export function ActivityScreen({
  scenario,
}: {
  readonly scenario: ScenarioViewModel;
}) {
  const previous = scenario.history.at(-2);
  const latest = scenario.history.at(-1);
  const comparison = compareRuns(previous, latest);
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">Activity center</span>
          <h1>Optimization history and audit trail</h1>
          <p>
            Run snapshots and operational actions are stored locally with the
            scenario.
          </p>
        </div>
      </div>
      <div className="activity-layout">
        <section className="panel history-panel">
          <div className="section-heading">
            <div>
              <span className="eyebrow">History</span>
              <h2>{scenario.history.length} optimization runs</h2>
            </div>
            <History size={18} />
          </div>
          {scenario.history.length ? (
            <>
              {scenario.history
                .slice()
                .reverse()
                .map((entry) => (
                  <article
                    className="history-row"
                    key={`${entry.id}-${entry.at}`}
                  >
                    <div>
                      <b>{entry.trigger}</b>
                      <span>
                        {new Date(entry.at).toLocaleString()} ·{" "}
                        {entry.candidateCount} candidates
                      </span>
                    </div>
                    <div>
                      <b>{entry.selectedLoadIds.length} selected</b>
                      <span>
                        {entry.detourKm?.toFixed(1) ?? "—"} km detour ·{" "}
                        {entry.contribution
                          ? money.format(entry.contribution)
                          : "No bundle"}
                      </span>
                    </div>
                  </article>
                ))}
              {latest && (
                <div className="comparison-note">
                  <b>Latest comparison</b>
                  <span>
                    {comparison.added.length} added ·{" "}
                    {comparison.retained.length} retained ·{" "}
                    {comparison.removed.length} removed ·{" "}
                    {comparison.detourChange.toFixed(1)} km detour change
                  </span>
                </div>
              )}
            </>
          ) : (
            <div className="empty-state">
              <b>No optimization runs yet</b>
              <span>
                Run optimization to create a recorded snapshot and populate this
                history.
              </span>
              <ActionButton onPress={() => void scenario.runOptimization()} disabled={scenario.optimizing}>
                <Play size={14} /> {scenario.optimizing ? "Running…" : "Run first optimization"}
              </ActionButton>
            </div>
          )}
        </section>
        <section className="panel activity-panel">
          <div className="section-heading">
            <div>
              <span className="eyebrow">Audit</span>
              <h2>Recent activity</h2>
            </div>
            <Activity size={18} />
          </div>
          {scenario.activity.length ? (
            scenario.activity.map((item) => (
              <article className="activity-row" key={item.id}>
                <span className="activity-mark" />
                <div>
                  <b>{item.action}</b>
                  <span>
                    {item.detail} · {new Date(item.at).toLocaleTimeString()}
                  </span>
                </div>
              </article>
            ))
          ) : (
            <div className="empty-state">
              <b>No actions recorded yet</b>
              <span>Actions such as optimization runs, bundle acceptances, and proof captures will appear here automatically as you use the system.</span>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
