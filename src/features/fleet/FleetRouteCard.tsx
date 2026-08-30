import { Truck } from 'lucide-react';
import { formatTime, plannedReturnTruck } from '../../domain/fixtures';
import type { Bundle } from '../../domain/types';
import { Pill } from '../../shared/components/Pill';
import { CorridorMap } from './components/CorridorMap';
import { BaseMap } from '../../shared/components/BaseMap';

export function FleetRouteCard({ bundle, accepted, telemetryProgress }: { readonly bundle?: Bundle; readonly accepted: boolean; readonly telemetryProgress: number }) {
  return <section className="main-route"><div className="route-card-header"><div><div className="vehicle-title"><Truck size={19} /><strong>{plannedReturnTruck.registration}</strong><Pill tone={accepted ? 'positive' : 'warning'}>{accepted ? 'Accepted' : 'Available'}</Pill></div><p>{plannedReturnTruck.carrier} · Raipur to Nagpur · departs {formatTime(plannedReturnTruck.departAt)}</p></div><div className="route-kpi"><b>{bundle ? `${bundle.totalKm.toFixed(1)} km` : '294 km'}</b><span>{bundle ? `${bundle.detourKm.toFixed(1)} km added` : 'planned distance'}</span></div></div>{bundle ? <CorridorMap bundle={bundle} telemetryProgress={telemetryProgress} /> : <BaseMap message="Run optimization to place shipment stops on the map." />}<div className="route-summary"><div><span>Vehicle</span><b>Closed container</b></div><div><span>Max detour</span><b>{plannedReturnTruck.maxDetourKm} km</b></div><div><span>Capacity</span><b>{plannedReturnTruck.weightCapacityT} t · {plannedReturnTruck.volumeCapacityM3} m³</b></div><div><span>Availability</span><b className="positive">Confirmed</b></div></div></section>;
}
