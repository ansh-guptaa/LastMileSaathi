import { Timestamp } from "firebase/firestore";
import { localApi } from "../local/api";
import { subscribeToLiveEvents } from "../local/liveEvents";
import type { LiveLoadPlan } from "./realtimeLogisticsTypes";

type ApiLoadPlan = Omit<LiveLoadPlan, "createdAt"> & { readonly createdAt: string };
const map = (item: ApiLoadPlan): LiveLoadPlan => ({ ...item, createdAt: Timestamp.fromDate(new Date(item.createdAt)) });
export const listLiveLoadPlans = async (vehicleId: string) => (await localApi<readonly ApiLoadPlan[]>(`/load-plans/${vehicleId}`)).map(map);
export const saveLiveLoadPlan = async (plan: Omit<LiveLoadPlan, "id" | "version" | "createdAt">) => map(await localApi<ApiLoadPlan>("/load-plans", { method: "POST", body: JSON.stringify(plan) }));
export function subscribeToLiveLoadPlans(vehicleId: string, onUpdate: (items: readonly LiveLoadPlan[]) => void, onError: (error: Error) => void) { let active = true; const refresh = async () => { try { const items = await listLiveLoadPlans(vehicleId); if (active) onUpdate(items); } catch (reason) { if (active) onError(reason instanceof Error ? reason : new Error("Unable to load physical plans.")); } }; void refresh(); const stop = subscribeToLiveEvents(["load_plans_changed"], () => void refresh(), onError); return () => { active = false; stop(); }; }
