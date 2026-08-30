# Parallel workstreams

## Ownership boundaries

| Workstream | Owns | Consumes through |
| --- | --- | --- |
| A — optimization / reoptimization | `services/optimizer/`, `src/domain/optimizer.ts`, routing contracts, optimizer tests and benchmarks | `ScenarioViewModel` selected result and explanations |
| B — economics / impact | `src/domain/pricing.ts`, `src/domain/impact.ts`, `src/features/impact/` | `Bundle`, `OptimizationResult`, and `ImpactLedger` |
| C — product execution / adoption UX | `src/features/marketplace/`, `fleet/`, `driver/`, `operations/`, `compliance/` | `ScenarioViewModel`; domain ports owned by their respective modules |

`src/app/scenario.ts` is the deliberately small integration seam. Feature screens must request user operations through its callbacks; they must not import optimizer, pricing, impact, telemetry, or e-way implementation internals directly.

## Protected shared contracts

Coordinate before changing these files:

- `src/domain/types.ts` — `LoadRequest`, `Vehicle`, `Bundle`, `ImpactLedger`, `Quote`, `OptimizationResult`.
- `src/domain/optimizer.ts` and `src/adapters/optimizerGateway.ts` — candidate/selection contract.
- `src/domain/eway.ts` — `EWayBillDraft` and local dry-run payload boundary.
- `src/app/scenario.ts` — feature-facing global scenario contract.
- `src/app/navigation.ts` — public screen IDs.

## Shared hotspots to avoid

Avoid routine edits to `src/app/App.tsx`, `src/app/routes.tsx`, `src/app/scenario.ts`, `src/domain/fixtures.ts`, `src/domain/types.ts`, and `src/styles.css`. Add a feature-local component or contract first when possible.

## Integration and merge order

1. Land deliberate contract changes first, with updates to their direct tests.
2. Land optimizer/economics changes next when they alter results consumed by screens.
3. Land product UI changes last; these should normally require only feature directories.

Recommended branch prefixes: `opt/`, `impact/`, and `ux/`. Rebase UI branches after any approved contract change; do not copy domain logic into a screen to avoid a merge conflict.

## Current feature map

```text
app/                 shell, navigation, route selection, scenario composition
features/operations/ dispatch, explanations, disruption controls
features/fleet/      return-leg presentation and route map
features/marketplace/ load board and shipper entry point
features/driver/     manifest, telemetry, offline POD UI
features/impact/     economics and counterfactual presentation
features/compliance/ e-way draft preview
shared/              display-only components and formatting
domain/              authoritative business rules and contracts
adapters/            external/runtime boundaries
```
