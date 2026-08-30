import { ActionButton } from "@hackathon-os/product-ui";
import { Bot, CheckSquare, MapPinned, Route, Truck } from "lucide-react";
import { useMemo, useState } from "react";
import type { ScenarioViewModel } from "../../app/scenario";
import { resolveIndiaAdminLocation } from "../../adapters/local/indiaLocations";
import { formatTime } from "../../domain/fixtures";
import type { IndiaAdminSelection } from "../../domain/indiaAdmin";
import type { Location } from "../../domain/types";
import { IndiaAdminSelector } from "../../shared/components/IndiaAdminSelector";
import { money } from "../../shared/formatting";
import { noScrollWheel } from "../../shared/noScrollWheel";
import { PickupNegotiationPanel } from "../marketplace/PickupNegotiationPanel";

type RouteAdminEdit = {
  readonly origin?: IndiaAdminSelection;
  readonly destination?: IndiaAdminSelection;
};

const adminSelectionFromLocation = (location?: Location): IndiaAdminSelection | undefined => {
  if (!location?.id) return undefined;
  const [prefix, stateCode, districtCode, subdistrictCode] = location.id.split(":");
  if (prefix !== "in-admin" || !stateCode || !districtCode || !subdistrictCode || !location.address) return undefined;
  return {
    stateCode,
    stateName: location.address.state,
    districtCode,
    districtName: location.address.city,
    subdistrictCode,
    subdistrictName: location.address.line1,
  };
};

const distanceKm = (first: Location, second: Location) => {
  const radians = (value: number) => value * Math.PI / 180;
  const deltaLat = radians(second.lat - first.lat);
  const deltaLng = radians(second.lng - first.lng);
  const startLat = radians(first.lat);
  const endLat = radians(second.lat);
  const value = Math.sin(deltaLat / 2) ** 2 + Math.cos(startLat) * Math.cos(endLat) * Math.sin(deltaLng / 2) ** 2;
  return Math.max(1, Math.round(6_371 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value))));
};

export function FleetScreen({
  scenario,
}: {
  readonly scenario: ScenarioViewModel;
}) {
  const vehicle = scenario.selectedVehicle;
  const activeIntent = scenario.routeIntents.find((intent) => intent.vehicleId === vehicle.id);
  const [routeEdits, setRouteEdits] = useState<Record<string, RouteAdminEdit>>({});
  const [routeAction, setRouteAction] = useState<"save" | "suggest">();
  const resolvingRoute = Boolean(routeAction);
  const [selections, setSelections] = useState<Record<string, readonly string[]>>({});
  const [acceptedSelections, setAcceptedSelections] = useState<Record<string, readonly string[]>>({});
  const [priceEdits, setPriceEdits] = useState<Record<string, Record<string, string>>>({});
  const [driverId, setDriverId] = useState("");
  const [message, setMessage] = useState<string>();
  const [acceptedPlanStatus, setAcceptedPlanStatus] = useState<{ readonly text: string; readonly error: boolean }>();
  const [planningAccepted, setPlanningAccepted] = useState(false);
  const canManage = scenario.role === "fleet";
  const vehicleHasActiveRun = (vehicleId: string) => scenario.loads.some((load) => load.vehicleId === vehicleId && load.runId && !["delivered", "cancelled", "rto"].includes(load.lifecycleStatus ?? ""));
  const truckBusy = vehicleHasActiveRun(vehicle.id);

  const routeEdit = routeEdits[vehicle.id];
  const originSelection = routeEdit?.origin ?? adminSelectionFromLocation(vehicle.start);
  const destinationSelection = routeEdit?.destination ?? adminSelectionFromLocation(vehicle.end);
  const selectedLoadIds = selections[vehicle.id] ?? [];
  const prices = priceEdits[vehicle.id] ?? {};
  const setOriginSelection = (origin: IndiaAdminSelection | undefined) => setRouteEdits((items) => ({
    ...items,
    [vehicle.id]: { ...items[vehicle.id], origin },
  }));
  const setDestinationSelection = (destination: IndiaAdminSelection | undefined) => setRouteEdits((items) => ({
    ...items,
    [vehicle.id]: { ...items[vehicle.id], destination },
  }));

  const availableLoads = useMemo(
    () =>
      scenario.loads.filter(
        (load) =>
          ["open", "quoted", "released"].includes(load.status) &&
          load.weightT <= vehicle.weightCapacityT &&
          load.volumeM3 <= vehicle.volumeCapacityM3 &&
          (!load.requiresVehicle || load.requiresVehicle === vehicle.type),
      ),
    [scenario.loads, vehicle.type, vehicle.volumeCapacityM3, vehicle.weightCapacityT],
  );
  const selectedLoads = availableLoads.filter((load) => selectedLoadIds.includes(load.id));
  const acceptedQuoteLoads = scenario.loads.filter(
    (load) =>
      load.status === "accepted" &&
      scenario.fleetQuotes.some(
        (quote) => quote.shipmentId === load.id && quote.vehicleId === vehicle.id && quote.status === "ACCEPTED",
      ),
  );
  const selectedAcceptedLoadIds = acceptedSelections[vehicle.id] ?? [];
  const selectedAcceptedLoads = acceptedQuoteLoads.filter((load) => selectedAcceptedLoadIds.includes(load.id));
  const selectedWeight = selectedLoads.reduce((total, load) => total + load.weightT, 0);
  const selectedVolume = selectedLoads.reduce((total, load) => total + load.volumeM3, 0);
  const exceedsCapacity = selectedWeight > vehicle.weightCapacityT || selectedVolume > vehicle.volumeCapacityM3;
  const acceptedWeight = selectedAcceptedLoads.reduce((total, load) => total + load.weightT, 0);
  const acceptedVolume = selectedAcceptedLoads.reduce((total, load) => total + load.volumeM3, 0);
  const acceptedExceedsCapacity = acceptedWeight > vehicle.weightCapacityT || acceptedVolume > vehicle.volumeCapacityM3;

  const saveRoute = async (showSuccess = true, action: "save" | "suggest" = "save") => {
    if (!originSelection?.subdistrictCode || !destinationSelection?.subdistrictCode) {
      setMessage("Select the state, district, and subdistrict for both route endpoints.");
      return undefined;
    }
    if (originSelection.stateCode === destinationSelection.stateCode && originSelection.districtCode === destinationSelection.districtCode && originSelection.subdistrictCode === destinationSelection.subdistrictCode) {
      setMessage("Starting point and destination must be different subdistricts.");
      return undefined;
    }
    setMessage(undefined);
    setRouteAction(action);
    try {
      const [origin, destination] = await Promise.all([
        resolveIndiaAdminLocation(originSelection),
        resolveIndiaAdminLocation(destinationSelection),
      ]);
      const error = scenario.saveRouteIntent({
        id: activeIntent?.id,
        vehicleId: vehicle.id,
        originId: origin.id,
        destinationId: destination.id,
        origin,
        destination,
        departAt: vehicle.departAt,
        finishBy: vehicle.finishBy,
        maxDetourKm: vehicle.maxDetourKm,
        status: "selected",
      });
      setMessage(error ?? (showSuccess ? "Route saved with live coordinates. Ask the optimizer for suggestions whenever you are ready." : undefined));
      return error ? undefined : { origin, destination };
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "The selected truck route could not be prepared.");
      return undefined;
    } finally {
      setRouteAction(undefined);
    }
  };
  const suggestShipments = async () => {
    const route = await saveRoute(false, "suggest");
    if (!route) return;
    const plan = await scenario.runFleetPlanning("Optimizer shipment suggestions", {
      ...vehicle,
      start: route.origin,
      end: route.destination,
      baseRouteKm: distanceKm(route.origin, route.destination),
    });
    if (!plan) return;
    const suggestions = plan.vehiclePlans.find((item) => item.vehicleId === vehicle.id)?.loadIds ?? [];
    const eligibleSuggestions = suggestions.filter((id) => availableLoads.some((load) => load.id === id));
    setSelections((items) => ({ ...items, [vehicle.id]: eligibleSuggestions }));
    setPriceEdits((items) => ({
      ...items,
      [vehicle.id]: {
        ...items[vehicle.id],
        ...Object.fromEntries(
        eligibleSuggestions.map((id) => [
          id,
          items[vehicle.id]?.[id] ?? String(Math.round(scenario.loads.find((load) => load.id === id)?.referenceDedicatedPrice ?? 0)),
        ]),
      ),
      },
    }));
    setMessage(
      eligibleSuggestions.length
        ? "Optimizer suggestions are pre-selected. Review each shipment and change any price before sending."
        : "The optimizer found no suitable shipment for this truck. You can still select an available shipment yourself.",
    );
  };
  const toggleLoad = (loadId: string) => {
    setSelections((items) => {
      const ids = items[vehicle.id] ?? [];
      return { ...items, [vehicle.id]: ids.includes(loadId) ? ids.filter((id) => id !== loadId) : [...ids, loadId] };
    });
    const load = scenario.loads.find((item) => item.id === loadId);
    if (load) setPriceEdits((items) => ({ ...items, [vehicle.id]: { ...items[vehicle.id], [loadId]: items[vehicle.id]?.[loadId] ?? String(Math.round(load.referenceDedicatedPrice)) } }));
  };
  const toggleAcceptedLoad = (loadId: string) => {
    setAcceptedSelections((items) => {
      const ids = items[vehicle.id] ?? [];
      return { ...items, [vehicle.id]: ids.includes(loadId) ? ids.filter((id) => id !== loadId) : [...ids, loadId] };
    });
  };
  const submitSelectedQuotes = () => {
    if (exceedsCapacity) {
      setMessage("The selected shipments exceed this truck’s capacity. Remove one or more shipments before sending quotes.");
      return;
    }
    const errors = scenario.submitFleetQuotes(
      selectedLoads.map((load) => ({
        shipmentId: load.id,
        vehicleId: vehicle.id,
        quotedPrice: Number(prices[load.id] ?? load.referenceDedicatedPrice),
      })),
    );
    setMessage(errors.length ? errors.join(" ") : `Quotes sent for ${selectedLoads.length} shipment${selectedLoads.length === 1 ? "" : "s"}. Await shipper acceptance before planning the trip.`);
  };

  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">Fleet & routes</span>
          <h1>Choose loads and send your price</h1>
          <p>The route optimizer can suggest suitable shipments. You decide which truck takes them and the final price you quote.</p>
        </div>
      </div>
      <div className="fleet-layout">
        <section className="fleet-list panel">
          <div className="section-heading">
            <div><span className="eyebrow">Your trucks</span><h2>{scenario.fleet.length} vehicles</h2></div>
            <Truck size={18} />
          </div>
          {scenario.fleet.map((item) => (
            <button key={item.id} className={`vehicle-row ${item.id === vehicle.id ? "active" : ""} ${item.available && !vehicleHasActiveRun(item.id) ? "" : "unavailable"}`} onClick={() => scenario.selectVehicle(item.id)}>
              <span className="vehicle-dot" />
              <span><b>{item.registration}</b><small>{item.carrier} · {item.type}</small></span>
              <i>{item.available && !vehicleHasActiveRun(item.id) ? "Available" : vehicleHasActiveRun(item.id) ? "On active run" : "Unavailable"}</i>
            </button>
          ))}
        </section>
        <section className="trip-detail panel">
          <div className="section-heading">
            <div><span className="eyebrow">Selected truck</span><h2>{vehicle.registration}</h2></div>
            <span className="status status--info"><span /> {truckBusy ? "On active run" : vehicle.available ? "Available" : "Unavailable"}</span>
          </div>
          <div className="trip-facts">
            <div><span>Capacity</span><b>{vehicle.weightCapacityT} t · {vehicle.volumeCapacityM3} m³</b></div>
            <div><span>Available time</span><b>{formatTime(vehicle.departAt)}–{formatTime(vehicle.finishBy)}</b></div>
            <div><span>Route allowance</span><b>Up to {vehicle.maxDetourKm} km extra</b></div>
          </div>
          <label className="availability-toggle">
            <input type="checkbox" checked={vehicle.available && !truckBusy} disabled={!canManage || truckBusy} onChange={(event) => scenario.setVehicleAvailability(vehicle.id, event.target.checked)} /> Available for this return
          </label>
          <section className="route-intent">
            <div><MapPinned size={17} /><b>Where is this truck going?</b></div>
            <p className="inline-note">Choose the precise administrative origin and destination. The app resolves both to real coordinates before planning.</p>
            <div className="admin-location-pair route-admin-location-pair">
              <IndiaAdminSelector label="Starting from" value={originSelection} onChange={setOriginSelection} disabled={!canManage || resolvingRoute} />
              <IndiaAdminSelector label="Going to" value={destinationSelection} onChange={setDestinationSelection} disabled={!canManage || resolvingRoute} />
            </div>
            {canManage && <div className="heading-actions">
              <ActionButton onPress={() => void saveRoute()} disabled={resolvingRoute || !originSelection?.subdistrictCode || !destinationSelection?.subdistrictCode}><Route size={15} /> {routeAction === "save" ? "Saving route…" : "Save route"}</ActionButton>
              <ActionButton onPress={() => void suggestShipments()} disabled={resolvingRoute || scenario.optimizing || !originSelection?.subdistrictCode || !destinationSelection?.subdistrictCode || !vehicle.available || truckBusy}>
                <Bot size={15} /> {routeAction === "suggest" ? "Preparing route…" : scenario.optimizing ? "Checking shipments…" : "Suggest Shipments"}
              </ActionButton>
            </div>}
            {message && <p className="inline-note" role="status">{message}</p>}
          </section>
          <section className="trip-manifest">
            <div className="section-heading">
              <div><span className="eyebrow">Your selection</span><h2>Shipments to quote for</h2></div>
              <CheckSquare size={17} />
            </div>
            <p className="inline-note">Optimizer suggestions are only a starting point. Tick or untick any shipment below; sending a quote never assigns it without the shipper’s acceptance.</p>
            <div className="readiness-grid">
              <span>Selected <b>{selectedLoads.length}</b></span>
              <span>Weight <b>{selectedWeight.toFixed(1)} / {vehicle.weightCapacityT} t</b></span>
              <span>Volume <b>{selectedVolume.toFixed(1)} / {vehicle.volumeCapacityM3} m³</b></span>
            </div>
            {availableLoads.length ? <div className="load-list">
              {availableLoads.map((load) => {
                const checked = selectedLoadIds.includes(load.id);
                const aiSuggested = scenario.proposedFleetPlan?.vehiclePlans.find((item) => item.vehicleId === vehicle.id)?.loadIds.includes(load.id);
                return <div className="document-row" key={load.id}>
                  <input aria-label={`Select ${load.commodity} from ${load.pickup.name}`} type="checkbox" checked={checked} disabled={!canManage} onChange={() => toggleLoad(load.id)} />
                  <div>
                    <b>{load.pickup.name} → {load.delivery.name} {aiSuggested ? "· Optimizer suggestion" : ""} {!load.backendId ? "· Demo only" : "· Live shipment"}</b>
                    <span>{load.commodity} · {Math.abs(load.delivery.km - load.pickup.km)} km · {load.weightT} t · {load.volumeM3} m³</span>
                  </div>
                  <label>
                    Your price (₹)
                    <input type="number" min="1" step="1" inputMode="numeric" disabled={!checked || !canManage} value={prices[load.id] ?? String(Math.round(load.referenceDedicatedPrice))} {...noScrollWheel} onChange={(event) => setPriceEdits((items) => ({ ...items, [vehicle.id]: { ...items[vehicle.id], [load.id]: event.target.value } }))} />
                    <small>Reference price: {money.format(load.referenceDedicatedPrice)}</small>
                  </label>
                </div>;
              })}
            </div> : <div className="empty-state"><b>No suitable open shipments</b><span>Try another truck or check the Marketplace for new consignments.</span></div>}
            {truckBusy && <p className="inline-note"><b>This truck is on an active run.</b> It becomes available only after every assigned shipment is delivered and the driver closes the run.</p>}
            {canManage && <ActionButton onPress={submitSelectedQuotes} disabled={!selectedLoads.length || exceedsCapacity || !vehicle.available || truckBusy}>
              Send quotes for selected ({selectedLoads.length})
            </ActionButton>}
          </section>
          {acceptedQuoteLoads.length > 0 && (
            <section className="trip-manifest">
              <div className="section-heading">
                <div><span className="eyebrow">Accepted by shipper</span><h2>Ready to plan</h2></div>
                <CheckSquare size={17} />
              </div>
              <p className="inline-note">Select every accepted shipment that should travel together. One truck can carry many shipments, but the combined weight and volume must stay within capacity. Add the driver’s account ID to send the complete manifest directly to their workspace.</p>
              <div className="readiness-grid"><span>Selected <b>{selectedAcceptedLoads.length}</b></span><span>Weight <b>{acceptedWeight.toFixed(1)} / {vehicle.weightCapacityT} t</b></span><span>Volume <b>{acceptedVolume.toFixed(1)} / {vehicle.volumeCapacityM3} m³</b></span></div>
              {acceptedQuoteLoads.map((load) => <label className="document-row" key={load.id}><input aria-label={`Plan ${load.commodity} from ${load.pickup.name}`} type="checkbox" checked={selectedAcceptedLoadIds.includes(load.id)} disabled={!canManage} onChange={() => toggleAcceptedLoad(load.id)} /><div><b>{load.pickup.name} → {load.delivery.name}</b><span>{load.commodity} · {load.weightT} t · {load.volumeM3} m³</span></div><b>{money.format(scenario.fleetQuotes.find((quote) => quote.shipmentId === load.id && quote.vehicleId === vehicle.id && quote.status === "ACCEPTED")?.quotedPrice ?? 0)}</b></label>)}
              {canManage && <label className="driver-assignment-field">Driver account ID <input value={driverId} onChange={(event) => setDriverId(event.target.value)} placeholder="Optional Firebase user ID" /><small>Drivers can copy this from My Profile. Leave blank to plan without assigning a driver.</small></label>}
              {acceptedExceedsCapacity && <p className="form-error">These selected shipments exceed this truck’s capacity. Remove one or more before planning.</p>}
              {canManage && <ActionButton disabled={!selectedAcceptedLoads.length || acceptedExceedsCapacity || truckBusy || planningAccepted} onPress={() => { void (async () => {
                const count = selectedAcceptedLoads.length;
                setPlanningAccepted(true);
                setAcceptedPlanStatus({ text: "Creating the truck run in the operations backend…", error: false });
                try {
                  const errors = await scenario.planAcceptedFleetQuotes(vehicle.id, selectedAcceptedLoads.map((load) => load.id), driverId);
                  if (errors.length) setAcceptedPlanStatus({ text: errors.join(" "), error: true });
                  else {
                    setAcceptedSelections((items) => ({ ...items, [vehicle.id]: [] }));
                    setAcceptedPlanStatus({ text: `${count} accepted shipment${count === 1 ? " is" : "s are"} now planned with a live trip route, 3D package placement, and axle-balance check.`, error: false });
                  }
                } finally { setPlanningAccepted(false); }
              })(); }}>{planningAccepted ? "Planning trip…" : `Create trip, route & 3D load plan (${selectedAcceptedLoads.length})`}</ActionButton>}
            </section>
          )}
          {acceptedPlanStatus && <div className={`planning-result ${acceptedPlanStatus.error ? "planning-result--error" : "planning-result--success"}`} role={acceptedPlanStatus.error ? "alert" : "status"}><b>{acceptedPlanStatus.error ? "Shipment planning failed" : planningAccepted ? "Planning in progress" : "Shipment planning update"}</b><span>{acceptedPlanStatus.text}</span>{!acceptedPlanStatus.error && !planningAccepted && <div className="heading-actions"><button className="action-button" onClick={() => scenario.setSurface("fleet-planning")}>Open trip route</button><button className="action-button" onClick={() => scenario.setSurface("load-plan")}>Open 3D load plan</button></div>}{acceptedPlanStatus.error && acceptedPlanStatus.text.includes("operations API") && <small>Start the complete app with <code>npm run dev</code>; running Vite alone does not start PostgreSQL or the operations API.</small>}</div>}
          {scenario.loads.filter((load) => load.backendId && load.fleetOperatorId && ["accepted", "planned"].includes(load.status)).map((load) => <PickupNegotiationPanel key={`pickup-${load.id}`} load={load} role="fleet" />)}
        </section>
      </div>
    </>
  );
}
