import type { Bundle, LoadRequest, Vehicle } from "./types";

export type ExceptionType =
  | "PICKUP_DELAY"
  | "DELIVERY_RISK"
  | "DELIVERY_LATE"
  | "VEHICLE_UNAVAILABLE"
  | "ROUTE_DEVIATION"
  | "POD_MISSING"
  | "OFFLINE_SYNC_PENDING"
  | "COMPLIANCE_BLOCK"
  | "LOAD_CANCELLED"
  | "LOAD_PLAN_INVALIDATED"
  | "LOAD_PLAN_MISMATCH"
  | "APPOINTMENT_AT_RISK"
  | "APPOINTMENT_MISSED"
  | "FACILITY_QUEUE_DELAY"
  | "EXCESS_DWELL"
  | "CARGO_NOT_READY"
  | "EWAY_PREFLIGHT_FAILED"
  | "EWAY_PART_B_STALE"
  | "EWAY_VEHICLE_MISMATCH"
  | "EWAY_TRANSPORTER_MISMATCH"
  | "EWAY_EXPIRING"
  | "EWAY_EXPIRED"
  | "CONSOLIDATED_EWAY_NOT_READY";
export type ExceptionSeverity = "INFO" | "WARNING" | "CRITICAL";
export type ExceptionStatus = "OPEN" | "ACKNOWLEDGED" | "RESOLVED";
export interface TripException {
  readonly id: string;
  readonly tripId: string;
  readonly shipmentId?: string;
  readonly type: ExceptionType;
  readonly severity: ExceptionSeverity;
  readonly detectedAt: number;
  readonly status: ExceptionStatus;
  readonly title: string;
  readonly description: string;
  readonly evidence: readonly string[];
  readonly recommendedAction?:
    "REOPTIMIZE" | "SYNC" | "CAPTURE_POD" | "REVIEW_DOCUMENT";
  readonly acknowledgedBy?: string;
  readonly acknowledgedAt?: number;
  readonly resolvedBy?: string;
  readonly resolvedAt?: number;
  readonly resolutionNote?: string;
  readonly optimizationRunId?: string;
}
export interface PodEvidence {
  readonly id: string;
  readonly shipmentId: string;
  readonly tripId: string;
  readonly recipientName: string;
  readonly deliveredAt: number;
  readonly locationName: string;
  readonly deliveryNote: string;
  readonly photoName?: string;
  /** Optional legacy cloud URL retained for previously imported sessions. */
  readonly photoUrl?: string;
  /** Device-local preview. It is intentionally not uploaded or shared. */
  readonly photoDataUrl?: string;
  readonly acknowledgement?: string;
  readonly syncStatus: "LOCAL" | "QUEUED" | "SYNCED";
  readonly capturedBy: string;
}
export type DocumentType =
  "REGISTRATION" | "INSURANCE" | "PERMIT" | "FITNESS" | "DRIVING_LICENCE";
export type DocumentStatus = "VALID" | "EXPIRING_SOON" | "EXPIRED" | "MISSING";
export interface ComplianceDocument {
  readonly id: string;
  readonly vehicleId?: string;
  readonly driverId?: string;
  readonly type: DocumentType;
  readonly identifier?: string;
  readonly issueDate?: number;
  readonly expiryDate?: number;
  readonly attachmentName?: string;
}
export interface DocumentAssessment extends ComplianceDocument {
  readonly status: DocumentStatus;
}
export interface EtaSla {
  readonly shipmentId: string;
  readonly pickupEta?: number;
  readonly deliveryEta?: number;
  readonly pickupSlackMinutes?: number;
  readonly deliverySlackMinutes?: number;
  readonly status: "ON_TRACK" | "AT_RISK" | "LATE";
}

export const tripId = (vehicle: Vehicle) =>
  `RT-${vehicle.id.replace("truck-", "20")}`;
export function assessDocument(
  document: ComplianceDocument,
  now: number,
): DocumentAssessment {
  if (!document.identifier) return { ...document, status: "MISSING" };
  if (document.expiryDate === undefined)
    return { ...document, status: "VALID" };
  const remainingDays = (document.expiryDate - now) / 86_400_000;
  return {
    ...document,
    status:
      remainingDays < 0
        ? "EXPIRED"
        : remainingDays <= 30
          ? "EXPIRING_SOON"
          : "VALID",
  };
}
export function requiredDocumentsReady(
  documents: readonly ComplianceDocument[],
  vehicleId: string,
  now: number,
) {
  const required: readonly DocumentType[] = [
    "REGISTRATION",
    "INSURANCE",
    "PERMIT",
    "DRIVING_LICENCE",
  ];
  const assessments = required.map((type) =>
    assessDocument(
      documents.find((item) =>
        type === "DRIVING_LICENCE"
          ? Boolean(item.driverId) && item.type === type
          : item.vehicleId === vehicleId && item.type === type,
      ) ?? { id: `missing-${type}`, type, vehicleId },
      now,
    ),
  );
  return {
    assessments,
    blocked: assessments.some(
      (item) => item.status === "EXPIRED" || item.status === "MISSING",
    ),
  };
}
export function etaSla(
  bundle: Bundle | undefined,
  loads: readonly LoadRequest[],
): readonly EtaSla[] {
  if (!bundle) return [];
  return bundle.loadIds.map((shipmentId) => {
    const load = loads.find((item) => item.id === shipmentId);
    const pickup = bundle.stops.find(
      (stop) => stop.loadId === shipmentId && stop.kind === "pickup",
    );
    const delivery = bundle.stops.find(
      (stop) => stop.loadId === shipmentId && stop.kind === "delivery",
    );
    if (!load) return { shipmentId, status: "ON_TRACK" as const };
    const pickupSlackMinutes = pickup
      ? Math.floor((load.pickupWindow.end - pickup.plannedAt) / 60_000)
      : undefined;
    const deliverySlackMinutes = delivery
      ? Math.floor((load.deliveryWindow.end - delivery.plannedAt) / 60_000)
      : undefined;
    const slack = Math.min(
      pickupSlackMinutes ?? Infinity,
      deliverySlackMinutes ?? Infinity,
    );
    return {
      shipmentId,
      pickupEta: pickup?.plannedAt,
      deliveryEta: delivery?.plannedAt,
      pickupSlackMinutes,
      deliverySlackMinutes,
      status: slack < 0 ? "LATE" : slack <= 30 ? "AT_RISK" : "ON_TRACK",
    };
  });
}
export function exceptionFor(
  type: ExceptionType,
  detectedAt: number,
  vehicle: Vehicle,
  load?: LoadRequest,
  detail?: string,
): TripException {
  const definitions: Readonly<
    Record<
      ExceptionType,
      Pick<TripException, "severity" | "title" | "recommendedAction">
    >
  > = {
    PICKUP_DELAY: {
      severity: "WARNING",
      title: "Pickup delayed",
      recommendedAction: "REOPTIMIZE",
    },
    DELIVERY_RISK: {
      severity: "WARNING",
      title: "Delivery at risk",
      recommendedAction: "REOPTIMIZE",
    },
    DELIVERY_LATE: {
      severity: "CRITICAL",
      title: "Delivery SLA missed",
      recommendedAction: "REOPTIMIZE",
    },
    VEHICLE_UNAVAILABLE: {
      severity: "CRITICAL",
      title: "Vehicle unavailable",
      recommendedAction: "REOPTIMIZE",
    },
    ROUTE_DEVIATION: {
      severity: "WARNING",
      title: "Route deviation reported",
      recommendedAction: "REOPTIMIZE",
    },
    POD_MISSING: {
      severity: "WARNING",
      title: "Proof of delivery missing",
      recommendedAction: "CAPTURE_POD",
    },
    OFFLINE_SYNC_PENDING: {
      severity: "INFO",
      title: "Offline update pending sync",
      recommendedAction: "SYNC",
    },
    COMPLIANCE_BLOCK: {
      severity: "CRITICAL",
      title: "Vehicle readiness blocked",
      recommendedAction: "REVIEW_DOCUMENT",
    },
    LOAD_CANCELLED: {
      severity: "WARNING",
      title: "Shipment cancelled",
      recommendedAction: "REOPTIMIZE",
    },
    LOAD_PLAN_INVALIDATED: {
      severity: "WARNING",
      title: "Load plan invalidated",
      recommendedAction: "REOPTIMIZE",
    },
    LOAD_PLAN_MISMATCH: {
      severity: "CRITICAL",
      title: "Load plan mismatch",
      recommendedAction: "REOPTIMIZE",
    },
    APPOINTMENT_AT_RISK: { severity: "WARNING", title: "Appointment at risk", recommendedAction: "REOPTIMIZE" },
    APPOINTMENT_MISSED: { severity: "CRITICAL", title: "Appointment missed", recommendedAction: "REOPTIMIZE" },
    FACILITY_QUEUE_DELAY: { severity: "WARNING", title: "Facility queue delay", recommendedAction: "REOPTIMIZE" },
    EXCESS_DWELL: { severity: "WARNING", title: "Excess facility dwell", recommendedAction: "REOPTIMIZE" },
    CARGO_NOT_READY: { severity: "WARNING", title: "Cargo not ready", recommendedAction: "REOPTIMIZE" },
    EWAY_PREFLIGHT_FAILED: { severity: "CRITICAL", title: "E-Way Bill preflight failed", recommendedAction: "REVIEW_DOCUMENT" },
    EWAY_PART_B_STALE: { severity: "CRITICAL", title: "E-Way Bill Part B stale", recommendedAction: "REVIEW_DOCUMENT" },
    EWAY_VEHICLE_MISMATCH: { severity: "CRITICAL", title: "E-Way Bill vehicle mismatch", recommendedAction: "REVIEW_DOCUMENT" },
    EWAY_TRANSPORTER_MISMATCH: { severity: "CRITICAL", title: "E-Way Bill transporter mismatch", recommendedAction: "REVIEW_DOCUMENT" },
    EWAY_EXPIRING: { severity: "WARNING", title: "E-Way Bill expiring", recommendedAction: "REVIEW_DOCUMENT" },
    EWAY_EXPIRED: { severity: "CRITICAL", title: "E-Way Bill expired", recommendedAction: "REVIEW_DOCUMENT" },
    CONSOLIDATED_EWAY_NOT_READY: { severity: "WARNING", title: "Consolidated E-Way Bill not ready", recommendedAction: "REVIEW_DOCUMENT" },
  };
  const definition = definitions[type];
  return {
    id: `ex-${type.toLowerCase()}-${load?.id ?? vehicle.id}`,
    tripId: tripId(vehicle),
    shipmentId: load?.id,
    type,
    severity: definition.severity,
    detectedAt,
    status: "OPEN",
    title: definition.title,
    description:
      detail ??
      `${load?.shipper ?? vehicle.registration} requires operational review.`,
    evidence: [],
    recommendedAction: definition.recommendedAction,
  };
}
export function upsertException(
  items: readonly TripException[],
  exception: TripException,
) {
  const existing = items.find((item) => item.id === exception.id);
  return existing ? items : [...items, exception];
}

/** Idempotent operational projection: preserve a single open case and resolve it on recovery. */
export function reconcileOperationalExceptions(
  items: readonly TripException[],
  managedTypes: readonly ExceptionType[],
  desiredTypes: readonly ExceptionType[],
  detectedAt: number,
  vehicle: Vehicle,
) {
  const managed = new Set<ExceptionType>(managedTypes);
  const desired = new Set<ExceptionType>(desiredTypes);
  const preserved = items.filter((item) => !managed.has(item.type));
  const existing = items.filter((item) => managed.has(item.type));
  const active = [...desired].map((type) => {
    const prior = existing.find((item) => item.type === type && item.status !== "RESOLVED");
    return prior ?? exceptionFor(type, detectedAt, vehicle, undefined, `Movement documentation preflight: ${type.replaceAll("_", " ")}.`);
  });
  const resolved = existing
    .filter((item) => !desired.has(item.type) && item.status !== "RESOLVED")
    .map((item) => ({ ...item, status: "RESOLVED" as const, resolvedBy: "system", resolvedAt: detectedAt, resolutionNote: "Underlying movement documentation state recovered." }));
  const historicResolved = existing.filter((item) => item.status === "RESOLVED");
  return [...preserved, ...active, ...resolved, ...historicResolved];
}
