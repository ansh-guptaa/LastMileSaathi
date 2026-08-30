// Compatibility facade: account profiles are stored in local PostgreSQL.
export {
  ProfileMissingError,
  ProfileUnavailableError,
  createUserProfile,
  getUserProfile,
  updateProfileDisplayName,
} from "../local/profiles";
import { isProfileRole } from "../../domain/identity";
import type { UserProfile } from "./types";

export const isUserProfile = (value: unknown): value is UserProfile => {
  if (!value || typeof value !== "object") return false;
  const profile = value as Record<string, unknown>;
  return typeof profile.uid === "string" && profile.uid.length > 0
    && typeof profile.email === "string" && profile.email.length > 0
    && typeof profile.displayName === "string" && profile.displayName.trim().length > 0
    && isProfileRole(profile.role) && "createdAt" in profile && "updatedAt" in profile;
};
