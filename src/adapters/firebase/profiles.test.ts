import { describe, expect, it } from "vitest";
import { isUserProfile, ProfileMissingError } from "./profiles";

describe("Firestore user profile schema", () => {
  const base = { uid: "user-a", email: "a@example.com", displayName: "Asha", role: "SHIPPER", createdAt: {}, updatedAt: {} };
  it("accepts only the intentionally small profile shape", () => {
    expect(isUserProfile(base)).toBe(true);
    expect(isUserProfile({ ...base, role: "OPERATIONS" })).toBe(false);
    expect(isUserProfile({ ...base, email: "" })).toBe(false);
    expect(isUserProfile({ ...base, uid: 4 })).toBe(false);
  });
  it("distinguishes a missing document from an invalid existing profile", () => {
    expect(new ProfileMissingError()).toBeInstanceOf(Error);
    expect(new ProfileMissingError().name).toBe("ProfileMissingError");
  });
});
