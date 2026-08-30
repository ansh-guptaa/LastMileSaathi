import type { Vehicle } from "../../domain/types";
import type { VehicleInput } from "./vehicles";
import type { VehicleRecord } from "./logisticsTypes";

/** Adapts the durable fleet inventory to the optimizer's existing vehicle model. */
export const vehicleRecordToVehicle = (record: VehicleRecord): Vehicle => {
  const route = record.route;
  const current = record.currentLocation;
  const currentStop = { id: `${record.id}-current`, name: current ? "Current vehicle position" : "Route not assigned", km: 0, lat: current?.lat ?? 0, lng: current?.lng ?? 0 };
  const start = route?.start ?? currentStop;
  const end = route?.end ?? { ...currentStop, id: `${record.id}-unassigned`, name: "Route not assigned" };
  const departAt = route?.departAt ?? Date.now();
  return {
    id: record.id,
    registration: record.registration,
    type: record.type,
    carrier: record.make?.trim() || "Fleet operator",
    weightCapacityT: record.capacity.weightKg / 1_000,
    volumeCapacityM3: record.capacity.volumeM3,
    maxDetourKm: route?.maxDetourKm ?? 0,
    start,
    end,
    departAt,
    finishBy: route?.finishBy ?? departAt + 12 * 60 * 60 * 1_000,
    baseRouteKm: route?.baseRouteKm ?? 0,
    available: record.status === "available",
    ...(record.cargoBay ? { cargoBay: { interiorLengthCm: record.cargoBay.lengthCm, interiorWidthCm: record.cargoBay.widthCm, interiorHeightCm: record.cargoBay.heightCm, maxPayloadKg: record.capacity.weightKg, rearDoorWidthCm: record.cargoBay.widthCm, rearDoorHeightCm: record.cargoBay.heightCm, loadingSide: "REAR" as const, frontZoneMaxKg: record.cargoBay.frontAxleLimitKg, rearZoneMaxKg: record.cargoBay.rearAxleLimitKg } } : {}),
  };
};

export const vehicleToRecordInput = (vehicle: Vehicle, ownerId: string): VehicleInput => ({
  ownerId,
  registration: vehicle.registration,
  type: vehicle.type,
  make: vehicle.carrier,
  capacity: {
    weightKg: Math.round(vehicle.weightCapacityT * 1_000),
    volumeM3: vehicle.volumeCapacityM3,
    lengthCm: vehicle.cargoBay?.interiorLengthCm,
    widthCm: vehicle.cargoBay?.interiorWidthCm,
    heightCm: vehicle.cargoBay?.interiorHeightCm,
  },
  status: vehicle.available ? "available" : "inactive",
  route: {
    start: vehicle.start,
    end: vehicle.end,
    departAt: vehicle.departAt,
    finishBy: vehicle.finishBy,
    maxDetourKm: vehicle.maxDetourKm,
    baseRouteKm: vehicle.baseRouteKm,
  },
});
