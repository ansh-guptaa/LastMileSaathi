import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Edit3,
  IndianRupee,
  LockKeyhole,
  MapPin,
  Package,
  Phone,
  StickyNote,
  Share2,
  Truck,
} from "lucide-react";
import { useState } from "react";
import type { ScenarioViewModel } from "../../app/scenario";
import type { LoadRequest } from "../../domain/types";
import { ShipmentDrawer } from "./ShipmentDrawer";
import { PickupNegotiationPanel } from "./PickupNegotiationPanel";

const lockedStatuses: readonly LoadRequest["status"][] = [
  "quoted",
  "accepted",
  "planned",
  "picked_up",
  "delivered",
  "cancelled",
];

const statusSteps = [
  { key: "open", label: "Looking for trucks" },
  { key: "quoted", label: "Quotes received" },
  { key: "accepted", label: "Truck booked" },
  { key: "picked_up", label: "In transit" },
] as const;

const formatDateTime = (time: number) =>
  new Date(time).toLocaleString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });

function progressIndex(status: LoadRequest["status"]) {
  if (status === "delivered") return 4;
  if (status === "picked_up") return 3;
  if (["accepted", "planned"].includes(status)) return 2;
  if (status === "quoted") return 1;
  return 0;
}

export function ShipmentDetailsScreen({
  scenario,
}: {
  readonly scenario: ScenarioViewModel;
}) {
  const load = scenario.loads.find(
    (item) => item.id === scenario.marketplaceFocusLoadId,
  );
  const [editing, setEditing] = useState(false);
  const [contactName, setContactName] = useState(load?.contactName ?? "");
  const [contactPhone, setContactPhone] = useState(load?.contactPhone ?? "");
  const [deliveryRemark, setDeliveryRemark] = useState(load?.deliveryRemark ?? "");
  const [errors, setErrors] = useState<readonly string[]>([]);

  const backToMarketplace = () => {
    scenario.clearMarketplaceFocus();
    scenario.setSurface("marketplace");
  };

  if (!load) {
    return (
      <main className="shipment-detail-page shipment-detail-empty">
        <div>
          <h1>Shipment not found</h1>
          <p>This shipment may have been removed from the current demo data.</p>
          <button className="action-button action-button--primary" onClick={backToMarketplace}>
            Back to Marketplace
          </button>
        </div>
      </main>
    );
  }

  const priceLocked = lockedStatuses.includes(load.status);
  const canModify = scenario.role === "shipper" && !priceLocked;
  const canUpdateContact = scenario.role === "shipper" && load.status !== "cancelled";
  const currentProgress = progressIndex(load.status);
  const quoteCount = scenario.fleetQuotes.filter(
    (quote) => quote.shipmentId === load.id && quote.status !== "REJECTED",
  ).length;
  const acceptedQuote = scenario.fleetQuotes.find(
    (quote) => quote.shipmentId === load.id && quote.status === "ACCEPTED",
  );
  const assignedTruck = acceptedQuote
    ? scenario.fleet.find((vehicle) => vehicle.id === acceptedQuote.vehicleId)
    : undefined;

  const saveContact = (event: React.FormEvent) => {
    event.preventDefault();
    const next = scenario.updateShipmentContactDetails(load.id, {
      contactName,
      contactPhone,
      deliveryRemark,
    });
    setErrors(next);
  };

  return (
    <main className="shipment-detail-page">
      <header className="shipment-detail-topbar">
        <button className="detail-back-button" onClick={backToMarketplace}>
          <ArrowLeft size={18} /> Back to Marketplace
        </button>
        <span>Shipment details</span>
      </header>

      <div className="shipment-detail-container">
        <section className="shipment-detail-hero">
          <div>
            <span className="detail-kicker">{load.status.replaceAll("_", " ")}</span>
            <h1>{load.pickup.name} <span>→</span> {load.delivery.name}</h1>
            <p>{load.commodity} · {load.weightT} t · {load.volumeM3} m³</p>
          </div>
          <div className="shipment-detail-actions">
            {priceLocked ? (
              <span className="detail-lock"><LockKeyhole size={15} /> Price locked</span>
            ) : canModify ? (
              <button className="action-button action-button--primary" onClick={() => setEditing(true)}>
                <Edit3 size={16} /> Modify details
              </button>
            ) : null}
            <span className="detail-reference">Shipment #{load.id.replace("load-", "").slice(-8)}</span>
            {load.awbNumber && <a className="detail-back-button" href={`/track/${load.awbNumber}`} target="_blank" rel="noreferrer"><Share2 size={15} /> Public tracking</a>}
          </div>
        </section>

        <section className="shipment-progress-card" aria-label="Shipment status">
          {statusSteps.map((step, index) => (
            <div key={step.key} className={index <= currentProgress ? "complete" : ""}>
              <i>{index < currentProgress ? <CheckCircle2 size={15} /> : index + 1}</i>
              <span>{step.label}{step.key === "quoted" && quoteCount > 0 ? ` (${quoteCount})` : ""}</span>
            </div>
          ))}
        </section>

        <div className="shipment-detail-grid">
          <section className="shipment-detail-card shipment-route-card">
            <div className="detail-card-heading"><MapPin size={19} /><div><span>Route and timing</span><h2>Pickup to delivery</h2></div></div>
            <div className="route-detail-stops">
              <div><i className="pickup-dot" /><span>Pickup</span><b>{load.pickup.name}</b><small>{formatDateTime(load.pickupWindow.start)} – {formatDateTime(load.pickupWindow.end)}</small></div>
              <div><i className="drop-dot" /><span>Drop</span><b>{load.delivery.name}</b><small>{formatDateTime(load.deliveryWindow.start)} – {formatDateTime(load.deliveryWindow.end)}</small></div>
            </div>
          </section>

          <section className="shipment-detail-card shipment-commercial-card">
            <div className="detail-card-heading"><IndianRupee size={19} /><div><span>Commercial details</span><h2>Expected price</h2></div></div>
            <strong>₹{load.referenceDedicatedPrice.toLocaleString("en-IN")}</strong>
            <p>{priceLocked ? "Price is protected because a fleet quote has been sent." : "You can revise this expected price until the first quote is sent."}</p>
            {assignedTruck && <div className="assigned-truck"><Truck size={16} /><span><b>{assignedTruck.registration}</b>{assignedTruck.carrier}</span></div>}
          </section>

          <section className="shipment-detail-card shipment-cargo-card">
            <div className="detail-card-heading"><Package size={19} /><div><span>Cargo information</span><h2>What is moving</h2></div></div>
            <dl>
              <div><dt>Commodity</dt><dd>{load.commodity}</dd></div>
              <div><dt>Cargo type</dt><dd>{load.cargoClass}</dd></div>
              <div><dt>Load size</dt><dd>{load.weightT} t · {load.volumeM3} m³</dd></div>
              <div><dt>Package details</dt><dd>{load.cargoUnits?.length ?? 0} type{(load.cargoUnits?.length ?? 0) === 1 ? "" : "s"} added</dd></div>
            </dl>
          </section>

          <section className="shipment-detail-card shipment-note-card">
            <div className="detail-card-heading"><CalendarClock size={19} /><div><span>Shipment information</span><h2>Request details</h2></div></div>
            <dl>
              <div><dt>Business</dt><dd>{load.shipper}</dd></div>
              <div><dt>Priority</dt><dd>{load.priority === 3 ? "High" : load.priority === 2 ? "Standard" : "Low"}</dd></div>
              <div><dt>Vehicle need</dt><dd>{load.requiresVehicle ?? "Any suitable truck"}</dd></div>
              <div><dt>Status</dt><dd className="capitalize">{load.status.replaceAll("_", " ")}</dd></div>
            </dl>
          </section>
        </div>

        {canUpdateContact && (
          <section className="shipment-contact-card">
            <div className="detail-card-heading"><Phone size={19} /><div><span>Operations contact</span><h2>Phone and delivery instructions</h2></div></div>
            <p>Keep the driver informed without changing the route, cargo, dates, or price.</p>
            <form onSubmit={saveContact}>
              <div className="form-grid">
                <label>Contact person<input className="form-input" value={contactName} onChange={(event) => setContactName(event.target.value)} placeholder="Name at pickup or delivery" /></label>
                <label>Phone number<input className="form-input" inputMode="tel" value={contactPhone} onChange={(event) => setContactPhone(event.target.value)} placeholder="e.g. +91 98765 43210" /></label>
              </div>
              <label className="detail-remark"><StickyNote size={15} /> Delivery remark<textarea className="form-input" value={deliveryRemark} maxLength={500} onChange={(event) => setDeliveryRemark(event.target.value)} placeholder="Gate number, receiving hours, handling instruction, or note for the driver" /></label>
              {errors.length > 0 && <div className="form-errors" role="alert">{errors.map((error) => <span key={error}>{error}</span>)}</div>}
              <button className="action-button action-button--primary btn-fit" type="submit">Save contact details</button>
            </form>
          </section>
        )}
        {load.backendId && scenario.role === "shipper" && <PickupNegotiationPanel load={load} role="shipper" />}
      </div>
      {editing && (
        <ShipmentDrawer
          scenario={scenario}
          load={load}
          startEditing
          onClose={() => setEditing(false)}
        />
      )}
    </main>
  );
}
