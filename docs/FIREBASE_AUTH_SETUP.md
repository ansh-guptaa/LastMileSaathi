# Firebase authentication setup

LastMileSaathi uses **Firebase Authentication** for real email/password identity and **Cloud Firestore** for protected operational records. It does not use Supabase or Firebase Storage.

## What Firebase does

- Sign up, login, logout, password-reset emails, and browser-session restoration.
- Stores protected profiles, shipments, negotiations, fleet vehicles, tracking events, and warehouse appointments in Firestore.
- Applies repository-owned Firestore rules so a normal user can read their own profile and change only their display name.

## What Firebase does not do

Firebase does **not** run the optimizer, upload POD images, issue E-Way Bills, replace the local Python service, or make all browser-local demo workflows multi-tenant. POD details remain local; an image preview is retained only in the active browser session to avoid Firebase Storage and billing. Logging out does not erase the browser-local demo state.

## Shared demo project — default

The repository includes the public Firebase Web configuration for the shared `lastmilesaathi-d2ed6` demo project. A normal clone needs no Firebase configuration file:

```bash
npm install
npm run setup:optimizer
npm run dev
```

The app opens its real Firebase login/signup screen. The committed browser configuration contains only public application identifiers; Firebase Authentication and the deployed Firestore rules enforce access. It contains no Firebase Admin credential, OAuth secret, token, or service-account data.

## Own Firebase project — optional override

To connect a separate Firebase project, create `.env.local` from `.env.example` and provide a **complete** set of `VITE_FIREBASE_*` values. A complete environment configuration overrides the bundled shared-demo configuration; a missing or partial override safely continues to use the shared demo configuration. Never add a private key, `client_email`, service account JSON, or an admin secret.

## One-time Firebase Console setup for your own project

This needs the project owner’s Google account. Do not create or share service-account keys.

1. Open [Firebase Console](https://console.firebase.google.com/) and select the existing **LastMileSaathi** project. Only create a project if one does not already exist.
2. When the project opens, click the web icon (`</>`) to add an app if it does not already have one.
4. Name it **LastMileSaathi Web** and register it. Copy the displayed **Firebase configuration** values.
5. In the left menu, open **Authentication** → **Sign-in method**. Enable **Email/Password** and **Google**.
6. Open **Firestore Database** → **Create database** → choose the default database. Select an India-near location if Firebase offers one and no existing database location has been chosen. Do **not** choose permanent test mode.
7. In this project, copy `.env.example` to `.env.local`. Paste the web configuration values into the matching `VITE_FIREBASE_*` fields. This no-billing build does not require a Storage bucket. These web identifiers are not admin credentials; never add a private key, `client_email`, service account JSON, or `VITE_FIREBASE_ADMIN_SECRET`.
8. Run `npm install`.
9. Authenticate the Firebase CLI with `npx firebase login`, then deploy only the supplied rules with `npx firebase deploy --only firestore:rules,firestore:indexes --project YOUR_PROJECT_ID`. Do not add `storage` to this command.
10. Start the app with `npm run dev`, create a normal user, and verify that its profile appears at `users/{uid}` in Firestore. First-time Google users authenticate first, then explicitly choose Shipper, Fleet Operator, or Driver before their profile is created; Google login never grants a default role.

## Operations Admin demo account

Signup deliberately offers only Shipper, Fleet Operator, and Driver. To provision one demo Operations Admin safely:

1. Sign up a normal account and find its UID in **Authentication** → **Users**.
2. In **Firestore Database**, open `users` and then that UID document.
3. Change only the `role` field to `OPERATIONS_ADMIN` using the Firebase Console’s trusted project-owner access.
4. Reload or sign in again. The account receives the existing Operations navigation projection.

Normal web clients cannot create or edit `OPERATIONS_ADMIN` profiles under `firestore.rules`.

## Local rules test

Run `npm run test:firestore-rules`. This starts the Firestore emulator and checks unauthenticated denial, user isolation, name-only updates, immutable UID/email/role, Operations Admin rejection, and unknown-collection denial. The first run may download the emulator binary. Current Firebase CLI emulator releases require JDK 21 or newer; this is only needed for the optional local rules test, not for the Vite app.

## Troubleshooting

- **“Firebase setup required”**: this appears only if neither a valid bundled configuration nor a complete environment override is available. In the shared demo clone, this indicates a damaged build rather than a missing `.env.local` file.
- **“Unable to load account profile” after signup**: use **Retry profile**. If it persists, ensure Firestore exists and the supplied rules are deployed; the account has been created but the app refuses to guess a role.
- **Password reset does not arrive**: check spam and Firebase Authentication’s email-template/send settings. The UI intentionally uses a neutral confirmation.
- **Permission denied**: do not loosen rules. Confirm the `users/{uid}` document UID/email matches the signed-in Firebase user and deploy the repository rules again.
- **Scenario data visible after logout**: expected prototype boundary. It is local demo workspace data, not a secure cloud tenant dataset. Do not use it for real customer data.
