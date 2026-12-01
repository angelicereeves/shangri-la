import { FirebaseError } from "firebase/app";
import { ZodError } from "zod";

const authErrorMessages: Record<string, string> = {
  "auth/email-already-in-use":
    "Unable to create an account with this email. Try signing in or resetting your password.",

  "auth/invalid-email":
    "Please enter a valid email address.",

  "auth/weak-password":
    "Please choose a stronger password.",

  "auth/password-does-not-meet-requirements":
    "Your password does not meet the security requirements.",

  "auth/user-not-found":
    "The email or password you entered is incorrect.",

  "auth/wrong-password":
    "The email or password you entered is incorrect.",

  "auth/invalid-credential":
    "The email or password you entered is incorrect.",

  "auth/invalid-login-credentials":
    "The email or password you entered is incorrect.",

  "auth/user-disabled":
    "This account is currently unavailable.",

  "auth/too-many-requests":
    "Too many attempts. Please wait a moment before trying again.",

  "auth/network-request-failed":
    "Unable to connect. Please check your internet connection.",

  "auth/operation-not-allowed":
    "This authentication method is currently unavailable.",

  "auth/requires-recent-login":
    "Please sign in again before completing this action.",

  "auth/invalid-api-key":
    "The application authentication configuration is invalid.",

  "auth/unauthorized-domain":
    "Authentication is not configured for this domain.",

  "auth/internal-error":
    "Something went wrong. Please try again.",

  "permission-denied":
    "You do not have permission to access this information.",

  "unavailable":
    "The service is temporarily unavailable. Please try again.",

  "deadline-exceeded":
    "The request took too long. Please try again.",
};

export function getAuthErrorMessage(
  error: unknown
): string {
  if (error instanceof FirebaseError) {
    return (
      authErrorMessages[error.code] ??
      "Something went wrong. Please try again."
    );
  }

  if (error instanceof ZodError) {
    return (
      error.issues[0]?.message ??
      "Please check the information you entered."
    );
  }

  return "An unexpected error occurred. Please try again.";
}