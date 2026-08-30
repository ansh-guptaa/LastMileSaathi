import { Crosshair, MapPin } from "lucide-react";
import { useEffect, useState } from "react";
import "leaflet/dist/leaflet.css";
import { CircleMarker, MapContainer, TileLayer, useMap, useMapEvents } from "react-leaflet";
import type { Address } from "../../domain/types";

const fields: readonly { readonly key: keyof Pick<Address, "line1" | "line2" | "landmark" | "city" | "state" | "pincode">; readonly label: string; readonly required?: boolean }[] = [
  { key: "line1", label: "Address line 1", required: true }, { key: "line2", label: "Address line 2" }, { key: "landmark", label: "Landmark" }, { key: "pincode", label: "Pincode", required: true }, { key: "city", label: "City", required: true }, { key: "state", label: "State", required: true },
];
const formatAddress = (address: Address) => [address.line1, address.line2, address.city, address.state, address.pincode, "India"].filter(Boolean).join(", ");
const validPincode = (value: string) => /^\d{6}$/.test(value);
const validCoordinate = (value: unknown) => Number.isFinite(Number(value));

function MapViewport({ center, selected }: { readonly center: [number, number]; readonly selected: boolean }) { const map = useMap(); useEffect(() => { map.setView(center, selected ? Math.max(map.getZoom(), 13) : 5, { animate: true }); }, [center, map, selected]); return null; }
function PinDrop({ enabled, onSelect }: { readonly enabled: boolean; readonly onSelect: (lat: number, lng: number) => void }) { useMapEvents({ click: (event) => { if (enabled) onSelect(event.latlng.lat, event.latlng.lng); } }); return null; }

export function AddressPicker({ label, value, onChange, disabled = false }: { readonly label: string; readonly value: Address; readonly onChange: (next: Address) => void; readonly disabled?: boolean }) {
  const [resolvedPincode, setResolvedPincode] = useState<string>();
  const [lookupMessage, setLookupMessage] = useState<string>();
  const cityStateLocked = resolvedPincode === value.pincode;
  const center: [number, number] = [Number.isFinite(value.lat) ? value.lat : 20.5937, Number.isFinite(value.lng) ? value.lng : 78.9629];
  const applyLocation = (next: Address) => onChange({ ...next, formattedAddress: next.formattedAddress || formatAddress(next) });
  const lookupPincode = async (pincode: string) => {
    setLookupMessage("Finding city and state for this pincode…");
    try {
      const response = await fetch(`https://api.postalpincode.in/pincode/${encodeURIComponent(pincode)}`);
      const result = await response.json() as readonly { readonly Status?: string; readonly PostOffice?: readonly { readonly District?: string; readonly Block?: string; readonly Name?: string; readonly State?: string; readonly Latitude?: string; readonly Longitude?: string }[] }[];
      const office = result[0]?.PostOffice?.[0];
      if (!response.ok || result[0]?.Status !== "Success" || !office?.State) throw new Error("Pincode was not found.");
      const city = office.District || office.Block || office.Name || value.city;
      let lat = Number(office.Latitude); let lng = Number(office.Longitude);
      if (!validCoordinate(office.Latitude) || !validCoordinate(office.Longitude)) {
        const query = [value.line1, city, office.State, pincode, "India"].filter(Boolean).join(", ");
        const geocoded = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=in&limit=1&q=${encodeURIComponent(query)}`);
        const matches = await geocoded.json() as readonly { readonly lat?: string; readonly lon?: string; readonly display_name?: string; readonly place_id?: number }[];
        lat = Number(matches[0]?.lat); lng = Number(matches[0]?.lon);
        if (!geocoded.ok || !Number.isFinite(lat) || !Number.isFinite(lng)) throw new Error("Map coordinates were not found for this pincode.");
      }
      const next = { ...value, pincode, city, state: office.State, lat, lng, placeId: `pincode:${pincode}`, formattedAddress: "" };
      applyLocation({ ...next, formattedAddress: formatAddress(next) }); setResolvedPincode(pincode); setLookupMessage("City and state were filled from the pincode. Change the pincode to edit them.");
    } catch { setLookupMessage("We could not verify this pincode. Enter a valid six-digit Indian pincode to fill city and state."); }
  };
  const reverseLookup = async (lat: number, lng: number) => {
    setLookupMessage("Finding the address for the selected map point…");
    try {
      const response = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&lat=${lat}&lon=${lng}`);
      const result = await response.json() as { readonly display_name?: string; readonly address?: Record<string, string | undefined> };
      if (!response.ok || !result.address) throw new Error("Address lookup failed.");
      const source = result.address; const pincode = source.postcode?.replace(/\D/g, "").slice(0, 6) || value.pincode;
      const line1 = [source.house_number, source.road ?? source.pedestrian ?? source.residential ?? source.neighbourhood].filter(Boolean).join(" ") || value.line1;
      const next = { ...value, lat, lng, line1, city: source.city ?? source.town ?? source.village ?? source.county ?? value.city, state: source.state ?? value.state, pincode, placeId: `coordinates:${lat.toFixed(5)},${lng.toFixed(5)}`, formattedAddress: result.display_name ?? "" };
      applyLocation({ ...next, formattedAddress: next.formattedAddress || formatAddress(next) });
      if (validPincode(pincode)) { setResolvedPincode(pincode); setLookupMessage("Address, pincode, city, and state were filled from the map pin."); } else setLookupMessage("Map pin saved. Complete the pincode to verify city and state.");
    } catch { applyLocation({ ...value, lat, lng, formattedAddress: value.formattedAddress || formatAddress(value) }); setLookupMessage("Map pin saved. The address lookup was unavailable, so complete the address fields manually."); }
  };
  const update = (key: keyof Address, nextValue: Address[keyof Address]) => { const next = { ...value, [key]: nextValue } as Address; onChange({ ...next, formattedAddress: formatAddress(next) }); if (key === "pincode" && typeof nextValue === "string") { if (nextValue !== resolvedPincode) setResolvedPincode(undefined); if (validPincode(nextValue)) void lookupPincode(nextValue); } };
  const useLocation = () => { if (!navigator.geolocation) { setLookupMessage("This browser does not provide location access."); return; } navigator.geolocation.getCurrentPosition((position) => void reverseLookup(position.coords.latitude, position.coords.longitude), () => setLookupMessage("Current location was not available. Choose a point on the map instead."), { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 }); };
  const locationSelected = Boolean(value.placeId || (Number.isFinite(value.lat) && Number.isFinite(value.lng) && (Math.abs(value.lat - 20.5937) >= .00001 || Math.abs(value.lng - 78.9629) >= .00001)));
  return <fieldset className="address-picker" disabled={disabled}><legend><MapPin size={15} /> {label}</legend><p className="inline-note">Enter a six-digit Indian pincode to fill city/state and place the map pin, or click the map to select the exact point.</p><div className="address-picker-grid">{fields.map((field) => <label key={field.key}>{field.label}{field.required && <em> *</em>}<input value={value[field.key] ?? ""} required={field.required} disabled={disabled || (cityStateLocked && (field.key === "city" || field.key === "state"))} onChange={(event) => update(field.key, event.target.value)} /></label>)}</div><div className="address-pin-map" aria-label={`${label} map pin selector`}><MapContainer center={center} zoom={locationSelected ? 13 : 5} scrollWheelZoom className="leaflet-map"><TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" /><MapViewport center={center} selected={locationSelected} /><PinDrop enabled={!disabled} onSelect={(lat, lng) => void reverseLookup(lat, lng)} />{locationSelected && <CircleMarker center={center} radius={9} pathOptions={{ color: "#A27B5C", fillColor: "#A27B5C", fillOpacity: 0.9 }} />}</MapContainer></div><div className="address-picker-actions"><button type="button" disabled={disabled} onClick={useLocation}><Crosshair size={14} /> Use current location</button><span>{locationSelected && Number.isFinite(value.lat) && Number.isFinite(value.lng) ? `${value.lat.toFixed(5)}, ${value.lng.toFixed(5)}` : "Location not set"}</span></div>{lookupMessage && <p className="inline-note" role="status"><b>{lookupMessage}</b></p>}</fieldset>;
}
