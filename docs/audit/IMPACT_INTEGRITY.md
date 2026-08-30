# Impact integrity

`calculateImpact` uses the same-horizon empty return (`vehicle.baseRouteKm`) as baseline and derives optimized empty legs from the selected stop sequence. It separately shows incremental detour/total vehicle-km change, declares dedicated trips avoided as zero, and labels metrics Estimated. Existing economics tests verify these relationships.

| Metric | Formula audit | Verdict |
|---|---|---|
| Baseline / optimized total km | base route vs selected `bundle.totalKm` | sound for the stated return-leg baseline |
| Empty km converted | baseline empty km − optimized empty km | distinct from vehicle-km avoided; correctly labelled |
| Detour / vehicle-km change | selected total − base route | shown separately and not double-counted |
| Utilization | distance-weighted previous payload/capacity | sound for modeled route legs |
| SLA | delivery-stop count / selected loads | a plan-compliance proxy, not observed delivery SLA |
| Cost / contribution | modeled pricing economics | suitable only as estimate |

Limitations: the baseline intentionally does not model avoided dedicated trips; actual fuel, toll, utilization, payment and delivery evidence are absent. UI must retain “estimated/modeled” language.
