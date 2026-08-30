import type { Location } from "./types";

export interface RoutingCostProvider {
  readonly id: string;
  legKm(from: Location, to: Location, kind: "service-stop" | "end"): number;
}

/** Deterministic corridor matrix substitute. Replace with an OSRM adapter later. */
export class FixtureRoutingCostProvider implements RoutingCostProvider {
  readonly id = "fixture-raipur-nagpur-v1";
  constructor(private readonly stopAccessKm = 1.9) {}
  legKm(from: Location, to: Location, kind: "service-stop" | "end") {
    return (
      Math.abs(to.km - from.km) +
      (kind === "service-stop" ? this.stopAccessKm : 0)
    );
  }
}

/**
 * Provider seam for a cached OSRM/Maps matrix. A deployment can hydrate the
 * matrix from a road-routing service while retaining deterministic fallback
 * behaviour for uncovered legs and offline demonstrations.
 */
export class CachedRoadMatrixProvider implements RoutingCostProvider {
  readonly id = "cached-road-matrix-v1";
  constructor(
    private readonly matrix: Readonly<Record<string, number>> = {},
    private readonly fallback: RoutingCostProvider = new FixtureRoutingCostProvider(),
  ) {}
  legKm(from: Location, to: Location, kind: "service-stop" | "end") {
    const key = `${from.id}:${to.id}:${kind}`;
    return this.matrix[key] ?? this.fallback.legKm(from, to, kind);
  }
}
