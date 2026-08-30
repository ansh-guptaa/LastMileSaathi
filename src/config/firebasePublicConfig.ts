/**
 * Firebase Web configuration contains public project/app identifiers.
 * Firebase is used only for authentication. Operational authorization and data
 * persistence are enforced by the local PostgreSQL API. Never place Firebase
 * Admin credentials here.
 */
export const bundledFirebaseConfig = {
  apiKey: "AIzaSyAeAxpHrA6UcDqBQEEMI8SntJ8Wh6fQ5SU",
  authDomain: "lastmilesaathi-d2ed6.firebaseapp.com",
  projectId: "lastmilesaathi-d2ed6",
  messagingSenderId: "737013942983",
  appId: "1:737013942983:web:2ddbd20dc0e168b330ce2",
} as const;

export type FirebaseWebConfig = typeof bundledFirebaseConfig;
