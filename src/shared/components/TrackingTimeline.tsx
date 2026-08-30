import { CircleCheck, CircleDot, CircleDashed, MapPin } from "lucide-react";
import type { TrackingEvent } from "../../adapters/firebase/logisticsTypes";

const statusLabel = (status: TrackingEvent["status"]) => status.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

export function TrackingTimeline({ events, upcoming = [] }: { readonly events: readonly TrackingEvent[]; readonly upcoming?: readonly TrackingEvent["status"][] }) {
  return <ol className="tracking-timeline" aria-label="Shipment tracking timeline">
    {events.map((event, index) => <li className="complete" key={event.id}>
      <span className="tracking-marker">{index === events.length - 1 ? <CircleDot size={18} /> : <CircleCheck size={18} />}</span>
      <div><b>{statusLabel(event.status)}</b><p>{event.description}</p><small><MapPin size={12} /> {event.location.formattedAddress} · {event.timestamp.toDate().toLocaleString("en-IN")}</small></div>
    </li>)}
    {upcoming.map((status) => <li className="upcoming" key={status}>
      <span className="tracking-marker"><CircleDashed size={18} /></span>
      <div><b>{statusLabel(status)}</b><p>Awaiting the next operational update.</p></div>
    </li>)}
  </ol>;
}
