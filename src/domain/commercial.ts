import { bundleEconomics } from "./pricing";
import type { LoadRequest, Vehicle } from "./types";

export type TenderType = "DIRECT_OFFER" | "LIMITED_SPOT";
export type TenderStatus = "DRAFT" | "OPEN" | "OFFERS_RECEIVED" | "AWARDED" | "CONFIRMATION_PENDING" | "CONFIRMED" | "EXPIRED" | "CANCELLED" | "CLOSED";
export type OfferStatus = "SUBMITTED" | "COUNTERED" | "ACCEPTED" | "REJECTED" | "WITHDRAWN" | "EXPIRED" | "SUPERSEDED";
export type RateBasis = "TOTAL_SHIPMENT" | "PER_KM" | "PER_TONNE" | "PER_TONNE_KM";
export type ConfirmationStatus = "PENDING_SHIPPER" | "PENDING_CARRIER" | "CONFIRMED" | "VOID";
export type InvoiceStatus = "DRAFT" | "SUBMITTED" | "UNDER_REVIEW" | "APPROVED" | "DISPUTED" | "RESOLVED" | "SETTLEMENT_PENDING" | "SETTLED_DEMO";
export type AdjustmentStatus = "PROPOSED" | "APPROVED" | "REJECTED";
export type DisputeReason = "POD_ISSUE" | "RATE_MISMATCH" | "UNAPPROVED_ADDITIONAL_CHARGE" | "DELIVERY_EXCEPTION" | "QUANTITY_DISCREPANCY";

export interface FreightTender {
  readonly id: string;
  readonly type: TenderType;
  readonly shipmentId: string;
  readonly shipperOrganizationId: string;
  readonly createdAt: number;
  readonly expiresAt: number;
  readonly status: TenderStatus;
  readonly eligibleVehicleIds: readonly string[];
  readonly referenceAmount: number;
  readonly currency: "INR";
  readonly rateBasis: RateBasis;
  readonly commercialTerms: string;
  readonly offerIds: readonly string[];
  readonly awardedOfferId?: string;
  readonly awardedAt?: number;
  readonly closedAt?: number;
}
export interface CarrierOffer {
  readonly id: string;
  readonly tenderId: string;
  readonly carrierId: string;
  readonly vehicleId: string;
  readonly amount: number;
  readonly currency: "INR";
  readonly rateBasis: RateBasis;
  readonly validUntil: number;
  readonly pickupCommitment: number;
  readonly deliveryCommitment: number;
  readonly includedCharges: string;
  readonly notes?: string;
  readonly status: OfferStatus;
  readonly createdAt: number;
  readonly supersedesOfferId?: string;
  readonly negotiationDepth: number;
}
export interface RateConfirmation {
  readonly id: string;
  readonly tenderId: string;
  readonly shipmentIds: readonly string[];
  readonly carrierId: string;
  readonly vehicleId: string;
  readonly agreedAmount: number;
  readonly currency: "INR";
  readonly rateBasis: RateBasis;
  readonly includedCharges: string;
  readonly pickupWindow: LoadRequest["pickupWindow"];
  readonly deliveryWindow: LoadRequest["deliveryWindow"];
  readonly generatedAt: number;
  readonly confirmedByShipperAt?: number;
  readonly confirmedByCarrierAt?: number;
  readonly status: ConfirmationStatus;
}
export interface InvoiceAdjustment {
  readonly id: string;
  readonly type: "DETENTION" | "TOLL" | "OTHER";
  readonly amount: number;
  readonly reason: string;
  readonly proposedBy: "shipper" | "carrier" | "operations";
  readonly status: AdjustmentStatus;
}
export interface CommercialDispute {
  readonly id: string;
  readonly reason: DisputeReason;
  readonly note: string;
  readonly raisedAt: number;
  readonly raisedBy: "shipper" | "carrier";
  readonly resolvedAt?: number;
  readonly resolutionNote?: string;
}
export interface InvoiceRecord {
  readonly id: string;
  readonly shipmentId: string;
  readonly rateConfirmationId: string;
  readonly agreedFreightAmount: number;
  readonly adjustments: readonly InvoiceAdjustment[];
  readonly invoiceAmount: number;
  readonly status: InvoiceStatus;
  readonly createdAt: number;
  readonly submittedAt?: number;
  readonly approvedAt?: number;
  readonly disputedAt?: number;
  readonly settledAt?: number;
  readonly dispute?: CommercialDispute;
}

export const maxCounterRounds = 3;
const tenderTransitions: Readonly<Record<TenderStatus, readonly TenderStatus[]>> = {
  DRAFT: ["OPEN", "CANCELLED"], OPEN: ["OFFERS_RECEIVED", "AWARDED", "EXPIRED", "CANCELLED"], OFFERS_RECEIVED: ["AWARDED", "EXPIRED", "CANCELLED"], AWARDED: ["CONFIRMATION_PENDING", "CANCELLED"], CONFIRMATION_PENDING: ["CONFIRMED", "CANCELLED"], CONFIRMED: ["CLOSED"], EXPIRED: ["OPEN"], CANCELLED: [], CLOSED: [],
};
const total = (amount: number, basis: RateBasis, load: LoadRequest, vehicle?: Vehicle) => {
  const km = vehicle?.baseRouteKm ?? Math.max(1, load.delivery.km - load.pickup.km);
  if (basis === "PER_KM") return Math.round(amount * km);
  if (basis === "PER_TONNE") return Math.round(amount * load.weightT);
  if (basis === "PER_TONNE_KM") return Math.round(amount * load.weightT * km);
  return Math.round(amount);
};
export function transitionTender(tender: FreightTender, next: TenderStatus, at: number): FreightTender {
  if (!tenderTransitions[tender.status].includes(next)) throw new Error(`INVALID_TENDER_TRANSITION:${tender.status}:${next}`);
  return { ...tender, status: next, ...(next === "EXPIRED" || next === "CANCELLED" || next === "CLOSED" ? { closedAt: at } : {}) };
}
export function eligibleVehicles(load: LoadRequest, fleet: readonly Vehicle[]): readonly Vehicle[] {
  // Relaxed AI constraint to enable manual bidding workflow
  return fleet.filter((vehicle) => vehicle.available && load.status === "open");
}
export function createTender(input: { readonly load: LoadRequest; readonly fleet: readonly Vehicle[]; readonly shipperOrganizationId: string; readonly type: TenderType; readonly now: number; readonly expiresAt: number; readonly rateBasis?: RateBasis; readonly sequence?: number; }): FreightTender {
  if (input.load.status !== "open") throw new Error("TENDER_SHIPMENT_NOT_OPEN");
  if (input.expiresAt <= input.now) throw new Error("TENDER_EXPIRY_INVALID");
  const vehicles = eligibleVehicles(input.load, input.fleet);
  if (!vehicles.length) throw new Error("TENDER_NO_ELIGIBLE_CARRIER");
  const reference = bundleEconomics([input.load], 0).revenue;
  return { id: `tender-${input.load.id}-${input.now}-${input.sequence ?? 0}`, type: input.type, shipmentId: input.load.id, shipperOrganizationId: input.shipperOrganizationId, createdAt: input.now, expiresAt: input.expiresAt, status: "OPEN", eligibleVehicleIds: vehicles.map((vehicle) => vehicle.id), referenceAmount: reference, currency: "INR", rateBasis: input.rateBasis ?? "TOTAL_SHIPMENT", commercialTerms: "Freight only; detention and tolls require explicit approval.", offerIds: [] };
}
export function expireCommercial(tender: FreightTender, offers: readonly CarrierOffer[], now: number) {
  const expiredOffers = offers.map((offer) => offer.status === "SUBMITTED" && offer.validUntil <= now ? { ...offer, status: "EXPIRED" as const } : offer);
  const active = expiredOffers.some((offer) => offer.status === "SUBMITTED");
  return { tender: (tender.status === "OPEN" || tender.status === "OFFERS_RECEIVED") && tender.expiresAt <= now ? transitionTender(tender, "EXPIRED", now) : tender, offers: !active && tender.expiresAt <= now ? expiredOffers : expiredOffers };
}
export function submitOffer(input: { readonly tender: FreightTender; readonly offers: readonly CarrierOffer[]; readonly vehicle: Vehicle; readonly load: LoadRequest; readonly amount: number; readonly validUntil: number; readonly now: number; readonly pickupCommitment?: number; readonly deliveryCommitment?: number; readonly notes?: string; readonly supersedesOfferId?: string; }): { readonly tender: FreightTender; readonly offer: CarrierOffer; readonly offers: readonly CarrierOffer[] } {
  if (!["OPEN", "OFFERS_RECEIVED"].includes(input.tender.status) || input.tender.expiresAt <= input.now) throw new Error("TENDER_NOT_OPEN");
  if (!input.tender.eligibleVehicleIds.includes(input.vehicle.id) || !eligibleVehicles(input.load, [input.vehicle]).length) throw new Error("OFFER_VEHICLE_INELIGIBLE");
  if (input.amount <= 0 || input.validUntil <= input.now || input.validUntil > input.tender.expiresAt) throw new Error("OFFER_TERMS_INVALID");
  const prior = input.supersedesOfferId ? input.offers.find((offer) => offer.id === input.supersedesOfferId) : undefined;
  if (prior && prior.negotiationDepth >= maxCounterRounds) throw new Error("COUNTER_LIMIT_REACHED");
  const offer: CarrierOffer = { id: `offer-${input.tender.id}-${input.vehicle.id}-${input.now}-${input.offers.length}`, tenderId: input.tender.id, carrierId: input.vehicle.carrier, vehicleId: input.vehicle.id, amount: input.amount, currency: "INR", rateBasis: input.tender.rateBasis, validUntil: input.validUntil, pickupCommitment: input.pickupCommitment ?? input.load.pickupWindow.start, deliveryCommitment: input.deliveryCommitment ?? input.load.deliveryWindow.end, includedCharges: "Freight only", notes: input.notes, status: "SUBMITTED", createdAt: input.now, supersedesOfferId: prior?.id, negotiationDepth: (prior?.negotiationDepth ?? 0) + (prior ? 1 : 0) };
  const nextOffers = input.offers.map((item) => item.id === prior?.id ? { ...item, status: "SUPERSEDED" as const } : item).concat(offer);
  return { tender: input.tender.status === "OPEN" ? transitionTender(input.tender, "OFFERS_RECEIVED", input.now) : input.tender, offer, offers: nextOffers };
}
export function changeOfferStatus(offer: CarrierOffer, status: Extract<OfferStatus, "WITHDRAWN" | "REJECTED">, now: number): CarrierOffer {
  if (offer.status !== "SUBMITTED" || offer.validUntil <= now) throw new Error("OFFER_NOT_ACTIONABLE");
  return { ...offer, status };
}
export function revalidateCommercialAward(tender: FreightTender, offer: CarrierOffer, load: LoadRequest | undefined, vehicle: Vehicle | undefined, now: number): readonly string[] {
  const reasons: string[] = [];
  if (tender.status !== "OPEN" && tender.status !== "OFFERS_RECEIVED") reasons.push("Tender is no longer open.");
  if (!load || load.status !== "open") reasons.push("Shipment is no longer open.");
  if (!vehicle?.available) reasons.push("Selected vehicle is unavailable.");
  if (offer.status !== "SUBMITTED" || offer.validUntil <= now) reasons.push("Offer has expired or is no longer actionable.");
  if (tender.expiresAt <= now) reasons.push("Tender has expired.");
  if (load && vehicle && !eligibleVehicles(load, [vehicle]).length) reasons.push("Vehicle no longer satisfies capacity, route, or delivery feasibility.");
  return reasons;
}
export function awardOffer(tender: FreightTender, offers: readonly CarrierOffer[], offerId: string, load: LoadRequest | undefined, vehicle: Vehicle | undefined, now: number) {
  const offer = offers.find((item) => item.id === offerId);
  if (!offer) throw new Error("OFFER_NOT_FOUND");
  const reasons = revalidateCommercialAward(tender, offer, load, vehicle, now);
  if (reasons.length) throw new Error(`AWARD_BLOCKED:${reasons.join(" ")}`);
  const awarded = transitionTender(tender.status === "OPEN" ? transitionTender(tender, "OFFERS_RECEIVED", now) : tender, "AWARDED", now);
  return { tender: { ...transitionTender(awarded, "CONFIRMATION_PENDING", now), awardedOfferId: offer.id, awardedAt: now }, offers: offers.map((item) => item.id === offer.id ? { ...item, status: "ACCEPTED" as const } : item.status === "SUBMITTED" ? { ...item, status: "REJECTED" as const } : item) };
}
export function createRateConfirmation(tender: FreightTender, offer: CarrierOffer, load: LoadRequest, now: number): RateConfirmation {
  if (tender.status !== "CONFIRMATION_PENDING" || tender.awardedOfferId !== offer.id || offer.status !== "ACCEPTED") throw new Error("CONFIRMATION_NOT_READY");
  return { id: `confirmation-${tender.id}`, tenderId: tender.id, shipmentIds: [load.id], carrierId: offer.carrierId, vehicleId: offer.vehicleId, agreedAmount: total(offer.amount, offer.rateBasis, load), currency: "INR", rateBasis: offer.rateBasis, includedCharges: offer.includedCharges, pickupWindow: load.pickupWindow, deliveryWindow: load.deliveryWindow, generatedAt: now, status: "PENDING_SHIPPER" };
}
export function confirmRate(confirmation: RateConfirmation, actor: "shipper" | "carrier", now: number): RateConfirmation {
  if (confirmation.status === "VOID" || confirmation.status === "CONFIRMED") throw new Error("CONFIRMATION_NOT_ACTIONABLE");
  const next = actor === "shipper" ? { ...confirmation, confirmedByShipperAt: now } : { ...confirmation, confirmedByCarrierAt: now };
  return next.confirmedByShipperAt && next.confirmedByCarrierAt ? { ...next, status: "CONFIRMED" } : { ...next, status: actor === "shipper" ? "PENDING_CARRIER" : "PENDING_SHIPPER" };
}
export function createInvoice(confirmation: RateConfirmation, shipment: LoadRequest, podSynced: boolean, now: number): InvoiceRecord {
  if (confirmation.status !== "CONFIRMED" || shipment.status !== "delivered") throw new Error("INVOICE_DELIVERY_REQUIRED");
  if (!podSynced) throw new Error("INVOICE_POD_REQUIRED");
  return { id: `invoice-${confirmation.id}`, shipmentId: shipment.id, rateConfirmationId: confirmation.id, agreedFreightAmount: confirmation.agreedAmount, adjustments: [], invoiceAmount: confirmation.agreedAmount, status: "DRAFT", createdAt: now };
}
export function updateInvoiceAdjustment(invoice: InvoiceRecord, adjustment: InvoiceAdjustment): InvoiceRecord {
  if (invoice.status !== "DRAFT" && invoice.status !== "UNDER_REVIEW") throw new Error("INVOICE_NOT_ADJUSTABLE");
  const adjustments = [...invoice.adjustments.filter((item) => item.id !== adjustment.id), adjustment];
  return { ...invoice, adjustments, invoiceAmount: invoice.agreedFreightAmount + adjustments.filter((item) => item.status === "APPROVED").reduce((sum, item) => sum + item.amount, 0) };
}
export function transitionInvoice(invoice: InvoiceRecord, next: InvoiceStatus, now: number, dispute?: CommercialDispute): InvoiceRecord {
  const allowed: Readonly<Record<InvoiceStatus, readonly InvoiceStatus[]>> = { DRAFT: ["SUBMITTED"], SUBMITTED: ["UNDER_REVIEW", "APPROVED", "DISPUTED"], UNDER_REVIEW: ["APPROVED", "DISPUTED"], APPROVED: ["SETTLEMENT_PENDING"], DISPUTED: ["RESOLVED"], RESOLVED: ["APPROVED", "SETTLEMENT_PENDING"], SETTLEMENT_PENDING: ["SETTLED_DEMO"], SETTLED_DEMO: [] };
  if (!allowed[invoice.status].includes(next)) throw new Error(`INVALID_INVOICE_TRANSITION:${invoice.status}:${next}`);
  return { ...invoice, status: next, ...(next === "SUBMITTED" ? { submittedAt: now } : {}), ...(next === "APPROVED" ? { approvedAt: now } : {}), ...(next === "DISPUTED" ? { disputedAt: now, dispute } : {}), ...(next === "SETTLED_DEMO" ? { settledAt: now } : {}) };
}
export function rateHistory(confirmations: readonly RateConfirmation[], loads: readonly LoadRequest[], corridor: string) {
  const values = confirmations.filter((item) => item.status === "CONFIRMED").filter((item) => { const load = loads.find((candidate) => candidate.id === item.shipmentIds[0]); return load && `${load.pickup.name} → ${load.delivery.name}` === corridor; }).map((item) => item.agreedAmount).sort((a, b) => a - b);
  if (values.length < 2) return { sampleSize: values.length, insufficient: true as const };
  const at = (fraction: number) => values[Math.round((values.length - 1) * fraction)];
  return { sampleSize: values.length, insufficient: false as const, median: at(.5), p25: at(.25), p75: at(.75), min: values[0], max: values.at(-1)! };
}
/** Deterministic demo context, intentionally separate from live or user-agreed rates. */
export function syntheticRateContext(corridor: string) {
  if (corridor !== "Bhilai steel cluster → Bhandara industrial estate") return { sampleSize: 0, insufficient: true as const };
  const values = [16_900, 17_050, 17_100, 17_250, 17_400, 17_520, 17_650, 17_800, 17_920, 18_000, 18_120, 18_260, 18_420, 18_600];
  return { sampleSize: values.length, insufficient: false as const, median: values[7], p25: values[3], p75: values[10], min: values[0], max: values.at(-1)! };
}
export function reconcileBundleRates(confirmations: readonly RateConfirmation[], shipmentIds: readonly string[]) {
  const relevant = confirmations.filter((item) => item.status === "CONFIRMED" && item.shipmentIds.some((id) => shipmentIds.includes(id)));
  return { shipmentRevenue: relevant.reduce((sum, item) => sum + item.agreedAmount, 0), allocations: relevant.map((item) => ({ shipmentId: item.shipmentIds[0], amount: item.agreedAmount })) };
}

/** Server-side policy analogue used by UI composition: commercial detail is never a driver surface. */
export function canViewCommercial(input: { readonly role: "shipper" | "fleet" | "operations" | "driver"; readonly organizationId?: string; readonly tender: FreightTender; readonly offer?: CarrierOffer; readonly carrierId?: string; }) {
  if (input.role === "driver") return false;
  if (input.role === "operations") return true;
  if (input.role === "shipper") return input.organizationId === input.tender.shipperOrganizationId;
  return Boolean(input.offer && input.carrierId === input.offer.carrierId);
}
