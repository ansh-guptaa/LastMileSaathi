import { Timestamp, type Firestore, type Unsubscribe } from "firebase/firestore";
import type { FacilityAppointment } from "../../domain/facility";
import { localApi } from "../local/api";
import { subscribeToLiveEvents } from "../local/liveEvents";
import type { WarehouseAppointmentRecord } from "./logisticsTypes";

type ApiAppointment = Omit<WarehouseAppointmentRecord, "createdAt" | "updatedAt"> & { readonly createdAt: string; readonly updatedAt: string };
const toAppointment = (value: ApiAppointment): WarehouseAppointmentRecord => { const { createdAt, updatedAt, ...record } = value; return { ...record, createdAt: Timestamp.fromDate(new Date(createdAt)), updatedAt: Timestamp.fromDate(new Date(updatedAt)) }; };
export type WarehouseAppointmentInput = Omit<WarehouseAppointmentRecord, "id" | "createdAt" | "updatedAt">;
export async function createWarehouseAppointment(_db: Firestore, shipmentId: string, appointment: Omit<FacilityAppointment, "id" | "shipmentIds" | "createdAt" | "updatedAt">): Promise<string> { return (await localApi<ApiAppointment>(`/shipments/${shipmentId}/appointments`, { method: "POST", body: JSON.stringify(appointment) })).id; }
export async function updateWarehouseAppointment(_db: Firestore, shipmentId: string, appointmentId: string, patch: Partial<Omit<WarehouseAppointmentInput, "shipmentId">>): Promise<void> { await localApi<ApiAppointment>(`/shipments/${shipmentId}/appointments/${appointmentId}`, { method: "PATCH", body: JSON.stringify(patch) }); }
export function subscribeToWarehouseAppointments(_db: Firestore, shipmentId: string, onUpdate: (items: readonly WarehouseAppointmentRecord[]) => void, onError: (error: Error) => void): Unsubscribe { let active = true; const refresh = async () => { try { const items = (await localApi<readonly ApiAppointment[]>(`/shipments/${shipmentId}/appointments`)).map(toAppointment); if (active) onUpdate(items); } catch (error) { if (active) onError(error instanceof Error ? error : new Error("Unable to read warehouse appointments.")); } }; void refresh(); const stop = subscribeToLiveEvents(["appointments_changed", "shipments_changed"], () => void refresh(), onError); return () => { active = false; stop(); }; }
