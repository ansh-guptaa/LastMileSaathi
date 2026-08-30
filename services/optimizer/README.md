# Optimizer adapter

`selection_solver.py` is a bounded project-owned OR-Tools CP-SAT adapter. It
selects from route-feasible candidate bundles under the documented balanced
recovery policy and prevents a shipment from appearing in more than one bundle.

The PWA implements deterministic client-side feasibility and sequence simulation
for a reliable offline judging demo. A server implementation must send candidate
bundles through this adapter, preserve the result/evidence fingerprint, and
require an explicit carrier acceptance before changing any trip state.
