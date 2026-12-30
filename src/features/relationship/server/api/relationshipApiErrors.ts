import "server-only";

import { ZodError } from "zod";

import {
  ServerAuthenticationError,
} from "@/lib/firebase/serverAuth";

import type {
  RelationshipErrorCode,
} from "@/types/relationship/errors";

import type {
  RelationshipApiErrorCode,
  RelationshipApiFailure,
} from "@/types/relationship/api";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

import {
  RelationshipRequestError,
} from "./readRelationshipRequest";

interface MappedRelationshipError {
  readonly status: number;
  readonly body: RelationshipApiFailure;
}

function failure(
  status: number,
  code: RelationshipApiErrorCode,
  message: string,
): MappedRelationshipError {
  return {
    status,
    body: {
      ok: false,
      error: {
        code,
        message,
      },
    },
  };
}

const authenticationFailure = failure(
  401,
  "UNAUTHENTICATED",
  "Please sign in to continue.",
);

const validationFailure = failure(
  400,
  "VALIDATION_FAILED",
  "The request is invalid.",
);

const requestSizeFailure = failure(
  413,
  "REQUEST_TOO_LARGE",
  "The request is too large.",
);

const conflictFailure = failure(
  409,
  "CONFLICT",
  "This action is no longer available.",
);

const internalFailure = failure(
  500,
  "INTERNAL_ERROR",
  "Something went wrong. Please try again.",
);

const domainErrors = {
  UNAUTHENTICATED: authenticationFailure,

  EMAIL_VERIFICATION_REQUIRED: failure(
    403,
    "EMAIL_VERIFICATION_REQUIRED",
    "Please verify your email address.",
  ),

  ACCOUNT_UNAVAILABLE: failure(
    403,
    "ACCOUNT_UNAVAILABLE",
    "The account is unavailable.",
  ),

  VALIDATION_FAILED: validationFailure,

  SELF_CONNECTION: failure(
    400,
    "SELF_CONNECTION",
    "You cannot connect to your own account.",
  ),

  CONNECTION_UNAVAILABLE: conflictFailure,

  PERMISSION_DENIED: failure(
    403,
    "PERMISSION_DENIED",
    "You do not have permission to perform this action.",
  ),

  NOT_FOUND: failure(
    404,
    "NOT_FOUND",
    "The requested item is unavailable.",
  ),

  CONFLICT: conflictFailure,

  RATE_LIMITED: failure(
    429,
    "RATE_LIMITED",
    "Please wait before trying again.",
  ),

  REQUEST_TOO_LARGE: requestSizeFailure,

  INTEGRITY_ERROR: internalFailure,

  TEMPORARILY_UNAVAILABLE: failure(
    503,
    "TEMPORARILY_UNAVAILABLE",
    "Please try again later.",
  ),
} satisfies Record<
  RelationshipErrorCode,
  MappedRelationshipError
>;

export function mapRelationshipApiError(
  error: unknown,
): MappedRelationshipError {
  if (error instanceof ServerAuthenticationError) {
    return authenticationFailure;
  }

  if (error instanceof RelationshipRequestError) {
    return error.code === "REQUEST_TOO_LARGE"
      ? requestSizeFailure
      : validationFailure;
  }

  if (error instanceof ZodError) {
    return validationFailure;
  }

  if (
    error instanceof RelationshipDomainError &&
    Object.hasOwn(domainErrors, error.code)
  ) {
    if (error.code === "INTEGRITY_ERROR") {
      console.error(
        "Relationship API integrity failure",
      );
    }

    return domainErrors[error.code];
  }

  console.error(
    "Relationship API operation failed",
  );

  return internalFailure;
}
