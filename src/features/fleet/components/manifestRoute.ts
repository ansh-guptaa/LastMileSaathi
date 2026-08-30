import type { Bundle, LoadRequest, Location, TripStop } from "../../../domain/types";

const completed = new Set(["delivered", "cancelled"]);
const alreadyCollected = new Set(["picked_up", "in_transit", "at_hub", "out_for_delivery", "rto"]);

const distanceKm = (first: Location, second: Location) => {
  const lat = (first.lat + second.lat) * Math.PI / 360;
  const y = (second.lat - first.lat) * 111;
  const x = (second.lng - first.lng) * 111 * Math.cos(lat);
  return Math.round(Math.hypot(x, y));
};

const stopKey = (loadId: string, kind: "pickup" | "delivery") => `${loadId}:${kind}`;

/** Builds the map from current shipment state, never from stale fixture stops. */
export function buildManifestRouteBundle(shipments: readonly LoadRequest[], base?: Bundle): Bundle {
  const active = shipments.filter((shipment) => !completed.has(shipment.lifecycleStatus ?? shipment.status));
  const desired = new Map<string, { readonly load: LoadRequest; readonly kind: "pickup" | "delivery"; readonly location: Location }>();
  active.forEach((load) => {
    const lifecycle = load.lifecycleStatus ?? load.status;
    if (!alreadyCollected.has(lifecycle)) desired.set(stopKey(load.id, "pickup"), { load, kind: "pickup", location: load.pickup });
    // An RTO returns to the pickup address; every other active shipment keeps
    // its current delivery address as the outstanding drop point.
    desired.set(stopKey(load.id, "delivery"), { load, kind: "delivery", location: lifecycle === "rto" ? load.pickup : load.delivery });
  });

  const ordered: Array<{ readonly load: LoadRequest; readonly kind: "pickup" | "delivery"; readonly location: Location }> = [];
  base?.stops.forEach((stop) => {
    if (!stop.loadId || (stop.kind !== "pickup" && stop.kind !== "delivery")) return;
    const key = stopKey(stop.loadId, stop.kind);
    const current = desired.get(key);
    if (current) { ordered.push(current); desired.delete(key); }
  });
  // Newly created or edited shipments may not exist in the old optimizer
  // bundle. Append their live pickup/drop locations instead of omitting them.
  active.forEach((load) => {
    (["pickup", "delivery"] as const).forEach((kind) => {
      const key = stopKey(load.id, kind); const current = desired.get(key);
      if (current) { ordered.push(current); desired.delete(key); }
    });
  });

  let previous: Location | undefined;
  const stops: TripStop[] = ordered.map(({ load, kind, location }, index) => {
    const legKm = previous ? distanceKm(previous, location) : 0;
    previous = location;
    return { id: `live-map-${load.id}-${kind}`, kind, location, loadId: load.id, plannedAt: Date.now() + index * 60_000, weightAfterT: 0, volumeAfterM3: 0, legKm };
  });
  const totalKm = stops.reduce((sum, stop) => sum + stop.legKm, 0);
  return {
    id: base?.id ?? `live-manifest-${active.map((load) => load.id).join("-")}`,
    loadIds: active.map((load) => load.id), stops, totalKm,
    detourKm: base?.detourKm ?? 0,
    revenue: active.reduce((sum, load) => sum + load.referenceDedicatedPrice, 0),
    carrierCost: base?.carrierCost ?? 0,
    contribution: base?.contribution ?? 0,
    recoveredCapacityKm: base?.recoveredCapacityKm ?? 0,
    serviceSlackMinutes: base?.serviceSlackMinutes ?? 0,
    objectiveValue: base?.objectiveValue ?? 0,
    explanations: base?.explanations.filter((item) => active.some((load) => load.id === item.loadId)) ?? [],
  };
}
