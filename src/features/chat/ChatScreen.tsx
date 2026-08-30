import { MessageCircle, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import type { ScenarioViewModel } from "../../app/scenario";
import { useChatContacts } from "./useChatContacts";
import { ChatContactList } from "./components/ChatContactList";
import { ChatThread } from "./components/ChatThread";

export function ChatScreen({ scenario }: { readonly scenario: ScenarioViewModel }) {
  const { contacts, loading, error } = useChatContacts();
  const [selectedUid, setSelectedUid] = useState<string>();
  const selected = useMemo(() => contacts.find((contact) => contact.uid === selectedUid), [contacts, selectedUid]);
  const viewShipments = (shipmentId?: string) => {
    if (scenario.role === "shipper" || scenario.role === "operations") {
      if (shipmentId) scenario.openMarketplaceShipment(shipmentId); else scenario.setSurface("marketplace");
      return;
    }
    scenario.setSurface(scenario.role === "driver" ? "driver" : "fleet");
  };
  return <div className="chat-screen">
    <div className="page-heading chat-page-heading"><div><span className="eyebrow">Secure collaboration</span><h1><MessageCircle size={30} /> Messages</h1><p>Real-time conversations with the shippers, fleets, and drivers connected to your shipments.</p></div><span className="chat-security"><ShieldCheck size={16} /> Shipment partners only</span></div>
    <section className={`panel chat-shell ${selected ? "chat-shell--thread-open" : ""}`}><ChatContactList contacts={contacts} selectedUid={selectedUid} loading={loading} error={error} onSelect={(contact) => setSelectedUid(contact.uid)} /><ChatThread contact={selected} onBack={() => setSelectedUid(undefined)} onViewShipments={viewShipments} /></section>
  </div>;
}
