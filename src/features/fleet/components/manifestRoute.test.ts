import { describe, expect, it } from "vitest";
import { demoLoads } from "../../../domain/fixtures";
import { buildManifestRouteBundle } from "./manifestRoute";

describe("live manifest route", () => {
  it("uses every active shipment pickup and drop address", () => {
    const bundle = buildManifestRouteBundle(demoLoads.slice(0, 2));
    expect(bundle.stops.map((stop) => [stop.loadId, stop.kind])).toEqual([
      [demoLoads[0].id, "pickup"], [demoLoads[0].id, "delivery"],
      [demoLoads[1].id, "pickup"], [demoLoads[1].id, "delivery"],
    ]);
  });

  it("removes completed pickups and clears a delivered manifest", () => {
    const collected = { ...demoLoads[0], lifecycleStatus: "in_transit" as const };
    expect(buildManifestRouteBundle([collected]).stops.map((stop) => stop.kind)).toEqual(["delivery"]);
    const delivered = { ...demoLoads[0], lifecycleStatus: "delivered" as const, status: "delivered" as const };
    expect(buildManifestRouteBundle([delivered]).stops).toHaveLength(0);
  });
});
