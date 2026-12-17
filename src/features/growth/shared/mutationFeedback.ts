import type {
  GrowthErrorCode,
  GrowthFieldError,
} from "@/types/growth/errors";

import { GrowthDomainError } from "./mutationError";

export interface GrowthMutationFeedback {
  readonly code: GrowthErrorCode | null;
  readonly message: string;
  readonly fieldErrors: readonly GrowthFieldError[];
  readonly requiresRefresh: boolean;
  readonly canRetryOriginal: boolean;
}

export function getGrowthMutationFeedback(
  error: unknown,
): GrowthMutationFeedback {
  if (!(error instanceof GrowthDomainError)) {
    return {
      code: null,
      message:
        "Unable to confirm the operation. Retry the original request.",
      fieldErrors: [],
      requiresRefresh: false,
      canRetryOriginal: true,
    };
  }

  const requiresRefresh =
    error.code === "VERSION_CONFLICT" ||
    error.code === "NOT_FOUND" ||
    error.code === "REFERENCE_NOT_FOUND" ||
    error.code === "REFERENCE_ARCHIVED" ||
    error.code === "DEPENDENCY_CONFLICT" ||
    error.code === "ACTIVE_TIMER_EXISTS" ||
    error.code === "TIMER_ID_MISMATCH" ||
    error.code === "INVALID_TRANSITION";

  const canRetryOriginal =
    error.code === "TEMPORARILY_UNAVAILABLE" ||
    error.code === "RATE_LIMITED" ||
    error.code === "INTEGRITY_ERROR";

  let message = error.message;

  switch (error.code) {
    case "VERSION_CONFLICT":
      message =
        "This item has changed. Review the refreshed data before trying again.";
      break;

    case "UNAUTHENTICATED":
      message =
        "Your session has changed or expired. Please sign in again.";
      break;

    case "FORBIDDEN":
      message =
        "You do not have permission to complete this operation.";
      break;

    case "OPERATION_ID_CONFLICT":
      message =
        "This operation identifier has already been used for a different request.";
      break;

    case "INTEGRITY_ERROR":
      message =
        "The operation could not be safely confirmed. Do not submit a replacement request.";
      break;

    case "TEMPORARILY_UNAVAILABLE":
      message =
        "Unable to confirm the operation. Retry the original request.";
      break;
  }

  return {
    code: error.code,
    message,
    fieldErrors: error.fieldErrors ?? [],
    requiresRefresh,
    canRetryOriginal,
  };
}
