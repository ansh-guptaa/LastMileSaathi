import { Timestamp, type Firestore, type Unsubscribe } from "firebase/firestore";
import { localApi } from "../local/api";
import { subscribeToLiveEvents } from "../local/liveEvents";
import type { ShipmentCreateInput, ShipmentLifecycle, ShipmentRecord } from "./logisticsTypes";

type ApiShipment = Omit<ShipmentRecord, "createdAt" | "updatedAt"> & { readonly createdAt: string; readonly updatedAt: string };
const toShipment = (value: ApiShipment): ShipmentRecord => ({ ...value, createdAt: Timestamp.fromDate(new Date(value.createdAt)), updatedAt: Timestamp.fromDate(new Date(value.updatedAt)) });
const subscribe = (read: () => Promise<readonly ShipmentRecord[]>, onUpdate: (items: readonly ShipmentRecord[]) => void, onError: (error: Error) => void): Unsubscribe => {
  let active = true;
  const refresh = async () => { try { const items = await read(); if (active) onUpdate(items); } catch (error) { if (active) onError(error instanceof Error ? error : new Error("Unable to read local shipments.")); } };
  void refresh(); const stop = subscribeToLiveEvents(["shipments_changed", "runs_changed"], () => void refresh(), onError);
  return () => { active = false; stop(); };
};
export const listLiveShipments = async () => (await localApi<readonly ApiShipment[]>("/shipments")).map(toShipment);
const list = listLiveShipments;
export const subscribeToLiveShipments = (onUpdate: (shipments: readonly ShipmentRecord[]) => void, onError: (error: Error) => void) => subscribe(list, onUpdate, onError);

export async function createShipment(_db: Firestore, input: ShipmentCreateInput): Promise<ShipmentRecord> { return toShipment(await localApi<ApiShipment>("/shipments", { method: "POST", body: JSON.stringify(input) })); }
export async function getShipment(_db: Firestore, shipmentId: string): Promise<ShipmentRecord | undefined> { return (await list()).find((item) => item.id === shipmentId); }
export async function updateShipment(_db: Firestore, shipmentId: string, patch: Partial<Pick<ShipmentRecord, "pickup" | "delivery" | "package" | "pricing" | "timing" | "assignment" | "label" | "documents">>): Promise<void> { await localApi<ApiShipment>(`/shipments/${shipmentId}`, { method: "PATCH", body: JSON.stringify(patch) }); }
export async function setShipmentStatus(_db: Firestore, shipmentId: string, status: ShipmentLifecycle): Promise<void> { await localApi<ApiShipment>(`/shipments/${shipmentId}`, { method: "PATCH", body: JSON.stringify({ status }) }); }
export function subscribeToShipperShipments(_db: Firestore, _shipperId: string, onUpdate: (shipments: readonly ShipmentRecord[]) => void, onError: (error: Error) => void): Unsubscribe { return subscribe(list, onUpdate, onError); }
export function subscribeToFleetShipments(_db: Firestore, _fleetOperatorId: string, onUpdate: (shipments: readonly ShipmentRecord[]) => void, onError: (error: Error) => void): Unsubscribe { return subscribe(list, onUpdate, onError); }
export function subscribeToDriverShipments(_db: Firestore, _driverId: string, onUpdate: (shipments: readonly ShipmentRecord[]) => void, onError: (error: Error) => void): Unsubscribe { return subscribe(list, onUpdate, onError); }
export function subscribeToAllShipments(_db: Firestore, onUpdate: (shipments: readonly ShipmentRecord[]) => void, onError: (error: Error) => void): Unsubscribe { return subscribe(list, onUpdate, onError); }
export function subscribeToMarketplaceShipments(_db: Firestore, onUpdate: (shipments: readonly ShipmentRecord[]) => void, onError: (error: Error) => void): Unsubscribe { return subscribe(list, onUpdate, onError); }
export function subscribeToPendingFleetShipments(_db: Firestore, onUpdate: (shipments: readonly ShipmentRecord[]) => void, onError: (error: Error) => void): Unsubscribe { return subscribe(list, onUpdate, onError); }
export async function bumpShipmentRevision(_db: Firestore, shipmentId: string): Promise<void> { await localApi<ApiShipment>(`/shipments/${shipmentId}`, { method: "PATCH", body: JSON.stringify({}) }); }
