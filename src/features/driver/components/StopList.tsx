import { formatTime, plannedReturnTruck } from '../../../domain/fixtures';
import type { TripStop } from '../../../domain/types';

export function StopList({ stops, condensed = false }: { readonly stops: readonly TripStop[]; readonly condensed?: boolean }) {
  return <div className={`stop-list ${condensed ? 'condensed' : ''}`}>{stops.map((stop, index) => <div className="stop" key={stop.id}>
    <div className={`stop-index ${stop.kind}`}>{index + 1}</div><div className="stop-main"><strong>{stop.kind === 'pickup' ? 'Pick up' : stop.kind === 'delivery' ? 'Deliver' : stop.kind === 'start' ? 'Depart' : 'Return / finish'} · {stop.location.name}</strong><span>{formatTime(stop.plannedAt)} · +{stop.legKm} km</span></div>
    {stop.kind !== 'start' && <div className="capacity-chip"><b>{stop.weightAfterT}/{plannedReturnTruck.weightCapacityT}t</b><span>{stop.volumeAfterM3}/{plannedReturnTruck.volumeCapacityM3}m³</span></div>}
  </div>)}</div>;
}
