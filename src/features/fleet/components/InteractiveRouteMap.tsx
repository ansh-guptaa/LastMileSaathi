/* eslint-disable react-refresh/only-export-components */
import { divIcon } from "leaflet";
import "leaflet/dist/leaflet.css";
import { CircleMarker, MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from "react-leaflet";
import { useEffect, useMemo, useState } from "react";
import type { Bundle, Vehicle } from "../../../domain/types";
import { CorridorMap } from "./CorridorMap";
import { BaseMap } from "../../../shared/components/BaseMap";

export interface MapProjection { readonly route: readonly [number, number][]; readonly vehicle: [number, number]; readonly nextStop?: string; }
export function projectRoute(bundle: Bundle, vehicle: Vehicle, progress: number): MapProjection {
  const route = bundle.stops.map((stop) => [stop.location.lat, stop.location.lng] as [number, number]);
  const index = Math.min(route.length - 1, Math.floor(progress * Math.max(1, route.length - 1)));
  return { route, vehicle: route[index] ?? [vehicle.start.lat, vehicle.start.lng], nextStop: bundle.stops[index + 1]?.location.name };
}

function RouteViewport({ route }: { readonly route: readonly [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (route.length === 1) map.setView(route[0], 12);
    else if (route.length > 1) map.fitBounds([...route], { padding: [34, 34], maxZoom: 11 });
  }, [map, route]);
  return null;
}

export function InteractiveRouteMap({ bundle, vehicle, telemetryProgress }: { readonly bundle?: Bundle; readonly vehicle: Vehicle; readonly telemetryProgress: number }) {
  const [fallback, setFallback] = useState(false);
  const projection = useMemo(() => bundle ? projectRoute(bundle, vehicle, telemetryProgress) : undefined, [bundle, telemetryProgress, vehicle]);
  if (bundle && bundle.stops.length === 0) return <BaseMap message="Route completed. The map is ready for the truck’s next shipment." />;
  if (!bundle || !projection) return <BaseMap />;
  if (fallback) return <div className="map-fallback"><p className="inline-note">Local route projection fallback - map tiles are unavailable. The trip workflow continues without network map tiles.</p><CorridorMap bundle={bundle} telemetryProgress={telemetryProgress}/></div>;
  const truck = divIcon({ className: "leaflet-truck-marker", html: `<span aria-label="${vehicle.registration} deterministic replay">▲</span>`, iconSize: [24, 24], iconAnchor: [12, 12] });
  return <div className="interactive-map"><div className="map-disclaimer"><b>LIVE ROUTE VIEW</b><span>Current truck manifest · remaining shipment stops</span></div><MapContainer center={projection.route[0]} zoom={8} scrollWheelZoom className="leaflet-map"><RouteViewport route={projection.route}/><TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" eventHandlers={{ tileerror: () => setFallback(true) }}/><Polyline positions={[...projection.route]} pathOptions={{ color: "#A27B5C", weight: 5 }}/>{bundle.stops.map((stop, index) => <CircleMarker key={stop.id} center={[stop.location.lat, stop.location.lng]} radius={index === 0 || index === bundle.stops.length - 1 ? 8 : 6} pathOptions={{ color: stop.kind === "pickup" ? "#A27B5C" : "#2C3639", fillColor: stop.kind === "pickup" ? "#A27B5C" : "#2C3639", fillOpacity: .88 }}><Popup><b>{index + 1}. {stop.kind === "pickup" ? "Pickup" : "Drop"}</b><br/>{stop.location.name}{stop.loadId && <><br/><small>{stop.loadId}</small></>}</Popup></CircleMarker>)}<Marker position={projection.vehicle} icon={truck}><Popup><b>{vehicle.registration}</b><br/>Current route projection<br/>Next: {projection.nextStop ?? "Trip completed"}</Popup></Marker></MapContainer></div>;
}
