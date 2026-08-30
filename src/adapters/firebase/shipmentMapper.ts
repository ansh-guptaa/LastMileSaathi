import type { LoadRequest, Location } from "../../domain/types";
import type { ShipmentContactAddress, ShipmentCreateInput, ShipmentLifecycle, ShipmentRecord } from "./logisticsTypes";

const lifecycleToLoadStatus: Readonly<Record<ShipmentLifecycle, LoadRequest["status"]>> = {
  draft: "open", manifested: "open", pickup_scheduled: "accepted", pickup_confirmed: "planned", picked_up: "picked_up", in_transit: "picked_up", at_hub: "picked_up", out_for_delivery: "picked_up", delivered: "delivered", cancelled: "cancelled", rto: "cancelled", exception: "proposed",
};

/** Keeps the established UI status model in sync with the production lifecycle. */
export const lifecycleToLegacyLoadStatus = (status: ShipmentLifecycle): LoadRequest["status"] =>
  lifecycleToLoadStatus[status];

const addressFromLocation = (location: Location, contactName = "Dispatch contact", contactPhone = "0000000000", instructions?: string): ShipmentContactAddress => ({
  line1: location.address?.line1 ?? location.name,
  line2: location.address?.line2,
  landmark: location.address?.landmark,
  city: location.address?.city ?? location.name,
  state: location.address?.state ?? "India",
  pincode: location.address?.pincode ?? "000000",
  country: "IN",
  lat: location.lat,
  lng: location.lng,
  formattedAddress: location.address?.formattedAddress ?? location.name,
  placeId: location.address?.placeId,
  contactName,
  contactPhone,
  instructions,
});

const epoch = (value: { toMillis(): number } | undefined) => value?.toMillis() ?? Date.now();

export function shipmentToLoad(record: ShipmentRecord): LoadRequest {
  const pickup: Location = { id: `${record.id}-pickup`, name: record.pickup.formattedAddress, km: 0, lat: record.pickup.lat, lng: record.pickup.lng, address: record.pickup };
  const delivery: Location = { id: `${record.id}-delivery`, name: record.delivery.formattedAddress, km: Math.round(Math.hypot((record.delivery.lat - record.pickup.lat) * 111, (record.delivery.lng - record.pickup.lng) * 103)), lat: record.delivery.lat, lng: record.delivery.lng, address: record.delivery };
  const pickupStart = Date.parse(`${record.timing.requestedPickupDate}T09:00:00+05:30`);
  const pickupEnd = pickupStart + 3 * 60 * 60_000;
  const deliveryStart = record.timing.estimatedDeliveryDate ? Date.parse(`${record.timing.estimatedDeliveryDate}T09:00:00+05:30`) : pickupEnd + 24 * 60 * 60_000;
  return {
    id: record.id,
    backendId: record.id,
    shipperId: record.shipperId,
    fleetOperatorId: record.assignment.fleetOperatorId,
    vehicleId: record.assignment.vehicleId,
    runId: (record.assignment as ShipmentRecord["assignment"] & { readonly runId?: string }).runId,
    awbNumber: record.awbNumber,
    lifecycleStatus: record.status,
    shipper: record.pickup.contactName,
    commodity: record.package.description,
    cargoClass: record.package.hazmat ? "hazmat" : record.package.fragile ? "fragile" : "general",
    pickup,
    delivery,
    weightT: record.package.weightKg / 1000,
    volumeM3: record.package.lengthCm * record.package.widthCm * record.package.heightCm * record.package.quantity / 1_000_000,
    pickupWindow: { start: pickupStart, end: pickupEnd },
    deliveryWindow: { start: deliveryStart, end: deliveryStart + 4 * 60 * 60_000 },
    pickupServiceMin: 20,
    deliveryServiceMin: 20,
    referenceDedicatedPrice: record.pricing.agreedPrice ?? record.pricing.estimatedCost,
    status: lifecycleToLegacyLoadStatus(record.status),
    priority: 3,
    contactName: record.pickup.contactName,
    contactPhone: record.pickup.contactPhone,
    deliveryRemark: record.delivery.instructions,
  };
}

export function loadToShipmentInput(load: LoadRequest, shipperId: string): ShipmentCreateInput {
  const pickup = addressFromLocation(load.pickup, load.contactName ?? load.shipper, load.contactPhone, undefined);
  const delivery = addressFromLocation(load.delivery, load.contactName ?? "Delivery contact", load.contactPhone ?? "0000000000", load.deliveryRemark);
  return {
    shipperId,
    status: "manifested",
    pickup,
    delivery,
    package: {
      type: load.weightT >= 5 ? "bulk" : "parcel",
      weightKg: Math.round(load.weightT * 1000),
      lengthCm: load.cargoUnits?.[0]?.lengthCm ?? 100,
      widthCm: load.cargoUnits?.[0]?.widthCm ?? 100,
      heightCm: load.cargoUnits?.[0]?.heightCm ?? Math.max(20, Math.round(load.volumeM3 * 10)),
      declaredValue: load.referenceDedicatedPrice,
      description: load.commodity,
      fragile: load.cargoClass === "fragile",
      hazmat: load.cargoClass === "hazmat",
      quantity: load.cargoUnits?.reduce((total, unit) => total + unit.quantity, 0) ?? 1,
      hsn: undefined,
    },
    pricing: { estimatedCost: load.referenceDedicatedPrice, paymentMode: "credit" },
    timing: {
      requestedPickupDate: new Date(load.pickupWindow.start).toISOString().slice(0, 10),
      requestedPickupSlot: "custom",
      estimatedDeliveryDate: new Date(load.deliveryWindow.end).toISOString().slice(0, 10),
    },
    assignment: {},
  };
}

export const shipmentCreatedAt = (record: ShipmentRecord) => epoch(record.createdAt);
