import { Radio } from 'lucide-react';
import { plannedReturnTruck } from '../../../domain/fixtures';
import type { Bundle } from '../../../domain/types';

export function CorridorMap({ bundle, telemetryProgress = 0 }: { readonly bundle?: Bundle; readonly telemetryProgress?: number }) {
  const stops = bundle?.stops ?? [];
  const markerOffset = 7 + telemetryProgress * 86;
  return <div className="route-map" aria-label="Deterministic corridor route projection from local Raipur to Nagpur waypoint coordinates">
    <div className="map-grid" />
    <div className="route-caption"><span><Radio size={14} /> Local deterministic route projection</span><span>294 km planned return</span></div>
    <svg viewBox="0 0 1000 220" preserveAspectRatio="none" role="img">
      <path className="base-line" d="M70 120 H930" />
      {bundle && <path className="optimized-line" d="M70 120 H930" />}
      {stops.map((stop, index) => {
        const x = 70 + (stop.location.km / plannedReturnTruck.baseRouteKm) * 860;
        const y = 120;
        return <g key={stop.id}><circle className={`stop-dot stop-${stop.kind}`} cx={x} cy={y} r={index === 0 || index === stops.length - 1 ? 8 : 6} /><text x={x} y={y - 15} textAnchor="middle">{stop.location.name.split(' ')[0]}</text></g>;
      })}
      {bundle && <g><circle className="truck-dot" cx={`${markerOffset}%`} cy="120" r="9" /><path className="truck-arrow" d={`M${markerOffset - 0.4}% 117 l9 3 -9 3z`} /></g>}
    </svg>
    <div className="map-legend"><span><i className="legend-base" /> planned route</span><span><i className="legend-opt" /> selected route</span>{bundle && <span><i className="legend-truck" /> deterministic telemetry position</span>}</div>
  </div>;
}
