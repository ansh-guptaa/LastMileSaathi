import { Timestamp, type Firestore, type Unsubscribe } from "firebase/firestore";
import { localApi } from "../local/api";
import { subscribeToLiveEvents } from "../local/liveEvents";
import type { AppNotification } from "./logisticsTypes";

type ApiNotification = Omit<AppNotification, "createdAt"> & { readonly createdAt: string };
const toNotification = (value: ApiNotification): AppNotification => ({ ...value, createdAt: Timestamp.fromDate(new Date(value.createdAt)) });
export type NotificationInput = Omit<AppNotification, "id" | "createdAt" | "read">;
export async function createNotification(_db: Firestore, input: NotificationInput): Promise<string> { return (await localApi<ApiNotification>("/notifications", { method: "POST", body: JSON.stringify(input) })).id; }
export async function markNotificationRead(_db: Firestore, notificationId: string): Promise<void> { await localApi<ApiNotification>(`/notifications/${notificationId}`, { method: "PATCH", body: JSON.stringify({ read: true }) }); }
export function subscribeToNotifications(_db: Firestore, _recipientId: string, onUpdate: (items: readonly AppNotification[]) => void, onError: (error: Error) => void): Unsubscribe { let active = true; const refresh = async () => { try { const items = (await localApi<readonly ApiNotification[]>("/notifications")).map(toNotification); if (active) onUpdate(items); } catch (error) { if (active) onError(error instanceof Error ? error : new Error("Unable to read notifications.")); } }; void refresh(); const stop = subscribeToLiveEvents(["notifications_changed", "shipments_changed"], () => void refresh(), onError); return () => { active = false; stop(); }; }
