import type {
  RelationshipApiErrorCode,
} from "@/types/relationship/api";

export type RelationshipClientErrorCode =
  | RelationshipApiErrorCode
  | "REQUEST_ABORTED"
  | "NETWORK_ERROR"
  | "INVALID_RESPONSE";

const messages = {
  UNAUTHENTICATED:
    "Please sign in to continue.",

  ACCOUNT_UNAVAILABLE:
    "The account is unavailable.",

  EMAIL_VERIFICATION_REQUIRED:
    "Please verify your email address.",

  VALIDATION_FAILED:
    "The Relationship request is invalid.",

  PERMISSION_DENIED:
    "You do not have permission to perform this action.",

  NOT_FOUND:
    "The requested item is unavailable.",

  CONFLICT:
    "This action is no longer available. Refresh and try again.",

  SELF_CONNECTION:
    "You cannot connect to your own account.",

  REQUEST_TOO_LARGE:
    "The request is too large.",

  RATE_LIMITED:
    "Please wait before trying again.",

  TEMPORARILY_UNAVAILABLE:
    "The Relationship service is temporarily unavailable.",

  INTERNAL_ERROR:
    "Something went wrong. Please try again.",

  REQUEST_ABORTED:
    "The Relationship request was cancelled.",

  NETWORK_ERROR:
    "Unable to confirm the Relationship request. Refresh before retrying.",

  INVALID_RESPONSE:
    "The Relationship service returned an invalid response.",
} satisfies Record<RelationshipClientErrorCode, string>;

export class RelationshipClientError extends Error {
  constructor(
    public readonly code: RelationshipClientErrorCode,
    public readonly status?: number,
  ) {
    super(messages[code]);

    this.name = "RelationshipClientError";
  }
}

export function isRelationshipClientError(
  error: unknown,
): error is RelationshipClientError {
  return error instanceof RelationshipClientError;
}

export function isRelationshipRequestAborted(
  error: unknown,
): boolean {
  return (
    isRelationshipClientError(error) &&
    error.code === "REQUEST_ABORTED"
  );
}

export function isRelationshipAccessError(
  error: unknown,
): boolean {
  if (!isRelationshipClientError(error)) {
    return false;
  }

  switch (error.code) {
    case "UNAUTHENTICATED":
    case "ACCOUNT_UNAVAILABLE":
    case "EMAIL_VERIFICATION_REQUIRED":
    case "PERMISSION_DENIED":
    case "NOT_FOUND":
      return true;

    default:
      return false;
  }
}
