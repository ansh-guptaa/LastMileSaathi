import { describe, expect, it } from "vitest";
import { demoLoads, plannedReturnTruck } from "../domain/fixtures";
import { optimizeBackhaul } from "../domain/optimizer";
import {
  CachedRoadMatrixProvider,
  FixtureRoutingCostProvider,
} from "../domain/routing";
import {
  compareRuns,
  draftToLoad,
  historyEntry,
  isImportableScenario,
  shipmentDraftDefaults,
  documentReadinessForNewShipment,
  validateShipmentDraft,
  type ShipmentDraft,
} from "./product";

const draft: ShipmentDraft = {
  shipper: "Test Co",
  commodity: "Pulses",
  cargoClass: "general",
  pickupId: "raipur",
  deliveryId: "nagpur",
  weightT: 2,
  volumeM3: 8,
  pickupStart: 1_800_000_000_000,
  pickupEnd: 1_800_010_800_000,
  deliveryStart: 1_800_014_400_000,
  deliveryEnd: 1_800_021_600_000,
  priority: 2,
  referenceDedicatedPrice: 14000,
};

describe("product-completeness helpers", () => {
  it("validates and maps a shipment draft into the optimizer domain model", () => {
    expect(validateShipmentDraft(draft)).toEqual([]);
    expect(
      validateShipmentDraft({ ...draft, deliveryId: "raipur", weightT: 0 }),
    ).toEqual(
      expect.arrayContaining([
        "Origin and destination must differ",
        "Weight must be greater than zero",
      ]),
    );
    expect(draftToLoad(draft, "load-test")).toMatchObject({
      id: "load-test",
      shipper: "Test Co",
      status: "open",
      pickup: { id: "raipur" },
      delivery: { id: "nagpur" },
    });
  });
  it("validates detailed package groups and preserves them on shipment mapping", () => {
    const cargoUnits = [{ id: "pallet", quantity: 2, lengthCm: 120, widthCm: 100, heightCm: 90, weightKg: 420, packageType: "PALLET" as const, stackable: true, maxStackWeightKg: 800, orientationPolicy: "UPRIGHT_ONLY" as const }];
    expect(validateShipmentDraft({ ...draft, cargoUnits })).toEqual([]);
    expect(draftToLoad({ ...draft, cargoUnits }, "dimensioned").cargoUnits).toEqual(cargoUnits);
    expect(validateShipmentDraft({ ...draft, cargoUnits: [{ ...cargoUnits[0], quantity: 0, lengthCm: -1, maxStackWeightKg: 10 }] })).toEqual(expect.arrayContaining([expect.stringContaining("quantity"), expect.stringContaining("dimensions"), expect.stringContaining("maximum stack weight")]));
  });
  it("records comparable optimization snapshots", () => {
    const result = optimizeBackhaul(demoLoads, plannedReturnTruck);
    const entry = historyEntry(result, "Manual rerun", 1_800_000_000_000);
    expect(entry.selectedLoadIds).toEqual(result.selected?.loadIds ?? []);
    expect(compareRuns(undefined, entry).added).toEqual(entry.selectedLoadIds);
    expect(compareRuns(entry, entry)).toMatchObject({
      retained: entry.selectedLoadIds,
      added: [],
      removed: [],
    });
  });
  it("uses a cached road leg when supplied and falls back deterministically otherwise", () => {
    const fallback = new FixtureRoutingCostProvider();
    const cached = new CachedRoadMatrixProvider(
      { "raipur:nagpur:end": 301 },
      fallback,
    );
    expect(
      cached.legKm(plannedReturnTruck.start, plannedReturnTruck.end, "end"),
    ).toBe(301);
    expect(
      cached.legKm(demoLoads[0].pickup, demoLoads[0].delivery, "service-stop"),
    ).toBe(
      fallback.legKm(
        demoLoads[0].pickup,
        demoLoads[0].delivery,
        "service-stop",
      ),
    );
  });
  it("accepts only the current, structurally valid scenario schema", () => {
    const valid = { version: 10, loads: [demoLoads[0]], fleet: [plannedReturnTruck] };
    expect(
      isImportableScenario(valid),
    ).toBe(true);
    expect(isImportableScenario({ ...valid, version: 9 })).toBe(false);
    expect(isImportableScenario({ ...valid, loads: [{ ...demoLoads[0], pickupWindow: { start: 2, end: 1 } }] })).toBe(false);
    expect(isImportableScenario({ ...valid, selectedVehicleId: "unknown" })).toBe(false);
    expect(isImportableScenario({ ...valid, podRecords: [{ shipmentId: "unknown" }] })).toBe(false);
  });
  it("bases shipment defaults and document readiness on explicit scenario state", () => {
    const now = 1_800_000_000_000;
    expect(shipmentDraftDefaults(now).pickupStart).toBe(now + 86_400_000);
    expect(documentReadinessForNewShipment("load-new")).toEqual({ shipmentId: "load-new", status: "INCOMPLETE", missing: ["GSTIN", "invoice number and date", "item / HSN", "taxable value"] });
    expect(documentReadinessForNewShipment("load-new", {
      fileName: "synthetic.pdf", source: "NATIVE_PDF_TEXT", rawText: "fixture",
      fields: [
        { key: "gstin", label: "GSTIN", value: "22AAAAA0000A1Z5", confidence: "HIGH", source: "PARSER" },
        { key: "invoiceNumber", label: "Invoice number", value: "INV-2048", confidence: "HIGH", source: "PARSER" },
        { key: "invoiceDate", label: "Invoice date", value: "15/08/2026", confidence: "HIGH", source: "PARSER" },
        { key: "hsn", label: "HSN", value: "7307", confidence: "HIGH", source: "PARSER" },
        { key: "declaredValue", label: "Declared goods value", value: "56800", confidence: "HIGH", source: "PARSER" },
      ],
    })).toEqual({ shipmentId: "load-new", status: "INCOMPLETE", missing: ["OCR data captured; local goods-document review remains required before E-Way preflight."] });
  });
});
