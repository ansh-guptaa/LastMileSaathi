import "leaflet/dist/leaflet.css";
import { MapContainer, TileLayer } from "react-leaflet";

const INDIA_CENTER: [number, number] = [22.9734, 78.6569];

/** A neutral map canvas for screens that do not have a route to project yet. */
export function BaseMap({
  message = "The map is ready. Shipment and route points will appear here when available.",
  className = "",
}: {
  readonly message?: string;
  readonly className?: string;
}) {
  return <div className={`base-map ${className}`.trim()} aria-label="India map without an active route">
    <MapContainer center={INDIA_CENTER} zoom={5} scrollWheelZoom={false} className="leaflet-map">
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
    </MapContainer>
    <div className="base-map__message">{message}</div>
  </div>;
}
