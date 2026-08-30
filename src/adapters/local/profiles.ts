import { Timestamp } from "firebase/firestore";
import { isProfileRole, isPermittedProfilePatch, type SignupRole } from "../../domain/identity";
import { LocalApiError, localApi } from "./api";
import type { UserProfile } from "../firebase/types";

export class ProfileUnavailableError extends Error {
  constructor(message = "Unable to load account profile. Retry.") { super(message); this.name = "ProfileUnavailableError"; }
}
export class ProfileMissingError extends ProfileUnavailableError {
  constructor() { super("Account profile is not available yet."); this.name = "ProfileMissingError"; }
}
type ApiProfile = Omit<UserProfile, "createdAt" | "updatedAt"> & { readonly createdAt: string; readonly updatedAt: string };
const timestamp = (value: string) => Timestamp.fromDate(new Date(value));
const mapProfile = (value: ApiProfile): UserProfile => ({ ...value, createdAt: timestamp(value.createdAt), updatedAt: timestamp(value.updatedAt) });

export const isUserProfile = (value: unknown): value is UserProfile => {
  if (!value || typeof value !== "object") return false;
  const profile = value as Record<string, unknown>;
  return typeof profile.uid === "string" && typeof profile.email === "string" && typeof profile.displayName === "string" && isProfileRole(profile.role) && "createdAt" in profile && "updatedAt" in profile;
};
export async function getUserProfile(db: unknown, uid: string): Promise<UserProfile> {
  void db; void uid;
  try { return mapProfile(await localApi<ApiProfile>("/me")); }
  catch (error) { if (error instanceof LocalApiError && error.status === 404) throw new ProfileMissingError(); throw new ProfileUnavailableError(error instanceof Error ? error.message : undefined); }
}
export async function createUserProfile(_db: unknown, input: { readonly uid: string; readonly email: string; readonly displayName: string; readonly role: SignupRole }): Promise<void> {
  void input.uid; void input.email;
  await localApi<ApiProfile>("/me/bootstrap", { method: "POST", body: JSON.stringify({ displayName: input.displayName, role: input.role }) });
}
export async function updateProfileDisplayName(_db: unknown, _uid: string, displayName: string): Promise<void> {
  if (!isPermittedProfilePatch({ displayName: displayName.trim(), updatedAt: true })) throw new ProfileUnavailableError("Display name must contain 1 to 120 characters.");
  await localApi<ApiProfile>("/me", { method: "PATCH", body: JSON.stringify({ displayName }) });
}
