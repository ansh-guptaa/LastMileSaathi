import { CalendarCheck2, MessageSquareMore } from "lucide-react";
import { useEffect, useState } from "react";
import { firebaseInitialization } from "../../adapters/firebase/firebaseApp";
import { createNegotiation, respondToNegotiation, subscribeToNegotiations } from "../../adapters/firebase/negotiations";
import { createNotification } from "../../adapters/firebase/notifications";
import type { NegotiationRecord } from "../../adapters/firebase/logisticsTypes";
import type { LoadRequest } from "../../domain/types";

const slots = ["09:00–12:00", "12:00–15:00", "15:00–18:00", "Custom"] as const;
const displayDate = (value: string) => value ? new Date(`${value}T09:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "Select a date";

export function PickupNegotiationPanel({ load, role }: { readonly load: LoadRequest; readonly role: "shipper" | "fleet" }) {
  const [records, setRecords] = useState<readonly NegotiationRecord[]>([]);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [slot, setSlot] = useState<(typeof slots)[number]>(slots[0]);
  const [message, setMessage] = useState<string>();
  const initialization = firebaseInitialization();
  const latest = records.filter((record) => record.type === "pickup_time").at(-1);

  useEffect(() => {
    if (!load.backendId || initialization.kind !== "ready") return;
    return subscribeToNegotiations(initialization.services.db, load.backendId, setRecords, (error) => setMessage(error.message));
  }, [initialization, load.backendId]);

  const proposedTime = `${displayDate(date)} · ${slot}`;
  const send = async () => {
    if (!load.backendId || initialization.kind !== "ready" || !initialization.services.auth.currentUser) return;
    if (!load.fleetOperatorId) { setMessage("A Fleet Operator must be assigned before pickup time can be confirmed."); return; }
    try {
      await createNegotiation(initialization.services.db, load.backendId, {
        type: "pickup_time", initiatedBy: initialization.services.auth.currentUser.uid, initiatedByRole: "shipper", proposedValue: proposedTime, currentValue: `${displayDate(date)} · ${slot}`, status: "pending", message: "Shipper requested this pickup window.",
      });
      await createNotification(initialization.services.db, { recipientId: load.fleetOperatorId, type: "pickup_request", shipmentId: load.backendId, title: "Pickup time request", body: `Please confirm ${proposedTime} for ${load.awbNumber ?? "this shipment"}.` });
      setMessage("Pickup request sent to the assigned Fleet Operator.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to send pickup request."); }
  };
  const respond = async (status: "accepted" | "counter_proposed" | "rejected") => {
    if (!latest || !load.backendId || initialization.kind !== "ready") return;
    try {
      await respondToNegotiation(initialization.services.db, load.backendId, latest.id, { status, ...(status === "counter_proposed" ? { counterValue: proposedTime, message: "Fleet proposed an alternate pickup window." } : {}) });
      const recipientId = role === "fleet" ? load.shipperId : load.fleetOperatorId;
      if (recipientId) await createNotification(initialization.services.db, { recipientId, type: "time_negotiation", shipmentId: load.backendId, title: status === "accepted" ? "Pickup time confirmed" : status === "rejected" ? "Pickup time declined" : "Alternate pickup time proposed", body: status === "counter_proposed" ? proposedTime : `Pickup schedule response for ${load.awbNumber ?? "your shipment"}.` });
      setMessage(status === "accepted" ? "Pickup time confirmed." : status === "rejected" ? "Pickup request declined." : "Counter-proposal sent to the shipper.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to update pickup negotiation."); }
  };

  return <section className="shipment-contact-card pickup-negotiation">
    <div className="detail-card-heading"><CalendarCheck2 size={19} /><div><span>Pickup scheduling</span><h2>Agree a pickup window</h2></div></div>
    {latest && <div className="inline-note"><MessageSquareMore size={15} /><span><b>{latest.status.replaceAll("_", " ")}</b> · {String(latest.counterValue ?? latest.proposedValue)}{latest.message ? ` — ${latest.message}` : ""}</span></div>}
    {role === "shipper" && (!latest || ["rejected", "accepted"].includes(latest.status)) && <div className="form-grid"><label>Preferred date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label><label>Pickup window<select value={slot} onChange={(event) => setSlot(event.target.value as (typeof slots)[number])}>{slots.map((option) => <option key={option}>{option}</option>)}</select></label><button className="action-button action-button--primary btn-fit" type="button" onClick={() => void send()}>Request pickup time</button></div>}
    {role === "shipper" && latest?.status === "counter_proposed" && <div className="heading-actions"><button className="action-button action-button--primary" type="button" onClick={() => void respond("accepted")}>Accept alternate time</button><button type="button" onClick={() => void respond("rejected")}>Reject</button></div>}
    {role === "fleet" && latest?.status === "pending" && <div className="form-grid"><label>Alternate date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label><label>Alternate window<select value={slot} onChange={(event) => setSlot(event.target.value as (typeof slots)[number])}>{slots.map((option) => <option key={option}>{option}</option>)}</select></label><div className="heading-actions"><button className="action-button action-button--primary" type="button" onClick={() => void respond("accepted")}>Accept time</button><button type="button" onClick={() => void respond("counter_proposed")}>Counter-propose</button><button type="button" onClick={() => void respond("rejected")}>Reject</button></div></div>}
    {message && <p className="inline-note" role="status"><b>{message}</b></p>}
  </section>;
}
