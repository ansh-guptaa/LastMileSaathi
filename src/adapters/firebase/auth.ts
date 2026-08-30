export const firebaseErrorMessage = (error: unknown): string => {
  const code = typeof error === "object" && error && "code" in error ? String((error as { code: unknown }).code) : "";
  const messages: Readonly<Record<string, string>> = {
    "auth/email-already-in-use": "An account already uses this email address.",
    "auth/invalid-email": "Enter a valid email address.",
    "auth/weak-password": "Use a stronger password with at least 6 characters.",
    "auth/invalid-credential": "Email or password is incorrect.",
    "auth/user-not-found": "Email or password is incorrect.",
    "auth/wrong-password": "Email or password is incorrect.",
    "auth/too-many-requests": "Too many attempts. Please wait and try again.",
    "auth/network-request-failed": "Network unavailable. Check your connection and retry.",
    "auth/operation-not-allowed": "This sign-in provider is not enabled for this Firebase project.",
    "auth/popup-blocked": "Allow the Google sign-in popup, then try again.",
    "auth/popup-closed-by-user": "Google sign-in was cancelled.",
    "auth/unauthorized-domain": "This web address is not authorized for Google sign-in. Use an approved domain such as localhost during development.",
  };
  return messages[code] ?? "We could not complete that request. Please retry.";
};
