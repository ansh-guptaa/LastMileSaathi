# Specialized Product Factory surfaces

This project intentionally keeps the copied-template boundary at the product
surface rather than importing the Product Factory application. The reusable
`@hackathon-os/product-ui` public package is consumed directly; the four
specializations are composed in `src/App.tsx`:

- Logistics / Dispatch Console → planned return route, route map, exceptions.
- Marketplace / Resource Exchange → fragmented PTL load board and offers.
- Field Worker Mobile → manifest, GPS simulation, offline proof queue.
- Analytics / Monitoring → counterfactual impact ledger.

Their terminology, domain view models, scenario data and pricing are owned by
LastMileSaathi. The original Product Factory sources remain untouched.
