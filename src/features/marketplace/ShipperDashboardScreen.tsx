import { ActionButton } from "@hackathon-os/product-ui";
import { ArrowRight, CheckCircle2, FileWarning, Plus, Truck, XCircle } from "lucide-react";
import type { ScenarioViewModel } from "../../app/scenario";

const titleCase = (value: string) => value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

function QuotePriceHint({ quotedPrice, referencePrice }: { readonly quotedPrice: number; readonly referencePrice: number }) {
  const difference = quotedPrice - referencePrice;
  const message = difference === 0 ? "This matches the reference price." : difference > 0 ? `₹${difference.toLocaleString("en-IN")} above the reference price.` : `₹${Math.abs(difference).toLocaleString("en-IN")} below the reference price.`;
  return <span className={`quote-price-hint ${difference > 0 ? "higher" : "lower"}`}>Reference price: ₹{referencePrice.toLocaleString("en-IN")} · {message}</span>;
}

function ShipmentProgress({ status, quoteCount }: { readonly status: string; readonly quoteCount: number }) {
  const step = status === "picked_up" || status === "delivered" ? 3 : ["accepted", "planned"].includes(status) ? 2 : quoteCount ? 1 : 0;
  return <div className="shipper-progress" aria-label={`Shipment status: ${titleCase(status)}`}>
    {["Looking for trucks", `Quotes received (${quoteCount})`, "Truck booked", "In transit"].map((label, index) => <span className={index <= step ? "complete" : ""} key={label}><i>{index < step ? "✓" : index + 1}</i>{label}</span>)}
  </div>;
}

export function ShipperDashboardScreen({ scenario }: { readonly scenario: ScenarioViewModel }) {
  // The operations API subscription contains only this shipper's records;
  // `backendId` makes those records visible even when their business name is new.
  const loads = scenario.loads.filter((load) => load.backendId || load.shipper === "Bhilai Fabrications" || load.id.startsWith("load-user"));
  const pendingQuotes = scenario.fleetQuotes.filter((quote) => quote.status === "PENDING" && loads.some((load) => load.id === quote.shipmentId));
  const incomplete = scenario.documentReadiness.filter((item) => loads.some((load) => load.id === item.shipmentId) && item.status === "INCOMPLETE");
  const count = (statuses: readonly string[]) => loads.filter((load) => statuses.includes(load.status)).length;
  const active = count(["open", "quoted", "released", "proposed"]);
  const booked = count(["accepted", "planned"]);
  const moving = count(["picked_up"]);
  const delivered = count(["delivered"]);
  const total = Math.max(1, loads.length);

  return <>
    <div className="page-heading"><div><span className="eyebrow">Shipper</span><h1>My shipments</h1><p>Post a shipment, compare truck prices, and choose the offer that works for you.</p></div><ActionButton onPress={() => scenario.setSurface("marketplace")}><Plus size={16} /> Post a shipment</ActionButton></div>
    <section className="panel quote-inbox">
      <div className="section-heading"><div><span className="eyebrow">Pending Quotes</span><h2>Choose a truck and price</h2></div><span className="quote-inbox-count">{pendingQuotes.length} waiting</span></div>
      {pendingQuotes.length ? <div className="quote-inbox-grid">{pendingQuotes.map((quote) => { const load = loads.find((item) => item.id === quote.shipmentId); const vehicle = scenario.fleet.find((item) => item.id === quote.vehicleId); return <article className="incoming-quote-card" key={quote.id}><div className="incoming-quote-card__route"><Truck size={18} /><span><b>{load?.pickup.name} → {load?.delivery.name}</b><small>{load?.commodity} · {load?.weightT} t</small></span></div><div className="incoming-quote-card__price"><span>Quoted price</span><b>₹{quote.quotedPrice.toLocaleString("en-IN")}</b></div><div><b>{vehicle?.carrier ?? "Fleet operator"}</b><span>{vehicle?.registration ?? "Truck details unavailable"}</span></div><QuotePriceHint quotedPrice={quote.quotedPrice} referencePrice={quote.suggestedPrice} /><div className="quote-actions"><button className="quote-reject" onClick={() => scenario.respondToFleetQuote(quote.id, "rejected")}><XCircle size={18} /> Reject</button><button className="quote-accept" onClick={() => scenario.respondToFleetQuote(quote.id, "accepted")}><CheckCircle2 size={18} /> Accept offer</button></div></article>; })}</div> : <div className="quote-inbox-empty"><Truck size={22} /><div><b>No quotes waiting right now</b><span>Once a fleet operator sends a price, it will appear here for you to accept or reject.</span></div></div>}
    </section>
    <section className="panel shipment-status-chart"><div className="section-heading"><div><span className="eyebrow">Shipment Status Overview</span><h2>My shipment activity</h2></div></div><div className="status-bars">{[{ label: "Looking for truck", value: active, tone: "waiting" }, { label: "Truck booked", value: booked, tone: "booked" }, { label: "In transit", value: moving, tone: "moving" }, { label: "Delivered", value: delivered, tone: "delivered" }].map((item) => <div className="status-bar" key={item.label}><div><span>{item.label}</span><b>{item.value}</b></div><i><em className={item.tone} style={{ width: `${(item.value / total) * 100}%` }} /></i></div>)}</div></section>
    {incomplete.length > 0 && <section className="missing-document-alert"><FileWarning size={22} /><div><b>Missing E-Way Bill / Invoice details</b><span>{incomplete[0].missing.join(", ")}. Add or review these details before the truck departs.</span></div><button onClick={() => scenario.openMarketplaceShipment(incomplete[0].shipmentId)}>Upload now <ArrowRight size={15} /></button></section>}
    <section className="panel my-shipment-list"><div className="section-heading"><div><span className="eyebrow">My Shipments</span><h2>Track each shipment</h2></div><span>{loads.length} total</span></div>{loads.length ? loads.map((load) => { const quoteCount = scenario.fleetQuotes.filter((quote) => quote.shipmentId === load.id && quote.status !== "REJECTED").length; return <article key={load.id}><div className="shipment-list-main"><b>{load.pickup.name} → {load.delivery.name}</b><span>{load.commodity} · {load.weightT} t · {load.volumeM3} m³</span>{load.runId && load.lifecycleStatus !== "delivered" && <span className="inline-note">Shared truck run · {load.vehicleId ?? "vehicle assigned"} · delivery and its return route are being coordinated together.</span>}<ShipmentProgress status={load.status} quoteCount={quoteCount} /></div><button onClick={() => scenario.openMarketplaceShipment(load.id)}>View shipment <ArrowRight size={14} /></button></article>; }) : <div className="empty-state"><b>No shipment posted yet</b><span>Post your first shipment to start receiving truck prices.</span></div>}</section>
    {scenario.flexOffers.map((offer) => <section className="panel timing-choice" key={offer.id}><div><span className="eyebrow">Save on timing</span><h2>I’m flexible on timing <small>(can lower price)</small></h2><p>Allowing an extra {offer.relaxationMinutes} minutes can help more trucks fit this shipment.</p></div><label className="switch"><input type="checkbox" checked={offer.status === "ACCEPTED"} disabled={offer.status !== "OPEN"} onChange={(event) => event.target.checked ? scenario.acceptFlexibilityOffer(offer.id) : scenario.declineFlexibilityOffer(offer.id)} /><span /><b>{offer.status === "ACCEPTED" ? "Flexible timing enabled" : offer.status === "OPEN" ? "Not enabled" : "Not available"}</b></label></section>)}
  </>;
}
