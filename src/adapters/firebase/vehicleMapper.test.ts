import { describe, expect, it } from "vitest";
import { plannedReturnTruck } from "../../domain/fixtures";
import { vehicleRecordToVehicle, vehicleToRecordInput } from "./vehicleMapper";
import type { VehicleRecord } from "./logisticsTypes";

const timestamp = { toMillis: () => 0 } as VehicleRecord["createdAt"];

describe("vehicleMapper", () => {
  it("round-trips a fleet vehicle without losing its operational route", () => {
    const input = vehicleToRecordInput(plannedReturnTruck, "fleet-user");
    const record: VehicleRecord = {
      id: "vehicle-live-1",
      ...input,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    expect(vehicleRecordToVehicle(record)).toMatchObject({
      id: "vehicle-live-1",
      registration: plannedReturnTruck.registration,
      start: plannedReturnTruck.start,
      end: plannedReturnTruck.end,
      available: true,
    });
  });

  it("marks non-available Firestore vehicles unavailable to planning", () => {
    const input = vehicleToRecordInput(plannedReturnTruck, "fleet-user");
    const record: VehicleRecord = { id: "vehicle-live-2", ...input, status: "maintenance", createdAt: timestamp, updatedAt: timestamp };
    expect(vehicleRecordToVehicle(record).available).toBe(false);
  });
});
