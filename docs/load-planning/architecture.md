# Loadability architecture

Cargo units are optional cuboids. Legacy loads remain **aggregate capacity only**. For dimensioned loads, the engine expands bounded quantities, generates allowed orientations, applies cheap bay checks, then deterministically shelves largest/deepest (later-delivery) units first. It checks bay bounds, conservative non-stackability, front/rear load zones, and rear-door unload ordering. Results are cached by cargo-bay/cargo fingerprint.

The balance result is a **load-balance check**, not legal axle compliance. The model does not certify axle law, suspension dynamics, tie-downs, cargo deformation, dangerous-goods rules, or warehouse handling safety. No-rehandling is the default; the current engine reports zero rehandling rather than inventing handling moves.
