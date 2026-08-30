/* eslint-disable react-refresh/only-export-components */
import { lazy, Suspense } from "react";
import { RefreshCw } from "lucide-react";
import { useAuth } from "../adapters/firebase/AuthProvider";
import { profileRoleToDemoRole } from "../domain/identity";
import { AuthScreen } from "../features/auth/AuthScreen";
import { AppLogo } from "../shared/components/AppLogo";
const AuthenticatedApp = lazy(async () => ({ default: (await import("./App")).App }));

export const demoRoleSwitchingEnabled = (env: Record<string, unknown> = import.meta.env) => env.VITE_DEMO_ROLE_SWITCHING === "true";
export type AuthGateView = "app" | "auth" | "configuration" | "profile-setup" | "profile-error" | "loading";
export const authGateView = (status: ReturnType<typeof useAuth>["status"]): AuthGateView => status === "authenticated" ? "app" : status === "unauthenticated" ? "auth" : status === "unconfigured" ? "configuration" : status === "profile-setup" ? "profile-setup" : status === "profile-error" ? "profile-error" : "loading";

const splash = (title: string, detail: string) => <main className="auth-shell simple"><section className="auth-panel"><div className="auth-brand"><AppLogo /></div><RefreshCw className="auth-spinner" size={26}/><h1>{title}</h1><p>{detail}</p></section></main>;

export function AuthGate() {
  const auth = useAuth();
  const view = authGateView(auth.status);
  if (view === "loading") return splash("Restoring your session", "Loading your authenticated profile before the workspace opens.");
  if (view === "configuration") return <main className="auth-shell simple"><section className="auth-panel"><div className="auth-brand"><AppLogo /></div><h1>Firebase setup required</h1><p>{auth.configurationMessage}</p><p className="inline-note">See <code>docs/FIREBASE_AUTH_SETUP.md</code> for the safe, step-by-step setup.</p></section></main>;
  if (view === "profile-setup") return <AuthScreen googleProfileSetup />;
  if (view === "profile-error") return <main className="auth-shell simple"><section className="auth-panel"><div className="auth-brand"><AppLogo /></div><h1>Unable to load account profile</h1><p>{auth.profileError ?? "Retry loading your profile."}</p><button className="primary-action" onClick={() => void auth.retryProfileProvisioning()}>Retry profile</button><button className="text-button" onClick={() => void auth.signOut()}>Log out</button></section></main>;
  if (view === "auth") return <AuthScreen />;
  return <Suspense fallback={splash("Opening your workspace", "Loading live operations from the local PostgreSQL backend.")}><AuthenticatedApp authenticatedRole={profileRoleToDemoRole(auth.profile!.role)} demoRoleSwitching={demoRoleSwitchingEnabled()} /></Suspense>;
}
