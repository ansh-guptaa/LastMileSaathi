import type { Timestamp } from "firebase/firestore";
import type { ProfileRole, SignupRole } from "../../domain/identity";

export interface UserProfile {
  readonly uid: string;
  readonly email: string;
  readonly displayName: string;
  readonly role: ProfileRole;
  readonly createdAt: Timestamp;
  readonly updatedAt: Timestamp;
}

export interface SignUpInput {
  readonly displayName: string;
  readonly email: string;
  readonly password: string;
  readonly role: SignupRole;
}

export interface GoogleProfileInput {
  readonly displayName: string;
  readonly role: SignupRole;
}

export type AuthStatus = "loading" | "authenticated" | "unauthenticated" | "profile-setup" | "profile-error" | "unconfigured";
