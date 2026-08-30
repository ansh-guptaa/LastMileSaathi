import type { LoadExplanation, LoadRequest, LoadStatus } from "../../domain/types";

export type LifecycleFilter = "all" | LoadStatus;
export type OutcomeFilter = "any" | "included" | "rejected";

export const lifecycleFilters: readonly {
  readonly value: LifecycleFilter;
  readonly label: string;
}[] = [
  { value: "all", label: "All lifecycle states" },
  { value: "open", label: "Open" },
  { value: "quoted", label: "Quoted — awaiting shipper" },
  { value: "proposed", label: "Proposed" },
  { value: "accepted", label: "Accepted" },
  { value: "planned", label: "Planned" },
  { value: "picked_up", label: "Picked up" },
  { value: "delivered", label: "Delivered" },
  { value: "released", label: "Released" },
  { value: "cancelled", label: "Cancelled" },
];

/**
 * An optimizer outcome is not a lifecycle state. In particular, a cancelled
 * shipment is never shown as an optimizer rejection, even if a prior run had
 * evaluated it before it was cancelled.
 */
export function currentOutcome(
  load: LoadRequest,
  decision: LoadExplanation | undefined,
): LoadExplanation | undefined {
  return load.status === "cancelled" ? undefined : decision;
}

export function matchesMarketplaceFilters(
  load: LoadRequest,
  decision: LoadExplanation | undefined,
  filters: {
    readonly query: string;
    readonly cargo: "all" | LoadRequest["cargoClass"];
    readonly lifecycle: LifecycleFilter;
    readonly outcome: OutcomeFilter;
  },
) {
  const normalizedQuery = filters.query.trim().toLowerCase();
  const matchesQuery = !normalizedQuery ||
    `${load.shipper} ${load.commodity} ${load.pickup.name} ${load.delivery.name}`
      .toLowerCase()
      .includes(normalizedQuery);
  const matchesLifecycle = filters.lifecycle === "all" || load.status === filters.lifecycle;
  const outcome = currentOutcome(load, decision);
  const matchesOutcome = filters.outcome === "any" ||
    (filters.outcome === "included" && outcome?.accepted === true) ||
    (filters.outcome === "rejected" && outcome?.accepted === false);

  return matchesQuery && matchesLifecycle && matchesOutcome &&
    (filters.cargo === "all" || load.cargoClass === filters.cargo);
}
