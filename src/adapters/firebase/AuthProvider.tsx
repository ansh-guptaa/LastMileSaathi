/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createUserWithEmailAndPassword, GoogleAuthProvider, onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signOut, updateProfile, type User } from "firebase/auth";
import { Timestamp } from "firebase/firestore";
import { firebaseErrorMessage } from "./auth";
import { firebaseInitialization, type FirebaseInitialization } from "./firebaseApp";
import { createUserProfile, getUserProfile, ProfileMissingError, ProfileUnavailableError, updateProfileDisplayName } from "../local/profiles";
import type { AuthStatus, GoogleProfileInput, SignUpInput, UserProfile } from "./types";
import { isProfileRole } from "../../domain/identity";

interface AuthContextValue {
  readonly status: AuthStatus;
  readonly user: User | null;
  readonly profile: UserProfile | null;
  readonly configurationMessage?: string;
  readonly profileError?: string;
  signUp(input: SignUpInput): Promise<void>;
  signIn(email: string, password: string): Promise<void>;
  signInWithGoogle(): Promise<void>;
  completeGoogleProfile(input: GoogleProfileInput): Promise<void>;
  signOut(): Promise<void>;
  sendPasswordReset(email: string): Promise<void>;
  refreshProfile(): Promise<void>;
  retryProfileProvisioning(): Promise<void>;
  updateDisplayName(displayName: string): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);
const profileTimeoutMs = 12_000;
const cachedProfileKey = (uid: string) => `last-mile-saathi-account-profile-v1:${uid}`;
const cacheProfile = (value: UserProfile) => {
  try { localStorage.setItem(cachedProfileKey(value.uid), JSON.stringify({ ...value, createdAt: value.createdAt.toDate().toISOString(), updatedAt: value.updatedAt.toDate().toISOString() })); }
  catch { /* A full or disabled browser cache must not block authentication. */ }
};
const readCachedProfile = (uid: string): UserProfile | undefined => {
  try {
    const raw = localStorage.getItem(cachedProfileKey(uid)); if (!raw) return undefined;
    const value = JSON.parse(raw) as Record<string, unknown>;
    if (value.uid !== uid || typeof value.email !== "string" || typeof value.displayName !== "string" || !isProfileRole(value.role) || typeof value.createdAt !== "string" || typeof value.updatedAt !== "string") return undefined;
    return { uid, email: value.email, displayName: value.displayName, role: value.role, createdAt: Timestamp.fromDate(new Date(value.createdAt)), updatedAt: Timestamp.fromDate(new Date(value.updatedAt)) };
  } catch { return undefined; }
};
const profileWithTimeout = async (db: Parameters<typeof getUserProfile>[0], uid: string) => Promise.race([
  getUserProfile(db, uid),
  new Promise<never>((_, reject) => setTimeout(() => reject(new ProfileUnavailableError("Unable to load account profile. Retry.")), profileTimeoutMs)),
]);

export function AuthProvider({ children, initialization = firebaseInitialization() }: { readonly children: ReactNode; readonly initialization?: FirebaseInitialization }) {
  const [status, setStatus] = useState<AuthStatus>(initialization.kind === "ready" ? "loading" : "unconfigured");
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileError, setProfileError] = useState<string>();
  const pendingProvision = useRef<(SignUpInput & { uid: string }) | undefined>(undefined);
  const profileLoadSequence = useRef(0);

  const refreshProfile = useCallback(async () => {
    if (initialization.kind !== "ready" || !initialization.services.auth.currentUser) return;
    const current = initialization.services.auth.currentUser;
    const sequence = ++profileLoadSequence.current;
    setStatus("loading"); setProfileError(undefined);
    try {
      const next = await profileWithTimeout(initialization.services.db, current.uid);
      if (sequence !== profileLoadSequence.current) return;
      cacheProfile(next); setUser(current); setProfile(next); setStatus("authenticated");
    }
    catch (error) {
      if (sequence !== profileLoadSequence.current) return;
      const cached = readCachedProfile(current.uid);
      if (!(error instanceof ProfileMissingError) && cached) { setUser(current); setProfile(cached); setProfileError("The operations API is reconnecting; your cached account profile is active."); setStatus("authenticated"); return; }
      setUser(current); setProfile(null);
      if (error instanceof ProfileMissingError) { setProfileError(undefined); setStatus("profile-setup"); return; }
      setProfileError(error instanceof Error ? error.message : "Unable to load account profile. Retry."); setStatus("profile-error");
    }
  }, [initialization]);

  useEffect(() => {
    if (initialization.kind !== "ready") return;
    return onAuthStateChanged(initialization.services.auth, (nextUser) => {
      setUser(nextUser);
      if (!nextUser) { profileLoadSequence.current += 1; setProfile(null); setProfileError(undefined); setStatus("unauthenticated"); return; }
      void refreshProfile();
    });
  }, [initialization, refreshProfile]);
  useEffect(() => {
    if (status !== "profile-error" || !user) return;
    const retry = window.setTimeout(() => void refreshProfile(), 3_000);
    return () => window.clearTimeout(retry);
  }, [refreshProfile, status, user]);

  const signUp = useCallback(async (input: SignUpInput) => {
    if (initialization.kind !== "ready") throw new Error("Firebase is not configured.");
    const credential = await createUserWithEmailAndPassword(initialization.services.auth, input.email.trim(), input.password).catch((error) => { throw new Error(firebaseErrorMessage(error)); });
    await credential.user.getIdToken(true);
    const provision = { ...input, displayName: input.displayName.trim(), email: credential.user.email ?? input.email.trim(), uid: credential.user.uid };
    pendingProvision.current = provision;
    try {
      await updateProfile(credential.user, { displayName: provision.displayName });
      await createUserProfile(initialization.services.db, provision);
      pendingProvision.current = undefined;
      await refreshProfile();
    } catch (error) {
      setUser(credential.user); setProfile(null); setStatus("profile-error"); setProfileError("Your account was created, but its profile could not be provisioned. Retry profile provisioning.");
      throw new Error(error instanceof Error ? error.message : "Profile provisioning failed.", { cause: error });
    }
  }, [initialization, refreshProfile]);

  const retryProfileProvisioning = useCallback(async () => {
    if (initialization.kind !== "ready") return;
    const pending = pendingProvision.current;
    if (!pending) { await refreshProfile(); return; }
    try {
      await getUserProfile(initialization.services.db, pending.uid);
      pendingProvision.current = undefined;
      await refreshProfile();
      return;
    } catch (error) {
      if (!(error instanceof ProfileMissingError)) { setStatus("profile-error"); setProfileError(error instanceof Error ? error.message : "Account profile is unavailable."); return; }
    }
    try { await createUserProfile(initialization.services.db, pending); pendingProvision.current = undefined; await refreshProfile(); }
    catch { setStatus("profile-error"); setProfileError("Your account profile is still unavailable. Retry or contact the demo owner."); }
  }, [initialization, refreshProfile]);

  const signIn = useCallback(async (email: string, password: string) => {
    if (initialization.kind !== "ready") throw new Error("Firebase is not configured.");
    await signInWithEmailAndPassword(initialization.services.auth, email.trim(), password).catch((error) => { throw new Error(firebaseErrorMessage(error)); });
  }, [initialization]);
  const signInWithGoogle = useCallback(async () => {
    if (initialization.kind !== "ready") throw new Error("Firebase is not configured.");
    await signInWithPopup(initialization.services.auth, new GoogleAuthProvider()).catch((error) => { throw new Error(firebaseErrorMessage(error)); });
  }, [initialization]);
  const completeGoogleProfile = useCallback(async (input: GoogleProfileInput) => {
    if (initialization.kind !== "ready" || !user) throw new Error("Sign in before setting up this account.");
    const email = user.email?.trim();
    const displayName = input.displayName.trim();
    if (!email) throw new Error("Your sign-in account did not provide an email address.");
    if (!displayName) throw new Error("Enter your full name.");
    try { await user.getIdToken(true); await createUserProfile(initialization.services.db, { uid: user.uid, email, displayName, role: input.role }); await refreshProfile(); }
    catch (error) { throw new Error(error instanceof Error ? error.message : "Unable to create your account profile.", { cause: error }); }
  }, [initialization, refreshProfile, user]);
  const signOutCurrent = useCallback(async () => { if (initialization.kind === "ready") await signOut(initialization.services.auth); }, [initialization]);
  const sendPasswordReset = useCallback(async (email: string) => {
    if (initialization.kind !== "ready") throw new Error("Firebase is not configured.");
    await sendPasswordResetEmail(initialization.services.auth, email.trim()).catch((error) => { if (String((error as { code?: string }).code) === "auth/user-not-found") return; throw new Error(firebaseErrorMessage(error)); });
  }, [initialization]);
  const updateDisplayName = useCallback(async (displayName: string) => {
    if (initialization.kind !== "ready" || !user) return;
    try { await updateProfileDisplayName(initialization.services.db, user.uid, displayName); await updateProfile(user, { displayName: displayName.trim() }); await refreshProfile(); }
    catch (error) { throw new Error(error instanceof Error ? error.message : "Unable to update display name.", { cause: error }); }
  }, [initialization, refreshProfile, user]);

  const value = useMemo<AuthContextValue>(() => ({ status, user, profile, profileError, configurationMessage: initialization.kind === "missing" ? initialization.message : undefined, signUp, signIn, signInWithGoogle, completeGoogleProfile, signOut: signOutCurrent, sendPasswordReset, refreshProfile, retryProfileProvisioning, updateDisplayName }), [completeGoogleProfile, initialization, profile, profileError, refreshProfile, retryProfileProvisioning, sendPasswordReset, signIn, signInWithGoogle, signOutCurrent, signUp, status, updateDisplayName, user]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider.");
  return value;
}
