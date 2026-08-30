# Firebase authentication wave — live verification status

Updated 2026-08-21. Firebase is the sole cloud identity/profile integration; Supabase is not used. This wave is complete: the real project has a Google-created profile promoted through trusted Firebase Console access to `OPERATIONS_ADMIN`, and a distinct returning Google sign-in is confirmed.

## Real project and deployment

- Project association: **LastMileSaathi** / `lastmilesaathi-d2ed6` (the existing project; no duplicate project was created).
- The repository `.firebaserc` selects that project. `.env.local` contains the supplied public web configuration and was verified as ignored by `.gitignore`'s `.env.*` rule; it is not committed.
- `npx firebase deploy --only firestore:rules --project lastmilesaathi-d2ed6` compiled and released the checked-in deny-by-default `firestore.rules`.
- Auth configuration was inspected using the already-authorized Firebase CLI session without outputting credentials: Email/Password is enabled with passwords required, and `google.com` is enabled with a client configuration.

## Architecture and security boundaries

- Firebase Authentication owns Email/Password, Google popup login, logout, password reset, and browser-session restoration. Cloud Firestore owns only the small `users/{uid}` profile.
- `AuthGate` does not mount the operational workspace until a valid profile has loaded. It has an explicit Google-profile-setup state for a Google-authenticated user with no profile.
- A first Google login uses `GoogleAuthProvider` and `signInWithPopup`. It never receives a role automatically. The setup screen uses available Google email/display name and requires the user to choose only Shipper, Fleet Operator, or Driver before profile creation.
- Existing Google profiles load normally. Repeated Google login does not write another profile; role changes are neither offered nor permitted.
- `OPERATIONS_ADMIN` is not a signup/setup option. The deployed rules allow a client to create only Shipper/Fleet Operator/Driver, permit only name/timestamp updates, and deny role, UID, email, delete, cross-user, unauthenticated, and unknown-collection access.
- Browser-local scenario/OCR/map/optimizer/compliance demonstration state remains local. No Firebase Admin SDK, service account, private key, or operational-data persistence was added.

## Live evidence completed

- Fresh Email/Password Shipper signup created an Auth account and loaded its Firestore profile in the app. A first newly-issued-token/profile-read race was found and fixed by refreshing the user token before provisioning and ignoring stale profile-read results; a second fresh browser signup then completed successfully.
- The Shipper profile remained signed in across browser reload, loaded Shipper-only navigation (Dashboard, Marketplace, Commercial, Facilities), logged out, and logged in again with Email/Password.
- A password-reset request completed with the intentionally neutral Firebase response. Delivery cannot be asserted for disposable test mailboxes.
- Fresh Fleet Operator and Driver signups completed in the real project and each loaded only its expected navigation. Fleet loaded the route/capacity surface; Driver loaded the trip-manifest/POD surface.
- A first-time Google account completed the explicit account-type setup screen and created its `users/{uid}` profile. The profile exists in the real project and was then changed to `OPERATIONS_ADMIN` only through trusted Firebase Console access, never through the application.
- The Firebase Auth record confirms that profile uses the `google.com` provider and that its sign-in timestamp reflects a distinct returning login after first-time setup.
- A live authenticated Firestore profile create using the same browser-client payload was accepted by the deployed project rules.
- A live normal-user attempt to patch `role` to `OPERATIONS_ADMIN` was denied by the deployed project with `403 PERMISSION_DENIED`; no profile was elevated.
- The exact checked-in emulator rules suite passed 3/3 under `firebase-tools@14.27.0`: unauthenticated denial, self-only/name-only access, and rejection of identity/role/admin/unknown-collection writes. The repository's Firebase CLI 15 runner remains blocked only because this machine has JDK 17 and that runner requires JDK 21.

## Google and final flagship status

The app's Google button and popup flow are implemented, provider configuration is confirmed enabled, and first-time Google setup/profile creation is confirmed in the real project. The implementation loads an existing profile normally through the shared `onAuthStateChanged`/`getUserProfile` path. A separate sign-out/sign-in with Google is confirmed from the Firebase Auth record.

The authenticated browser checks covered Shipper Dashboard and local OCR/upload UI; Operations Dispatch optimization and Leaflet map; FleetPlan generation; Driver manifest/POD capture UI; compliance dry run; and Impact. A trusted temporary Operations test account was used solely for that sweep. A normal client cannot safely create or elevate an administrator, as verified above.

## Regression evidence

- `npm run typecheck` — passed.
- `npm test` — 125 passed, 3 emulator-only cases skipped in the normal run.
- `npm run lint` — passed with zero warnings.
- `npm run optimizer:test` — 4/4 passed.
- `npm run build` — passed. Main entry: 753.95 kB / 226.44 kB gzip; protected app remains lazy-loaded (491.98 kB / 140.06 kB gzip).
- `npm run benchmark:appointments` — passed in 388 ms.
- `npm run benchmark:compliance` twice — 43/43 matched outcomes, 18/18 rules, 6/6 operations on both runs.
