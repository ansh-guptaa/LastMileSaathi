import { Timestamp, type Firestore, type Unsubscribe } from "firebase/firestore";
import { localApi } from "../local/api";
import { subscribeToLiveEvents } from "../local/liveEvents";
import type { VehicleRecord } from "./logisticsTypes";

type ApiVehicle = Omit<VehicleRecord, "createdAt" | "updatedAt" | "currentLocation"> & { readonly createdAt: string; readonly updatedAt: string; readonly currentLocation?: Omit<NonNullable<VehicleRecord["currentLocation"]>, "updatedAt"> & { readonly updatedAt: string } };
const toVehicle = (value: ApiVehicle): VehicleRecord => {
  const { createdAt, updatedAt, currentLocation, ...record } = value;
  return { ...record, createdAt: Timestamp.fromDate(new Date(createdAt)), updatedAt: Timestamp.fromDate(new Date(updatedAt)), ...(currentLocation ? { currentLocation: { lat: currentLocation.lat, lng: currentLocation.lng, updatedAt: Timestamp.fromDate(new Date(currentLocation.updatedAt)) } } : {}) };
};
export type VehicleInput = Omit<VehicleRecord, "id" | "createdAt" | "updatedAt">;
export async function createVehicle(_db: Firestore, input: VehicleInput): Promise<string> { return (await localApi<ApiVehicle>("/vehicles", { method: "POST", body: JSON.stringify(input) })).id; }
export async function updateVehicle(_db: Firestore, vehicleId: string, patch: Partial<Omit<VehicleInput, "ownerId">>): Promise<void> { await localApi<ApiVehicle>(`/vehicles/${vehicleId}`, { method: "PATCH", body: JSON.stringify(patch) }); }
export async function deleteVehicle(_db: Firestore, vehicleId: string): Promise<void> { await localApi<void>(`/vehicles/${vehicleId}`, { method: "DELETE" }); }
export const listLiveVehicles = async () => (await localApi<readonly ApiVehicle[]>("/vehicles")).map(toVehicle);
export function subscribeToLiveVehicles(onUpdate: (vehicles: readonly VehicleRecord[]) => void, onError: (error: Error) => void): Unsubscribe {
  let active = true;
  const refresh = async () => { try { const vehicles = await listLiveVehicles(); if (active) onUpdate(vehicles); } catch (error) { if (active) onError(error instanceof Error ? error : new Error("Unable to read local vehicles.")); } };
  void refresh();
  const stop = subscribeToLiveEvents(["vehicles_changed", "runs_changed"], () => void refresh(), onError);
  return () => { active = false; stop(); };
}
export function subscribeToVehicles(_db: Firestore, _ownerId: string, onUpdate: (vehicles: readonly VehicleRecord[]) => void, onError: (error: Error) => void): Unsubscribe {
  return subscribeToLiveVehicles(onUpdate, onError);
}
