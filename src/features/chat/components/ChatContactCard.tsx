import type { ChatContact } from "../../../adapters/firebase/chatTypes";
import { roleLabel } from "../../../domain/identity";

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "?";
const roleTone = (role: ChatContact["role"]) => role === "SHIPPER" ? "shipper" : role === "FLEET_OPERATOR" ? "fleet" : role === "DRIVER" ? "driver" : "operations";
const relativeTime = (date: Date | undefined) => {
  if (!date) return "";
  const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (seconds < 60) return "Now";
  if (seconds < 3_600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3_600)}h`;
  if (seconds < 172_800) return "Yesterday";
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
};

export function ChatContactCard({ contact, active, onSelect }: { readonly contact: ChatContact; readonly active: boolean; readonly onSelect: () => void }) {
  const tone = roleTone(contact.role);
  return <button type="button" className={`chat-contact ${active ? "active" : ""}`} onClick={onSelect} aria-pressed={active}>
    <span className={`chat-avatar chat-avatar--${tone}`}>{initials(contact.displayName)}</span>
    <span className="chat-contact-info"><span className="chat-contact-name">{contact.displayName}</span><span className={`role-badge role-badge--${tone}`}>{roleLabel(contact.role)}</span><span className="chat-contact-preview">{contact.chat?.lastMessage?.text ?? `${contact.shipments.length} shared shipment${contact.shipments.length === 1 ? "" : "s"}`}</span></span>
    <span className="chat-contact-meta"><span className="chat-contact-time">{relativeTime(contact.chat?.lastMessage?.timestamp ?? contact.chat?.updatedAt)}</span>{Boolean(contact.chat?.unreadCount) && <span className="chat-unread-badge">{contact.chat!.unreadCount > 99 ? "99+" : contact.chat!.unreadCount}</span>}</span>
  </button>;
}
