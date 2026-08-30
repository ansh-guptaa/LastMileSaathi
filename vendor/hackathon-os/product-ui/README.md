# Product UI

`@hackathon-os/product-ui` is the browser product-foundation package for Wave 13.
It owns semantic themes, CSS-token serialization, focused accessible action
controls, and neutral display primitives. It intentionally does not know about
incidents, permits, retrieval, persistence, or any blueprint domain.

Use `themes` and `applyTheme` at an application boundary. Components consume
semantic CSS variables only; raw palette values belong exclusively in the
closed theme registry.
