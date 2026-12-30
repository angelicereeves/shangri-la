import "server-only";

import type {
  GrowthErrorCode,
} from "@/types/growth/errors";

import type {
  RelationshipErrorCode,
} from "@/types/relationship/errors";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  RelationshipDomainError,
} from "@/features/relationship/shared/relationshipError";

/* =========================================================
   Exhaustive Growth error classification
========================================================= */

const GROWTH_ERROR_TRANSLATION = Object.freeze({
  UNAUTHENTICATED: "UNAUTHENTICATED",

  FORBIDDEN: "PERMISSION_DENIED",

  NOT_FOUND: "NOT_FOUND",

  VALIDATION_FAILED: "VALIDATION_FAILED",

  VERSION_CONFLICT: "CONFLICT",

  INVALID_TRANSITION: "CONFLICT",

  DUPLICATE_OPERATION: "CONFLICT",

  OPERATION_ID_CONFLICT: "CONFLICT",

  REFERENCE_NOT_FOUND: "CONFLICT",

  REFERENCE_ARCHIVED: "CONFLICT",

  DEPENDENCY_CONFLICT: "CONFLICT",

  DEPENDENCY_CYCLE: "CONFLICT",

  ACTIVE_TIMER_EXISTS: "CONFLICT",

  TIMER_ID_MISMATCH: "CONFLICT",

  LIMIT_EXCEEDED: "CONFLICT",

  REQUEST_TOO_LARGE: "REQUEST_TOO_LARGE",

  INTEGRITY_ERROR: "INTEGRITY_ERROR",

  RATE_LIMITED: "RATE_LIMITED",

  TEMPORARILY_UNAVAILABLE: "TEMPORARILY_UNAVAILABLE",
} as const satisfies Record<
  GrowthErrorCode,
  RelationshipErrorCode
>);

/* =========================================================
   Collaborator-safe domain messages
========================================================= */

const SAFE_ERROR_MESSAGES = Object.freeze({
  UNAUTHENTICATED:
    "Authentication is required.",

  PERMISSION_DENIED:
    "This collaborative Growth operation is not permitted.",

  NOT_FOUND:
    "The requested Growth resource is unavailable.",

  VALIDATION_FAILED:
    "The collaborative Growth request is invalid.",

  CONFLICT:
    "The collaborative Growth operation conflicts with the current resource state.",

  REQUEST_TOO_LARGE:
    "The collaborative Growth request is too large.",

  INTEGRITY_ERROR:
    "Collaborative Growth integrity validation failed.",

  RATE_LIMITED:
    "Please wait before trying again.",

  TEMPORARILY_UNAVAILABLE:
    "The collaborative Growth operation is temporarily unavailable.",
} as const satisfies Record<
  (typeof GROWTH_ERROR_TRANSLATION)[GrowthErrorCode],
  string
>);

/* =========================================================
   Error translation
========================================================= */

/**
 * Translates canonical Growth domain errors into safe
 * Relationship domain errors.
 *
 * Original Growth messages, field errors, causes and
 * private resource identifiers are never forwarded.
 *
 * Existing Relationship errors and unexpected exceptions
 * are preserved for the established API error boundary.
 */
export function translateCollaborativeGrowthError(
  error: unknown,
): unknown {
  if (error instanceof RelationshipDomainError) {
    return error;
  }

  if (!(error instanceof GrowthDomainError)) {
    return error;
  }

  if (
    !Object.hasOwn(
      GROWTH_ERROR_TRANSLATION,
      error.code,
    )
  ) {
    return new RelationshipDomainError(
      "INTEGRITY_ERROR",
      SAFE_ERROR_MESSAGES.INTEGRITY_ERROR,
    );
  }

  const code =
    GROWTH_ERROR_TRANSLATION[error.code];

  return new RelationshipDomainError(
    code,
    SAFE_ERROR_MESSAGES[code],
  );
}

/* =========================================================
   Collaborative execution boundary
========================================================= */

/**
 * Executes a collaborative Growth preparation operation
 * while translating expected canonical domain failures.
 *
 * This boundary does not swallow errors, retry operations
 * or change transaction lifecycle behavior.
 */
export async function withCollaborativeGrowthErrors<Result>(
  operation: () => Result | Promise<Result>,
): Promise<Result> {
  try {
    return await operation();
  } catch (error) {
    throw translateCollaborativeGrowthError(error);
  }
}
