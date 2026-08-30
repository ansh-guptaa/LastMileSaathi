import { ActionButton } from "@hackathon-os/product-ui";
import { Send } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { ChatShipmentReference } from "../../../adapters/firebase/chatTypes";

export function MessageInput({ shipments, sending, onSend }: { readonly shipments: readonly ChatShipmentReference[]; readonly sending: boolean; readonly onSend: (text: string, shipmentRef?: string) => Promise<boolean> }) {
  const [text, setText] = useState("");
  const [shipmentRef, setShipmentRef] = useState("");
  const sendCurrent = async () => {
    const message = text.trim(); if (!message || sending) return;
    if (await onSend(message, shipmentRef || undefined)) setText("");
  };
  const submit = (event: FormEvent) => { event.preventDefault(); void sendCurrent(); };
  return <form className="chat-input-bar" onSubmit={submit}>
    {shipments.length > 0 && <select aria-label="Attach shipment context" value={shipmentRef} onChange={(event) => setShipmentRef(event.target.value)}><option value="">No shipment context</option>{shipments.map((shipment) => <option value={shipment.awbNumber} key={shipment.id}>{shipment.awbNumber} · {shipment.status.replaceAll("_", " ")}</option>)}</select>}
    <input aria-label="Message" value={text} maxLength={4000} onChange={(event) => setText(event.target.value)} placeholder="Type a message…" autoComplete="off" />
    <ActionButton disabled={!text.trim() || sending} onPress={() => void sendCurrent()}><Send size={16} />{sending ? "Sending…" : "Send"}</ActionButton>
  </form>;
}
