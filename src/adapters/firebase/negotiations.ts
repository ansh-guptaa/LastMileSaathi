import { Timestamp, type Firestore, type Unsubscribe } from "firebase/firestore";
import { localApi } from "../local/api";
import { subscribeToLiveEvents } from "../local/liveEvents";
import type { NegotiationRecord } from "./logisticsTypes";

type ApiNegotiation = Omit<NegotiationRecord, "createdAt" | "respondedAt"> & { readonly createdAt: string; readonly respondedAt?: string };
const toNegotiation = (value: ApiNegotiation): NegotiationRecord => {
  const { createdAt, respondedAt, ...record } = value;
  return { ...record, createdAt: Timestamp.fromDate(new Date(createdAt)), ...(respondedAt ? { respondedAt: Timestamp.fromDate(new Date(respondedAt)) } : {}) };
};
export type NegotiationInput = Omit<NegotiationRecord, "id" | "shipmentId" | "createdAt" | "respondedAt">;
export async function createNegotiation(_db: Firestore, shipmentId: string, input: NegotiationInput): Promise<string> { return (await localApi<ApiNegotiation>(`/shipments/${shipmentId}/negotiations`, { method: "POST", body: JSON.stringify(input) })).id; }
export const proposeNegotiation = createNegotiation;
export async function respondToNegotiation(_db: Firestore, shipmentId: string, negotiationId: string, response: Pick<NegotiationRecord, "status" | "counterValue" | "message">): Promise<void> { await localApi<ApiNegotiation>(`/shipments/${shipmentId}/negotiations/${negotiationId}`, { method: "PATCH", body: JSON.stringify(response) }); }
export function subscribeToNegotiations(_db: Firestore, shipmentId: string, onUpdate: (items: readonly NegotiationRecord[]) => void, onError: (error: Error) => void): Unsubscribe {
  let active = true;
  const refresh = async () => { try { const items = (await localApi<readonly ApiNegotiation[]>(`/shipments/${shipmentId}/negotiations`)).map(toNegotiation); if (active) onUpdate(items); } catch (error) { if (active) onError(error instanceof Error ? error : new Error("Unable to load local quotes.")); } };
  void refresh(); const stop = subscribeToLiveEvents(["shipments_changed", "notifications_changed"], () => void refresh(), onError);
  return () => { active = false; stop(); };
}
