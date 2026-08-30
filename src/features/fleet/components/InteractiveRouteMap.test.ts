import { describe, expect, it } from "vitest";
import { demoLoads, plannedReturnTruck } from "../../../domain/fixtures";
import { optimizeBackhaul } from "../../../domain/optimizer";
import { projectRoute } from "./InteractiveRouteMap";
describe("interactive map projection", () => { it("projects ordered scenario coordinates and deterministic vehicle progress", () => { const bundle = optimizeBackhaul(demoLoads, plannedReturnTruck).selected!; const map = projectRoute(bundle, plannedReturnTruck, .5); expect(map.route).toHaveLength(bundle.stops.length); expect(map.vehicle).toEqual(map.route[Math.floor((bundle.stops.length - 1) * .5)]); }); });
