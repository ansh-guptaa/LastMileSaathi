import { localApi } from "../local/api";
import { subscribeToLiveEvents } from "../local/liveEvents";
import type { LiveImpactLedger } from "./realtimeLogisticsTypes";

export interface LiveImpactSummary { readonly baselineDistanceKm: number; readonly actualDistanceKm: number; readonly emptyKmReduced: number; readonly emptyKmReductionPct: number; readonly carbonKgAvoided: number; readonly carrierContribution: number; readonly totalSpend: number; readonly onTimeDeliveryPct: number; readonly completedRuns: number }
export interface LiveImpactResponse { readonly entries: readonly (Omit<LiveImpactLedger, "createdAt"> & { readonly createdAt: string })[]; readonly summary: LiveImpactSummary }
export const getLiveImpact = (userId: string) => localApi<LiveImpactResponse>(`/impact/${userId}`);
export function subscribeToLiveImpact(userId: string, onUpdate: (value: LiveImpactResponse) => void, onError: (error: Error) => void) { let active = true; const refresh = async () => { try { const value = await getLiveImpact(userId); if (active) onUpdate(value); } catch (reason) { if (active) onError(reason instanceof Error ? reason : new Error("Unable to load impact ledger.")); } }; void refresh(); const stop = subscribeToLiveEvents(["impact_changed", "runs_changed", "shipments_changed"], () => void refresh(), onError); return () => { active = false; stop(); }; }
