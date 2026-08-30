import { describe, expect, it } from "vitest";
import { demoLoads, facilitySeed, plannedReturnTruck } from "../domain/fixtures";
import { parseScenarioImport, serializeScenario, validateScenarioImport } from "./scenarioPersistence";

const tripId = `RT-${plannedReturnTruck.id.replace("truck-", "20")}`;
const base = () => ({ version: 10, loads: [demoLoads[0]], fleet: [plannedReturnTruck], facilities: [facilitySeed[0]], selectedVehicleId: plannedReturnTruck.id, operationalTrips: [{ id: tripId, fleetPlanId: "plan-a", vehicleId: plannedReturnTruck.id, loadIds: [demoLoads[0].id], stops: [], status: "COMMITTED", physicalState: "PLANNED", createdAt: demoLoads[0].pickupWindow.start }] });
const firstCode = (value: unknown) => validateScenarioImport(value).errors[0]?.code;

describe("transactional scenario import validation", () => {
  it("accepts a current, app-shaped candidate and supports a stable round trip", () => {
    const raw = serializeScenario(base());
    expect(parseScenarioImport(raw).candidate?.version).toBe(10);
  });
  it("accepts an authenticated shipper session before any vehicles exist", () => {
    const state = {
      ...base(),
      fleet: [],
      selectedVehicleId: "",
      operationalTrips: [],
    };

    expect(parseScenarioImport(serializeScenario(state)).candidate).toBeDefined();
  });
  it("rejects representative invalid enums across persisted subsystems", () => {
    expect(firstCode({ ...base(), loads: [{ ...demoLoads[0], status: "TELEPORTING" }] })).toBe("IMPORT_ENUM_INVALID");
    expect(firstCode({ ...base(), appointments: [{ id: "apt", facilityId: facilitySeed[0].id, vehicleId: plannedReturnTruck.id, tripId, stopId: "stop", shipmentIds: [demoLoads[0].id], appointmentType: "PICKUP", requestedWindow: demoLoads[0].pickupWindow, status: "MAGIC" }] })).toBe("IMPORT_ENUM_INVALID");
    expect(firstCode({ ...base(), tenders: [{ id: "tender", shipmentId: demoLoads[0].id, eligibleVehicleIds: [plannedReturnTruck.id], status: "MAGIC" }] })).toBe("IMPORT_ENUM_INVALID");
    expect(firstCode({ ...base(), goodsDocuments: [{ id: "goods", shipmentId: demoLoads[0].id }], ewayDrafts: [{ id: "draft", shipmentId: demoLoads[0].id, goodsDocumentId: "goods", lifecycle: "DRAFT" }], dryRunOperations: [{ id: "op", draftId: "draft", operation: "MAGIC", status: "PREPARED" }] })).toBe("IMPORT_ENUM_INVALID");
    expect(firstCode({ ...base(), podRecords: [{ id: "pod", shipmentId: demoLoads[0].id, tripId, syncStatus: "MAGIC" }] })).toBe("IMPORT_ENUM_INVALID");
    expect(firstCode({ ...base(), exceptions: [{ id: "exception", tripId, severity: "MAGIC", status: "OPEN" }] })).toBe("IMPORT_ENUM_INVALID");
  });
  it("rejects broken cross-domain references and duplicate IDs before a candidate exists", () => {
    expect(firstCode({ ...base(), appointments: [{ id: "apt", facilityId: "missing", vehicleId: plannedReturnTruck.id, tripId, stopId: "stop", shipmentIds: [demoLoads[0].id], appointmentType: "PICKUP", requestedWindow: demoLoads[0].pickupWindow, status: "REQUESTED" }] })).toBe("IMPORT_REFERENCE_BROKEN");
    expect(firstCode({ ...base(), fleetPlans: [{ planId: "plan", status: "OPTIMAL", strategy: "fleet", vehiclePlans: [{ vehicleId: plannedReturnTruck.id, loadIds: ["missing"] }] }] })).toBe("IMPORT_REFERENCE_BROKEN");
    expect(firstCode({ ...base(), podRecords: [{ id: "pod", shipmentId: "missing", tripId, syncStatus: "QUEUED" }] })).toBe("IMPORT_REFERENCE_BROKEN");
    expect(firstCode({ ...base(), ewayDrafts: [{ id: "draft", shipmentId: "missing", goodsDocumentId: "missing", lifecycle: "DRAFT" }] })).toBe("IMPORT_REFERENCE_BROKEN");
    expect(firstCode({ ...base(), loads: [demoLoads[0], demoLoads[0]] })).toBe("IMPORT_DUPLICATE_ID");
  });
  it("does not produce a candidate for malformed, future, or semantically impossible sessions", () => {
    expect(parseScenarioImport("{").errors[0]?.code).toBe("IMPORT_JSON_INVALID");
    expect(firstCode({ ...base(), version: 11 })).toBe("IMPORT_SCHEMA_UNSUPPORTED");
    expect(firstCode({ ...base(), loads: [{ ...demoLoads[0], pickupWindow: { start: 2, end: 1 } }] })).toBe("IMPORT_INVARIANT_FAILED");
  });
  it("round-trips a new shipment's shipment-keyed document readiness record", () => {
    const state = {
      ...base(),
      documentReadiness: [{
        shipmentId: demoLoads[0].id,
        status: "INCOMPLETE",
        missing: ["GSTIN"],
      }],
    };
    expect(parseScenarioImport(serializeScenario(state)).candidate).toBeDefined();
    expect(firstCode({ ...state, documentReadiness: [...state.documentReadiness, state.documentReadiness[0]] })).toBe("IMPORT_DUPLICATE_ID");
  });
  it("round-trips a Flex-to-Fill offer and rejects a broken shipment reference", () => {
    const offer = { id: "flex-load-pipes-30", shipmentId: demoLoads[0].id, createdAtScenarioTime: demoLoads[0].pickupWindow.start, originalWindow: demoLoads[0].deliveryWindow, proposedWindow: { ...demoLoads[0].deliveryWindow, end: demoLoads[0].deliveryWindow.end + 30 * 60_000 }, relaxationMinutes: 30, evidence: "Selected after voluntary extension.", status: "ACCEPTED", acceptedAt: demoLoads[0].pickupWindow.start };
    expect(parseScenarioImport(serializeScenario({ ...base(), flexOffers: [offer] })).candidate).toBeDefined();
    expect(firstCode({ ...base(), flexOffers: [{ ...offer, shipmentId: "missing" }] })).toBe("IMPORT_REFERENCE_BROKEN");
  });
  it("round-trips a manual fleet quote and rejects an invalid quote price", () => {
    const quote = {
      id: "fleet-quote-load-pipes-truck-return-01-fleet-a",
      shipmentId: demoLoads[0].id,
      vehicleId: plannedReturnTruck.id,
      fleetOperatorId: "fleet-a",
      quotedPrice: 48_000,
      suggestedPrice: 45_000,
      status: "PENDING",
      createdAt: demoLoads[0].pickupWindow.start,
      updatedAt: demoLoads[0].pickupWindow.start,
    };
    expect(parseScenarioImport(serializeScenario({ ...base(), loads: [{ ...demoLoads[0], status: "quoted" }], fleetQuotes: [quote] })).candidate).toBeDefined();
    expect(firstCode({ ...base(), fleetQuotes: [{ ...quote, quotedPrice: 0 }] })).toBe("IMPORT_INVARIANT_FAILED");
  });
  it("retains quote history when a legacy vehicle has been migrated or deleted", () => {
    const quote = {
      id: "fleet-quote-legacy-vehicle",
      shipmentId: demoLoads[0].id,
      vehicleId: "truck-05",
      fleetOperatorId: "fleet-a",
      quotedPrice: 8_854,
      suggestedPrice: 9_000,
      status: "ACCEPTED",
      createdAt: demoLoads[0].pickupWindow.start,
      updatedAt: demoLoads[0].pickupWindow.start,
    };
    expect(parseScenarioImport(serializeScenario({ ...base(), fleetQuotes: [quote] })).candidate).toBeDefined();
  });
  it("keeps a deterministic vehicle trip reference valid without an optimizer result", () => {
    const state = {
      ...base(),
      operationalTrips: [],
      exceptions: [{
        id: "cancelled-load",
        tripId,
        shipmentId: demoLoads[0].id,
        type: "LOAD_CANCELLED",
        severity: "WARNING",
        status: "OPEN",
      }],
    };
    expect(parseScenarioImport(serializeScenario(state)).candidate).toBeDefined();
    expect(firstCode({ ...state, exceptions: [{ ...state.exceptions[0], tripId: "RT-missing" }] })).toBe("IMPORT_REFERENCE_BROKEN");
  });
  it("validates bounded, structured extraction metadata without storing the source file", () => {
    const extraction = { fileName: "invoice.pdf", source: "NATIVE_PDF_TEXT", rawText: "Invoice No: INV-2048", fields: [{ key: "invoiceNumber", label: "Invoice number", value: "INV-2048", confidence: "HIGH", source: "PARSER" }] };
    expect(parseScenarioImport(serializeScenario({ ...base(), loads: [{ ...demoLoads[0], documentExtraction: extraction }] })).candidate).toBeDefined();
    expect(firstCode({ ...base(), loads: [{ ...demoLoads[0], documentExtraction: { ...extraction, rawText: "x".repeat(50_001) } }] })).toBe("IMPORT_INVARIANT_FAILED");
  });
  it("leaves the prior serialized session unchanged when validation fails", () => {
    const prior = serializeScenario(base());
    const result = parseScenarioImport(serializeScenario({ ...base(), loads: [{ ...demoLoads[0], status: "INVALID" }] }));
    expect(result.candidate).toBeUndefined();
    expect(prior).toBe(serializeScenario(base()));
  });
});
