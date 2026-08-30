import { firebaseInitialization } from "../firebase/firebaseApp";
import type { LiveEventKind, LiveLogisticsEvent } from "../firebase/realtimeLogisticsTypes";
import { localApiBaseUrl } from "./api";

export type LiveUnsubscribe = () => void;

type Listener = {
  readonly kinds: ReadonlySet<LiveEventKind>;
  readonly onEvent: (event: LiveLogisticsEvent) => void;
  readonly onError: (error: Error) => void;
};

const listeners = new Map<number, Listener>();
let nextListenerId = 1;
let controller: AbortController | undefined;
let retryTimer: number | undefined;
let connecting = false;
let connectedUserId: string | undefined;

function stopConnection() {
  controller?.abort();
  controller = undefined;
  connectedUserId = undefined;
  connecting = false;
  if (retryTimer !== undefined) window.clearTimeout(retryTimer);
  retryTimer = undefined;
}

function notifyError(error: Error) {
  listeners.forEach((listener) => listener.onError(error));
}

function scheduleReconnect(delayMs: number) {
  if (!listeners.size || retryTimer !== undefined) return;
  retryTimer = window.setTimeout(() => {
    retryTimer = undefined;
    void connect();
  }, delayMs);
}

function refreshEveryListener() {
  // A reconnect means changes may have occurred while the stream was down.
  // Replaying one subscribed kind makes every query re-read its authoritative
  // PostgreSQL projection without adding another polling connection.
  listeners.forEach((listener) => {
    const kind = listener.kinds.values().next().value as LiveEventKind | undefined;
    if (kind) listener.onEvent({ kind, at: new Date().toISOString() });
  });
}

async function connect() {
  if (connecting || controller || !listeners.size) return;
  const initialization = firebaseInitialization();
  const user = initialization.kind === "ready" ? initialization.services.auth.currentUser : null;
  if (!user) {
    notifyError(new Error("Sign in before opening live updates."));
    scheduleReconnect(2_000);
    return;
  }

  connecting = true;
  const connectionController = new AbortController();
  controller = connectionController;
  connectedUserId = user.uid;
  try {
    const token = await user.getIdToken();
    const response = await fetch(`${localApiBaseUrl}/v1/events`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "text/event-stream" },
      signal: connectionController.signal,
    });
    if (!response.ok || !response.body) throw new Error("Live updates are temporarily unavailable.");
    connecting = false;
    refreshEveryListener();

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (listeners.size && controller === connectionController) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      const frames = buffer.split("\n\n");
      buffer = frames.pop() ?? "";
      frames.forEach((frame) => {
        const line = frame.split("\n").find((item) => item.startsWith("data: "));
        if (!line) return;
        try {
          const event = JSON.parse(line.slice(6)) as LiveLogisticsEvent;
          listeners.forEach((listener) => {
            if (listener.kinds.has(event.kind)) listener.onEvent(event);
          });
        } catch {
          // Heartbeats deliberately carry no domain event.
        }
      });
    }
  } catch (reason) {
    if (connectionController.signal.aborted || !listeners.size) return;
    notifyError(reason instanceof Error ? reason : new Error("Live event stream failed."));
  } finally {
    if (controller === connectionController) {
      controller = undefined;
      connectedUserId = undefined;
    }
    connecting = false;
    scheduleReconnect(1_500);
  }
}

export function subscribeToLiveEvents(
  kinds: readonly LiveEventKind[],
  onEvent: (event: LiveLogisticsEvent) => void,
  onError: (error: Error) => void,
): LiveUnsubscribe {
  const listenerId = nextListenerId++;
  listeners.set(listenerId, { kinds: new Set(kinds), onEvent, onError });

  const initialization = firebaseInitialization();
  const currentUserId = initialization.kind === "ready" ? initialization.services.auth.currentUser?.uid : undefined;
  if (controller && connectedUserId && currentUserId && connectedUserId !== currentUserId) stopConnection();
  void connect();

  return () => {
    listeners.delete(listenerId);
    if (!listeners.size) stopConnection();
  };
}
