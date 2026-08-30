import { ActionButton } from "@hackathon-os/product-ui";
import { ArrowLeft, PackageSearch } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { getOrCreateChat, markMessagesAsRead, sendMessage, subscribeToMessages } from "../../../adapters/firebase/chat";
import type { ChatContact, ChatMessage } from "../../../adapters/firebase/chatTypes";
import { useAuth } from "../../../adapters/firebase/AuthProvider";
import { firebaseInitialization } from "../../../adapters/firebase/firebaseApp";
import { roleLabel } from "../../../domain/identity";
import { MessageBubble } from "./MessageBubble";
import { MessageInput } from "./MessageInput";

const roleTone = (role: ChatContact["role"]) => role === "SHIPPER" ? "shipper" : role === "FLEET_OPERATOR" ? "fleet" : role === "DRIVER" ? "driver" : "operations";
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "?";
const dayKey = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
const dayLabel = (date: Date) => {
  const today = new Date(); const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
  if (dayKey(date) === dayKey(today)) return "Today";
  if (dayKey(date) === dayKey(yesterday)) return "Yesterday";
  return date.toLocaleDateString([], { month: "short", day: "numeric", year: date.getFullYear() === today.getFullYear() ? undefined : "numeric" });
};

export function ChatThread({ contact, onBack, onViewShipments }: { readonly contact?: ChatContact; readonly onBack: () => void; readonly onViewShipments: (shipmentId?: string) => void }) {
  const { user, profile } = useAuth();
  const [createdChat, setCreatedChat] = useState<{ readonly contactUid: string; readonly chatId: string }>();
  const [messageState, setMessageState] = useState<{ readonly chatId: string; readonly messages: readonly ChatMessage[] }>();
  const [sending, setSending] = useState(false);
  const [errorState, setErrorState] = useState<{ readonly key: string; readonly message: string }>();
  const messagesRef = useRef<HTMLDivElement>(null);
  const firstShipmentId = contact?.shipments[0]?.id;
  const contactUid = contact?.uid;
  const contactName = contact?.displayName;
  const contactRole = contact?.role;
  const chatId = contact?.chat?.id ?? (createdChat && createdChat.contactUid === contactUid ? createdChat.chatId : undefined);
  const messages = messageState && messageState.chatId === chatId ? messageState.messages : [];
  const errorKey = chatId ?? contactUid ?? "empty";
  const error = errorState?.key === errorKey ? errorState.message : undefined;

  useEffect(() => {
    if (!contactUid || !contactName || !contactRole || contact?.chat?.id || !user || !profile) return;
    let active = true;
    const initialization = firebaseInitialization(); const db = initialization.kind === "ready" ? initialization.services.db : undefined;
    void getOrCreateChat(db, user.uid, contactUid, profile, { displayName: contactName, role: contactRole }, firstShipmentId)
      .then((nextChatId) => { if (active) setCreatedChat({ contactUid, chatId: nextChatId }); })
      .catch((reason) => { if (active) setErrorState({ key: contactUid, message: reason instanceof Error ? reason.message : "Unable to open this conversation." }); });
    return () => { active = false; };
  }, [contact?.chat?.id, contactName, contactRole, contactUid, firstShipmentId, profile, user]);

  useEffect(() => {
    if (!chatId || !user) return;
    const initialization = firebaseInitialization(); const db = initialization.kind === "ready" ? initialization.services.db : undefined;
    return subscribeToMessages(db, chatId, (next) => {
      setMessageState({ chatId, messages: next }); setErrorState(undefined);
      if (next.some((message) => message.senderId !== user.uid && !message.read)) void markMessagesAsRead(db, chatId, user.uid).catch(() => undefined);
    }, (reason) => setErrorState({ key: chatId, message: reason.message }));
  }, [chatId, user]);

  useEffect(() => {
    const container = messagesRef.current;
    if (container) container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
  }, [chatId, messageState]);

  if (!contact) return <section className="chat-thread"><div className="chat-empty"><div><span>💬</span><b>Select a contact to start chatting</b><p>Your shipment conversations will appear here.</p></div></div></section>;
  const tone = roleTone(contact.role);
  const submit = async (text: string, shipmentRef?: string) => {
    if (!chatId || !user) return false; setSending(true); setErrorState(undefined);
    try { await sendMessage(undefined, chatId, user.uid, text, "text", undefined, shipmentRef); return true; }
    catch (reason) { setErrorState({ key: chatId, message: reason instanceof Error ? reason.message : "Message was not sent." }); return false; }
    finally { setSending(false); }
  };

  return <section className="chat-thread">
    <header className="chat-thread-header"><button type="button" className="chat-back-button" onClick={onBack} aria-label="Back to conversations"><ArrowLeft size={18} /></button><span className={`chat-avatar chat-avatar--${tone}`}>{initials(contact.displayName)}</span><div><b>{contact.displayName}</b><span className={`role-badge role-badge--${tone}`}>{roleLabel(contact.role)}</span></div><ActionButton onPress={() => onViewShipments(contact.shipments[0]?.id)} disabled={!contact.shipments.length}><PackageSearch size={16} />{contact.shipments.length} shared shipment{contact.shipments.length === 1 ? "" : "s"}</ActionButton></header>
    <div className="chat-messages" ref={messagesRef} aria-live="polite">{!messages.length && !error && <div className="chat-thread-empty"><b>No messages yet</b><span>Send the first message about this shipment partnership.</span></div>}{messages.map((message, index) => { const previous = messages[index - 1]; const showDay = !previous || dayKey(previous.timestamp) !== dayKey(message.timestamp); return <div className="chat-message-entry" key={message.id}>{showDay && <div className="date-separator"><span>{dayLabel(message.timestamp)}</span></div>}<MessageBubble message={message} mine={message.senderId === user?.uid} /></div>; })}</div>
    {error && <p className="chat-error" role="alert">{error}</p>}
    <MessageInput shipments={contact.shipments} sending={sending || !chatId} onSend={submit} />
  </section>;
}
