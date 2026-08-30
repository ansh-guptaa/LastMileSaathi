import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import type { ChatContact } from "../../../adapters/firebase/chatTypes";
import { ChatContactCard } from "./ChatContactCard";

export function ChatContactList({ contacts, selectedUid, loading, error, onSelect }: { readonly contacts: readonly ChatContact[]; readonly selectedUid?: string; readonly loading: boolean; readonly error?: string; readonly onSelect: (contact: ChatContact) => void }) {
  const [search, setSearch] = useState("");
  const filtered = useMemo(() => { const term = search.trim().toLowerCase(); return term ? contacts.filter((contact) => `${contact.displayName} ${contact.role}`.toLowerCase().includes(term)) : contacts; }, [contacts, search]);
  return <aside className="chat-contact-list">
    <label className="chat-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search conversations" aria-label="Search conversations" /></label>
    <div className="chat-contact-scroll">{loading ? <div className="chat-list-state">Loading conversations…</div> : error ? <div className="chat-list-state error">{error}</div> : filtered.length ? filtered.map((contact) => <ChatContactCard contact={contact} active={selectedUid === contact.uid} onSelect={() => onSelect(contact)} key={contact.uid} />) : <div className="chat-list-state"><b>{search ? "No matching contacts" : "No conversations yet"}</b><span>{search ? "Try another name or role." : "Contacts appear when a shipment connects you."}</span></div>}</div>
  </aside>;
}
