import { Timestamp } from "firebase/firestore";
import { localApi } from "../local/api";
import { subscribeToLiveEvents } from "../local/liveEvents";
import type { LiveOpportunityCorridor, LiveRouteIntent } from "./realtimeLogisticsTypes";

type ApiOpportunity = Omit<LiveOpportunityCorridor, "updatedAt"> & { readonly updatedAt: string };
const map = (item: ApiOpportunity): LiveOpportunityCorridor => ({ ...item, updatedAt: Timestamp.fromDate(new Date(item.updatedAt)) });
export const listLiveOpportunities = async () => (await localApi<readonly ApiOpportunity[]>("/opportunities")).map(map);
export function subscribeToLiveOpportunities(onUpdate: (items: readonly LiveOpportunityCorridor[]) => void, onError: (error: Error) => void) { let active = true; const refresh = async () => { try { const items = await listLiveOpportunities(); if (active) onUpdate(items); } catch (reason) { if (active) onError(reason instanceof Error ? reason : new Error("Unable to load corridor intelligence.")); } }; void refresh(); const stop = subscribeToLiveEvents(["opportunities_changed", "shipments_changed", "vehicles_changed"], () => void refresh(), onError); return () => { active = false; stop(); }; }

type ApiRouteIntent = Omit<LiveRouteIntent, "validUntil" | "createdAt" | "updatedAt"> & { readonly validUntil: string; readonly createdAt: string; readonly updatedAt: string };
const mapIntent = (item: ApiRouteIntent): LiveRouteIntent => ({ ...item, matchedShipmentIds: item.matchedShipmentIds ?? [], validUntil: Timestamp.fromDate(new Date(item.validUntil)), createdAt: Timestamp.fromDate(new Date(item.createdAt)), updatedAt: Timestamp.fromDate(new Date(item.updatedAt)) });
export const listLiveRouteIntents = async () => (await localApi<readonly ApiRouteIntent[]>("/route-intents")).map(mapIntent);
export const prepareLiveRouteIntent = async (corridorId: string, vehicleId: string) => mapIntent(await localApi<ApiRouteIntent>(`/opportunities/${encodeURIComponent(corridorId)}/prepare`, { method: "POST", body: JSON.stringify({ vehicleId, validHours: 48 }) }));
export function subscribeToLiveRouteIntents(onUpdate: (items: readonly LiveRouteIntent[]) => void, onError: (error: Error) => void) { let active = true; const refresh = async () => { try { const items = await listLiveRouteIntents(); if (active) onUpdate(items); } catch (reason) { if (active) onError(reason instanceof Error ? reason : new Error("Unable to load prepared corridors.")); } }; void refresh(); const stop = subscribeToLiveEvents(["opportunities_changed", "shipments_changed", "vehicles_changed"], () => void refresh(), onError); return () => { active = false; stop(); }; }
