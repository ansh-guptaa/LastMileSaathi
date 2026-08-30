import type { Bundle } from "../domain/types";

/** Resolves the optimizer base URL from the environment.
 *
 * Priority:
 *   1. VITE_OPTIMIZER_URL env var (override for non-standard deployments)
 *   2. Default: http://127.0.0.1:8787 (zero-config local development)
 *
 * The value is trimmed and trailing slashes are removed so callers do not
 * need to worry about double-slash issues when appending path segments.
 */
export const resolveOptimizerBaseUrl = (
  env: Record<string, unknown> = import.meta.env,
): string => {
  const override = typeof env.VITE_OPTIMIZER_URL === "string" && env.VITE_OPTIMIZER_URL.trim();
  return (override || "http://127.0.0.1:8787").replace(/\/+$/, "");
};

export interface BundleSelectionGateway {
  select(candidates: readonly Bundle[]): Promise<string | undefined>;
}

export class OrToolsSelectionGateway implements BundleSelectionGateway {
  private readonly baseUrl: string;

  constructor(env: Record<string, unknown> = import.meta.env) {
    this.baseUrl = resolveOptimizerBaseUrl(env);
  }

  async select(candidates: readonly Bundle[]): Promise<string | undefined> {
    const response = await fetch(`${this.baseUrl}/selection`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        candidates: candidates.map((candidate) => ({
          id: candidate.id,
          loadIds: candidate.loadIds,
          contributionPaise: Math.round(candidate.contribution * 100),
          recoveredCapacityKmMilli: Math.round(
            candidate.recoveredCapacityKm * 1000,
          ),
          detourKmMilli: Math.round(candidate.detourKm * 1000),
          serviceSlackMinutes: Math.max(
            0,
            Math.floor(candidate.serviceSlackMinutes),
          ),
        })),
      }),
    });
    if (!response.ok)
      throw new Error(`OPTIMIZER_UNAVAILABLE: ${response.status}`);
    const payload = (await response.json()) as {
      selectedBundleId: string | null;
      solver: string;
    };
    if (payload.solver !== "ortools-cp-sat")
      throw new Error("OPTIMIZER_PROTOCOL_INVALID");
    return payload.selectedBundleId ?? undefined;
  }
}

export interface FleetBundleCandidate extends Bundle {
  readonly vehicleId: string;
  readonly priorityScore: number;
}

/** Interface for fleet-wide selection gateway implementations. Tests should
 *  cast mocks to this interface rather than to the concrete class. */
export interface FleetSelectionGateway {
  select(candidates: readonly FleetBundleCandidate[]): Promise<{
    readonly selectedBundleIds: readonly string[];
    readonly status: "OPTIMAL" | "FEASIBLE" | "TIME_LIMITED" | "INFEASIBLE";
  }>;
}

export class OrToolsFleetSelectionGateway implements FleetSelectionGateway {
  private readonly baseUrl: string;

  constructor(env: Record<string, unknown> = import.meta.env) {
    this.baseUrl = resolveOptimizerBaseUrl(env);
  }

  async select(candidates: readonly FleetBundleCandidate[]): Promise<{
    readonly selectedBundleIds: readonly string[];
    readonly status: "OPTIMAL" | "FEASIBLE" | "TIME_LIMITED" | "INFEASIBLE";
  }> {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10_000);
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/fleet-selection`, {
        method: "POST",
        signal: controller.signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          candidates: candidates.map((candidate) => ({
            id: candidate.id,
            vehicleId: candidate.vehicleId,
            loadIds: candidate.loadIds,
            contributionPaise: Math.round(candidate.contribution * 100),
            recoveredCapacityKmMilli: Math.round(
              candidate.recoveredCapacityKm * 1000,
            ),
            detourKmMilli: Math.round(candidate.detourKm * 1000),
            serviceSlackMinutes: Math.max(
              0,
              Math.floor(candidate.serviceSlackMinutes),
            ),
            priorityScore: candidate.priorityScore,
          })),
        }),
      });
    } catch (reason) {
      if (reason instanceof Error && reason.name === "AbortError")
        throw new Error("FLEET_OPTIMIZER_TIMEOUT: The optimizer did not respond within 10 seconds.", { cause: reason });
      throw reason;
    } finally {
      window.clearTimeout(timeout);
    }
    if (!response.ok)
      throw new Error(`FLEET_OPTIMIZER_UNAVAILABLE: ${response.status}`);
    const payload = (await response.json()) as {
      selectedBundleIds: string[];
      solver: string;
      status: "OPTIMAL" | "FEASIBLE" | "TIME_LIMITED" | "INFEASIBLE";
    };
    if (payload.solver !== "ortools-cp-sat")
      throw new Error("FLEET_OPTIMIZER_PROTOCOL_INVALID");
    return {
      selectedBundleIds: payload.selectedBundleIds,
      status: payload.status,
    };
  }
}
