import { ActionButton } from "@hackathon-os/product-ui";
import { AlertTriangle, Check, CircleAlert, RefreshCw } from "lucide-react";
import { useMemo, useState } from "react";
import type { ScenarioViewModel } from "../../app/scenario";
import type { ExceptionSeverity } from "../../domain/operations";

export function ExceptionsScreen({
  scenario,
}: {
  readonly scenario: ScenarioViewModel;
}) {
  const [severity, setSeverity] = useState<"all" | ExceptionSeverity>("all");
  const [showResolved, setShowResolved] = useState(false);
  const visible = useMemo(
    () =>
      scenario.exceptions.filter(
        (item) =>
          (showResolved || item.status !== "RESOLVED") &&
          (severity === "all" || item.severity === severity),
      ),
    [scenario.exceptions, severity, showResolved],
  );
  const shipmentName = (id?: string) =>
    scenario.loads.find((item) => item.id === id)?.shipper;
  const canAct = (action?: string) =>
    action !== "CAPTURE_POD" &&
    !(action === "REOPTIMIZE" && scenario.role !== "operations");
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">Issues / Alerts</span>
          <h1>Issues and alerts</h1>
          <p>
            Issues and alerts from the active trip plan. Each action
            triggers a real state transition — re-planning, evidence sync, or
            navigation to the relevant workspace.
          </p>
        </div>
      </div>
      <section className="panel exceptions-panel">
        <div className="exception-filters">
          <label>
            Severity
            <select
              value={severity}
              onChange={(event) =>
                setSeverity(event.target.value as typeof severity)
              }
            >
              <option value="all">All severities</option>
              <option value="CRITICAL">Critical</option>
              <option value="WARNING">Warning</option>
              <option value="INFO">Info</option>
            </select>
          </label>
          <label className="availability-toggle">
            <input
              type="checkbox"
              checked={showResolved}
              onChange={(event) => setShowResolved(event.target.checked)}
            />{" "}
            Include resolved
          </label>
        </div>
        {visible.length ? (
          visible.map((item) => (
            <article
              className={`exception-row severity-${item.severity.toLowerCase()}`}
              key={item.id}
            >
              <div className="exception-icon">
                {item.severity === "CRITICAL" ? (
                  <CircleAlert size={18} />
                ) : (
                  <AlertTriangle size={18} />
                )}
              </div>
              <div className="exception-copy">
                <div>
                  <b>{item.title}</b>
                  <span className="exception-status">
                    {item.severity} · {item.status.replace("_", " ")}
                  </span>
                </div>
                <p>{item.description}</p>
                <small>
                  {item.tripId}
                  {shipmentName(item.shipmentId)
                    ? ` · ${shipmentName(item.shipmentId)}`
                    : ""}{" "}
                  · detected {new Date(item.detectedAt).toLocaleTimeString()}
                </small>
                {item.resolutionNote && (
                  <small>Resolution: {item.resolutionNote}</small>
                )}
              </div>
              <div className="exception-actions">
                {item.status === "OPEN" && (
                  <button
                    onClick={() => scenario.acknowledgeException(item.id)}
                  >
                    <Check size={14} /> Acknowledge
                  </button>
                )}
                {item.status !== "RESOLVED" && item.recommendedAction && canAct(item.recommendedAction) && (
                  <ActionButton
                    tone="quiet"
                    onPress={() => void scenario.actOnException(item.id)}
                  >
                    {item.recommendedAction === "REOPTIMIZE" ? (
                      <>
                        <RefreshCw size={14} /> Re-plan
                      </>
                    ) : item.recommendedAction === "SYNC" ? (
                      "Sync evidence"
                    ) : item.recommendedAction === "CAPTURE_POD" ? (
                      "Open Driver"
                    ) : (
                      "Review documents"
                    )}
                  </ActionButton>
                )}
                {item.status === "ACKNOWLEDGED" && (
                  <button onClick={() => scenario.resolveException(item.id)}>
                    <Check size={14} /> Resolve
                  </button>
                )}
              </div>
            </article>
          ))
        ) : (
          <div className="empty-state">
            <b>No matching exceptions</b>
            <span>
              Exception rules will raise cases from trip, evidence, and document
              state.
            </span>
          </div>
        )}
      </section>
    </>
  );
}
