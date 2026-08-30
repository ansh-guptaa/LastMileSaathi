import { describe, expect, it } from "vitest";
import { workspaceIdentity } from "./headerIdentity";

describe("workspace header identity", () => {
  it("shows the current shipper and fleet company names", () => {
    expect(workspaceIdentity("shipper", { companyName: "Vanshika Traders" }, "Account User")).toBe("Vanshika Traders");
    expect(workspaceIdentity("fleet", { companyName: "Roadline Logistics" }, "Account User")).toBe("Roadline Logistics");
  });

  it("shows the driver's or administrator's name", () => {
    expect(workspaceIdentity("driver", { fullName: "Ravi Kumar" }, "Account User")).toBe("Ravi Kumar");
    expect(workspaceIdentity("operations", {}, "Ansh Gupta")).toBe("Ansh Gupta");
  });
});
