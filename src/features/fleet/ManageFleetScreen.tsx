import { ActionButton } from "@hackathon-os/product-ui";
import { Plus, Trash2, Truck } from "lucide-react";
import { useState } from "react";
import type { ScenarioViewModel } from "../../app/scenario";
import { resolveIndiaAdminLocation } from "../../adapters/local/indiaLocations";
import type { IndiaAdminSelection } from "../../domain/indiaAdmin";
import type { Vehicle, VehicleType } from "../../domain/types";
import { IndiaAdminSelector } from "../../shared/components/IndiaAdminSelector";

const distanceKm = (first: { readonly lat: number; readonly lng: number }, second: { readonly lat: number; readonly lng: number }) => {
  const radians = (value: number) => value * Math.PI / 180;
  const deltaLat = radians(second.lat - first.lat); const deltaLng = radians(second.lng - first.lng);
  const start = radians(first.lat); const end = radians(second.lat);
  const value = Math.sin(deltaLat / 2) ** 2 + Math.cos(start) * Math.cos(end) * Math.sin(deltaLng / 2) ** 2;
  return Math.max(1, Math.round(6_371 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value))));
};

export function ManageFleetScreen({
  scenario,
}: {
  readonly scenario: ScenarioViewModel;
}) {
  const [registration, setRegistration] = useState("");
  const [carrier, setCarrier] = useState("");
  const [type, setType] = useState<VehicleType>("open-truck");
  const [weightT, setWeightT] = useState(10);
  const [volumeM3, setVolumeM3] = useState(30);
  const [origin, setOrigin] = useState<IndiaAdminSelection>();
  const [destination, setDestination] = useState<IndiaAdminSelection>();
  const [resolvingLocation, setResolvingLocation] = useState(false);
  const [managementError, setManagementError] = useState<string>();
  const canManage = scenario.role === "fleet";

  const handleAdd = async () => {
    if (!registration || !carrier) { setManagementError("Registration number and carrier are required"); return; }
    if (!origin?.subdistrictCode || !destination?.subdistrictCode) { setManagementError("Select the state, district, and subdistrict for both route endpoints."); return; }
    if (origin.stateCode === destination.stateCode && origin.districtCode === destination.districtCode && origin.subdistrictCode === destination.subdistrictCode) { setManagementError("Origin and destination must be different subdistricts."); return; }
    setResolvingLocation(true); setManagementError(undefined);
    try {
      const [start, end] = await Promise.all([resolveIndiaAdminLocation(origin), resolveIndiaAdminLocation(destination)]);
    const newVehicle: Vehicle = {
      id: `truck-${Date.now()}`,
      registration,
      type,
      carrier,
      weightCapacityT: weightT,
      volumeCapacityM3: volumeM3,
      maxDetourKm: 50,
      start,
      end,
      departAt: scenario.scenarioTime + 24 * 60 * 60_000,
      finishBy: scenario.scenarioTime + 48 * 60 * 60_000,
      baseRouteKm: distanceKm(start, end),
      available: true,
    };
    const error = scenario.addVehicle(newVehicle);
    if (error) { setManagementError(error); return; }
    setRegistration("");
    setCarrier("");
    setManagementError(undefined);
    } catch (reason) {
      setManagementError(reason instanceof Error ? reason.message : "The selected route could not be prepared.");
    } finally { setResolvingLocation(false); }
  };

  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">Fleet & resources</span>
          <h1>Manage fleets</h1>
          <p>
            Add or remove vehicles from your active fleet inventory.
          </p>
        </div>
      </div>
      <div className="fleet-layout">
        <section className="fleet-list panel">
          <div className="section-heading">
            <div>
              <span className="eyebrow">Current Inventory</span>
              <h2>{scenario.fleet.length} vehicles</h2>
            </div>
            <Truck size={18} />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            {scenario.fleet.map((item) => (
              <div
                key={item.id}
                className="vehicle-row"
                style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                  <span className="vehicle-dot" />
                  <span style={{ display: "flex", flexDirection: "column" }}>
                    <b>{item.registration}</b>
                    <small>
                      {item.carrier} · {item.type}
                    </small>
                  </span>
                  <i style={{ marginLeft: "1rem", color: "var(--color-text-dim)" }}>
                    {item.weightCapacityT}t · {item.volumeCapacityM3}m³
                  </i>
                </div>
                <button
                  onClick={() => {
                    const error = scenario.deleteVehicle(item.id);
                    setManagementError(error);
                  }}
                  disabled={!canManage || scenario.fleet.length <= 1}
                  title="Delete vehicle"
                  style={{
                    background: "transparent",
                    border: "none",
                    color: canManage && scenario.fleet.length > 1 ? "var(--color-critical-dim)" : "var(--color-border)",
                    cursor: canManage && scenario.fleet.length > 1 ? "pointer" : "not-allowed",
                    padding: "4px"
                  }}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>
        </section>
        
        <section className="trip-detail panel">
          <div className="section-heading">
            <div>
              <span className="eyebrow">Inventory management</span>
              <h2>Add new vehicle</h2>
            </div>
            <Plus size={18} />
          </div>
          
          <div className="form-grid" style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            {!canManage && <p className="inline-note">Fleet inventory is read-only for this role.</p>}
            <label style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
              <span style={{ fontSize: "0.875rem", fontWeight: 500 }}>Registration number</span>
              <input
                value={registration}
                onChange={(e) => setRegistration(e.target.value)}
                placeholder="e.g. MH 01 AB 1234"
                style={{ padding: "8px", borderRadius: "4px", border: "1px solid var(--color-border)" }}
              />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
              <span style={{ fontSize: "0.875rem", fontWeight: 500 }}>Carrier name</span>
              <input
                value={carrier}
                onChange={(e) => setCarrier(e.target.value)}
                placeholder="e.g. Acme Transport"
                style={{ padding: "8px", borderRadius: "4px", border: "1px solid var(--color-border)" }}
              />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
              <span style={{ fontSize: "0.875rem", fontWeight: 500 }}>Vehicle type</span>
              <select 
                value={type} 
                onChange={(e) => setType(e.target.value as VehicleType)}
                style={{ padding: "8px", borderRadius: "4px", border: "1px solid var(--color-border)" }}
              >
                <option value="open-truck">Open Truck</option>
                <option value="closed-container">Closed Container</option>
                <option value="refrigerated">Refrigerated</option>
              </select>
            </label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
              <label style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
                <span style={{ fontSize: "0.875rem", fontWeight: 500 }}>Weight capacity (t)</span>
                <input
                  type="number"
                  value={weightT}
                  onChange={(e) => setWeightT(parseFloat(e.target.value))}
                  min={1}
                  style={{ padding: "8px", borderRadius: "4px", border: "1px solid var(--color-border)" }}
                />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
                <span style={{ fontSize: "0.875rem", fontWeight: 500 }}>Volume capacity (m³)</span>
                <input
                  type="number"
                  value={volumeM3}
                  onChange={(e) => setVolumeM3(parseFloat(e.target.value))}
                  min={1}
                  style={{ padding: "8px", borderRadius: "4px", border: "1px solid var(--color-border)" }}
                />
              </label>
            </div>
            <div className="admin-location-pair">
              <IndiaAdminSelector label="Default origin" value={origin} onChange={setOrigin} disabled={!canManage || resolvingLocation} />
              <IndiaAdminSelector label="Default destination" value={destination} onChange={setDestination} disabled={!canManage || resolvingLocation} />
            </div>
            
            <div style={{ marginTop: "1rem" }}>
              <ActionButton
                onPress={handleAdd}
                disabled={!canManage || !registration || !carrier || !origin?.subdistrictCode || !destination?.subdistrictCode || resolvingLocation || scenario.fleet.length > 20}
              >
                <Plus size={16} /> {resolvingLocation ? "Locating route…" : "Add vehicle to fleet"}
              </ActionButton>
            </div>
            {managementError && <p className="form-error" role="alert">{managementError}</p>}
          </div>
        </section>
      </div>
    </>
  );
}
