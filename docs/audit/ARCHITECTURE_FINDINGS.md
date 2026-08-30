# Architecture and maintainability findings

| Class | Finding | Evidence |
|---|---|---|
| HIGH | Monolithic scenario orchestration | `src/app/scenario.ts` is 1,890 lines and owns cross-domain state, persistence, authorization, activity, exceptions and workflows |
| MEDIUM | Multiple clock sources | ScenarioClock coexists with many `Date.now()` calls; facility defect demonstrates production impact |
| MEDIUM | Persistence envelope lacks centralized schema/migration | raw casts from localStorage and v10 import mismatch |
| MEDIUM | In-memory adapters mixed with persisted projections | Offline queue disappears while its count persists |
| LOW | Feature controls contain domain-ish display logic | large compact feature components, notably Facilities and Benchmark Lab |
| LOW | Dead/compatibility surface risk | root `src/App.tsx` only re-exports app App; legacy EWB façade remains intentionally |
| CLEANUP | styles.css is 2,663 lines | shared visual hotspot |

No cyclic import or hidden network dependency was confirmed. The only runtime network is explicit local loopback optimizer POSTs; Hackathon OS dependency paths are declared package dependencies.
