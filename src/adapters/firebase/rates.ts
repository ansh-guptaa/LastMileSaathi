import { Timestamp, type Firestore, type Unsubscribe } from "firebase/firestore";
import { localApi } from "../local/api";
import { subscribeToLiveEvents } from "../local/liveEvents";
import type { RateCard } from "./logisticsTypes";

type ApiRateCard = Omit<RateCard, "createdAt" | "updatedAt"> & { readonly createdAt: string; readonly updatedAt: string };
const asRate = (value: ApiRateCard): RateCard => ({ ...value, createdAt: Timestamp.fromDate(new Date(value.createdAt)), updatedAt: Timestamp.fromDate(new Date(value.updatedAt)) });
export type RateCardInput = Omit<RateCard, "id" | "createdAt" | "updatedAt">;

export async function createRateCard(_db: Firestore, input: RateCardInput): Promise<string> {
  return (await localApi<ApiRateCard>("/rates", { method: "POST", body: JSON.stringify(input) })).id;
}

export async function updateRateCard(_db: Firestore, rateId: string, patch: Partial<Omit<RateCardInput, "fleetOperatorId">>): Promise<void> {
  await localApi<ApiRateCard>(`/rates/${rateId}`, { method: "PATCH", body: JSON.stringify(patch) });
}

export function subscribeToRateCards(_db: Firestore, _fleetOperatorId: string, onUpdate: (items: readonly RateCard[]) => void, onError: (error: Error) => void): Unsubscribe {
  let active = true;
  const refresh = async () => { try { const items = (await localApi<readonly ApiRateCard[]>("/rates")).map(asRate); if (active) onUpdate(items); } catch (error) { if (active) onError(error instanceof Error ? error : new Error("Unable to load rate cards.")); } };
  void refresh(); const stop = subscribeToLiveEvents(["rates_changed"], () => void refresh(), onError);
  return () => { active = false; stop(); };
}
