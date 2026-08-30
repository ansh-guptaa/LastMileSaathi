import type { LoadRequest, Vehicle } from "./types";

/** Source snapshot: GSTN E-Way Bill API Developer Portal, checked 2026-08-16. */
export const ewayComplianceProfile = {
  id: "NIC_EWB_V1_03_2026_08",
  apiVersion: "v1.03",
  sourceSnapshotDate: "2026-08-16",
  ruleVersion: "gstn-ewb-v1.03-source-snapshot-2026-08-16",
  supportedOperations: ["GENERATE", "UPDATE_PART_B", "UPDATE_TRANSPORTER", "CONSOLIDATE", "EXTEND_VALIDITY", "CANCEL"] as const,
  officialSourceRefs: {
    portal: "https://docs.ewaybillgst.gov.in/apidocs/",
    masterCodes: "https://docs.ewaybillgst.gov.in/apidocs/master-codes-list.html",
    extension: "https://docs.ewaybillgst.gov.in/apidocs/version1.03/extend-validity.html",
    faq: "https://docs.ewaybillgst.gov.in/html/faq.html",
    manual: "https://docs.ewaybillgst.gov.in/documents/usermanual_ewb.pdf",
  },
} as const;

export type EwayOperation = (typeof ewayComplianceProfile.supportedOperations)[number];
export type EwaySeverity = "INVALID" | "WARNING" | "NOT_EVALUATED";
export interface EwayIssue { readonly ruleId: string; readonly severity: EwaySeverity; readonly path: string; readonly message: string; readonly source: keyof typeof ewayComplianceProfile.officialSourceRefs; readonly suggestedCorrection?: string; }
export interface EwayValidation { readonly status: "VALID" | "INVALID" | "WARNING" | "NOT_EVALUATED"; readonly profileId: string; readonly issues: readonly EwayIssue[]; }
export interface EwayItem { readonly productName: string; readonly description: string; readonly hsnCode: string; readonly quantity: number; readonly unit: "NOS" | "PCS" | "KGS" | "TON"; readonly taxableValue: number; readonly cgstRate: number; readonly sgstRate: number; readonly igstRate: number; }
export interface GoodsDocument { readonly id: string; readonly shipmentId: string; readonly documentType: "INV" | "BIL"; readonly documentNumber: string; readonly documentDate: string; readonly consignorGstin: string; readonly consigneeGstin: string; readonly consignorName: string; readonly consigneeName: string; readonly items: readonly EwayItem[]; readonly totalInvoiceValue: number; readonly demo: true; readonly demoIrn?: string; }
export type EwayLifecycle = "DRAFT" | "PREFLIGHT_FAILED" | "READY_FOR_SUBMISSION" | "DEMO_GENERATED" | "ACTIVE_DEMO" | "STALE_PART_B" | "EXTENSION_ELIGIBLE" | "EXPIRED_DEMO" | "CANCELLED_DEMO";
export interface EwayBillDraft { readonly id: string; readonly shipmentId: string; readonly goodsDocumentId: string; readonly documentType: "INV" | "BIL"; readonly documentNumber: string; readonly documentDate: string; readonly fromGstin: string; readonly toGstin: string; readonly fromPincode: string; readonly toPincode: string; readonly fromStateCode: string; readonly toStateCode: string; readonly transporterId: string; readonly transportMode: "1"; readonly approximateDistanceKm: number; readonly vehicleNumber?: string; readonly vehicleType: "R" | "O"; readonly items: readonly EwayItem[]; readonly totalInvoiceValue: number; readonly partAState: "READY" | "BLOCKED"; readonly partBState: "READY" | "BLOCKED" | "STALE"; readonly lifecycle: EwayLifecycle; readonly profileId: string; readonly createdAt: number; readonly updatedAt: number; readonly validUntil?: number; }
export interface EwayLifecycleRecord { readonly id: string; readonly draftId: string; readonly operation: EwayOperation | "PREFLIGHT" | "SYNC"; readonly requestSnapshot: object; readonly validation: EwayValidation; readonly actor: string; readonly timestamp: number; readonly result: "LOCAL_PREPARED" | "LOCAL_APPLIED" | "LOCAL_REJECTED"; readonly note: string; }
export interface DryRunOperation { readonly id: string; readonly draftId: string; readonly operation: EwayOperation; readonly requestPayload: object; readonly validation: EwayValidation; readonly status: "PREPARED" | "APPLIED_DEMO" | "SUPERSEDED" | "FAILED_VALIDATION"; readonly preparedAt: number; readonly preparedBy: string; readonly appliedAt?: number; readonly appliedBy?: string; }
export interface ConsolidatedEwayDraft { readonly id: string; readonly tripId: string; readonly vehicleId: string; readonly vehicleNumber: string; readonly transporterId: string; readonly constituentDraftIds: readonly string[]; readonly lifecycle: "DRAFT" | "READY_FOR_DRY_RUN" | "DEMO_GENERATED" | "STALE_VEHICLE" | "BLOCKED"; readonly validation: EwayValidation; readonly createdAt: number; readonly updatedAt: number; }
export type MovementDocumentationReadiness = "READY" | "WARNING" | "BLOCKED" | "NOT_REQUIRED_OR_NOT_EVALUATED";

export interface MovementDepartureDecision {
  readonly allowed: boolean;
  readonly reason?: "EWB_WARNING_REQUIRES_MONITORING" | "EWB_BLOCKED" | "EWB_APPLICABILITY_NOT_EVALUATED";
}

const issue = (ruleId: string, severity: EwaySeverity, path: string, message: string, source: EwayIssue["source"], suggestedCorrection?: string): EwayIssue => ({ ruleId, severity, path, message, source, suggestedCorrection });
const gstin = /^\d{2}[0-9A-Z]{13}$/;
// Official master-code page gives the allowed plate patterns. Spaces are removed before validation.
const vehicle = /^(?:[A-Z]{2}\d{1,2}[A-Z]{0,2}\d{4}|[A-Z]{3}\d{4}|DF\w{6}|TM\w{5,}|BP\w{5,}|NP\w{5,})$/;
const hsn = /^\d{4,8}$/;
const pin = /^\d{6}$/;
const docNo = /^[0-9A-Z/-]{1,16}$/i;
const validityMs = (distanceKm: number) => Math.max(1, Math.ceil(distanceKm / 200)) * 86_400_000; // GSTN v1.03 release notes, Notification 94/2020.
const status = (issues: readonly EwayIssue[]): EwayValidation["status"] => issues.some((entry) => entry.severity === "INVALID") ? "INVALID" : issues.some((entry) => entry.severity === "WARNING") ? "WARNING" : "VALID";
export const formatVehicle = (value: string) => value.replaceAll(/\s|-/g, "").toUpperCase();
export const carrierTransporterId = (carrier: string) => `DEMO-${carrier.replace(/[^A-Z0-9]/gi, "").toUpperCase().slice(0, 10)}`;

export function validateEwayDraft(draft: EwayBillDraft, context: { readonly load?: LoadRequest; readonly vehicle?: Vehicle; readonly now: number; readonly operation?: EwayOperation } = { now: 0 }): EwayValidation {
  const issues: EwayIssue[] = [];
  if (!gstin.test(draft.fromGstin)) issues.push(issue("EWB-GEN-001", "INVALID", "fromGstin", "Supplier GSTIN must use the 15-character GSTIN format.", "portal", "Provide a valid supplier GSTIN."));
  if (!gstin.test(draft.toGstin)) issues.push(issue("EWB-GEN-002", "INVALID", "toGstin", "Recipient GSTIN must use the 15-character GSTIN format.", "portal", "Provide a valid recipient GSTIN."));
  if (!docNo.test(draft.documentNumber)) issues.push(issue("EWB-GEN-003", "INVALID", "documentNumber", "Document number must be 1–16 letters, digits, slash, or hyphen.", "portal"));
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(draft.documentDate)) issues.push(issue("EWB-GEN-004", "INVALID", "documentDate", "Document date must be DD/MM/YYYY in the local payload.", "portal"));
  if (!pin.test(draft.fromPincode) || !pin.test(draft.toPincode)) issues.push(issue("EWB-GEN-005", "INVALID", "pincode", "From and to PIN codes must be six digits.", "portal"));
  if (!Number.isInteger(draft.approximateDistanceKm) || draft.approximateDistanceKm < 0 || draft.approximateDistanceKm > 4000) issues.push(issue("EWB-GEN-006", "INVALID", "approximateDistanceKm", "Distance must be a non-negative supported route distance; zero delegates distance determination to the EWB system.", "portal"));
  if (!draft.items.length) issues.push(issue("EWB-GEN-007", "INVALID", "items", "At least one goods item is required.", "portal"));
  draft.items.forEach((item, index) => {
    if (!hsn.test(item.hsnCode)) issues.push(issue("EWB-GEN-008", "INVALID", `items[${index}].hsnCode`, "HSN code must be 4–8 digits.", "portal"));
    if (item.quantity <= 0 || item.taxableValue <= 0) issues.push(issue("EWB-GEN-009", "INVALID", `items[${index}]`, "Item quantity and taxable value must be positive.", "portal"));
  });
  if (Math.abs(draft.items.reduce((sum, item) => sum + item.taxableValue, 0) - draft.totalInvoiceValue) > .01) issues.push(issue("EWB-GEN-010", "INVALID", "totalInvoiceValue", "Invoice value does not reconcile to the goods-item taxable values.", "portal"));
  if (draft.partAState !== "READY") issues.push(issue("EWB-PARTA-001", "INVALID", "partAState", "Part A is not ready because required goods/document data is incomplete.", "portal"));
  if (!draft.vehicleNumber) issues.push(issue("EWB-PARTB-001", context.operation === "UPDATE_PART_B" ? "INVALID" : "WARNING", "vehicleNumber", "Part B has no operational vehicle; movement documentation is not ready.", "portal", "Assign the operational vehicle then prepare Part B."));
  if (draft.vehicleNumber && !vehicle.test(formatVehicle(draft.vehicleNumber))) issues.push(issue("EWB-PARTB-002", "INVALID", "vehicleNumber", "Vehicle number does not match an official master-code format.", "masterCodes"));
  if (draft.partBState === "STALE") issues.push(issue("EWB-PARTB-003", "INVALID", "partBState", "Part B vehicle is stale against the current operational assignment.", "portal", "Prepare a dry-run Part-B vehicle update."));
  if (context.vehicle && !context.vehicle.available) issues.push(issue("EWB-OPERATIONAL-VEHICLE-UNAVAILABLE", "INVALID", "vehicle", "The current operational vehicle is unavailable; movement cannot be ready until a real replacement is assigned.", "portal"));
  if (context.vehicle && draft.vehicleNumber && formatVehicle(context.vehicle.registration) !== formatVehicle(draft.vehicleNumber)) issues.push(issue("EWB-VEHICLE-MISMATCH", "INVALID", "vehicleNumber", `Document vehicle ${draft.vehicleNumber} differs from operational vehicle ${context.vehicle.registration}.`, "portal", "Prepare a dry-run Part-B update before movement."));
  if (context.vehicle && draft.transporterId !== carrierTransporterId(context.vehicle.carrier)) issues.push(issue("EWB-TRANSPORTER-MISMATCH", "INVALID", "transporterId", "Document transporter differs from the operational carrier mapping.", "portal", "Prepare a dry-run transporter update."));
  if (context.load?.status === "cancelled") issues.push(issue("EWB-SHIPMENT-CANCELLED", "INVALID", "shipmentId", "A cancelled shipment cannot remain movement-ready; cancellation requires a separate dry-run request.", "faq"));
  if (context.operation === "CANCEL" && draft.lifecycle !== "ACTIVE_DEMO") issues.push(issue("EWB-CANCEL-001", "INVALID", "lifecycle", "Only an active local demo EWB can be prepared for cancellation.", "faq"));
  if (draft.lifecycle === "CANCELLED_DEMO" && (context.operation === "EXTEND_VALIDITY" || context.operation === "CONSOLIDATE")) issues.push(issue(context.operation === "CONSOLIDATE" ? "CEWB-002" : "EWB-EXT-003", "INVALID", "lifecycle", "A cancelled record cannot be extended or included as ready consolidated documentation.", "faq"));
  if (draft.validUntil !== undefined && context.now > draft.validUntil) issues.push(issue("EWB-VALIDITY-EXPIRED", "INVALID", "validUntil", "Demo EWB validity has expired; movement is blocked pending permitted action.", "faq"));
  return { status: status(issues), profileId: ewayComplianceProfile.id, issues };
}

export function ewayPayload(draft: EwayBillDraft, operation: EwayOperation = "GENERATE") {
  if (operation === "UPDATE_PART_B") return { ewbNo: `DEMO-${draft.id}`, vehicleNo: draft.vehicleNumber, fromPlace: "Operational current location", transMode: draft.transportMode, reasonCode: 1, reasonRem: "Due to Break Down" };
  if (operation === "UPDATE_TRANSPORTER") return { ewbNo: `DEMO-${draft.id}`, transporterId: draft.transporterId };
  if (operation === "EXTEND_VALIDITY") return { ewbNo: `DEMO-${draft.id}`, vehicleNo: draft.vehicleNumber, remainingDistance: draft.approximateDistanceKm, extnRsnCode: 5, extnRemarks: "Accident / operational delay", transMode: draft.transportMode };
  if (operation === "CANCEL") return { ewbNo: `DEMO-${draft.id}`, cancelRsnCode: 2, cancelRmrk: "Order Cancelled" };
  return { supplyType: "O", subSupplyType: "1", docType: draft.documentType, docNo: draft.documentNumber, docDate: draft.documentDate, fromGstin: draft.fromGstin, toGstin: draft.toGstin, fromPincode: Number(draft.fromPincode), toPincode: Number(draft.toPincode), fromStateCode: Number(draft.fromStateCode), toStateCode: Number(draft.toStateCode), transactionType: 1, totInvValue: draft.totalInvoiceValue, transMode: draft.transportMode, transDistance: String(draft.approximateDistanceKm), transporterId: draft.transporterId, vehicleNo: draft.vehicleNumber, vehicleType: draft.vehicleType, itemList: draft.items.map((item) => ({ productName: item.productName, productDesc: item.description, hsnCode: Number(item.hsnCode), quantity: item.quantity, qtyUnit: item.unit, taxableAmount: item.taxableValue, cgstRate: item.cgstRate, sgstRate: item.sgstRate, igstRate: item.igstRate, cessRate: 0, cessNonadvol: 0 })) };
}

export function draftFromGoods(goods: GoodsDocument, load: LoadRequest, vehicle: Vehicle | undefined, now: number): EwayBillDraft {
  const vehicleNumber = vehicle?.registration;
  const base: EwayBillDraft = { id: `draft-${goods.shipmentId}`, shipmentId: goods.shipmentId, goodsDocumentId: goods.id, documentType: goods.documentType, documentNumber: goods.documentNumber, documentDate: goods.documentDate, fromGstin: goods.consignorGstin, toGstin: goods.consigneeGstin, fromPincode: "490001", toPincode: "440001", fromStateCode: goods.consignorGstin.slice(0, 2), toStateCode: goods.consigneeGstin.slice(0, 2), transporterId: vehicle ? carrierTransporterId(vehicle.carrier) : "", transportMode: "1", approximateDistanceKm: Math.round(Math.abs(load.delivery.km - load.pickup.km)), vehicleNumber, vehicleType: "R", items: goods.items, totalInvoiceValue: goods.totalInvoiceValue, partAState: "READY", partBState: vehicleNumber ? "READY" : "BLOCKED", lifecycle: "DRAFT", profileId: ewayComplianceProfile.id, createdAt: now, updatedAt: now };
  const validation = validateEwayDraft(base, { load, vehicle, now });
  return { ...base, lifecycle: validation.status === "INVALID" ? "PREFLIGHT_FAILED" : validation.status === "WARNING" ? "DRAFT" : "READY_FOR_SUBMISSION" };
}

export function validityState(draft: EwayBillDraft, now: number) {
  if (!draft.validUntil) return "NOT_EVALUATED" as const;
  const remaining = draft.validUntil - now;
  return remaining < 0 ? "EXPIRED" as const : remaining <= 8 * 3_600_000 ? "EXTENSION_WINDOW" as const : remaining <= 24 * 3_600_000 ? "EXPIRING_SOON" as const : "VALID" as const;
}
export function extensionPreflight(draft: EwayBillDraft, actor: "shipper" | "fleet" | "operations", now: number) {
  const issues: EwayIssue[] = [];
  if (actor !== "fleet" && actor !== "operations") issues.push(issue("EWB-EXT-001", "INVALID", "actor", "Only the current transporter (or the operations demo delegate) may prepare this dry-run extension.", "extension"));
  if (!draft.validUntil || Math.abs(draft.validUntil - now) > 8 * 3_600_000) issues.push(issue("EWB-EXT-002", "INVALID", "validUntil", "Extension is available only within eight hours before or after validity expiry.", "manual"));
  if (draft.lifecycle === "CANCELLED_DEMO") issues.push(issue("EWB-EXT-003", "INVALID", "lifecycle", "A cancelled demo record cannot be extended.", "extension"));
  return { eligible: !issues.length, validation: { status: status(issues), profileId: ewayComplianceProfile.id, issues } };
}
export function syncOperationalEway(draft: EwayBillDraft, load: LoadRequest, vehicle: Vehicle | undefined, now: number): EwayBillDraft {
  const validation = validateEwayDraft(draft, { load, vehicle, now });
  const stale = validation.issues.some((entry) => ["EWB-VEHICLE-MISMATCH", "EWB-TRANSPORTER-MISMATCH", "EWB-PARTB-003"].includes(entry.ruleId));
  return { ...draft, partBState: stale ? "STALE" : draft.partBState, lifecycle: draft.lifecycle === "CANCELLED_DEMO" ? draft.lifecycle : validation.issues.some((entry) => entry.ruleId === "EWB-VALIDITY-EXPIRED") ? "EXPIRED_DEMO" : stale ? "STALE_PART_B" : draft.lifecycle, updatedAt: now };
}
function updateCandidate(draft: EwayBillDraft, operation: EwayOperation, vehicle?: Vehicle): EwayBillDraft {
  if (operation === "UPDATE_PART_B") return { ...draft, vehicleNumber: vehicle?.registration ?? draft.vehicleNumber, transporterId: vehicle ? carrierTransporterId(vehicle.carrier) : draft.transporterId, partBState: "READY", lifecycle: "ACTIVE_DEMO" };
  if (operation === "UPDATE_TRANSPORTER") return { ...draft, transporterId: vehicle ? carrierTransporterId(vehicle.carrier) : draft.transporterId, partBState: "READY", lifecycle: "ACTIVE_DEMO" };
  return draft;
}
export function applyDryRun(draft: EwayBillDraft, operation: EwayOperation, actor: string, now: number, load?: LoadRequest, vehicle?: Vehicle): { readonly draft: EwayBillDraft; readonly history: EwayLifecycleRecord } {
  // An update is specifically the recovery path for an existing operational mismatch;
  // validate the stored request shape, then apply the new operational value below.
  const candidate = updateCandidate(draft, operation, vehicle);
  const validation = operation === "EXTEND_VALIDITY" ? extensionPreflight(draft, actor === "fleet-a" ? "fleet" : "operations", now).validation : validateEwayDraft(candidate, { load: operation === "CANCEL" ? undefined : load, vehicle: operation === "UPDATE_PART_B" || operation === "UPDATE_TRANSPORTER" ? undefined : vehicle, now, operation });
  const valid = validation.status !== "INVALID";
  let next = { ...draft, updatedAt: now };
  if (valid && operation === "GENERATE") next = { ...next, lifecycle: "ACTIVE_DEMO", validUntil: now + validityMs(Math.max(1, draft.approximateDistanceKm)), partBState: draft.vehicleNumber ? "READY" : "BLOCKED" };
  if (valid && operation === "UPDATE_PART_B") next = { ...next, vehicleNumber: vehicle?.registration ?? draft.vehicleNumber, transporterId: vehicle ? carrierTransporterId(vehicle.carrier) : draft.transporterId, partBState: "READY", lifecycle: "ACTIVE_DEMO" };
  if (valid && operation === "UPDATE_TRANSPORTER") next = { ...next, transporterId: vehicle ? carrierTransporterId(vehicle.carrier) : draft.transporterId, lifecycle: "ACTIVE_DEMO" };
  if (valid && operation === "EXTEND_VALIDITY") next = { ...next, lifecycle: "ACTIVE_DEMO", validUntil: now + validityMs(Math.max(1, draft.approximateDistanceKm)) };
  if (valid && operation === "CANCEL") next = { ...next, lifecycle: "CANCELLED_DEMO" };
  return { draft: next, history: { id: `eway-history-${draft.id}-${now}-${operation}`, draftId: draft.id, operation, requestSnapshot: ewayPayload(next, operation), validation, actor, timestamp: now, result: valid ? "LOCAL_APPLIED" : "LOCAL_REJECTED", note: valid ? "Dry run only — not sent to GST E-Way Bill system." : "Dry run rejected locally — not sent to GST E-Way Bill system." } };
}
export function prepareDryRun(draft: EwayBillDraft, operation: EwayOperation, actor: string, now: number, load?: LoadRequest, vehicle?: Vehicle): DryRunOperation {
  const candidate = updateCandidate(draft, operation, vehicle);
  const validation = operation === "EXTEND_VALIDITY" ? extensionPreflight(draft, actor === "fleet-a" ? "fleet" : "operations", now).validation : validateEwayDraft(candidate, { load: operation === "CANCEL" ? undefined : load, vehicle: operation === "UPDATE_PART_B" || operation === "UPDATE_TRANSPORTER" ? undefined : vehicle, now, operation });
  return { id: `dryrun-${draft.id}-${operation}-${now}`, draftId: draft.id, operation, requestPayload: ewayPayload(candidate, operation), validation, status: validation.status === "INVALID" ? "FAILED_VALIDATION" : "PREPARED", preparedAt: now, preparedBy: actor };
}
export function applyPreparedDryRun(draft: EwayBillDraft, prepared: DryRunOperation, actor: string, now: number, load?: LoadRequest, vehicle?: Vehicle) {
  if (prepared.status !== "PREPARED") return { draft, operation: prepared, history: undefined };
  const latest = prepareDryRun(draft, prepared.operation, actor, now, load, vehicle);
  if (latest.validation.status === "INVALID" || JSON.stringify(latest.requestPayload) !== JSON.stringify(prepared.requestPayload)) return { draft, operation: { ...prepared, status: "SUPERSEDED" as const }, history: undefined };
  const applied = applyDryRun(draft, prepared.operation, actor, now, load, vehicle);
  return { draft: applied.draft, operation: { ...prepared, status: "APPLIED_DEMO" as const, appliedAt: now, appliedBy: actor }, history: applied.history };
}
export function validateConsolidated(draft: ConsolidatedEwayDraft, constituents: readonly EwayBillDraft[], vehicle: Vehicle | undefined, now: number): EwayValidation {
  const issues: EwayIssue[] = [];
  if (!constituents.length) issues.push(issue("CEWB-001", "INVALID", "constituentDraftIds", "A consolidated EWB requires individual constituent EWB records.", "faq"));
  constituents.forEach((item) => {
    if (item.lifecycle !== "ACTIVE_DEMO") issues.push(issue("CEWB-002", "INVALID", item.id, "Each constituent must be individually demo-active before consolidated documentation.", "faq"));
    if (item.partBState !== "READY") issues.push(issue("CEWB-003", "INVALID", item.id, "A constituent Part B is stale or blocked.", "faq"));
    if (item.validUntil !== undefined && now > item.validUntil) issues.push(issue("CEWB-004", "INVALID", item.id, "An expired constituent cannot be carried as ready documentation.", "faq"));
    if (formatVehicle(item.vehicleNumber ?? "") !== formatVehicle(draft.vehicleNumber)) issues.push(issue("CEWB-005", "INVALID", item.id, "Constituent vehicle differs from consolidated trip vehicle.", "faq"));
  });
  if (vehicle && formatVehicle(vehicle.registration) !== formatVehicle(draft.vehicleNumber)) issues.push(issue("CEWB-006", "INVALID", "vehicleNumber", "Consolidated vehicle differs from current operational vehicle.", "faq"));
  return { status: status(issues), profileId: ewayComplianceProfile.id, issues };
}
export function movementReadiness(drafts: readonly EwayBillDraft[], consolidated: ConsolidatedEwayDraft | undefined, vehicle: Vehicle | undefined, loads: readonly LoadRequest[], now: number): { readonly status: MovementDocumentationReadiness; readonly issues: readonly EwayIssue[] } {
  if (!drafts.length) return { status: "NOT_REQUIRED_OR_NOT_EVALUATED", issues: [issue("EWB-APPLICABILITY-UNKNOWN", "NOT_EVALUATED", "drafts", "EWB applicability is not determined automatically by this demo.", "portal")] };
  const issues = drafts.flatMap((draft) => validateEwayDraft(draft, { load: loads.find((load) => load.id === draft.shipmentId), vehicle, now }).issues).concat(consolidated?.validation.issues ?? []);
  return { status: issues.some((entry) => entry.severity === "INVALID") ? "BLOCKED" : issues.some((entry) => entry.severity === "WARNING") ? "WARNING" : "READY", issues };
}
/** Sole operational gate used by departure, Compliance, Driver, and exception projection. */
export const evaluateMovementDocumentationReadiness = movementReadiness;

/** Explicit departure policy. Unknown applicability is never truthily coerced to READY. */
export function movementDepartureDecision(readiness: MovementDocumentationReadiness): MovementDepartureDecision {
  if (readiness === "READY") return { allowed: true };
  if (readiness === "WARNING") return { allowed: true, reason: "EWB_WARNING_REQUIRES_MONITORING" };
  if (readiness === "NOT_REQUIRED_OR_NOT_EVALUATED") return { allowed: false, reason: "EWB_APPLICABILITY_NOT_EVALUATED" };
  return { allowed: false, reason: "EWB_BLOCKED" };
}

export type ComplianceRole = "shipper" | "fleet" | "operations" | "driver";
export interface ComplianceProjection { readonly readiness?: MovementDocumentationReadiness; readonly drafts: readonly Pick<EwayBillDraft, "id" | "shipmentId" | "vehicleNumber" | "transporterId" | "partAState" | "partBState" | "lifecycle" | "validUntil">[]; readonly goodsDocuments: readonly GoodsDocument[]; readonly canEdit: boolean; }
export interface ComplianceMutationDecision { readonly allowed: boolean; readonly code?: "DENIED"; }
/** Service-boundary privacy projection; UI never receives hidden tax/payload data. */
export function complianceProjection(role: ComplianceRole, principalId: string, drafts: readonly EwayBillDraft[], goods: readonly GoodsDocument[], readiness: MovementDocumentationReadiness): ComplianceProjection {
  if (role === "driver") return { readiness, drafts: [], goodsDocuments: [], canEdit: false };
  if (role === "fleet") return { readiness, drafts: drafts.map(({ id, shipmentId, vehicleNumber, transporterId, partAState, partBState, lifecycle, validUntil }) => ({ id, shipmentId, vehicleNumber, transporterId, partAState, partBState, lifecycle, validUntil })), goodsDocuments: [], canEdit: true };
  const own = role === "shipper" ? goods.filter((item) => item.consignorGstin === (principalId === "shipper-a" ? "22ABCDE1234F1Z5" : "")) : goods;
  const allowed = new Set(own.map((item) => item.shipmentId));
  return { readiness, drafts: drafts.filter((item) => allowed.has(item.shipmentId)).map(({ id, shipmentId, vehicleNumber, transporterId, partAState, partBState, lifecycle, validUntil }) => ({ id, shipmentId, vehicleNumber, transporterId, partAState, partBState, lifecycle, validUntil })), goodsDocuments: own, canEdit: true };
}

/**
 * Local service-boundary policy for dry-run mutations.  This is deliberately
 * separate from UI visibility so an imported or stale client cannot mutate a
 * different shipper's document or let a driver advance a dry-run lifecycle.
 */
export function authorizeComplianceMutation(role: ComplianceRole, principalId: string, operation: EwayOperation, draft: EwayBillDraft, goods: readonly GoodsDocument[]): ComplianceMutationDecision {
  if (role === "operations") return { allowed: true };
  if (role === "driver") return { allowed: false, code: "DENIED" };
  if (role === "fleet") return { allowed: ["UPDATE_PART_B", "UPDATE_TRANSPORTER", "EXTEND_VALIDITY", "CONSOLIDATE"].includes(operation) };
  const owner = goods.find((item) => item.id === draft.goodsDocumentId)?.consignorGstin === "22ABCDE1234F1Z5" && principalId === "shipper-a";
  return { allowed: Boolean(owner && ["GENERATE", "CANCEL"].includes(operation)), ...(owner && ["GENERATE", "CANCEL"].includes(operation) ? {} : { code: "DENIED" as const }) };
}
export function makeGoodsDocuments(loads: readonly LoadRequest[]): readonly GoodsDocument[] {
  return loads.filter((load) => load.cargoClass !== "hazmat").map((load, index) => ({ id: `goods-${load.id}`, shipmentId: load.id, documentType: "INV", documentNumber: `DEMO-${String(index + 101).padStart(3, "0")}`, documentDate: "15/08/2026", consignorGstin: "22ABCDE1234F1Z5", consigneeGstin: "27ABCDE1234F1Z3", consignorName: load.shipper, consigneeName: `Consignee · ${load.delivery.name}`, items: [{ productName: load.commodity, description: `Synthetic demo goods for ${load.shipper}`, hsnCode: index % 2 ? "4819" : "7308", quantity: Math.max(1, Math.round(load.weightT * 10)), unit: "PCS", taxableValue: Math.round(load.referenceDedicatedPrice * 4), cgstRate: 0, sgstRate: 0, igstRate: 18 }], totalInvoiceValue: Math.round(load.referenceDedicatedPrice * 4), demo: true }));
}

/** Compatibility façade retained for the earlier dry-run preview contract. */
export interface LegacyEWayBillDraft { readonly fromGstin: string; readonly toGstin: string; readonly documentNumber: string; readonly documentDate: string; readonly vehicleNumber: string; readonly hsnCode: string; readonly quantity: number; readonly taxableAmount: number; readonly fromPincode: string; readonly toPincode: string; readonly distanceKm: number; }
export const sampleEWayDraft: LegacyEWayBillDraft = { fromGstin: "22ABCDE1234F1Z5", toGstin: "27ABCDE1234F1Z3", documentNumber: "BFP-2026-0815", documentDate: "15/08/2026", vehicleNumber: "CG04LM2207", hsnCode: "7308", quantity: 80, taxableAmount: 84000, fromPincode: "490001", toPincode: "440001", distanceKm: 294 };
export const eWayBillGateway = {
  validateDraft(input: LegacyEWayBillDraft) {
    const result: string[] = [];
    if (!gstin.test(input.fromGstin)) result.push("FROM_GSTIN_INVALID");
    if (!gstin.test(input.toGstin)) result.push("TO_GSTIN_INVALID");
    if (!hsn.test(input.hsnCode)) result.push("HSN_CODE_INVALID");
    if (!vehicle.test(formatVehicle(input.vehicleNumber))) result.push("VEHICLE_NUMBER_INVALID");
    if (!pin.test(input.fromPincode) || !pin.test(input.toPincode)) result.push("PINCODE_INVALID");
    if (input.distanceKm < 0 || input.distanceKm > 4000) result.push("DISTANCE_INVALID");
    return result;
  },
  renderOfficialPayload(input: LegacyEWayBillDraft) { return { vehicleNo: input.vehicleNumber, docNo: input.documentNumber, docDate: input.documentDate, fromGstin: input.fromGstin, toGstin: input.toGstin, transDistance: String(input.distanceKm) }; },
  submit(): never { throw new Error("OFFICIAL_SUBMIT_UNAVAILABLE: credentials are not configured."); },
};
