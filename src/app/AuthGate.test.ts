import { describe, expect, it } from "vitest";
import { authGateView, demoRoleSwitchingEnabled } from "./AuthGate";

describe("auth gate", () => {
  it("never maps unresolved state to the protected workspace", () => {
    expect(authGateView("loading")).toBe("loading");
    expect(authGateView("unauthenticated")).toBe("auth");
    expect(authGateView("profile-error")).toBe("profile-error");
    expect(authGateView("profile-setup")).toBe("profile-setup");
    expect(authGateView("authenticated")).toBe("app");
  });
  it("enables role override only through an explicit development flag", () => {
    expect(demoRoleSwitchingEnabled({ VITE_DEMO_ROLE_SWITCHING: "true" })).toBe(true);
    expect(demoRoleSwitchingEnabled({ VITE_DEMO_ROLE_SWITCHING: "false" })).toBe(false);
  });
});
