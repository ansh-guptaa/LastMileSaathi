import { describe, expect, it } from "vitest";
import { demoLoads, plannedReturnTruck } from "./fixtures";
import { applyDryRun, applyPreparedDryRun, complianceProjection, draftFromGoods, extensionPreflight, makeGoodsDocuments, movementReadiness, prepareDryRun, validateConsolidated, validateEwayDraft } from "./eway";
import { transitionLoad } from "./workflow";

const now = plannedReturnTruck.departAt;
const goods = makeGoodsDocuments(demoLoads)[0];
const draft = draftFromGoods(goods, demoLoads[0], plannedReturnTruck, now);

describe("source-pinned E-Way Bill dry-run lifecycle", () => {
  it("accepts a deterministic prepared draft and never assigns an official number", () => {
    expect(validateEwayDraft(draft, { load: demoLoads[0], vehicle: plannedReturnTruck, now }).status).toBe("VALID");
    const generated = applyDryRun(draft, "GENERATE", "shipper-a", now, demoLoads[0], plannedReturnTruck);
    expect(generated.draft.lifecycle).toBe("ACTIVE_DEMO");
    expect(generated.history.note).toContain("not sent");
    expect(JSON.stringify(generated)).not.toContain("ackNo");
  });
  it("detects structural and cross-domain vehicle/transporter inconsistencies", () => {
    const bad = validateEwayDraft({ ...draft, fromGstin: "bad", vehicleNumber: "not-a-plate", transporterId: "OTHER" }, { load: demoLoads[0], vehicle: plannedReturnTruck, now });
    expect(bad.issues.map((item) => item.ruleId)).toEqual(expect.arrayContaining(["EWB-GEN-001", "EWB-PARTB-002", "EWB-TRANSPORTER-MISMATCH"]));
  });
  it("marks a changed vehicle Part B stale and recovers through local update", () => {
    const active = applyDryRun(draft, "GENERATE", "shipper-a", now, demoLoads[0], plannedReturnTruck).draft;
    const replacement = { ...plannedReturnTruck, id: "replacement", registration: "MH 49 TR 4821", carrier: "Vidarbha Transport" };
    const stale = validateEwayDraft(active, { load: demoLoads[0], vehicle: replacement, now });
    expect(stale.issues.map((item) => item.ruleId)).toContain("EWB-VEHICLE-MISMATCH");
    expect(applyDryRun(active, "UPDATE_PART_B", "fleet-a", now, demoLoads[0], replacement).draft.partBState).toBe("READY");
  });
  it("enforces expiry, transporter-side extension window and cancellation lifecycle", () => {
    const active = applyDryRun(draft, "GENERATE", "shipper-a", now, demoLoads[0], plannedReturnTruck).draft;
    expect(extensionPreflight(active, "fleet", (active.validUntil ?? now) - 2 * 3_600_000).eligible).toBe(true);
    expect(extensionPreflight(active, "shipper", (active.validUntil ?? now) - 2 * 3_600_000).eligible).toBe(false);
    expect(validateEwayDraft(active, { load: demoLoads[0], vehicle: plannedReturnTruck, now: (active.validUntil ?? now) + 1 }).issues.map((item) => item.ruleId)).toContain("EWB-VALIDITY-EXPIRED");
    expect(applyDryRun(active, "CANCEL", "shipper-a", now, demoLoads[0], plannedReturnTruck).draft.lifecycle).toBe("CANCELLED_DEMO");
  });
  it("keeps a consolidated trip blocked until every constituent is active and consistent", () => {
    const active = applyDryRun(draft, "GENERATE", "shipper-a", now, demoLoads[0], plannedReturnTruck).draft;
    const cewb = { id: "cewb", tripId: "trip", vehicleId: plannedReturnTruck.id, vehicleNumber: plannedReturnTruck.registration, transporterId: active.transporterId, constituentDraftIds: [active.id, "bad"], lifecycle: "DRAFT" as const, validation: { status: "NOT_EVALUATED" as const, profileId: active.profileId, issues: [] }, createdAt: now, updatedAt: now };
    expect(validateConsolidated(cewb, [active, { ...active, id: "bad", lifecycle: "PREFLIGHT_FAILED" }], plannedReturnTruck, now).issues.map((item) => item.ruleId)).toContain("CEWB-002");
    expect(movementReadiness([active], undefined, plannedReturnTruck, demoLoads, now).status).toBe("READY");
  });
  it("keeps a prepared Part-B recovery stale until explicitly applied and applies idempotently", () => {
    const active = applyDryRun(draft, "GENERATE", "shipper-a", now, demoLoads[0], plannedReturnTruck).draft;
    const replacement = { ...plannedReturnTruck, registration: "MH 49 TR 4821", carrier: "Vidarbha Transport" };
    const prepared = prepareDryRun(active, "UPDATE_PART_B", "fleet-a", now, demoLoads[0], replacement);
    expect(prepared.status).toBe("PREPARED");
    expect(active.vehicleNumber).toBe(plannedReturnTruck.registration);
    const applied = applyPreparedDryRun(active, prepared, "fleet-a", now, demoLoads[0], replacement);
    expect(applied.draft.vehicleNumber).toBe(replacement.registration);
    expect(applied.operation.status).toBe("APPLIED_DEMO");
    expect(applyPreparedDryRun(applied.draft, applied.operation, "fleet-a", now, demoLoads[0], replacement).history).toBeUndefined();
  });
  it("distinguishes READY, WARNING, BLOCKED and NOT_EVALUATED movement states", () => {
    const active = applyDryRun(draft, "GENERATE", "shipper-a", now, demoLoads[0], plannedReturnTruck).draft;
    expect(movementReadiness([active], undefined, plannedReturnTruck, demoLoads, now).status).toBe("READY");
    expect(movementReadiness([{ ...active, vehicleNumber: undefined, partBState: "BLOCKED" }], undefined, plannedReturnTruck, demoLoads, now).status).toBe("WARNING");
    expect(movementReadiness([{ ...active, partBState: "STALE" }], undefined, plannedReturnTruck, demoLoads, now).status).toBe("BLOCKED");
    expect(movementReadiness([], undefined, plannedReturnTruck, demoLoads, now).status).toBe("NOT_REQUIRED_OR_NOT_EVALUATED");
  });
  it("enforces serialized shipper, fleet and driver privacy projections", () => {
    const multi = [
      { ...goods, shipmentId: "a", consignorGstin: "22ABCDE1234F1Z5", totalInvoiceValue: 100 },
      { ...goods, id: "goods-b", shipmentId: "b", consignorGstin: "27ABCDE1234F1Z3", totalInvoiceValue: 200, items: [{ ...goods.items[0], taxableValue: 200 }] },
      { ...goods, id: "goods-c", shipmentId: "c", consignorGstin: "29ABCDE1234F1Z3", totalInvoiceValue: 300, items: [{ ...goods.items[0], taxableValue: 300 }] },
    ];
    const drafts = multi.map((item, index) => ({ ...draft, id: `draft-${index}`, shipmentId: item.shipmentId, goodsDocumentId: item.id }));
    const shipper = complianceProjection("shipper", "shipper-a", drafts, multi, "READY");
    expect(shipper.goodsDocuments.map((item) => item.shipmentId)).toEqual(["a"]);
    expect(JSON.stringify(shipper)).not.toContain("200");
    const fleet = complianceProjection("fleet", "fleet-a", drafts, multi, "WARNING");
    expect(JSON.stringify(fleet)).not.toContain("taxableValue");
    expect(complianceProjection("driver", "driver-a", drafts, multi, "BLOCKED")).toEqual({ readiness: "BLOCKED", drafts: [], goodsDocuments: [], canEdit: false });
  });
  it("keeps an operational shipment cancellation separate from EWB cancellation until the prepared dry run is applied", () => {
    const active = applyDryRun(draft, "GENERATE", "shipper-a", now, demoLoads[0], plannedReturnTruck).draft;
    const cancelledShipment = { ...demoLoads[0], status: transitionLoad("open", "cancelled") };
    expect(cancelledShipment.status).toBe("cancelled");
    expect(active.lifecycle).toBe("ACTIVE_DEMO");
    const prepared = prepareDryRun(active, "CANCEL", "shipper-a", now, cancelledShipment, plannedReturnTruck);
    expect(prepared.status).toBe("PREPARED");
    expect(active.lifecycle).toBe("ACTIVE_DEMO");
    const applied = applyPreparedDryRun(active, prepared, "shipper-a", now, cancelledShipment, plannedReturnTruck);
    expect(applied.draft.lifecycle).toBe("CANCELLED_DEMO");
    expect(applied.history?.result).toBe("LOCAL_APPLIED");
  });
});
