import { describe, expect, it } from "vitest";
import { resolveOptimizerBaseUrl } from "./optimizerGateway";

describe("optimizer URL resolver", () => {
  it("uses the default local fallback when no env var is set", () => {
    expect(resolveOptimizerBaseUrl({})).toBe("http://127.0.0.1:8787");
  });

  it("uses the default when VITE_OPTIMIZER_URL is an empty string", () => {
    expect(resolveOptimizerBaseUrl({ VITE_OPTIMIZER_URL: "" })).toBe(
      "http://127.0.0.1:8787",
    );
  });

  it("uses the default when VITE_OPTIMIZER_URL is only whitespace", () => {
    expect(resolveOptimizerBaseUrl({ VITE_OPTIMIZER_URL: "   " })).toBe(
      "http://127.0.0.1:8787",
    );
  });

  it("uses a provided override URL", () => {
    expect(
      resolveOptimizerBaseUrl({ VITE_OPTIMIZER_URL: "http://10.0.0.5:9000" }),
    ).toBe("http://10.0.0.5:9000");
  });

  it("trims trailing slashes from override URLs to prevent double-slash issues", () => {
    expect(
      resolveOptimizerBaseUrl({ VITE_OPTIMIZER_URL: "http://10.0.0.5:9000/" }),
    ).toBe("http://10.0.0.5:9000");
  });

  it("trims trailing slashes from the default URL too", () => {
    expect(resolveOptimizerBaseUrl({})).not.toMatch(/\/$/);
  });
});
