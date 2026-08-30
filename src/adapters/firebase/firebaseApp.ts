import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import type { Firestore } from "firebase/firestore";
import { bundledFirebaseConfig, type FirebaseWebConfig } from "../../config/firebasePublicConfig";

const keys = ["VITE_FIREBASE_API_KEY", "VITE_FIREBASE_AUTH_DOMAIN", "VITE_FIREBASE_PROJECT_ID", "VITE_FIREBASE_MESSAGING_SENDER_ID", "VITE_FIREBASE_APP_ID"] as const;
type FirebaseKey = (typeof keys)[number];
type FirebaseEnvironment = Partial<Record<FirebaseKey, string | undefined>>;
type FirebaseConfigSource = Record<FirebaseKey, string | undefined>;

export interface FirebaseServices { readonly app: FirebaseApp; readonly auth: Auth; readonly db: Firestore; }
export type FirebaseInitialization =
  | { readonly kind: "ready"; readonly services: FirebaseServices }
  | { readonly kind: "missing"; readonly message: string };

export const firebaseConfigurationMessage = "Firebase configuration is unavailable. Provide a complete Firebase Web configuration and restart the app.";

const environmentConfig = (env: FirebaseEnvironment): FirebaseConfigSource => ({
  VITE_FIREBASE_API_KEY: env.VITE_FIREBASE_API_KEY,
  VITE_FIREBASE_AUTH_DOMAIN: env.VITE_FIREBASE_AUTH_DOMAIN,
  VITE_FIREBASE_PROJECT_ID: env.VITE_FIREBASE_PROJECT_ID,
  VITE_FIREBASE_MESSAGING_SENDER_ID: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  VITE_FIREBASE_APP_ID: env.VITE_FIREBASE_APP_ID,
});

const isComplete = (config: FirebaseConfigSource) => keys.every((key) => Boolean(config[key]?.trim()));

export function resolveFirebaseConfig(env: FirebaseEnvironment, fallback: FirebaseWebConfig | undefined = bundledFirebaseConfig): FirebaseConfigSource | undefined {
  const override = environmentConfig(env);
  if (isComplete(override)) return override;
  if (!fallback || !isComplete({
    VITE_FIREBASE_API_KEY: fallback.apiKey,
    VITE_FIREBASE_AUTH_DOMAIN: fallback.authDomain,
    VITE_FIREBASE_PROJECT_ID: fallback.projectId,
    VITE_FIREBASE_MESSAGING_SENDER_ID: fallback.messagingSenderId,
    VITE_FIREBASE_APP_ID: fallback.appId,
  })) return undefined;
  return {
    VITE_FIREBASE_API_KEY: fallback.apiKey,
    VITE_FIREBASE_AUTH_DOMAIN: fallback.authDomain,
    VITE_FIREBASE_PROJECT_ID: fallback.projectId,
    VITE_FIREBASE_MESSAGING_SENDER_ID: fallback.messagingSenderId,
    VITE_FIREBASE_APP_ID: fallback.appId,
  };
}

export function firebaseInitializationFrom(env: FirebaseEnvironment, fallback: FirebaseWebConfig | undefined = bundledFirebaseConfig): FirebaseInitialization {
  const config = resolveFirebaseConfig(env, fallback);
  if (!config) return { kind: "missing", message: firebaseConfigurationMessage };
  const app = getApps().length ? getApp() : initializeApp({
    apiKey: config.VITE_FIREBASE_API_KEY!, authDomain: config.VITE_FIREBASE_AUTH_DOMAIN!, projectId: config.VITE_FIREBASE_PROJECT_ID!, messagingSenderId: config.VITE_FIREBASE_MESSAGING_SENDER_ID!, appId: config.VITE_FIREBASE_APP_ID!,
  });
  // Operational data is served by the local PostgreSQL API. The legacy `db`
  // field remains an inert type bridge while callers are migrated; no Firestore
  // client is initialized and no operational data is sent to Firebase.
  const db = {} as Firestore;
  return { kind: "ready", services: { app, auth: getAuth(app), db } };
}

let cached: FirebaseInitialization | undefined;
export function firebaseInitialization(): FirebaseInitialization {
  cached ??= firebaseInitializationFrom(import.meta.env as FirebaseEnvironment);
  return cached;
}
