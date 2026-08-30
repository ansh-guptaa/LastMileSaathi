# Logistics product research

Researched August 2026 from public product and support pages:

- [Uber Freight TMS](https://www.uberfreight.com/en-US/technologie/tms): lane, carrier, and assignment status are presented as operating data; pooling is described as part of planning rather than as an AI spectacle.
- [project44 Visibility](https://www.project44.com/platform/visibility/): shipment and order context, ETA, and exception visibility are the primary hierarchy.
- [FourKites Control Tower](https://www.fourkites.com/platform/): control-tower workflows focus on a current operational view and intervention.
- [Freight Tiger](https://www.freighttiger.com/): a connected lifecycle from planning through tracking, POD, and billing is useful context for an Indian freight workflow.
- [BlackBuck](https://www.blackbuck.com/company-products.html): marketplace, telematics, and day-to-day truck-operator tasks belong in a compact work surface.
- [Onfleet](https://onfleet.com/?section=home) and its [route-optimization guidance](https://support.onfleet.com/hc/en-us/articles/360023910371-Route-Optimization-Setup): driver capacity, time windows, schedules, proof of delivery, and route execution are first-class operational controls.
- [Locus route management](https://locus.sh/route-management-software/): dispatch and live route status are organized around acting on exceptions.
- [Shipsy](https://www.shipsy.ai/): planning, carrier management, execution, and compliance are separate operational areas, not one generic dashboard.

## Patterns adopted

- Compact application chrome with grouped navigation and a single route context.
- Data-first section titles, restrained status color, aligned numbers, and clear primary actions.
- Route timeline rather than a decorative route illustration; it remains deterministic and network-free.
- Table-like shipment marketplace with search and working status/cargo filters.
- Mobile-priority driver action surface with a clear next action and sync state.
- Baseline-versus-consolidated impact view with methodology hidden behind disclosure.
- Compliance status and a collapsed API preview rather than a debugging-screen presentation.

## Patterns rejected

- Live third-party maps: unsuitable for an offline, deterministic demo.
- Animated/glowing control-tower visuals: attractive in a marketing context but noisy for repeated daily use.
- Dense enterprise configuration trees, notification centers, and role switching: these do not exist in this demo and would create fake controls.

## Why the prior UI felt generated

It overused large slogan headings, uppercase micro-labels, similarly weighted dark cards, cyan accents, outline treatments, and illustrative map curves. It made internal implementation language visible and treated every section as a presentation panel rather than a working surface.

## Design principles

1. Put the current trip, shipment, or exception ahead of the pitch.
2. Use color to communicate state, not decorate every action.
3. Keep important caveats (synthetic, estimated, dry run) visible but quiet.
4. Give dense operational data predictable alignment and spacing.
5. Make every visible affordance either useful or non-interactive.
