import { describe, expect, it } from "vitest";
import { demoLoads } from "../../domain/fixtures";
import type { LoadExplanation, LoadRequest } from "../../domain/types";
import { currentOutcome, matchesMarketplaceFilters } from "./marketplaceFilters";

const filters = (overrides = {}) => ({
  query: "",
  cargo: "all" as const,
  lifecycle: "all" as const,
  outcome: "any" as const,
  ...overrides,
});
const accepted: LoadExplanation = { loadId: demoLoads[0].id, accepted: true, reasons: [] };
const rejected: LoadExplanation = { loadId: demoLoads[1].id, accepted: false, reasons: ["CAPACITY_EXCEEDED"] };

describe("marketplace filters", () => {
  it("keeps lifecycle filters independent from optimizer outcomes", () => {
    const open = { ...demoLoads[0], status: "open" as const };
    const proposed = { ...demoLoads[0], status: "proposed" as const };
    expect(matchesMarketplaceFilters(open, accepted, filters({ lifecycle: "open" }))).toBe(true);
    expect(matchesMarketplaceFilters(proposed, accepted, filters({ lifecycle: "open" }))).toBe(false);
    expect(matchesMarketplaceFilters(proposed, accepted, filters({ outcome: "included" }))).toBe(true);
  });

  it("never treats a cancelled lifecycle state as an optimizer rejection", () => {
    const cancelled = { ...demoLoads[1], status: "cancelled" as const };
    expect(currentOutcome(cancelled, rejected)).toBeUndefined();
    expect(matchesMarketplaceFilters(cancelled, rejected, filters({ lifecycle: "cancelled" }))).toBe(true);
    expect(matchesMarketplaceFilters(cancelled, rejected, filters({ outcome: "rejected" }))).toBe(false);
  });

  it("combines query, cargo, lifecycle and current outcome filters", () => {
    const food = { ...demoLoads[0], cargoClass: "food" as const, commodity: "Fresh mangoes" };
    expect(matchesMarketplaceFilters(food, accepted, filters({ query: "mango", cargo: "food", lifecycle: "open", outcome: "included" }))).toBe(true);
    expect(matchesMarketplaceFilters(food, accepted, filters({ query: "mango", cargo: "hazmat", outcome: "included" }))).toBe(false);
  });

  it("returns no included or rejected match before a load has been evaluated", () => {
    const unevaluated: LoadRequest = { ...demoLoads[0], id: "not-evaluated" };
    expect(matchesMarketplaceFilters(unevaluated, undefined, filters({ outcome: "included" }))).toBe(false);
    expect(matchesMarketplaceFilters(unevaluated, undefined, filters({ outcome: "rejected" }))).toBe(false);
  });
});
