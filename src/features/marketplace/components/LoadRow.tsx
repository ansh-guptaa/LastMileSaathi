import { ArrowRight, Box } from "lucide-react";
import { formatTime } from "../../../domain/fixtures";
import type { FleetQuote, LoadExplanation, LoadRequest } from "../../../domain/types";
import { labelFor, money } from "../../../shared/formatting";
import { Pill } from "../../../shared/components/Pill";
import { actionableRejectionSuggestion } from "../../../domain/enhancements";
import type { Vehicle } from "../../../domain/types";

const lifecycleLabel = (status: LoadRequest["status"]) =>
  status.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

export function LoadRow({
  load,
  decision,
  fleet,
  onOpen,
  onQuote,
  fleetQuote,
}: {
  readonly load: LoadRequest;
  readonly decision?: LoadExplanation;
  readonly fleet?: readonly Vehicle[];
  onOpen?(): void;
  onQuote?(): void;
  readonly fleetQuote?: FleetQuote;
}) {
  const outcome = load.status === "cancelled" ? undefined : decision;
  const isAccepted = outcome?.accepted;
  const suggestion = outcome && !isAccepted && fleet ? actionableRejectionSuggestion(outcome, load, fleet) : undefined;
  return (
    <article
      className={`load-row ${isAccepted ? "is-accepted" : outcome ? "is-rejected" : ""}`}
      title={
        outcome && !isAccepted
          ? `Reason: ${labelFor(outcome.reasons[0])}`
          : undefined
      }
    >
      <div className="load-icon">
        <Box size={17} />
      </div>
      <div className="load-identity">
        <div className="load-title">
          <strong>{load.shipper}</strong>
          <span>{load.commodity}</span>
        </div>
      </div>
      <div className="load-route">
        <p>
          {load.pickup.name} <ArrowRight size={13} /> {load.delivery.name}
        </p>
        <small>
          {Math.abs(load.delivery.km - load.pickup.km)} km · {load.weightT} t · {load.volumeM3} m³ · pickup{" "}
          {formatTime(load.pickupWindow.start)}–
          {formatTime(load.pickupWindow.end)}
        </small>
      </div>
      <div className="load-rate">
        <b>{money.format(load.referenceDedicatedPrice)}</b>
        <span>{onQuote ? "Reference price" : "reference rate"}</span>
      </div>
      <div className="load-actions">
        {load.status === "cancelled" ? (
          <Pill>Cancelled</Pill>
        ) : outcome ? (
          <Pill tone={isAccepted ? "positive" : "negative"}>
            {isAccepted ? "Included" : labelFor(outcome.reasons[0])}
          </Pill>
        ) : (
          <Pill>{lifecycleLabel(load.status)}</Pill>
        )}
        {onOpen && (
          <button className="load-open" onClick={onOpen}>
            View shipment
          </button>
        )}
        {onQuote && (
          <button
            className="action-button action-button--primary"
            type="button"
            onClick={onQuote}
            disabled={fleetQuote?.status === "PENDING" || fleetQuote?.status === "ACCEPTED"}
          >
            {fleetQuote?.status === "PENDING"
              ? "Quote sent"
              : fleetQuote?.status === "ACCEPTED"
                ? "Quote accepted"
                : "Send quote"}
          </button>
        )}
      </div>
      {suggestion && <div className="load-suggestion"><b>{suggestion.title}</b><span>{suggestion.detail}</span></div>}
    </article>
  );
}
