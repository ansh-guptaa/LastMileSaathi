import { localApi } from "../local/api";
import { subscribeToLiveEvents } from "../local/liveEvents";

export interface DispatchStop {
  readonly stopId: string;
  readonly type: "PICKUP" | "DELIVERY";
  readonly shipmentId: string;
  readonly address: { readonly lat: number; readonly lng: number; readonly formattedAddress: string; readonly city: string };
  readonly legDistanceKm: number;
}

export interface DispatchVehiclePlan {
  readonly id: string;
  readonly vehicleId: string;
  readonly fleetOperatorId: string;
  readonly driverId?: string;
  readonly registration: string;
  readonly shipmentIds: readonly string[];
  readonly stops: readonly DispatchStop[];
  readonly totalDistanceKm: number;
  readonly weightUtilizationPct: number;
  readonly volumeUtilizationPct: number;
}

export interface LiveDispatchPlan {
  readonly id: string;
  readonly ownerId: string;
  readonly status: "DRAFT" | "PLANNED" | "CONFIRMED" | "CANCELLED";
  readonly vehiclePlans: readonly DispatchVehiclePlan[];
  readonly unassignedShipmentIds: readonly string[];
  readonly metrics: { readonly shipmentsConsidered: number; readonly shipmentsAssigned: number; readonly vehiclesConsidered: number; readonly vehiclesUsed: number };
  readonly createdAt: string;
  readonly updatedAt: string;
}

export const listLiveDispatchPlans = () => localApi<readonly LiveDispatchPlan[]>("/dispatch/plans");
export const suggestLiveDispatchPlan = () => localApi<LiveDispatchPlan>("/dispatch/suggest", { method: "POST" });
export const confirmLiveDispatchPlan = (planId: string) => localApi<{ readonly id: string; readonly status: "CONFIRMED"; readonly runs: readonly { readonly id: string; readonly vehicleId: string; readonly shipmentIds: readonly string[] }[] }>(`/dispatch/plans/${planId}/confirm`, { method: "POST" });

export function subscribeToLiveDispatchPlans(
  onUpdate: (plans: readonly LiveDispatchPlan[]) => void,
  onError: (error: Error) => void,
) {
  let active = true;
  const refresh = async () => {
    try {
      const plans = await listLiveDispatchPlans();
      if (active) onUpdate(plans);
    } catch (reason) {
      if (active) onError(reason instanceof Error ? reason : new Error("Unable to load live dispatch plans."));
    }
  };
  void refresh();
  const stop = subscribeToLiveEvents(
    ["dispatch_plans_changed", "shipments_changed", "vehicles_changed", "runs_changed"],
    () => void refresh(),
    onError,
  );
  return () => { active = false; stop(); };
}
