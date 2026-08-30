import type { CargoClass, LoadRequest, Location, Vehicle, VehicleType } from "./types";
import type { LoadPlanResult } from "./loadability";

export type FacilityType = "FACTORY" | "WAREHOUSE" | "DEPOT" | "DISTRIBUTION_CENTER" | "CUSTOMER_SITE" | "OTHER";
export type DockStatus = "AVAILABLE" | "OCCUPIED" | "OUT_OF_SERVICE" | "CLOSED";
export type AppointmentType = "PICKUP" | "DELIVERY";
export type AppointmentStatus = "REQUESTED" | "CONFIRMED" | "AT_RISK" | "RESCHEDULE_REQUIRED" | "ARRIVED" | "WAITING" | "AT_DOCK" | "LOADING" | "UNLOADING" | "COMPLETED" | "MISSED" | "CANCELLED";
export type DelayReason = "FACILITY_DELAY" | "CARRIER_LATE" | "DOCUMENT_HOLD" | "CARGO_NOT_READY" | "VEHICLE_ISSUE" | "UNKNOWN";
export interface OperatingWindow { readonly startMinute: number; readonly endMinute: number; }
export interface DockDoor { readonly id: string; readonly facilityId: string; readonly label: string; readonly type: "GENERAL" | "REEFER" | "BULK"; readonly supportedVehicleTypes: readonly VehicleType[]; readonly supportedCargoClasses: readonly CargoClass[]; readonly maxVehicleLengthM?: number; readonly status: DockStatus; readonly operatingWindows: readonly OperatingWindow[]; }
export interface Facility { readonly id: string; readonly organizationId: string; readonly name: string; readonly type: FacilityType; readonly location: Location; readonly timezone: string; readonly operatingHours: readonly OperatingWindow[]; readonly dockDoors: readonly DockDoor[]; readonly supportedVehicleTypes: readonly VehicleType[]; readonly supportedCargoClasses: readonly CargoClass[]; readonly averagePickupMinutes: number; readonly averageDeliveryMinutes: number; readonly appointmentRequired: boolean; readonly demoMetadata: boolean; }
export interface FacilityAppointment { readonly id: string; readonly facilityId: string; readonly dockDoorId?: string; readonly shipmentIds: readonly string[]; readonly tripId: string; readonly stopId: string; readonly vehicleId: string; readonly appointmentType: AppointmentType; readonly requestedWindow: { readonly start: number; readonly end: number }; readonly confirmedWindow?: { readonly start: number; readonly end: number }; readonly expectedArrival: number; readonly actualArrival?: number; readonly checkInAt?: number; readonly dockAssignedAt?: number; readonly serviceStartedAt?: number; readonly serviceCompletedAt?: number; readonly departedAt?: number; readonly status: AppointmentStatus; readonly priority: number; readonly notes?: string; readonly delayReason?: DelayReason; readonly createdBy: string; readonly createdAt: number; readonly updatedAt: number; }
export interface DetentionPolicy { readonly freeMinutes: number; readonly ratePerHour: number; readonly roundingPolicy: "PRO_RATA" | "CEIL_HOUR"; readonly maxCharge?: number; readonly excludeCarrierLate: boolean; readonly effectiveFrom: number; }
export interface DwellMetrics { readonly gateToDockMinutes?: number; readonly serviceMinutes?: number; readonly postServiceMinutes?: number; readonly totalMinutes?: number; readonly chargeableMinutes: number; readonly modeledDetention: number; readonly eligible: boolean; }
export interface SlotRecommendation { readonly dockDoorId: string; readonly window: { readonly start: number; readonly end: number }; readonly expectedWaitMinutes: number; readonly downstreamSlackMinutes: number; readonly reasons: readonly string[]; }
export interface AppointmentPlanningConstraint { readonly appointmentId: string; readonly loadId: string; readonly kind: "pickup" | "delivery"; readonly status: "HARD_CONFIRMED" | "FLEXIBLE_REQUESTED" | "AT_RISK" | "UNAVAILABLE"; readonly window?: { readonly start: number; readonly end: number }; readonly serviceMinutes: number; readonly dockDoorId?: string; }
const transitions: Readonly<Record<AppointmentStatus, readonly AppointmentStatus[]>> = {
  REQUESTED: ["CONFIRMED", "CANCELLED"], CONFIRMED: ["AT_RISK", "RESCHEDULE_REQUIRED", "ARRIVED", "MISSED", "CANCELLED"], AT_RISK: ["CONFIRMED", "RESCHEDULE_REQUIRED", "ARRIVED", "MISSED"], RESCHEDULE_REQUIRED: ["CONFIRMED", "CANCELLED"], ARRIVED: ["WAITING", "AT_DOCK", "MISSED"], WAITING: ["AT_DOCK", "CANCELLED"], AT_DOCK: ["LOADING", "UNLOADING"], LOADING: ["COMPLETED"], UNLOADING: ["COMPLETED"], COMPLETED: [], MISSED: ["RESCHEDULE_REQUIRED", "CANCELLED"], CANCELLED: [],
};
export const minuteOfDay = (at: number) => { const date = new Date(at + 330 * 60_000); return date.getUTCHours() * 60 + date.getUTCMinutes(); };
const inside = (window: OperatingWindow, minute: number) => minute >= window.startMinute && minute <= window.endMinute;
export const facilityOpen = (facility: Facility, at: number) => facility.operatingHours.some((window) => inside(window, minuteOfDay(at)));
export function serviceDuration(facility: Facility, type: AppointmentType, loads: readonly LoadRequest[], plan?: LoadPlanResult) {
  const packages = loads.reduce((sum, load) => sum + (load.cargoUnits?.reduce((units, item) => units + item.quantity, 0) ?? 0), 0);
  const base = type === "PICKUP" ? facility.averagePickupMinutes : facility.averageDeliveryMinutes;
  const physical = plan?.addedServiceMinutes ?? 0;
  return { baseMinutes: base, packageMinutes: packages * 3, rehandlingMinutes: physical, totalMinutes: base + packages * 3 + physical };
}
function overlaps(a: { readonly start: number; readonly end: number }, b: { readonly start: number; readonly end: number }) { return a.start < b.end && b.start < a.end; }
export function compatibleDock(facility: Facility, dock: DockDoor, vehicle: Vehicle, loads: readonly LoadRequest[]) {
  return dock.status === "AVAILABLE" && dock.supportedVehicleTypes.includes(vehicle.type) && loads.every((load) => dock.supportedCargoClasses.includes(load.cargoClass)) && facilityOpen(facility, vehicle.departAt);
}
export function findSlots(input: { readonly facility: Facility; readonly appointments: readonly FacilityAppointment[]; readonly vehicle: Vehicle; readonly loads: readonly LoadRequest[]; readonly type: AppointmentType; readonly requestedWindow: { readonly start: number; readonly end: number }; readonly expectedArrival: number; readonly serviceMinutes: number; readonly downstreamSlackMinutes?: number; }): readonly SlotRecommendation[] {
  const step = 10 * 60_000; const results: SlotRecommendation[] = [];
  for (const dock of input.facility.dockDoors) {
    if (!compatibleDock(input.facility, dock, input.vehicle, input.loads)) continue;
    for (let start = Math.max(input.requestedWindow.start, input.expectedArrival); start + input.serviceMinutes * 60_000 <= input.requestedWindow.end; start += step) {
      const window = { start, end: start + input.serviceMinutes * 60_000 };
      if (!facilityOpen(input.facility, start) || input.appointments.some((item) => item.dockDoorId === dock.id && item.confirmedWindow && !["CANCELLED", "COMPLETED"].includes(item.status) && overlaps(window, item.confirmedWindow))) continue;
      const wait = Math.max(0, Math.round((start - input.expectedArrival) / 60_000));
      results.push({ dockDoorId: dock.id, window, expectedWaitMinutes: wait, downstreamSlackMinutes: (input.downstreamSlackMinutes ?? 120) - wait, reasons: [`ETA ${new Date(input.expectedArrival).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`, `${input.serviceMinutes} min service estimate`, wait ? `${wait} min planned wait` : "No planned wait", "Compatible dock and cargo"] });
    }
  }
  return results.sort((a,b) => a.expectedWaitMinutes - b.expectedWaitMinutes || b.downstreamSlackMinutes - a.downstreamSlackMinutes || a.dockDoorId.localeCompare(b.dockDoorId)).slice(0, 4);
}
export function transitionAppointment(appointment: FacilityAppointment, next: AppointmentStatus, at: number, patch: Partial<FacilityAppointment> = {}) {
  if (!transitions[appointment.status].includes(next)) throw new Error(`INVALID_APPOINTMENT_TRANSITION:${appointment.status}:${next}`);
  return { ...appointment, ...patch, status: next, updatedAt: at };
}
export function appointmentRisk(appointment: FacilityAppointment, now: number) {
  const window = appointment.confirmedWindow ?? appointment.requestedWindow; const eta = appointment.expectedArrival;
  if (appointment.status === "CANCELLED" || appointment.status === "COMPLETED") return appointment.status;
  if (eta > window.end + 10 * 60_000 || now > window.end + 10 * 60_000) return "MISSED" as const;
  if (eta > window.end - 10 * 60_000 || now > window.start) return "AT_RISK" as const;
  return "CONFIRMED" as const;
}
export function dwell(appointment: FacilityAppointment, policy: DetentionPolicy, now: number): DwellMetrics {
  const end = appointment.departedAt ?? now; const total = appointment.actualArrival !== undefined ? Math.max(0, Math.round((end - appointment.actualArrival) / 60_000)) : undefined;
  const gate = appointment.actualArrival !== undefined && appointment.dockAssignedAt !== undefined ? Math.max(0, Math.round((appointment.dockAssignedAt - appointment.actualArrival) / 60_000)) : undefined;
  const service = appointment.serviceStartedAt !== undefined && appointment.serviceCompletedAt !== undefined ? Math.max(0, Math.round((appointment.serviceCompletedAt - appointment.serviceStartedAt) / 60_000)) : undefined;
  const post = appointment.serviceCompletedAt !== undefined ? Math.max(0, Math.round((end - appointment.serviceCompletedAt) / 60_000)) : undefined;
  const eligible = appointment.delayReason !== "CARRIER_LATE" || !policy.excludeCarrierLate;
  const chargeable = eligible && total ? Math.max(0, total - policy.freeMinutes) : 0;
  const raw = policy.roundingPolicy === "CEIL_HOUR" ? Math.ceil(chargeable / 60) * policy.ratePerHour : Math.round(chargeable / 60 * policy.ratePerHour);
  return { gateToDockMinutes: gate, serviceMinutes: service, postServiceMinutes: post, totalMinutes: total, chargeableMinutes: chargeable, modeledDetention: Math.min(policy.maxCharge ?? Infinity, raw), eligible };
}
/** Optimizer-facing projection: confirmed appointments are hard; requested ones remain flexible and never move silently. */
export function appointmentConstraints(appointments: readonly FacilityAppointment[], facilities: readonly Facility[], loads: readonly LoadRequest[], plan?: LoadPlanResult): readonly AppointmentPlanningConstraint[] {
  return appointments.map((appointment) => {
    const facility = facilities.find((item) => item.id === appointment.facilityId); const shipment = loads.filter((item) => appointment.shipmentIds.includes(item.id));
    const serviceMinutes = facility ? serviceDuration(facility, appointment.appointmentType, shipment, plan).totalMinutes : 20;
    const status = appointment.status === "CONFIRMED" ? "HARD_CONFIRMED" as const : appointment.status === "AT_RISK" ? "AT_RISK" as const : ["REQUESTED", "RESCHEDULE_REQUIRED"].includes(appointment.status) ? "FLEXIBLE_REQUESTED" as const : "UNAVAILABLE" as const;
    return { appointmentId: appointment.id, loadId: appointment.shipmentIds[0], kind: appointment.appointmentType.toLowerCase() as "pickup" | "delivery", status, window: appointment.confirmedWindow, serviceMinutes, dockDoorId: appointment.dockDoorId };
  });
}
