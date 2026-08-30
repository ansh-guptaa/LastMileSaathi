import { optimizeBackhaul } from "./optimizer";
import type { LoadExplanation, LoadRequest, OptimizationResult, RejectionCode, Vehicle } from "./types";

export const deliveryFlexibilityMinutes = [15, 30, 45, 60, 90, 120] as const;
export type FlexibilityStatus = "NO_FLEXIBILITY_NEEDED" | "UNLOCK_FOUND" | "NO_SAFE_UNLOCK";
export type FlexibilityOfferStatus = "OPEN" | "ACCEPTED" | "DECLINED" | "STALE";

export interface FlexibilityAnalysis {
  readonly status: FlexibilityStatus;
  readonly shipmentId: string;
  readonly originalRejectionReasons: readonly string[];
  readonly testedVariants: readonly { readonly minutes: number; readonly outcome: "INFEASIBLE" | "FEASIBLE_NOT_SELECTED" | "SELECTED"; readonly reasons: readonly string[] }[];
  readonly minimumSuccessfulRelaxation?: number;
  readonly counterfactualShipment?: LoadRequest;
  readonly counterfactualResult?: OptimizationResult;
  readonly effect?: {
    readonly selectedShipments: readonly [number, number];
    readonly carrierContribution: readonly [number, number];
    readonly emptyRunningPct: readonly [number, number];
    readonly detourKm: readonly [number, number];
  };
  readonly evidence: string;
}

export interface FlexibilityOffer {
  readonly id: string;
  readonly shipmentId: string;
  readonly createdAtScenarioTime: number;
  readonly originalWindow: LoadRequest["deliveryWindow"];
  readonly proposedWindow: LoadRequest["deliveryWindow"];
  readonly relaxationMinutes: number;
  readonly evidence: string;
  readonly status: FlexibilityOfferStatus;
  readonly acceptedAt?: number;
  readonly declinedAt?: number;
}

const hardBlockers = new Set<RejectionCode>(["CARGO_INCOMPATIBLE", "CAPACITY_EXCEEDED", "VEHICLE_TYPE_INCOMPATIBLE", "VEHICLE_UNAVAILABLE", "PHYSICAL_PACKING_INFEASIBLE", "ITEM_DIMENSION_EXCEEDS_BAY", "DOOR_CLEARANCE_FAILURE", "NON_STACKABLE_CONFLICT", "STACK_WEIGHT_EXCEEDED", "LOAD_BALANCE_LIMIT", "UNLOAD_ACCESS_BLOCKED", "REHANDLING_LIMIT_EXCEEDED", "CONFIRMED_APPOINTMENT_CONFLICT", "APPOINTMENT_WINDOW_VIOLATION", "FACILITY_CLOSED", "NO_COMPATIBLE_DOCK_SLOT", "SERVICE_DURATION_EXCEEDS_SLOT", "DOWNSTREAM_APPOINTMENT_CONFLICT"]);

export function findMinimumFlexibility(loads: readonly LoadRequest[], shipmentId: string, vehicle: Vehicle): FlexibilityAnalysis {
  const target = loads.find((load) => load.id === shipmentId);
  if (!target) return { status: "NO_SAFE_UNLOCK", shipmentId, originalRejectionReasons: ["SHIPMENT_NOT_FOUND"], testedVariants: [], evidence: "The shipment is no longer available." };
  const baseline = optimizeBackhaul(loads, vehicle);
  if (baseline.selected?.loadIds.includes(shipmentId)) return { status: "NO_FLEXIBILITY_NEEDED", shipmentId, originalRejectionReasons: [], testedVariants: [], evidence: "The shipment is already selected by the current optimizer." };
  const original = baseline.rejected.find((item) => item.loadId === shipmentId) as LoadExplanation | undefined;
  const reasons = original?.reasons ?? ["NO_CURRENT_REJECTION_EVIDENCE"];
  if (!reasons.includes("DELIVERY_WINDOW_VIOLATION") || reasons.some((reason) => hardBlockers.has(reason as RejectionCode))) return { status: "NO_SAFE_UNLOCK", shipmentId, originalRejectionReasons: reasons, testedVariants: [], evidence: "The current blocker is hard or not a negotiable delivery-window constraint." };
  const testedVariants = deliveryFlexibilityMinutes.map((minutes) => {
    const counterfactual = { ...target, deliveryWindow: { ...target.deliveryWindow, end: target.deliveryWindow.end + minutes * 60_000 } };
    const result = optimizeBackhaul(loads.map((load) => load.id === shipmentId ? counterfactual : load), vehicle);
    const rejected = result.rejected.find((item) => item.loadId === shipmentId);
    return { minutes, counterfactual, result, outcome: result.selected?.loadIds.includes(shipmentId) ? "SELECTED" as const : rejected ? "INFEASIBLE" as const : "FEASIBLE_NOT_SELECTED" as const, reasons: rejected?.reasons ?? [] };
  });
  const first = testedVariants.find((variant) => variant.outcome !== "INFEASIBLE");
  if (!first) return { status: "NO_SAFE_UNLOCK", shipmentId, originalRejectionReasons: reasons, testedVariants, evidence: "No tested voluntary delivery-window extension produced a feasible optimizer outcome." };
  const before = baseline.impact;
  const after = first.result.impact;
  const effect = before && after ? { selectedShipments: [before.loadsFulfilled, after.loadsFulfilled] as const, carrierContribution: [before.carrierContribution, after.carrierContribution] as const, emptyRunningPct: [before.optimizedEmptyRunningPct, after.optimizedEmptyRunningPct] as const, detourKm: [before.incrementalDetourKm, after.incrementalDetourKm] as const } : undefined;
  return { status: "UNLOCK_FOUND", shipmentId, originalRejectionReasons: reasons, testedVariants, minimumSuccessfulRelaxation: first.minutes, counterfactualShipment: first.counterfactual, counterfactualResult: first.result, effect, evidence: first.outcome === "SELECTED" ? "The current optimizer selects this shipment after the proposed delivery-window extension." : "The shipment becomes feasible, but is not selected by the current optimizer." };
}

export function createFlexibilityOffer(analysis: FlexibilityAnalysis, now: number): FlexibilityOffer | undefined {
  if (analysis.status !== "UNLOCK_FOUND" || !analysis.counterfactualShipment || !analysis.minimumSuccessfulRelaxation) return undefined;
  return { id: `flex-${analysis.shipmentId}-${analysis.minimumSuccessfulRelaxation}-${now}`, shipmentId: analysis.shipmentId, createdAtScenarioTime: now, originalWindow: { ...analysis.counterfactualShipment.deliveryWindow, end: analysis.counterfactualShipment.deliveryWindow.end - analysis.minimumSuccessfulRelaxation * 60_000 }, proposedWindow: analysis.counterfactualShipment.deliveryWindow, relaxationMinutes: analysis.minimumSuccessfulRelaxation, evidence: analysis.evidence, status: "OPEN" };
}
