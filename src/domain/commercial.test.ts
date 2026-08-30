import { describe, expect, it } from "vitest";
import { demoLoads, plannedReturnTruck } from "./fixtures";
import {
  awardOffer,
  canViewCommercial,
  changeOfferStatus,
  confirmRate,
  createInvoice,
  createRateConfirmation,
  createTender,
  eligibleVehicles,
  expireCommercial,
  rateHistory,
  reconcileBundleRates,
  submitOffer,
  transitionInvoice,
  transitionTender,
  updateInvoiceAdjustment,
} from "./commercial";

const now = 1_800_000_000_000;
const load = demoLoads[0];
const tender = () => createTender({ load, fleet: [plannedReturnTruck], shipperOrganizationId: "shipper-a", type: "LIMITED_SPOT", now, expiresAt: now + 90 * 60_000 });

describe("commercial procurement", () => {
  it("creates only operationally eligible spot tenders and enforces tender transitions", () => {
    expect(eligibleVehicles(load, [plannedReturnTruck])).toHaveLength(1);
    expect(tender()).toMatchObject({ status: "OPEN", currency: "INR", eligibleVehicleIds: [plannedReturnTruck.id] });
    expect(() => transitionTender(tender(), "CONFIRMED", now)).toThrow("INVALID_TENDER_TRANSITION");
    expect(transitionTender({ ...tender(), status: "EXPIRED" }, "OPEN", now).status).toBe("OPEN");
  });
  it("uses deterministic collision-free ids for repeated local requests and offers", () => {
    const firstTender = createTender({ load, fleet: [plannedReturnTruck], shipperOrganizationId: "shipper-a", type: "LIMITED_SPOT", now, expiresAt: now + 90 * 60_000, sequence: 0 });
    const secondTender = createTender({ load, fleet: [plannedReturnTruck], shipperOrganizationId: "shipper-a", type: "LIMITED_SPOT", now, expiresAt: now + 90 * 60_000, sequence: 1 });
    expect(firstTender.id).not.toBe(secondTender.id);
    const firstOffer = submitOffer({ tender: firstTender, offers: [], vehicle: plannedReturnTruck, load, amount: 18_400, validUntil: now + 30 * 60_000, now });
    const secondOffer = submitOffer({ tender: firstTender, offers: firstOffer.offers, vehicle: plannedReturnTruck, load, amount: 18_500, validUntil: now + 30 * 60_000, now });
    expect(firstOffer.offer.id).not.toBe(secondOffer.offer.id);
  });
  it("keeps counter-offer chains and withdrawal/rejection auditable", () => {
    const first = submitOffer({ tender: tender(), offers: [], vehicle: plannedReturnTruck, load, amount: 18_400, validUntil: now + 30 * 60_000, now });
    const counter = submitOffer({ tender: first.tender, offers: first.offers, vehicle: plannedReturnTruck, load, amount: 18_000, validUntil: now + 30 * 60_000, now: now + 1, supersedesOfferId: first.offer.id });
    expect(counter.offers.find((item) => item.id === first.offer.id)?.status).toBe("SUPERSEDED");
    expect(counter.offer.supersedesOfferId).toBe(first.offer.id);
    expect(changeOfferStatus(counter.offer, "WITHDRAWN", now + 2).status).toBe("WITHDRAWN");
    expect(() => changeOfferStatus({ ...counter.offer, validUntil: now }, "REJECTED", now)).toThrow("OFFER_NOT_ACTIONABLE");
  });
  it("expires tender/offers and blocks stale award", () => {
    const submitted = submitOffer({ tender: tender(), offers: [], vehicle: plannedReturnTruck, load, amount: 18_000, validUntil: now + 10, now });
    const expired = expireCommercial(submitted.tender, submitted.offers, now + 90 * 60_000);
    expect(expired.tender.status).toBe("EXPIRED");
    expect(expired.offers[0].status).toBe("EXPIRED");
    expect(() => awardOffer(submitted.tender, submitted.offers, submitted.offer.id, load, { ...plannedReturnTruck, available: false }, now + 1)).toThrow("AWARD_BLOCKED");
    const offerOnlyExpired = expireCommercial(submitted.tender, submitted.offers, now + 11);
    expect(offerOnlyExpired.tender.status).toBe("OFFERS_RECEIVED");
    expect(offerOnlyExpired.offers[0].status).toBe("EXPIRED");
  });
  it("requires manual award and both confirmation actors before a durable rate", () => {
    const submitted = submitOffer({ tender: tender(), offers: [], vehicle: plannedReturnTruck, load, amount: 18_000, validUntil: now + 30 * 60_000, now });
    const awarded = awardOffer(submitted.tender, submitted.offers, submitted.offer.id, load, plannedReturnTruck, now + 1);
    expect(awarded.tender.status).toBe("CONFIRMATION_PENDING");
    const confirmation = createRateConfirmation(awarded.tender, awarded.offers.find((item) => item.id === submitted.offer.id)!, load, now + 1);
    expect(confirmRate(confirmation, "shipper", now + 2).status).toBe("PENDING_CARRIER");
    expect(confirmRate(confirmRate(confirmation, "shipper", now + 2), "carrier", now + 3).status).toBe("CONFIRMED");
  });
  it("reconciles only confirmed rates and gates invoices on delivery plus synced POD", () => {
    const submitted = submitOffer({ tender: tender(), offers: [], vehicle: plannedReturnTruck, load, amount: 18_000, validUntil: now + 30 * 60_000, now });
    const awarded = awardOffer(submitted.tender, submitted.offers, submitted.offer.id, load, plannedReturnTruck, now + 1);
    const accepted = awarded.offers.find((item) => item.id === submitted.offer.id)!;
    const confirmed = confirmRate(confirmRate(createRateConfirmation(awarded.tender, accepted, load, now), "shipper", now), "carrier", now);
    expect(() => createInvoice(confirmed, load, false, now)).toThrow("INVOICE_DELIVERY_REQUIRED");
    const delivered = { ...load, status: "delivered" as const };
    expect(() => createInvoice(confirmed, delivered, false, now)).toThrow("INVOICE_POD_REQUIRED");
    const invoice = createInvoice(confirmed, delivered, true, now);
    const adjusted = updateInvoiceAdjustment(invoice, { id: "adjustment-1", type: "TOLL", amount: 250, reason: "Approved toll", proposedBy: "carrier", status: "APPROVED" });
    expect(adjusted.invoiceAmount).toBe(confirmed.agreedAmount + 250);
    expect(transitionInvoice(transitionInvoice(adjusted, "SUBMITTED", now), "DISPUTED", now, { id: "dispute-1", reason: "RATE_MISMATCH", note: "Review", raisedAt: now, raisedBy: "shipper" }).status).toBe("DISPUTED");
    expect(reconcileBundleRates([confirmed], [load.id]).shipmentRevenue).toBe(confirmed.agreedAmount);
  });
  it("protects cross-shipper rates and driver commercial access", () => {
    const current = tender();
    expect(canViewCommercial({ role: "shipper", organizationId: "shipper-a", tender: current })).toBe(true);
    expect(canViewCommercial({ role: "shipper", organizationId: "shipper-b", tender: current })).toBe(false);
    expect(canViewCommercial({ role: "driver", tender: current })).toBe(false);
  });
  it("labels cold-start history instead of inventing a market rate", () => {
    expect(rateHistory([], [load], `${load.pickup.name} → ${load.delivery.name}`)).toMatchObject({ insufficient: true, sampleSize: 0 });
  });
});
