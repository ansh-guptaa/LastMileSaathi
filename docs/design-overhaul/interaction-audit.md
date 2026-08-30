# Interaction audit

Browser audit completed against the local Vite app and CP-SAT service. “Fix” records work completed in this overhaul.

| Screen | Control | Expected behavior | Observed behavior | Result | Fix |
| --- | --- | --- | --- | --- | --- |
| Global | Sidebar: Dispatch, Marketplace, Driver, Impact, E-way bill | Switch work area | Each route rendered its feature screen | PASS | Grouped navigation and clear labels |
| Global | Account trigger | Open account and appearance menu | Opens menu with current demo user | PASS | Replaced dead avatar |
| Global | Appearance: Light | Switch immediately and persist | Light token set selected after reload | PASS | Added `useTheme` and local preference |
| Global | Appearance: Dark | Switch immediately | Dark token set selected | PASS | Added dark token set |
| Global | Appearance: System | Follow OS preference | System option selected and resolved theme applied | PASS | Added media-query listener |
| Global | Account outside click / Escape | Close the account menu | Escape closed the menu | PASS | Added outside and Escape handlers |
| Global | Reset demo data | Restore deterministic scenario and optimize | Resets and reruns CP-SAT | PASS | Moved reset into account and sidebar |
| Dispatch | Add demo shipment | Add the supplied live fixture | Shipment appears in marketplace and affects next solve | PASS | Renamed to accurately describe demo behavior |
| Dispatch | Run optimization | Invoke CP-SAT service | Solver result and explanations render | PASS | Existing authoritative path retained |
| Dispatch | Accept bundle | Commit selected bundle | Driver trip becomes assigned | PASS | Existing authorization and workflow retained |
| Dispatch | View trip impact / marketplace link | Navigate to related work area | Correct screen opens | PASS | Updated labels |
| Dispatch | Cancel shipment | Reoptimize affected route | Updated solver result shown | PASS | Existing reoptimization retained |
| Dispatch | Delay pickup | Revalidate and reoptimize | Updated solver result shown | PASS | Existing reoptimization retained |
| Dispatch | Vehicle unavailable | Release route and reoptimize | No-match result shown | PASS | Existing reoptimization retained |
| Marketplace | Search | Filter visible shipment rows | Matching rows update | PASS | Added working search |
| Marketplace | Status filter | Filter Open/Included/Rejected rows | Selection updates visible rows | PASS | Added working filter |
| Marketplace | Cargo filter | Filter by cargo class | Selection updates visible rows | PASS | Added working filter |
| Driver | Advance route | Add deterministic position update | Progress and distance update | PASS | Reframed as route action |
| Driver | Pickup, delivery, POD | Queue field updates | Pending sync count increments | PASS | Existing offline queue retained |
| Driver | Sync now | Replay queued mutations | Pending count clears | PASS | Existing idempotent sync retained |
| Impact | Methodology disclosure | Reveal calculation details | Details expand and collapse | PASS | Moved formulas out of primary view |
| Compliance | API payload preview | Reveal dry-run payload | Details expand and collapse | PASS | Moved technical payload behind disclosure |
| Compliance | Government submission | Stay unavailable | Disabled with clear reason | PASS | Kept intentionally unavailable; not a fake button |

## Visual and responsive review

- Desktop: reviewed dispatch in light and dark mode, including empty and solved states.
- Feature screens: navigated marketplace, driver, impact, and compliance in both theme contexts during the interaction flow.
- Driver screen: CSS switches to a single-column action-first layout at 760px and uses full-width primary route action; desktop tables and analytics collapse at the same breakpoint.

One CSS issue was found during review: the route-caption icon inherited the map SVG dimensions. It was fixed by scoping the map layout selector to the direct timeline SVG.

There are no known visible dead controls.
