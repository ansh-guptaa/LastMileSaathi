import { X } from "lucide-react";
import { useState } from "react";
import type { ScenarioViewModel } from "../../app/scenario";
import type { LoadRequest } from "../../domain/types";
import { money } from "../../shared/formatting";
import { noScrollWheel } from "../../shared/noScrollWheel";

/** A deliberately small quote form: suggestion first, final price always manual. */
export function FleetQuoteDrawer({
  scenario,
  load,
  onClose,
}: {
  readonly scenario: ScenarioViewModel;
  readonly load: LoadRequest;
  onClose(): void;
}) {
  const compatibleVehicles = scenario.fleet.filter(
    (vehicle) =>
      vehicle.available &&
      vehicle.weightCapacityT >= load.weightT &&
      vehicle.volumeCapacityM3 >= load.volumeM3 &&
      (!load.requiresVehicle || vehicle.type === load.requiresVehicle),
  );
  const [vehicleId, setVehicleId] = useState(
    compatibleVehicles.find((vehicle) => vehicle.id === scenario.selectedVehicle.id)?.id ?? compatibleVehicles[0]?.id ?? "",
  );
  const [price, setPrice] = useState(String(Math.round(load.referenceDedicatedPrice)));
  const [errors, setErrors] = useState<readonly string[]>([]);
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const quotedPrice = Number(price);
    if (!Number.isFinite(quotedPrice) || quotedPrice <= 0) {
      setErrors(["Enter a price greater than ₹0."]);
      return;
    }
    const next = scenario.submitFleetQuote({
      shipmentId: load.id,
      vehicleId,
      quotedPrice,
    });
    setErrors(next);
    if (!next.length) onClose();
  };
  return (
    <div className="drawer-backdrop" role="presentation" onMouseDown={onClose}>
      <aside
        className="shipment-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="fleet-quote-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="drawer-header">
          <div>
            <span className="eyebrow">Send quote</span>
            <h2 id="fleet-quote-title">{load.pickup.name} to {load.delivery.name}</h2>
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close quote form">
            <X size={18} />
          </button>
        </header>
        <div className="detail-status">
          <span>{load.commodity} · {load.weightT} t · {load.volumeM3} m³</span>
          <b>{Math.abs(load.delivery.km - load.pickup.km)} km</b>
        </div>
        <form className="shipment-form" onSubmit={submit}>
          {compatibleVehicles.length ? (
            <label>
              Truck for this load
              <select value={vehicleId} onChange={(event) => setVehicleId(event.target.value)} required>
                <option value="" disabled>Select a truck</option>
                {compatibleVehicles.map((vehicle) => (
                  <option key={vehicle.id} value={vehicle.id}>
                    {vehicle.registration} · {vehicle.weightCapacityT} t · {vehicle.volumeCapacityM3} m³
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div className="quote-eligibility-note" role="status">
              <b>No suitable truck is currently available.</b>
              <span>This shipment needs a {load.requiresVehicle?.replace("-", " ") ?? "compatible"} vehicle with at least {load.weightT} t and {load.volumeM3} m³ capacity.</span>
            </div>
          )}
          <label>
            Your price (₹)
            <input
              type="number"
              min="1"
              step="1"
              inputMode="numeric"
              value={price}
              {...noScrollWheel}
              onChange={(event) => setPrice(event.target.value)}
              required
            />
          </label>
          <p className="inline-note">
            Reference price: <b>{money.format(load.referenceDedicatedPrice)}</b>. You can change this before sending.
          </p>
          {errors.length > 0 && <div className="form-errors">{errors.map((error) => <p key={error}>{error}</p>)}</div>}
          <div className="drawer-actions">
            <button type="button" className="action-button action-button--secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="action-button action-button--primary" disabled={!compatibleVehicles.length}>Send quote</button>
          </div>
        </form>
      </aside>
    </div>
  );
}
