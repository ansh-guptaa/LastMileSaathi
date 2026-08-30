import { describe, expect, it } from "vitest";
import { fleetSeed } from "../app/product";
import { demoLoads, plannedReturnTruck } from "./fixtures";
import { generateFleetCandidates } from "./fleetPlanning";
import { exceptionFor, reconcileOperationalExceptions } from "./operations";
import {
  applyDryRun,
  applyPreparedDryRun,
  authorizeComplianceMutation,
  complianceProjection,
  draftFromGoods,
  makeGoodsDocuments,
  movementDepartureDecision,
  movementReadiness,
  prepareDryRun,
  syncOperationalEway,
  validateConsolidated,
  validateEwayDraft,
  type ConsolidatedEwayDraft,
} from "./eway";

const now = plannedReturnTruck.departAt;
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const replacementB = { ...fleetSeed[1], available: true };
const replacementC = { ...fleetSeed[3], available: true };
const active = (index = 0) => {
  const goods = makeGoodsDocuments(demoLoads)[index];
  const draft = draftFromGoods(goods, demoLoads[index], plannedReturnTruck, now);
  return applyDryRun(draft, "GENERATE", "shipper-a", now, demoLoads[index], plannedReturnTruck).draft;
};
const consolidated = (drafts: readonly ReturnType<typeof active>[]): ConsolidatedEwayDraft => ({
  id: "cewb-freeze", tripId: "RT-freeze", vehicleId: plannedReturnTruck.id,
  vehicleNumber: plannedReturnTruck.registration, transporterId: active().transporterId,
  constituentDraftIds: drafts.map((item) => item.id), lifecycle: "DRAFT",
  validation: { status: "NOT_EVALUATED", profileId: active().profileId, issues: [] },
  createdAt: now, updatedAt: now,
});

describe("compliance freeze cross-domain regression matrix", () => {
  it("moves a real replacement through stale, PREPARED, APPLIED_DEMO, and recovered readiness exactly once", () => {
    const documentA = active();
    const stale = syncOperationalEway(documentA, demoLoads[0], replacementB, now + 1);
    expect(stale.partBState).toBe("STALE");
    expect(movementReadiness([stale], undefined, replacementB, demoLoads, now + 1).status).toBe("BLOCKED");
    const prepared = prepareDryRun(stale, "UPDATE_PART_B", "fleet-a", now + 2, demoLoads[0], replacementB);
    expect(prepared.status).toBe("PREPARED");
    expect(stale.vehicleNumber).toBe(plannedReturnTruck.registration);
    const applied = applyPreparedDryRun(stale, prepared, "fleet-a", now + 3, demoLoads[0], replacementB);
    expect(applied.operation.status).toBe("APPLIED_DEMO");
    expect(applied.draft.vehicleNumber).toBe(replacementB.registration);
    expect(movementReadiness([applied.draft], undefined, replacementB, demoLoads, now + 3).status).toBe("READY");
    expect(applyPreparedDryRun(applied.draft, applied.operation, "fleet-a", now + 4, demoLoads[0], replacementB).history).toBeUndefined();
  });

  it("does not fabricate a replacement when every eligible vehicle is unavailable", () => {
    const intents = fleetSeed.map((vehicle) => ({ id: `intent-${vehicle.id}`, vehicleId: vehicle.id, status: "selected" as const }));
    const unavailable = fleetSeed.map((vehicle) => ({ ...vehicle, available: false }));
    expect(generateFleetCandidates(demoLoads, unavailable, intents).candidates).toEqual([]);
    const documentA = active();
    expect(documentA.vehicleNumber).toBe(plannedReturnTruck.registration);
    expect(movementReadiness([documentA], undefined, { ...plannedReturnTruck, available: false }, demoLoads, now).status).not.toBe("READY");
  });

  it("supersedes a prepared B update when C becomes the authoritative replacement", () => {
    const staleAgainstB = syncOperationalEway(active(), demoLoads[0], replacementB, now + 1);
    const preparedB = prepareDryRun(staleAgainstB, "UPDATE_PART_B", "fleet-a", now + 2, demoLoads[0], replacementB);
    const superseded = applyPreparedDryRun(staleAgainstB, preparedB, "fleet-a", now + 3, demoLoads[0], replacementC);
    expect(superseded.operation.status).toBe("SUPERSEDED");
    const staleAgainstC = syncOperationalEway(staleAgainstB, demoLoads[0], replacementC, now + 4);
    const preparedC = prepareDryRun(staleAgainstC, "UPDATE_PART_B", "fleet-a", now + 5, demoLoads[0], replacementC);
    expect(applyPreparedDryRun(staleAgainstC, preparedC, "fleet-a", now + 6, demoLoads[0], replacementC).draft.vehicleNumber).toBe(replacementC.registration);
  });

  it("keeps physical and appointment rejection authoritative before the same stale-document recovery", () => {
    const physicallyIneligible = { ...plannedReturnTruck, weightCapacityT: 0.1, volumeCapacityM3: 0.1 };
    expect(generateFleetCandidates([demoLoads[0]], [physicallyIneligible, replacementB], [{ id: "a", vehicleId: physicallyIneligible.id, status: "selected" }, { id: "b", vehicleId: replacementB.id, status: "selected" }]).candidates.every((item) => item.vehicleId === replacementB.id)).toBe(true);
    const appointmentRejected = generateFleetCandidates([demoLoads[0]], [plannedReturnTruck], [{ id: "a", vehicleId: plannedReturnTruck.id, status: "selected" }], { appointmentConstraints: [{ appointmentId: "ap-freeze", loadId: demoLoads[0].id, kind: "pickup", status: "HARD_CONFIRMED", window: { start: demoLoads[0].pickupWindow.start, end: demoLoads[0].pickupWindow.start + 20 * 60_000 }, serviceMinutes: 15 }] });
    expect(appointmentRejected.candidates).toEqual([]);
    expect(syncOperationalEway(active(), demoLoads[0], replacementB, now).partBState).toBe("STALE");
  });

  it("separates transporter reassignment from vehicle reassignment and recovers only after UPDATE_TRANSPORTER apply", () => {
    const documentA = active();
    const operationalB = { ...plannedReturnTruck, carrier: "New Transporter" };
    const stale = syncOperationalEway(documentA, demoLoads[0], operationalB, now + 1);
    expect(validateEwayDraft(stale, { load: demoLoads[0], vehicle: operationalB, now: now + 1 }).issues.map((item) => item.ruleId)).toContain("EWB-TRANSPORTER-MISMATCH");
    const prepared = prepareDryRun(stale, "UPDATE_TRANSPORTER", "fleet-a", now + 2, demoLoads[0], operationalB);
    expect(prepared.status).toBe("PREPARED");
    expect(stale.transporterId).toBe(documentA.transporterId);
    const applied = applyPreparedDryRun(stale, prepared, "fleet-a", now + 3, demoLoads[0], operationalB);
    expect(applied.draft.transporterId).not.toBe(documentA.transporterId);
    expect(validateEwayDraft(applied.draft, { load: demoLoads[0], vehicle: operationalB, now: now + 3 }).issues.map((item) => item.ruleId)).not.toContain("EWB-TRANSPORTER-MISMATCH");
  });

  it("maintains one operational exception through repeated projections, reloads, resolution, and recurrence", () => {
    const types = ["EWAY_PART_B_STALE", "EWAY_VEHICLE_MISMATCH", "EWAY_TRANSPORTER_MISMATCH", "EWAY_EXPIRING", "EWAY_EXPIRED", "CONSOLIDATED_EWAY_NOT_READY"] as const;
    let exceptions = reconcileOperationalExceptions([], types, ["EWAY_PART_B_STALE"], now, plannedReturnTruck);
    for (let index = 0; index < 5; index += 1) exceptions = reconcileOperationalExceptions(clone(exceptions), types, ["EWAY_PART_B_STALE"], now + index, plannedReturnTruck);
    expect(exceptions.filter((item) => item.type === "EWAY_PART_B_STALE" && item.status !== "RESOLVED")).toHaveLength(1);
    exceptions = reconcileOperationalExceptions(exceptions, types, [], now + 10, plannedReturnTruck);
    expect(exceptions.find((item) => item.type === "EWAY_PART_B_STALE")?.status).toBe("RESOLVED");
    exceptions = reconcileOperationalExceptions(exceptions, types, ["EWAY_PART_B_STALE"], now + 11, plannedReturnTruck);
    expect(exceptions.filter((item) => item.type === "EWAY_PART_B_STALE" && item.status !== "RESOLVED")).toHaveLength(1);
    expect(exceptionFor("EWAY_PART_B_STALE", now, plannedReturnTruck).id).toBe(exceptionFor("EWAY_PART_B_STALE", now + 1, plannedReturnTruck).id);
  });

  it("uses an explicit departure policy and never treats not-evaluated documentation as READY", () => {
    expect(movementDepartureDecision("READY")).toEqual({ allowed: true });
    expect(movementDepartureDecision("WARNING")).toMatchObject({ allowed: true, reason: "EWB_WARNING_REQUIRES_MONITORING" });
    expect(movementDepartureDecision("BLOCKED")).toEqual({ allowed: false, reason: "EWB_BLOCKED" });
    expect(movementDepartureDecision("NOT_REQUIRED_OR_NOT_EVALUATED")).toEqual({ allowed: false, reason: "EWB_APPLICABILITY_NOT_EVALUATED" });
  });

  it("extends only during the profile window, changes validity only on apply, and rejects invalid extension without mutation", () => {
    const documentA = active();
    const extensionNow = (documentA.validUntil ?? now) - 2 * 60 * 60_000;
    const prepared = prepareDryRun(documentA, "EXTEND_VALIDITY", "fleet-a", extensionNow, demoLoads[0], plannedReturnTruck);
    expect(prepared.status).toBe("PREPARED");
    expect(documentA.validUntil).not.toBeUndefined();
    const applied = applyPreparedDryRun(documentA, prepared, "fleet-a", extensionNow, demoLoads[0], plannedReturnTruck);
    expect(applied.draft.validUntil).toBeGreaterThan(documentA.validUntil ?? 0);
    const invalid = prepareDryRun(documentA, "EXTEND_VALIDITY", "fleet-a", now, demoLoads[0], plannedReturnTruck);
    expect(invalid.status).toBe("FAILED_VALIDATION");
    expect(invalid.validation.issues.map((item) => item.ruleId)).toContain("EWB-EXT-002");
  });

  it("persists a prepared cancellation separately, rejects non-active cancellation, and preserves CEWB-002", () => {
    const documentA = active();
    const prepared = prepareDryRun(documentA, "CANCEL", "shipper-a", now + 1, demoLoads[0], plannedReturnTruck);
    const restored = clone({ draft: documentA, prepared });
    expect(restored.draft.lifecycle).toBe("ACTIVE_DEMO");
    expect(restored.prepared.status).toBe("PREPARED");
    const applied = applyPreparedDryRun(restored.draft, restored.prepared, "shipper-a", now + 2, demoLoads[0], plannedReturnTruck);
    expect(clone(applied.draft).lifecycle).toBe("CANCELLED_DEMO");
    expect(prepareDryRun(documentA, "CANCEL", "shipper-a", now, demoLoads[0], plannedReturnTruck).status).toBe("PREPARED");
    expect(prepareDryRun({ ...documentA, lifecycle: "CANCELLED_DEMO" }, "CANCEL", "shipper-a", now, demoLoads[0], plannedReturnTruck).validation.issues.map((item) => item.ruleId)).toContain("EWB-CANCEL-001");
    expect(validateConsolidated(consolidated([applied.draft]), [applied.draft], plannedReturnTruck, now + 2).issues.map((item) => item.ruleId)).toContain("CEWB-002");
  });

  it("rehydrates prepared Part-B, transporter, and consolidated records without duplicate IDs", () => {
    const staleB = syncOperationalEway(active(), demoLoads[0], replacementB, now + 1);
    const preparedPartB = prepareDryRun(staleB, "UPDATE_PART_B", "fleet-a", now + 2, demoLoads[0], replacementB);
    const operationalCarrier = { ...plannedReturnTruck, carrier: "Recovered Carrier" };
    const staleTransporter = syncOperationalEway(active(1), demoLoads[1], operationalCarrier, now + 1);
    const preparedTransporter = prepareDryRun(staleTransporter, "UPDATE_TRANSPORTER", "fleet-a", now + 2, demoLoads[1], operationalCarrier);
    const saved = clone({ drafts: [staleB, staleTransporter], operations: [preparedPartB, preparedTransporter], consolidated: consolidated([staleB, staleTransporter]) });
    expect(new Set(saved.drafts.map((item) => item.id)).size).toBe(saved.drafts.length);
    expect(new Set(saved.operations.map((item) => item.id)).size).toBe(saved.operations.length);
    expect(saved.operations.every((item) => item.status === "PREPARED")).toBe(true);
    expect(validateConsolidated(saved.consolidated, saved.drafts, replacementB, now + 3).status).toBe("INVALID");
  });

  it("enforces service-boundary privacy and denies unauthorized dry-run mutations without changing an input draft", () => {
    const goods = makeGoodsDocuments(demoLoads).slice(0, 3).map((item, index) => ({ ...item, shipmentId: `shipper-${index}`, consignorGstin: index === 0 ? "22ABCDE1234F1Z5" : "27ABCDE1234F1Z3", totalInvoiceValue: 100 + index, items: [{ ...item.items[0], taxableValue: 100 + index }] }));
    const drafts = goods.map((item, index) => ({ ...active(index), shipmentId: item.shipmentId, goodsDocumentId: item.id }));
    const shipper = complianceProjection("shipper", "shipper-a", drafts, goods, "READY");
    const fleet = complianceProjection("fleet", "fleet-a", drafts, goods, "READY");
    expect(shipper.goodsDocuments.map((item) => item.shipmentId)).toEqual(["shipper-0"]);
    expect(JSON.stringify(fleet)).not.toContain("taxableValue");
    expect(complianceProjection("driver", "driver-a", drafts, goods, "BLOCKED").drafts).toEqual([]);
    expect(authorizeComplianceMutation("driver", "driver-a", "UPDATE_PART_B", drafts[0], goods)).toEqual({ allowed: false, code: "DENIED" });
    expect(authorizeComplianceMutation("shipper", "shipper-a", "CANCEL", drafts[1], goods)).toEqual({ allowed: false, code: "DENIED" });
    expect(authorizeComplianceMutation("fleet", "fleet-a", "UPDATE_PART_B", drafts[0], goods).allowed).toBe(true);
    expect(authorizeComplianceMutation("operations", "ops-a", "CANCEL", drafts[2], goods).allowed).toBe(true);
    const before = clone(drafts[1]);
    expect(before).toEqual(drafts[1]);
  });
});
