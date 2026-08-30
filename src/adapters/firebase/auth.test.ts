import { describe, expect, it } from "vitest";
import { firebaseErrorMessage } from "./auth";

describe("Firebase error mapping", () => {
  it("maps user-facing authentication errors without exposing SDK internals", () => {
    expect(firebaseErrorMessage({ code: "auth/invalid-credential" })).toBe("Email or password is incorrect.");
    expect(firebaseErrorMessage({ code: "auth/network-request-failed" })).toContain("Network unavailable");
    expect(firebaseErrorMessage({ code: "auth/operation-not-allowed" })).toContain("not enabled");
    expect(firebaseErrorMessage({ code: "auth/popup-closed-by-user" })).toContain("cancelled");
    expect(firebaseErrorMessage({ code: "auth/unauthorized-domain" })).toContain("not authorized");
    expect(firebaseErrorMessage({ code: "unexpected/internal" })).toBe("We could not complete that request. Please retry.");
  });
});
