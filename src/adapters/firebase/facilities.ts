import { Timestamp } from "firebase/firestore";
import { localApi } from "../local/api";
import { subscribeToLiveEvents, type LiveUnsubscribe } from "../local/liveEvents";
import type { LiveDockDoor, LiveFacility, LiveFacilityAppointment } from "./realtimeLogisticsTypes";

type ApiTime = string;
type ApiFacility = Omit<LiveFacility, "createdAt"> & { readonly createdAt: ApiTime };
type ApiAppointment = Omit<LiveFacilityAppointment, "requestedWindow" | "confirmedWindow" | "expectedArrival" | "actualArrival" | "checkInAt" | "serviceStartedAt" | "serviceCompletedAt" | "departedAt" | "updatedAt"> & {
  readonly requestedWindow: { readonly start: ApiTime; readonly end: ApiTime }; readonly confirmedWindow?: { readonly start: ApiTime; readonly end: ApiTime }; readonly expectedArrival: ApiTime; readonly actualArrival?: ApiTime; readonly checkInAt?: ApiTime; readonly serviceStartedAt?: ApiTime; readonly serviceCompletedAt?: ApiTime; readonly departedAt?: ApiTime; readonly updatedAt: ApiTime;
};
const stamp = (value: string) => Timestamp.fromDate(new Date(value));
const mapFacility = (item: ApiFacility): LiveFacility => ({ ...item, createdAt: stamp(item.createdAt) });
const mapAppointment = (item: ApiAppointment): LiveFacilityAppointment => ({ ...item, requestedWindow: { start: stamp(item.requestedWindow.start), end: stamp(item.requestedWindow.end) }, confirmedWindow: item.confirmedWindow ? { start: stamp(item.confirmedWindow.start), end: stamp(item.confirmedWindow.end) } : undefined, expectedArrival: stamp(item.expectedArrival), actualArrival: item.actualArrival ? stamp(item.actualArrival) : undefined, checkInAt: item.checkInAt ? stamp(item.checkInAt) : undefined, serviceStartedAt: item.serviceStartedAt ? stamp(item.serviceStartedAt) : undefined, serviceCompletedAt: item.serviceCompletedAt ? stamp(item.serviceCompletedAt) : undefined, departedAt: item.departedAt ? stamp(item.departedAt) : undefined, updatedAt: stamp(item.updatedAt) });

export const listFacilities = async () => (await localApi<readonly ApiFacility[]>("/facilities")).map(mapFacility);
export const listDockDoors = (facilityId: string) => localApi<readonly LiveDockDoor[]>(`/facilities/${facilityId}/docks`);
export const listFacilityAppointments = async (facilityId: string) => (await localApi<readonly ApiAppointment[]>(`/facilities/${facilityId}/appointments`)).map(mapAppointment);
export async function createLiveFacilityAppointment(facilityId: string, input: { readonly shipmentIds: readonly string[]; readonly type: "PICKUP" | "DELIVERY"; readonly requestedWindow: { readonly start: Date; readonly end: Date }; readonly expectedArrival: Date; readonly runId?: string; readonly vehicleId?: string; readonly driverId?: string }) {
  return mapAppointment(await localApi<ApiAppointment>(`/facilities/${facilityId}/appointments`, { method: "POST", body: JSON.stringify({ ...input, requestedWindow: { start: input.requestedWindow.start.toISOString(), end: input.requestedWindow.end.toISOString() }, expectedArrival: input.expectedArrival.toISOString() }) }));
}
export async function updateLiveFacilityAppointment(facilityId: string, appointmentId: string, patch: Record<string, unknown>) { return mapAppointment(await localApi<ApiAppointment>(`/facilities/${facilityId}/appointments/${appointmentId}`, { method: "PATCH", body: JSON.stringify(patch) })); }

function subscribeQuery<T>(kinds: Parameters<typeof subscribeToLiveEvents>[0], read: () => Promise<T>, onUpdate: (value: T) => void, onError: (error: Error) => void): LiveUnsubscribe {
  let active = true; const refresh = async () => { try { const value = await read(); if (active) onUpdate(value); } catch (reason) { if (active) onError(reason instanceof Error ? reason : new Error("Unable to load live warehouse data.")); } }; void refresh(); const unsubscribe = subscribeToLiveEvents(kinds, () => void refresh(), onError); return () => { active = false; unsubscribe(); };
}
export const subscribeToFacilities = (onUpdate: (items: readonly LiveFacility[]) => void, onError: (error: Error) => void) => subscribeQuery(["facilities_changed"], listFacilities, onUpdate, onError);
export const subscribeToDockDoors = (facilityId: string, onUpdate: (items: readonly LiveDockDoor[]) => void, onError: (error: Error) => void) => subscribeQuery(["facilities_changed", "appointments_changed"], () => listDockDoors(facilityId), onUpdate, onError);
export const subscribeToFacilityAppointments = (facilityId: string, onUpdate: (items: readonly LiveFacilityAppointment[]) => void, onError: (error: Error) => void) => subscribeQuery(["appointments_changed"], () => listFacilityAppointments(facilityId), onUpdate, onError);
