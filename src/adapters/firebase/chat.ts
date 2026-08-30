import type { Unsubscribe } from "firebase/firestore";
import { firebaseInitialization } from "./firebaseApp";
import { localApi } from "../local/api";
import type { UserProfile } from "./types";
import type {
  ChatContact,
  ChatLastMessage,
  ChatMessage,
  ChatMessageMetadata,
  ChatMessageType,
  ChatParticipant,
  ChatRecord,
  ChatStreamEvent,
} from "./chatTypes";

const apiBase = (import.meta.env.VITE_API_URL?.trim() || "http://127.0.0.1:8788").replace(/\/$/, "");

interface ApiLastMessage extends Omit<ChatLastMessage, "timestamp"> { readonly timestamp: string }
interface ApiChat extends Omit<ChatRecord, "createdAt" | "updatedAt" | "lastMessage"> {
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly lastMessage?: ApiLastMessage;
}
interface ApiMessage extends Omit<ChatMessage, "timestamp"> { readonly timestamp: string }
interface ApiContact extends Omit<ChatContact, "chat"> { readonly chat?: ApiChat }

const mapChat = (chat: ApiChat): ChatRecord => ({
  ...chat,
  createdAt: new Date(chat.createdAt),
  updatedAt: new Date(chat.updatedAt),
  lastMessage: chat.lastMessage ? { ...chat.lastMessage, timestamp: new Date(chat.lastMessage.timestamp) } : undefined,
});
const mapMessage = (message: ApiMessage): ChatMessage => ({ ...message, timestamp: new Date(message.timestamp) });
const mapContact = (contact: ApiContact): ChatContact => ({ ...contact, chat: contact.chat ? mapChat(contact.chat) : undefined });

export const getChatId = (uid1: string, uid2: string) => [uid1, uid2].sort().join("_");

export async function getOrCreateChat(
  _db: unknown,
  _myUid: string,
  otherUid: string,
  _myProfile: Pick<UserProfile, "displayName" | "role">,
  _otherProfile: ChatParticipant,
  shipmentId?: string,
): Promise<string> {
  const chat = await localApi<ApiChat>("/chats", {
    method: "POST",
    body: JSON.stringify({ otherUid, ...(shipmentId ? { shipmentId } : {}) }),
  });
  return chat.id;
}

export async function sendMessage(
  _db: unknown,
  chatId: string,
  _senderId: string,
  text: string,
  type: ChatMessageType = "text",
  metadata?: ChatMessageMetadata,
  shipmentRef?: string,
): Promise<string> {
  const message = await localApi<ApiMessage>(`/chats/${encodeURIComponent(chatId)}/messages`, {
    method: "POST",
    body: JSON.stringify({ text, type, metadata, shipmentRef }),
  });
  return message.id;
}

export async function listChats(): Promise<readonly ChatRecord[]> {
  return (await localApi<readonly ApiChat[]>("/chats")).map(mapChat);
}

export async function listChatContacts(): Promise<readonly ChatContact[]> {
  return (await localApi<readonly ApiContact[]>("/chat/contacts")).map(mapContact);
}

export async function listMessages(chatId: string): Promise<readonly ChatMessage[]> {
  return (await localApi<readonly ApiMessage[]>(`/chats/${encodeURIComponent(chatId)}/messages`)).map(mapMessage);
}

export async function markMessagesAsRead(_db: unknown, chatId: string, _recipientUid: string): Promise<void> {
  void _recipientUid;
  await localApi(`/chats/${encodeURIComponent(chatId)}/read`, { method: "PATCH" });
}

type StreamListener = (event: ChatStreamEvent) => void;
type ChatStreamSubscriber = { readonly onEvent: StreamListener; readonly onError: (error: Error) => void };
const chatStreamSubscribers = new Map<number, ChatStreamSubscriber>();
let nextChatSubscriberId = 1;
let chatStreamController: AbortController | undefined;
let chatRetryTimer: number | undefined;
let chatConnecting = false;

function scheduleChatReconnect() {
  if (!chatStreamSubscribers.size || chatRetryTimer !== undefined) return;
  chatRetryTimer = window.setTimeout(() => {
    chatRetryTimer = undefined;
    void connectChatStream();
  }, 1_500);
}

async function connectChatStream() {
  if (chatConnecting || chatStreamController || !chatStreamSubscribers.size) return;
  const initialization = firebaseInitialization();
  const user = initialization.kind === "ready" ? initialization.services.auth.currentUser : null;
  if (!user) {
    chatStreamSubscribers.forEach((subscriber) => subscriber.onError(new Error("Sign in before opening chat.")));
    scheduleChatReconnect();
    return;
  }

  chatConnecting = true;
  const connectionController = new AbortController();
  chatStreamController = connectionController;
  try {
    const response = await fetch(`${apiBase}/v1/chat/stream`, {
      headers: { Authorization: `Bearer ${await user.getIdToken()}`, Accept: "text/event-stream" },
      signal: connectionController.signal,
    });
    if (!response.ok || !response.body) throw new Error("The live chat connection could not be opened.");
    chatConnecting = false;
    // Refresh all active chat projections after reconnecting so messages sent
    // during a network interruption are not missed.
    chatStreamSubscribers.forEach((subscriber) => subscriber.onEvent({ kind: "chat_changed", chatId: "*" }));
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (chatStreamSubscribers.size && chatStreamController === connectionController) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split("\n\n");
      buffer = blocks.pop() ?? "";
      blocks.forEach((block) => {
        const data = block.split("\n").find((line) => line.startsWith("data:"))?.slice(5).trim();
        if (!data) return;
        try {
          const event = JSON.parse(data) as ChatStreamEvent;
          chatStreamSubscribers.forEach((subscriber) => subscriber.onEvent(event));
        } catch {
          // Ignore heartbeat or malformed frames and keep the stream alive.
        }
      });
    }
  } catch (error) {
    if (!connectionController.signal.aborted && chatStreamSubscribers.size) {
      const reason = error instanceof Error ? error : new Error("Live chat disconnected.");
      chatStreamSubscribers.forEach((subscriber) => subscriber.onError(reason));
    }
  } finally {
    if (chatStreamController === connectionController) chatStreamController = undefined;
    chatConnecting = false;
    scheduleChatReconnect();
  }
}

function subscribeToStream(onEvent: StreamListener, onError: (error: Error) => void): Unsubscribe {
  const subscriberId = nextChatSubscriberId++;
  chatStreamSubscribers.set(subscriberId, { onEvent, onError });
  void connectChatStream();
  return () => {
    chatStreamSubscribers.delete(subscriberId);
    if (!chatStreamSubscribers.size) {
      chatStreamController?.abort();
      chatStreamController = undefined;
      if (chatRetryTimer !== undefined) window.clearTimeout(chatRetryTimer);
      chatRetryTimer = undefined;
    }
  };
}

function subscribeWithRefresh<T>(
  read: () => Promise<T>,
  shouldRefresh: (event: ChatStreamEvent) => boolean,
  onUpdate: (value: T) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  let active = true;
  const refresh = async () => {
    try { const value = await read(); if (active) onUpdate(value); }
    catch (error) { if (active) onError(error instanceof Error ? error : new Error("Unable to refresh chat.")); }
  };
  void refresh();
  const unsubscribeStream = subscribeToStream((event) => { if (shouldRefresh(event)) void refresh(); }, onError);
  const fallback = window.setInterval(() => void refresh(), 15_000);
  return () => { active = false; unsubscribeStream(); window.clearInterval(fallback); };
}

export function subscribeToChats(_db: unknown, _uid: string, onUpdate: (chats: readonly ChatRecord[]) => void, onError: (error: Error) => void): Unsubscribe {
  return subscribeWithRefresh(listChats, () => true, onUpdate, onError);
}

export function subscribeToMessages(_db: unknown, chatId: string, onUpdate: (messages: readonly ChatMessage[]) => void, onError: (error: Error) => void): Unsubscribe {
  return subscribeWithRefresh(() => listMessages(chatId), (event) => event.chatId === chatId || event.chatId === "*", onUpdate, onError);
}

export function subscribeToChatContacts(onUpdate: (contacts: readonly ChatContact[]) => void, onError: (error: Error) => void): Unsubscribe {
  return subscribeWithRefresh(listChatContacts, () => true, onUpdate, onError);
}

export function getUnreadCount(_db: unknown, uid: string, onUpdate: (count: number) => void, onError: (error: Error) => void): Unsubscribe {
  return subscribeToChats(undefined, uid, (chats) => onUpdate(chats.reduce((total, chat) => total + chat.unreadCount, 0)), onError);
}

export async function sendSystemMessage(_db: unknown, chatId: string, text: string, shipmentRef?: string, metadata?: ChatMessageMetadata): Promise<string> {
  const message = await localApi<ApiMessage>(`/chats/${encodeURIComponent(chatId)}/system-messages`, {
    method: "POST",
    body: JSON.stringify({ text, shipmentRef, metadata }),
  });
  return message.id;
}
