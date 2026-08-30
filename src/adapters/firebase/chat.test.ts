import { describe, expect, it } from "vitest";
import { getChatId } from "./chat";

describe("chat identity", () => {
  it("uses the same deterministic conversation id in either participant order", () => {
    expect(getChatId("uid-shipper", "uid-driver")).toBe(getChatId("uid-driver", "uid-shipper"));
    expect(getChatId("uid-shipper", "uid-driver")).toBe("uid-driver_uid-shipper");
  });
});
