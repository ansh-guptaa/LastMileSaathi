import { locations, plannedReturnTruck } from "../domain/fixtures";
import type {
  Address,
  CargoClass,
  CargoUnit,
  LoadRequest,
  Location,
  OptimizationResult,
  Vehicle,
  VehicleType,
} from "../domain/types";
import type { ComplianceDocument } from "../domain/operations";
import type { DocumentExtractionResult } from "../domain/documentExtraction";
export { isImportableScenario } from "./scenarioPersistence";

export type DemoRole = "shipper" | "fleet" | "driver" | "operations";
export interface ShipmentDraft {
  shipper: string;
  commodity: string;
  cargoClass: CargoClass;
  pickupId: string;
  deliveryId: string;
  /** Optional India-wide addresses. Legacy corridor IDs remain available for the optimizer demo. */
  pickupAddress?: Address;
  deliveryAddress?: Address;
  weightT: number;
  volumeM3: number;
  requiresVehicle?: VehicleType;
  pickupStart: number;
  pickupEnd: number;
  deliveryStart: number;
  deliveryEnd: number;
  priority: number;
  referenceDedicatedPrice: number;
  contactName?: string;
  contactPhone?: string;
  deliveryRemark?: string;
  cargoUnits?: readonly CargoUnit[];
  documentExtraction?: DocumentExtractionResult;
}
export interface ShipmentDocumentReadiness {
  readonly shipmentId: string;
  readonly status: "INCOMPLETE" | "CANCELLED";
  readonly missing: readonly string[];
}
export const documentReadinessForNewShipment = (shipmentId: string, extraction?: DocumentExtractionResult): ShipmentDocumentReadiness => {
  const value = (key: string) => extraction?.fields.find((item) => item.key === key)?.value;
  const missing = [
    ...(value("gstin") ? [] : ["GSTIN"]),
    ...(value("invoiceNumber") && value("invoiceDate") ? [] : ["invoice number and date"]),
    ...(value("hsn") ? [] : ["item / HSN"]),
    ...(value("declaredValue") ? [] : ["taxable value"]),
  ];
  return {
    shipmentId,
    status: "INCOMPLETE",
    missing: missing.length ? missing : ["OCR data captured; local goods-document review remains required before E-Way preflight."],
  };
};
export interface RouteIntent {
  id: string;
  vehicleId: string;
  originId: string;
  destinationId: string;
  departAt: number;
  finishBy: number;
  maxDetourKm: number;
  status: "planned" | "selected";
}
export interface ActivityItem {
  id: string;
  at: number;
  action: string;
  detail: string;
}
export interface OptimizationHistoryEntry {
  id: string;
  at: number;
  trigger: string;
  candidateCount: number;
  selectedLoadIds: readonly string[];
  rejected: readonly { readonly id: string; readonly reason: string }[];
  detourKm?: number;
  emptyRunningPct?: number;
  utilizationPct?: number;
  contribution?: number;
}

export const demoRoles: Readonly<
  Record<DemoRole, { readonly label: string; readonly principalId: string }>
> = {
  shipper: { label: "Shipper", principalId: "shipper-a" },
  fleet: { label: "Fleet operator", principalId: "fleet-a" },
  driver: { label: "Driver", principalId: "driver-a" },
  operations: { label: "Operations admin", principalId: "ops-a" },
};
export const fleetSeed: readonly Vehicle[] = [
  plannedReturnTruck,
  {
    ...plannedReturnTruck,
    id: "truck-02",
    registration: "MH 49 TR 4821",
    type: "open-truck",
    carrier: "Vidarbha Transport",
    weightCapacityT: 12,
    volumeCapacityM3: 42,
    available: true,
  },
  {
    ...plannedReturnTruck,
    id: "truck-03",
    registration: "CG 07 RS 1184",
    type: "refrigerated",
    carrier: "Central Cold Chain",
    weightCapacityT: 6,
    volumeCapacityM3: 24,
    available: false,
  },
  {
    ...plannedReturnTruck,
    id: "truck-04",
    registration: "MH 31 LK 9006",
    type: "closed-container",
    carrier: "Nagpur Logistics",
    weightCapacityT: 7.5,
    volumeCapacityM3: 30,
    available: true,
  },
  {
    ...plannedReturnTruck,
    id: "truck-05",
    registration: "CG 10 FT 6780",
    type: "open-truck",
    carrier: "Raipur Fleet Services",
    weightCapacityT: 10,
    volumeCapacityM3: 38,
    available: true,
  },
];
export const locationChoices = Object.values(locations);
/** Synthetic document metadata only; not a regulatory verification service. */
export const complianceSeed: readonly ComplianceDocument[] = [
  {
    id: "doc-rc-01",
    vehicleId: "truck-01",
    type: "REGISTRATION",
    identifier: "RC-CG04LM2207",
    issueDate: Date.parse("2024-01-10T00:00:00+05:30"),
    attachmentName: "registration-demo.pdf",
  },
  {
    id: "doc-ins-01",
    vehicleId: "truck-01",
    type: "INSURANCE",
    identifier: "INS-SRL-2026-08",
    expiryDate: Date.parse("2026-08-27T00:00:00+05:30"),
    attachmentName: "insurance-demo.pdf",
  },
  {
    id: "doc-permit-01",
    vehicleId: "truck-01",
    type: "PERMIT",
    identifier: "NP-CG-44781",
    expiryDate: Date.parse("2027-03-31T00:00:00+05:30"),
    attachmentName: "permit-demo.pdf",
  },
  {
    id: "doc-fit-01",
    vehicleId: "truck-01",
    type: "FITNESS",
    identifier: "FIT-CG-8809",
    expiryDate: Date.parse("2026-12-01T00:00:00+05:30"),
  },
  {
    id: "doc-dl-driver-a",
    driverId: "driver-a",
    type: "DRIVING_LICENCE",
    identifier: "CG04-20110123456",
    expiryDate: Date.parse("2028-05-14T00:00:00+05:30"),
    attachmentName: "licence-demo.pdf",
  },
];

export function validateShipmentDraft(draft: ShipmentDraft): readonly string[] {
  const errors: string[] = [];
  if (!draft.shipper.trim()) errors.push("Business name is required");
  if (!draft.commodity.trim()) errors.push("Commodity is required");
  if (!draft.pickupAddress && !draft.deliveryAddress && draft.pickupId === draft.deliveryId)
    errors.push("Origin and destination must differ");
  const validateAddress = (label: string, address: Address | undefined) => {
    if (!address) return;
    if (!address.line1.trim() || !address.city.trim() || !address.state.trim() || !/^\d{6}$/.test(address.pincode)) errors.push(`${label} needs an address line, city, state, and 6-digit pincode`);
    if (!Number.isFinite(address.lat) || !Number.isFinite(address.lng)) errors.push(`${label} needs valid map coordinates`);
  };
  validateAddress("Pickup address", draft.pickupAddress);
  validateAddress("Delivery address", draft.deliveryAddress);
  if (!Number.isFinite(draft.weightT) || draft.weightT <= 0)
    errors.push("Weight must be greater than zero");
  if (!Number.isFinite(draft.volumeM3) || draft.volumeM3 <= 0)
    errors.push("Volume must be greater than zero");
  if (
    draft.pickupEnd <= draft.pickupStart ||
    draft.deliveryEnd <= draft.deliveryStart
  )
    errors.push("Each time window needs a valid start and end");
  if (draft.deliveryEnd < draft.pickupStart)
    errors.push("Delivery window must follow pickup");
  if (
    !Number.isFinite(draft.referenceDedicatedPrice) ||
    draft.referenceDedicatedPrice <= 0
  )
    errors.push("Reference rate must be greater than zero");
  if (draft.contactPhone && !/^[+]?[-\d\s]{8,16}$/.test(draft.contactPhone))
    errors.push("Enter a valid contact phone number");
  if ((draft.deliveryRemark?.length ?? 0) > 500)
    errors.push("Delivery remark must be 500 characters or fewer");
  const units = draft.cargoUnits ?? [];
  for (const unit of units) {
    if (!Number.isInteger(unit.quantity) || unit.quantity <= 0) errors.push(`Package ${unit.id}: quantity must be a positive whole number`);
    if (![unit.lengthCm, unit.widthCm, unit.heightCm].every((value) => Number.isFinite(value) && value > 0)) errors.push(`Package ${unit.id}: dimensions must be greater than zero`);
    if (!Number.isFinite(unit.weightKg) || unit.weightKg <= 0) errors.push(`Package ${unit.id}: unit weight must be greater than zero`);
    if (unit.maxStackWeightKg !== undefined && (!unit.stackable || !Number.isFinite(unit.maxStackWeightKg) || unit.maxStackWeightKg < unit.weightKg)) errors.push(`Package ${unit.id}: maximum stack weight must be at least one unit weight on stackable cargo`);
  }
  const derivedWeightT = units.reduce((sum, unit) => sum + unit.quantity * unit.weightKg, 0) / 1000;
  if (units.length && derivedWeightT > draft.weightT * 1.2) errors.push("Package total weight exceeds declared shipment weight by more than 20%; correct the summary before posting.");
  return errors;
}
export function draftToLoad(draft: ShipmentDraft, id: string): LoadRequest {
  const pickupChoice = locationChoices.find(
    (location) => location.id === draft.pickupId,
  ) as Location;
  const deliveryChoice = locationChoices.find(
    (location) => location.id === draft.deliveryId,
  ) as Location;
  const toLocation = (address: Address, kind: "pickup" | "delivery"): Location => {
    const distanceFromRaipur = Math.round(Math.hypot((address.lat - 21.2514) * 111, (address.lng - 81.6296) * 103));
    return { id: `${kind}-${id}`, name: address.formattedAddress || `${address.city}, ${address.state}`, km: distanceFromRaipur, lat: address.lat, lng: address.lng, address };
  };
  const pickup = draft.pickupAddress ? toLocation(draft.pickupAddress, "pickup") : pickupChoice;
  const delivery = draft.deliveryAddress ? toLocation(draft.deliveryAddress, "delivery") : deliveryChoice;
  return {
    id,
    shipper: draft.shipper.trim(),
    commodity: draft.commodity.trim(),
    cargoClass: draft.cargoClass,
    pickup,
    delivery,
    weightT: draft.weightT,
    volumeM3: draft.volumeM3,
    pickupWindow: { start: draft.pickupStart, end: draft.pickupEnd },
    deliveryWindow: { start: draft.deliveryStart, end: draft.deliveryEnd },
    pickupServiceMin: 20,
    deliveryServiceMin: 20,
    requiresVehicle: draft.requiresVehicle,
    referenceDedicatedPrice: draft.referenceDedicatedPrice,
    status: "open",
    priority: draft.priority,
    contactName: draft.contactName?.trim() || undefined,
    contactPhone: draft.contactPhone?.trim() || undefined,
    deliveryRemark: draft.deliveryRemark?.trim() || undefined,
    cargoUnits: draft.cargoUnits?.map((unit) => ({ ...unit })),
    documentExtraction: draft.documentExtraction ? { ...draft.documentExtraction, fields: [...draft.documentExtraction.fields] } : undefined,
  };
}
export function shipmentDraftDefaults(scenarioTime: number): ShipmentDraft {
  return { shipper: "", commodity: "", cargoClass: "general", pickupId: "raipur", deliveryId: "nagpur", weightT: 2, volumeM3: 8, pickupStart: scenarioTime + 24 * 60 * 60_000, pickupEnd: scenarioTime + 27 * 60 * 60_000, deliveryStart: scenarioTime + 30 * 60 * 60_000, deliveryEnd: scenarioTime + 36 * 60 * 60_000, priority: 2, referenceDedicatedPrice: 12000, cargoUnits: [] };
}
export function historyEntry(
  result: OptimizationResult,
  trigger: string,
  at: number,
): OptimizationHistoryEntry {
  return {
    id: result.runId,
    at,
    trigger,
    candidateCount: result.bundles.length,
    selectedLoadIds: result.selected?.loadIds ?? [],
    rejected: result.rejected.map((item) => ({
      id: item.loadId,
      reason: item.reasons[0],
    })),
    detourKm: result.selected?.detourKm,
    emptyRunningPct: result.impact?.optimizedEmptyRunningPct,
    utilizationPct: result.impact?.weightCapacityKmUtilizationPct,
    contribution: result.selected?.contribution,
  };
}
export function compareRuns(
  before: OptimizationHistoryEntry | undefined,
  after: OptimizationHistoryEntry | undefined,
) {
  const prior = new Set(before?.selectedLoadIds ?? []);
  const next = new Set(after?.selectedLoadIds ?? []);
  return {
    added: [...next].filter((id) => !prior.has(id)),
    retained: [...next].filter((id) => prior.has(id)),
    removed: [...prior].filter((id) => !next.has(id)),
    detourChange: (after?.detourKm ?? 0) - (before?.detourKm ?? 0),
    contributionChange:
      (after?.contribution ?? 0) - (before?.contribution ?? 0),
  };
}
