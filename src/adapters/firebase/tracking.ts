import { Timestamp, type Firestore, type Unsubscribe } from "firebase/firestore";
import { localApi } from "../local/api";
import { subscribeToLiveEvents } from "../local/liveEvents";
import type { ShipmentLifecycle, TrackingEvent } from "./logisticsTypes";

type ApiTracking = Omit<TrackingEvent, "timestamp"> & { readonly timestamp: string };
const toEvent = (value: ApiTracking): TrackingEvent => ({ ...value, timestamp: Timestamp.fromDate(new Date(value.timestamp)) });
export interface TrackingEventInput { readonly status: ShipmentLifecycle; readonly location: TrackingEvent["location"]; readonly description: string; readonly updatedBy: string; readonly role: TrackingEvent["role"]; readonly photoUrl?: string; readonly signatureUrl?: string; }
export async function appendLiveTrackingEvent(shipmentId: string, input: Omit<TrackingEventInput, "updatedBy" | "role">): Promise<string> {
  const event = await localApi<ApiTracking>(`/shipments/${shipmentId}/tracking`, { method: "POST", body: JSON.stringify(input) });
  return event.id;
}
export async function appendTrackingEvent(_db: Firestore, shipmentId: string, input: TrackingEventInput): Promise<string> {
  const event = await localApi<ApiTracking>(`/shipments/${shipmentId}/tracking`, { method: "POST", body: JSON.stringify(input) });
  return event.id;
}
export function subscribeToTracking(_db: Firestore, shipmentId: string, onUpdate: (events: readonly TrackingEvent[]) => void, onError: (error: Error) => void): Unsubscribe {
  let active = true; const refresh = async () => { try { const events = (await localApi<readonly ApiTracking[]>(`/shipments/${shipmentId}/tracking`)).map(toEvent); if (active) onUpdate(events); } catch (error) { if (active) onError(error instanceof Error ? error : new Error("Unable to read tracking events.")); } }; void refresh(); const stop = subscribeToLiveEvents(["shipments_changed", "runs_changed"], () => void refresh(), onError); return () => { active = false; stop(); };
}
export const localTrackingTimestamp = (): Timestamp => Timestamp.now();
