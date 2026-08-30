import { CircleMarker, MapContainer, Polyline, TileLayer } from "react-leaflet";
import { useEffect } from "react";
import { useMap } from "react-leaflet";
import type { Address } from "../../domain/types";
import { BaseMap } from "./BaseMap";

const isDefaultCenter = (address: Address) => Math.abs(address.lat - 20.5937) < .00001 && Math.abs(address.lng - 78.9629) < .00001;
const valid = (address: Address) => Number.isFinite(address.lat) && Number.isFinite(address.lng) && Math.abs(address.lat) <= 90 && Math.abs(address.lng) <= 180 && Boolean(address.placeId || (!isDefaultCenter(address) && (address.formattedAddress?.trim() || address.city?.trim() || address.pincode?.trim())));
const distanceKm = (from: Address, to: Address) => {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const latitude = radians(to.lat - from.lat); const longitude = radians(to.lng - from.lng);
  const a = Math.sin(latitude / 2) ** 2 + Math.cos(radians(from.lat)) * Math.cos(radians(to.lat)) * Math.sin(longitude / 2) ** 2;
  return Math.round(6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
};

function RouteViewport({ route }: { readonly route: readonly [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (route.length > 1 && (route[0][0] !== route[1][0] || route[0][1] !== route[1][1])) {
      map.fitBounds([...route], { padding: [28, 28], maxZoom: 11 });
    }
  }, [map, route]);
  return null;
}

export function ShipmentMap({ pickup, delivery }: { readonly pickup: Address; readonly delivery: Address }) {
  if (!valid(pickup) || !valid(delivery)) return <BaseMap className="shipment-map shipment-map--empty" message="Add both pickup and delivery addresses to preview their route." />;
  const route: readonly [number, number][] = [[pickup.lat, pickup.lng], [delivery.lat, delivery.lng]];
  const center: [number, number] = [(pickup.lat + delivery.lat) / 2, (pickup.lng + delivery.lng) / 2];
  return <section className="shipment-map" aria-label="Pickup and delivery route preview">
    <div className="shipment-map-meta"><span>Route preview</span><b>≈ {distanceKm(pickup, delivery)} km</b></div>
    <MapContainer center={center} zoom={6} scrollWheelZoom={false} className="leaflet-map">
      <RouteViewport route={route} />
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <Polyline positions={[...route]} pathOptions={{ color: "#A27B5C", weight: 4, dashArray: "8 8" }} />
      <CircleMarker center={route[0]} radius={9} pathOptions={{ color: "#3F4E4F", fillColor: "#3F4E4F", fillOpacity: 1 }} />
      <CircleMarker center={route[1]} radius={9} pathOptions={{ color: "#A27B5C", fillColor: "#A27B5C", fillOpacity: 1 }} />
    </MapContainer>
  </section>;
}
