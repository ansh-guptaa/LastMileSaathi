import type { DemoRole } from "../app/product";

export const profileRoles = ["SHIPPER", "FLEET_OPERATOR", "DRIVER", "OPERATIONS_ADMIN"] as const;
export type ProfileRole = (typeof profileRoles)[number];
export const signupRoles = ["SHIPPER", "FLEET_OPERATOR", "DRIVER"] as const;
export type SignupRole = (typeof signupRoles)[number];

const roleProjection: Readonly<Record<ProfileRole, DemoRole>> = {
  SHIPPER: "shipper",
  FLEET_OPERATOR: "fleet",
  DRIVER: "driver",
  OPERATIONS_ADMIN: "operations",
};

export const isProfileRole = (value: unknown): value is ProfileRole =>
  typeof value === "string" && profileRoles.includes(value as ProfileRole);
export const isSignupRole = (value: unknown): value is SignupRole =>
  typeof value === "string" && signupRoles.includes(value as SignupRole);
export const profileRoleToDemoRole = (role: ProfileRole): DemoRole => roleProjection[role];
export const roleLabel = (role: ProfileRole) => role.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());

/** Firestore profile edits are intentionally name-only; identity and role are immutable to clients. */
export const isPermittedProfilePatch = (patch: Record<string, unknown>) =>
  Object.keys(patch).every((key) => key === "displayName" || key === "updatedAt") &&
  typeof patch.displayName === "string" && patch.displayName.trim().length > 0 && patch.displayName.trim().length <= 120;
