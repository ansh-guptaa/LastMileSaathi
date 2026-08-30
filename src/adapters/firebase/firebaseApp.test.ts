import { describe, expect, it } from "vitest";
import { bundledFirebaseConfig } from "../../config/firebasePublicConfig";
import { firebaseConfigurationMessage, firebaseInitializationFrom, resolveFirebaseConfig } from "./firebaseApp";

describe("Firebase initialization", () => {
  it("uses the bundled public configuration when no complete environment override exists", () => {
    expect(resolveFirebaseConfig({})).toMatchObject({
      VITE_FIREBASE_PROJECT_ID: "lastmilesaathi-d2ed6",
      VITE_FIREBASE_APP_ID: bundledFirebaseConfig.appId,
    });
    expect(resolveFirebaseConfig({ VITE_FIREBASE_API_KEY: "only-one-value" })).toMatchObject({
      VITE_FIREBASE_PROJECT_ID: "lastmilesaathi-d2ed6",
    });
  });

  it("uses a complete environment override", () => {
    expect(resolveFirebaseConfig({
      VITE_FIREBASE_API_KEY: "override-key", VITE_FIREBASE_AUTH_DOMAIN: "override.example.com", VITE_FIREBASE_PROJECT_ID: "override-project",
      VITE_FIREBASE_MESSAGING_SENDER_ID: "123", VITE_FIREBASE_APP_ID: "override-app",
    })).toMatchObject({ VITE_FIREBASE_PROJECT_ID: "override-project", VITE_FIREBASE_API_KEY: "override-key" });
  });

  it("returns a readable missing-configuration state only when no valid fallback exists", () => {
    const result = firebaseInitializationFrom({ VITE_FIREBASE_API_KEY: "only-one-value" }, {} as typeof bundledFirebaseConfig);
    expect(result).toEqual({ kind: "missing", message: firebaseConfigurationMessage });
  });
});
