import { CheckCheck, PackageCheck } from "lucide-react";
import type { ChatMessage } from "../../../adapters/firebase/chatTypes";

export function MessageBubble({ message, mine }: { readonly message: ChatMessage; readonly mine: boolean }) {
  if (message.type === "system") return <div className="message-system"><span>{message.text}</span><time>{message.timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time></div>;
  return <article className={`message-bubble ${mine ? "message-sent" : "message-received"}`}>
    {message.type === "shipment_update" && message.metadata && <div className="message-shipment-card"><PackageCheck size={16} /><div><b>{message.shipmentRef ?? "Shipment update"}</b><span>{message.metadata.status.replaceAll("_", " ")}</span></div></div>}
    {message.shipmentRef && message.type === "text" && <span className="message-shipment-ref">Shipment · {message.shipmentRef}</span>}
    <p>{message.text}</p>
    <div className="message-time"><time>{message.timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>{mine && <span className={message.read ? "message-read-receipt read" : "message-read-receipt"} aria-label={message.read ? "Read" : "Sent"}><CheckCheck size={14} /></span>}</div>
  </article>;
}
