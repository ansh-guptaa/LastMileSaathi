# Security and privacy audit

| Finding | Severity | Evidence | Disposition |
|---|---|---|---|
| Local client-side authorization is not an authoritative security boundary | P2 | policy/callback checks run in React scenario state; no server | document as demo limitation; server enforcement later |
| Cross-shipper compliance projection is constrained | verified | `complianceProjection` tests and browser role surfaces | retain regression coverage |
| Driver hides tax/raw compliance information | verified | driver projection and browser navigation | retain regression coverage |
| Import validation is shallow and fails current own version | P0 | AUD-001 | fix schema validation before accepting arbitrary files |
| POD photo accepts browser image data without size/type enforcement beyond `image/*` | P2 | Driver input / persisted data URL path | validate/limit on future backend boundary |
| No credentials or government endpoint | verified | only local loopback optimizer; EWB gateway throws unavailable | retain explicit labels |

No dangerous raw HTML API was found in the React source. This audit does not claim penetration testing or production data security certification.
