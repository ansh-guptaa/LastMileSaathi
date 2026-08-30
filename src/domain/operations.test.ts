import { describe, expect, it } from "vitest";
import { demoLoads, plannedReturnTruck } from "./fixtures";
import { optimizeBackhaul } from "./optimizer";
import {
  assessDocument,
  etaSla,
  exceptionFor,
  requiredDocumentsReady,
  upsertException,
} from "./operations";

describe("operational exception and execution policies", () => {
  it("applies explicit document expiry rules and readiness requirements", () => {
    const now = Date.parse("2026-08-15T00:00:00+05:30");
    expect(
      assessDocument(
        {
          id: "a",
          vehicleId: plannedReturnTruck.id,
          type: "INSURANCE",
          identifier: "X",
          expiryDate: now + 12 * 86_400_000,
        },
        now,
      ).status,
    ).toBe("EXPIRING_SOON");
    expect(
      assessDocument(
        {
          id: "b",
          vehicleId: plannedReturnTruck.id,
          type: "PERMIT",
          identifier: "X",
          expiryDate: now - 1,
        },
        now,
      ).status,
    ).toBe("EXPIRED");
    expect(requiredDocumentsReady([], plannedReturnTruck.id, now).blocked).toBe(
      true,
    );
  });
  it("derives explainable ETA status from deterministic planned stops", () => {
    const result = optimizeBackhaul(demoLoads, plannedReturnTruck);
    const status = etaSla(result.selected, demoLoads);
    expect(status).toHaveLength(result.selected?.loadIds.length ?? 0);
    expect(
      status.every((item) =>
        ["ON_TRACK", "AT_RISK", "LATE"].includes(item.status),
      ),
    ).toBe(true);
  });
  it("creates stable exceptions and does not reopen resolved records", () => {
    const exception = exceptionFor(
      "PICKUP_DELAY",
      1,
      plannedReturnTruck,
      demoLoads[0],
    );
    expect(exception.severity).toBe("WARNING");
    expect(
      upsertException([{ ...exception, status: "RESOLVED" }], exception)[0]
        .status,
    ).toBe("RESOLVED");
  });
});
