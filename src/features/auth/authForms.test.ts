import { describe, expect, it } from "vitest";
import { signupValidation } from "./authForms";

describe("auth form validation", () => {
  const valid = { displayName: "Asha Patil", email: "asha@example.com", password: "secure1", confirmPassword: "secure1", role: "SHIPPER" as const };
  it("accepts valid supported signup roles", () => expect(signupValidation(valid)).toBeUndefined());
  it("requires confirmation and a selected non-admin role", () => {
    expect(signupValidation({ ...valid, confirmPassword: "other" })).toContain("do not match");
    expect(signupValidation({ ...valid, role: undefined })).toContain("account type");
  });
});
