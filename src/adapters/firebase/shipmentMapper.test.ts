import { Timestamp } from "firebase/firestore";
import { describe, expect, it } from "vitest";
import { demoLoads } from "../../domain/fixtures";
import { loadToShipmentInput, shipmentToLoad } from "./shipmentMapper";

describe("Firestore shipment mapping", () => {
  it("preserves a local shipment's core commercial and location data for Firestore", () => {
    const input = loadToShipmentInput(demoLoads[0], "shipper-user");
    expect(input.shipperId).toBe("shipper-user");
    expect(input.status).toBe("manifested");
    expect(input.pickup.lat).toBe(demoLoads[0].pickup.lat);
    expect(input.package.weightKg).toBe(2400);
  });

  it("projects a Firestore shipment into the legacy optimizer load shape", () => {
    const timestamp = Timestamp.fromMillis(Date.parse("2026-08-15T08:00:00+05:30"));
    const load = shipmentToLoad({
      ...loadToShipmentInput(demoLoads[0], "shipper-user"),
      id: "shipment-a",
      awbNumber: "LMS0000000001",
      label: { generated: false },
      documents: [],
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    expect(load.id).toBe("shipment-a");
    expect(load.status).toBe("open");
    expect(load.pickup.address?.country).toBe("IN");
  });
});
