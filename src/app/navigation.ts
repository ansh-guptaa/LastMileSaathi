export type Surface =
  | "dashboard"
  | "dispatch"
  | "exceptions"
  | "marketplace"
  | "shipment-details"
  | "fleet"
  | "manage-fleet"
  | "driver"
  | "activity"
  | "fleet-planning"
  | "opportunities"
  | "commercial"
  | "chat"
  | "load-plan"
  | "facilities"
  | "benchmark"
  | "impact"
  | "compliance"
  | "profile";

export const surfaces: readonly {
  readonly id: Surface;
  readonly label: string;
}[] = [
  { id: "dashboard", label: "Dashboard" },
  { id: "dispatch", label: "Dispatch" },
  { id: "exceptions", label: "Exceptions" },
  { id: "marketplace", label: "Marketplace" },
  { id: "fleet", label: "Fleet & routes" },
  { id: "manage-fleet", label: "Manage fleets" },
  { id: "driver", label: "Driver" },
  { id: "activity", label: "Activity center" },
  { id: "fleet-planning", label: "Smart Dispatch" },
  { id: "opportunities", label: "Opportunity intelligence" },
  { id: "commercial", label: "Quotes & Payments" },
  { id: "chat", label: "Chat" },
  { id: "load-plan", label: "Load plan" },
  { id: "facilities", label: "Warehouse Scheduling" },
  { id: "benchmark", label: "Benchmark lab" },
  { id: "impact", label: "Impact" },
  { id: "compliance", label: "E-way dry run" },
  { id: "profile", label: "My Profile" },
];
