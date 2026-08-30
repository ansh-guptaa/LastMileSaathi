import type { DemoRole } from "./product";

const identityFields: Record<DemoRole, readonly string[]> = {
  shipper: ["companyName", "contactPerson", "fullName"],
  fleet: ["companyName", "transporterName", "fullName"],
  driver: ["fullName"],
  operations: ["fullName", "department"],
};

export function workspaceIdentity(role: DemoRole, profile: Readonly<Record<string, string>>, authenticatedName?: string): string {
  for (const field of identityFields[role]) {
    const value = profile[field]?.trim();
    if (value) return value;
  }
  return authenticatedName?.trim() || "Workspace";
}
