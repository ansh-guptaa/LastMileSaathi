import { describe, expect, it } from "vitest";
import { isPermittedProfilePatch, isSignupRole, profileRoleToDemoRole } from "./identity";

describe("Firebase identity role boundary", () => {
  it("maps cloud profile roles into the existing scenario role projection", () => {
    expect(profileRoleToDemoRole("SHIPPER")).toBe("shipper");
    expect(profileRoleToDemoRole("FLEET_OPERATOR")).toBe("fleet");
    expect(profileRoleToDemoRole("DRIVER")).toBe("driver");
    expect(profileRoleToDemoRole("OPERATIONS_ADMIN")).toBe("operations");
  });
  it("does not allow Operations Admin through normal signup or profile edits", () => {
    expect(isSignupRole("OPERATIONS_ADMIN")).toBe(false);
    expect(isSignupRole("DRIVER")).toBe(true);
    expect(isPermittedProfilePatch({ displayName: "Ramesh", updatedAt: 1 })).toBe(true);
    expect(isPermittedProfilePatch({ displayName: "Ramesh", role: "OPERATIONS_ADMIN" })).toBe(false);
    expect(isPermittedProfilePatch({ displayName: "Ramesh", email: "r@example.com" })).toBe(false);
  });
});
