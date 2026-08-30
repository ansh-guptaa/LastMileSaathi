# Vendored Hackathon OS Packages

This directory contains self-contained vendored packages copied from the Hackathon OS repository to ensure that **LastMileSaathi** is 100% portable and has zero external file system dependencies.

## Vendored Packages Summary

| Package Name | Original Source Path | Vendored Location | Purpose in LastMileSaathi | Modifications |
| :--- | :--- | :--- | :--- | :--- |
| `@hackathon-os/auth-policy` | `/Users/anshalankarpatil/Documents/hack-os/packages/auth-policy` | `vendor/hackathon-os/auth-policy` | Deterministic, deny-by-default role and permission authorization evaluations (`PolicyAuthorizer`, `AuthorizationRequest`) in `src/domain/auth.ts`. | Direct dependency. Its copied `tsconfig.json` is made self-contained so it does not extend the source repository root config. Built from `src/` by the root `postinstall`. |
| `@hackathon-os/product-ui` | `/Users/anshalankarpatil/Documents/hack-os/packages/product-ui` | `vendor/hackathon-os/product-ui` | Product UI components (`ActionButton`, `Metric`, `Status`) and design system CSS design tokens (`tokens.css`). | Direct dependency. Its copied `tsconfig.json` is made self-contained so it does not extend the source repository root config. Built from `src/` by the root `postinstall`. |

## Attribution & Licensing

- **Original Author/Repository:** Hackathon OS (`hack-os`)
- **License/Notice:** No `LICENSE` or `NOTICE` file was present in either source package or the inspected Hackathon OS root at the time of vendoring, so no such file could be copied. Package README files, copyright headers, source files, and package metadata are retained.
- **Independence:** These packages contain their complete TypeScript source and package build configuration. Their ignored `dist/` output is generated project-locally by the root `postinstall`, enabling clean builds and test runs without the original `hack-os` repository.
