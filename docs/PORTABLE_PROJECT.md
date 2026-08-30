# LastMileSaathi — Portable Project & Vendored Dependencies

This document describes the self-contained packaging of **LastMileSaathi**. The project is 100% self-contained with respect to Hackathon OS libraries and can be copied or cloned to any machine without needing access to any external or sibling development directories.

---

## 1. Self-Contained Vendoring

All required Hackathon OS packages are vendored directly inside the project under:
```
vendor/hackathon-os/
├── auth-policy/
│   ├── package.json
│   ├── tsconfig.json
│   ├── README.md
│   ├── src/
│   └── test/
├── product-ui/
│   ├── package.json
│   ├── tsconfig.json
│   ├── README.md
│   ├── src/
└── README.md
```

### Included Packages & Purpose

| Package Name | Vendored Path | Role in LastMileSaathi |
| :--- | :--- | :--- |
| `@hackathon-os/auth-policy` | `vendor/hackathon-os/auth-policy` | Evaluates deterministic, deny-by-default role and action authorizations (`PolicyAuthorizer`, `AuthorizationRequest`) in `src/domain/auth.ts`. |
| `@hackathon-os/product-ui` | `vendor/hackathon-os/product-ui` | Provides reusable accessible UI button primitives (`ActionButton`), metric cards (`Metric`), status chips (`Status`), and CSS design tokens (`tokens.css`). |

---

## 2. Dependency Resolution

`package.json` resolves these dependencies strictly from within the project tree using standard npm `file:` specifiers:

```json
{
  "scripts": {
    "postinstall": "npm --prefix vendor/hackathon-os/auth-policy run build && npm --prefix vendor/hackathon-os/product-ui run build"
  },
  "dependencies": {
    "@hackathon-os/auth-policy": "file:vendor/hackathon-os/auth-policy",
    "@hackathon-os/product-ui": "file:vendor/hackathon-os/product-ui"
  }
}
```

- **Zero External Symlinks:** When `npm install` runs, symlinks created in `node_modules/@hackathon-os/` point exclusively to `../../vendor/hackathon-os/*` inside this repository.
- **Zero Sibling Repository Requirements:** No separate Hackathon OS checkout is required for installation, building, testing, or runtime execution.
- **Fresh-install build:** The root `postinstall` builds the vendored packages' ignored `dist/` outputs from their included TypeScript source. A copied checkout therefore does not rely on pre-existing generated vendor files.

---

## 3. Quick Start Guide for New Environments

### Prerequisites
- **Node.js:** v22.x or v24.x (`npm` v10+ / v11+)
- **Python:** 3.12+ (for local CP-SAT optimizer)
- **uv:** (recommended Python package manager) or standard Python `venv` + `pip`

### Step 1: Install Node Dependencies
```bash
npm install
```

### Step 2: Set Up Python Optimizer
```bash
npm run setup:optimizer
```
*Note: This creates a local `.venv` and installs Google OR-Tools and supporting packages.*

### Step 3: Run Tests & Typecheck
```bash
npm run typecheck
npm test
npm run lint
npm run optimizer:test
npm run build
```

### Step 4: Start Application
```bash
npm run dev
```
*Starts the Vite development server (port 5173) and local Python CP-SAT solver (port 8787).*

The bundled browser OCR assets add roughly 3 MB compressed to the production build. PDF text extraction uses `pdfjs-dist`; PNG/JPG OCR uses the npm-distributed Tesseract worker, core, and English model. No OCR worker, core, or English language model is loaded from a CDN at runtime.

Leaflet JavaScript, CSS, and marker rendering come from normal npm dependencies. OpenStreetMap tiles are intentionally external network resources; when they fail, the app switches to its project-owned local corridor projection fallback.

## 4. Firebase and intentionally local files

The project includes the public Firebase Web configuration for the shared `lastmilesaathi-d2ed6` demo project in `src/config/firebasePublicConfig.ts`. A fresh clone therefore opens real Firebase login/signup without `.env.local`. These browser-visible identifiers are not Firebase Admin credentials; authentication and Firestore Security Rules remain the security boundary.

To use another Firebase project, create `.env.local` from `.env.example` and supply a complete `VITE_FIREBASE_*` configuration. The environment configuration overrides the bundled shared-demo values. `.env.local`, the demo-account credential file, `node_modules`, `.venv`, browser recordings, and generated `dist/` outputs are intentionally excluded from Git.

## 5. Verification

Run the complete project checks after installation:

```bash
npm run typecheck
npm test
npm run lint
npm run optimizer:test
npm run build
npm run benchmark:appointments
npm run benchmark:compliance
```

---

## 6. Verification of True Portability

The release process uses a real copy outside the development directory, excludes `.git`, `node_modules`, `.venv`, generated build output, and ignored local credentials, then runs fresh installation, optimizer setup, quality checks, and the normal development startup command from the copied tree.

The final 2026-08-22 portability gate used `/tmp/last-mile-saathi-portability-final`. That physical copy passed fresh `npm install` (including the vendored-package `postinstall` build), typecheck, 130 passing frontend tests with 3 skipped, lint, fresh optimizer setup, 4 optimizer tests, and production build. Its Vite and Python optimizer processes both ran from the copied tree; the frontend and `/selection` endpoint responded successfully. The copied build included PDF/OCR worker, WASM, and English-model assets; its deterministic document-extraction fixture passed. Leaflet CSS/module assets resolved locally, while the existing local corridor fallback remains the behavior for unavailable external OSM tiles.
