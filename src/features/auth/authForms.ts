import type { SignupRole } from "../../domain/identity";

export interface SignupFormValues { readonly displayName: string; readonly email: string; readonly password: string; readonly confirmPassword: string; readonly role?: SignupRole; }
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function signupValidation(values: SignupFormValues): string | undefined {
  if (!values.displayName.trim()) return "Enter your full name.";
  if (!emailPattern.test(values.email.trim())) return "Enter a valid email address.";
  if (values.password.length < 6) return "Use a password with at least 6 characters.";
  if (values.password !== values.confirmPassword) return "Passwords do not match.";
  if (!values.role) return "Select an account type.";
  return undefined;
}
export const loginValidation = (email: string, password: string) => !emailPattern.test(email.trim()) ? "Enter a valid email address." : !password ? "Enter your password." : undefined;
