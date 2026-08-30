import { PackageSearch } from "lucide-react";
import { useEffect, useState } from "react";
import { ShipmentMap } from "../../shared/components/ShipmentMap";
import { AppLogo } from "../../shared/components/AppLogo";
import { LanguageSelector } from "../../shared/components/LanguageSelector";
import { BaseMap } from "../../shared/components/BaseMap";

type PublicAddress = { readonly line1: string; readonly line2?: string; readonly landmark?: string; readonly city: string; readonly state: string; readonly pincode: string; readonly country: "IN"; readonly lat: number; readonly lng: number; readonly formattedAddress: string; };
type PublicEvent = { readonly id: string; readonly timestamp: string; readonly status: string; readonly description: string; readonly location: { readonly formattedAddress?: string }; };
type PublicTracking = { readonly awbNumber: string; readonly status: string; readonly pickup: PublicAddress; readonly delivery: PublicAddress; readonly events: readonly PublicEvent[]; };
const apiUrl = (import.meta.env.VITE_API_URL ?? "http://127.0.0.1:8788").replace(/\/$/, "");
const title = (value: string) => value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

export function PublicTrackingScreen({ awbNumber }: { readonly awbNumber: string }) {
  const [tracking, setTracking] = useState<PublicTracking>();
  const [error, setError] = useState<string>();
  useEffect(() => { let active = true; void fetch(`${apiUrl}/public/track/${encodeURIComponent(awbNumber)}`).then(async (response) => { const data = await response.json() as PublicTracking & { error?: string }; if (!response.ok) throw new Error(data.error ?? "Unable to load tracking."); return data; }).then((data) => { if (active) setTracking(data); }).catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Unable to load tracking."); }); return () => { active = false; }; }, [awbNumber]);
  return <main className="auth-shell simple public-tracking"><div className="auth-language"><LanguageSelector /></div><section className="auth-panel"><div className="auth-brand"><AppLogo /></div><span className="eyebrow">Public shipment tracking</span><h1>{tracking ? tracking.awbNumber : "Track a shipment"}</h1>{error ? <><p className="form-error">{error}</p><BaseMap message="Enter a valid shipment tracking link to place its route on the map." /></> : !tracking ? <><p>Loading the latest shipment updates…</p><BaseMap message="The shipment route will appear when tracking data is available." /></> : <><p><b>{title(tracking.status)}</b> · {tracking.pickup.city} → {tracking.delivery.city}</p><ShipmentMap pickup={tracking.pickup} delivery={tracking.delivery} /><ol className="tracking-timeline">{tracking.events.length ? tracking.events.map((event) => <li className="complete" key={event.id}><span className="tracking-marker"><PackageSearch size={18} /></span><div><b>{title(event.status)}</b><p>{event.description}</p><small>{event.location.formattedAddress ?? "Location update"} · {new Date(event.timestamp).toLocaleString("en-IN")}</small></div></li>) : <li className="upcoming"><span className="tracking-marker"><PackageSearch size={18} /></span><div><b>Manifest created</b><p>The shipment is waiting for its first live update.</p></div></li>}</ol></>}</section></main>;
}
