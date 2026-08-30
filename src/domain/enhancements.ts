import { analyzeBackhaul } from "./optimizer";
import type { Bundle, LoadExplanation, LoadRequest, RejectionCode, Vehicle } from "./types";

export interface ConstraintFitItem {
  readonly label: string;
  readonly detail: string;
}

/** Human-readable evidence only; it is deliberately not an optimizer score. */
export function constraintFitSummary(bundle: Bundle, loads: readonly LoadRequest[], vehicle: Vehicle): readonly ConstraintFitItem[] {
  const selected = loads.filter((load) => bundle.loadIds.includes(load.id));
  const peakWeight = Math.max(0, ...bundle.stops.map((stop) => stop.weightAfterT));
  const peakVolume = Math.max(0, ...bundle.stops.map((stop) => stop.volumeAfterM3));
  const physical = selected.some((load) => load.cargoUnits?.length);
  return [
    { label: "Route and time windows", detail: "Pickup, delivery, and driver horizon were feasible in the selected sequence." },
    { label: "Capacity remaining", detail: `${(vehicle.weightCapacityT - peakWeight).toFixed(1)} t weight and ${(vehicle.volumeCapacityM3 - peakVolume).toFixed(1)} m³ volume remain at peak load.` },
    { label: "Incremental detour", detail: `${bundle.detourKm.toFixed(1)} km beyond the planned ${vehicle.baseRouteKm} km return leg.` },
    { label: "Cargo and body", detail: `All selected cargo passed the current vehicle/body compatibility rules for this ${vehicle.type}.` },
    { label: "Physical plan", detail: physical ? "Detailed package geometry was evaluated for the selected cargo." : "Aggregate cargo has no package geometry; physical placement is not modeled." },
    { label: "Modeled contribution", detail: `₹${bundle.contribution.toLocaleString("en-IN")} remains after the local modeled operating and handling costs.` },
  ];
}

export interface RejectionSuggestion { readonly title: string; readonly detail: string; }

const reasonLabel: Record<RejectionCode, string> = {
  CAPACITY_EXCEEDED: "Capacity limit", DELIVERY_WINDOW_VIOLATION: "Delivery window", PICKUP_WINDOW_VIOLATION: "Pickup window", CARGO_INCOMPATIBLE: "Cargo compatibility", DETOUR_LIMIT_EXCEEDED: "Detour limit", VEHICLE_TYPE_INCOMPATIBLE: "Vehicle type", VEHICLE_UNAVAILABLE: "Vehicle availability", PHYSICAL_PACKING_INFEASIBLE: "Physical packing", ITEM_DIMENSION_EXCEEDS_BAY: "Package dimensions", DOOR_CLEARANCE_FAILURE: "Door clearance", NON_STACKABLE_CONFLICT: "Stacking", STACK_WEIGHT_EXCEEDED: "Stack weight", LOAD_BALANCE_LIMIT: "Load balance", UNLOAD_ACCESS_BLOCKED: "Unload access", REHANDLING_LIMIT_EXCEEDED: "Rehandling", PHYSICAL_PLANNING_TIME_LIMIT: "Physical planning", APPOINTMENT_WINDOW_VIOLATION: "Appointment window", CONFIRMED_APPOINTMENT_CONFLICT: "Confirmed appointment", FACILITY_CLOSED: "Facility closed", NO_COMPATIBLE_DOCK_SLOT: "Dock availability", SERVICE_DURATION_EXCEEDS_SLOT: "Service duration", DOWNSTREAM_APPOINTMENT_CONFLICT: "Downstream appointment",
};

/** Produces suggestions only when the currently materialized fleet proves an alternative. */
export function actionableRejectionSuggestion(explanation: LoadExplanation, load: LoadRequest, fleet: readonly Vehicle[]): RejectionSuggestion {
  const reason = explanation.reasons[0] as RejectionCode | undefined;
  const alternatives = fleet.filter((vehicle) => vehicle.available && analyzeBackhaul([load], vehicle).bundles.length > 0);
  if (alternatives.length) {
    const vehicle = alternatives.sort((a, b) => a.id.localeCompare(b.id))[0];
    return { title: `Try ${vehicle.registration}`, detail: `${vehicle.type} is currently available and passes the full single-load feasibility check for this shipment.` };
  }
  if (reason === "CAPACITY_EXCEEDED") return { title: "No proven larger alternative", detail: `No currently available vehicle can feasibly carry ${load.weightT.toFixed(1)} t / ${load.volumeM3.toFixed(1)} m³ under the current route and time windows.` };
  if (reason === "VEHICLE_UNAVAILABLE") return { title: "Restore availability or select another vehicle", detail: "The selected vehicle is marked unavailable; no currently available vehicle passed the full single-load feasibility check." };
  return { title: reason ? `${reasonLabel[reason]} needs review` : "Review this constraint", detail: "No currently materialized vehicle passed the full single-load feasibility check; this screen does not claim that changing a radius or time window will create a match." };
}

export interface DriverEconomics { readonly modeledFreight: number; readonly modeledContribution: number; readonly confirmedFreight: number; }

export function driverEconomics(bundle: Bundle, confirmedFreight: number): DriverEconomics {
  return { modeledFreight: bundle.revenue, modeledContribution: bundle.contribution, confirmedFreight };
}

export interface ReturnLoadCandidate { readonly load: LoadRequest; readonly reasons: readonly string[]; }

/** Finds open loads that can be carried on the return trip. Includes both reverse-corridor and corridor-adjacent loads that fit the vehicle. */
export function returnLoadCandidates(loads: readonly LoadRequest[], vehicle: Vehicle): readonly ReturnLoadCandidate[] {
  const corridorMin = Math.min(vehicle.start.km, vehicle.end.km);
  const corridorMax = Math.max(vehicle.start.km, vehicle.end.km);
  return loads.filter((load) =>
    load.status === "open" &&
    load.pickup.km >= corridorMin - vehicle.maxDetourKm &&
    load.pickup.km <= corridorMax + vehicle.maxDetourKm &&
    load.delivery.km >= corridorMin - vehicle.maxDetourKm &&
    load.delivery.km <= corridorMax + vehicle.maxDetourKm &&
    load.weightT <= vehicle.weightCapacityT &&
    load.volumeM3 <= vehicle.volumeCapacityM3 &&
    (!load.requiresVehicle || load.requiresVehicle === vehicle.type) &&
    load.cargoClass !== "hazmat"
  ).map((load) => {
    const isReverse = load.pickup.km > load.delivery.km;
    return {
      load,
      reasons: [
        isReverse ? "Reverse-corridor shipment" : "Corridor-adjacent shipment",
        `Fits ${vehicle.weightCapacityT.toFixed(1)} t / ${vehicle.volumeCapacityM3.toFixed(1)} m³ vehicle capacity`,
        `${load.pickup.name} → ${load.delivery.name} · body rules pass`,
      ],
    };
  });
}
