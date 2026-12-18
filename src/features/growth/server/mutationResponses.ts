import "server-only";

import type {
  GrowthErrorCode,
  GrowthMutationFailure,
} from "@/types/growth/errors";

import type {
  GrowthMutationSuccess,
} from "@/types/growth/operations";

interface GrowthPublicErrorDefinition {
  readonly status: number;
  readonly message: string;
}

const PUBLIC_ERRORS = {
  UNAUTHENTICATED: {
    status: 401,
    message: "Authentication is required.",
  },

  FORBIDDEN: {
    status: 403,
    message: "You are not permitted to perform this operation.",
  },

  NOT_FOUND: {
    status: 404,
    message: "The requested Growth entity was not found.",
  },

  VALIDATION_FAILED: {
    status: 400,
    message: "The Growth request contains invalid data.",
  },

  VERSION_CONFLICT: {
    status: 409,
    message: "This entity has changed. Refresh and try again.",
  },

  INVALID_TRANSITION: {
    status: 409,
    message: "This operation is not valid for the entity's current state.",
  },

  DUPLICATE_OPERATION: {
    status: 409,
    message: "This operation conflicts with an existing operation.",
  },

  OPERATION_ID_CONFLICT: {
    status: 409,
    message: "This operation identifier has already been used for a different request.",
  },

  REFERENCE_NOT_FOUND: {
    status: 404,
    message: "A referenced Growth entity was not found.",
  },

  REFERENCE_ARCHIVED: {
    status: 409,
    message: "A referenced Growth entity is archived or unavailable.",
  },

  DEPENDENCY_CONFLICT: {
    status: 409,
    message: "This operation conflicts with an existing dependency.",
  },

  DEPENDENCY_CYCLE: {
    status: 422,
    message: "This operation would create a circular dependency.",
  },

  ACTIVE_TIMER_EXISTS: {
    status: 409,
    message: "A Growth timer is already active.",
  },

  TIMER_ID_MISMATCH: {
    status: 409,
    message: "The requested timer does not match the active timer.",
  },

  LIMIT_EXCEEDED: {
    status: 422,
    message: "This operation exceeds a Growth limit.",
  },

  REQUEST_TOO_LARGE: {
    status: 413,
    message: "The Growth request is too large.",
  },

  INTEGRITY_ERROR: {
    status: 500,
    message: "Unable to complete the Growth operation.",
  },

  RATE_LIMITED: {
    status: 429,
    message: "Too many requests. Please try again later.",
  },

  TEMPORARILY_UNAVAILABLE: {
    status: 503,
    message: "Growth is temporarily unavailable. Please try again later.",
  },
} as const satisfies Record<
  GrowthErrorCode,
  GrowthPublicErrorDefinition
>;

function reply(
  body: unknown,
  status: number,
): Response {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}

export function growthMutationSuccess<Result>(
  data: Result,
): Response {
  const body: GrowthMutationSuccess<Result> = {
    success: true,
    data,
  };

  return reply(body, 200);
}

export function growthMutationFailure(
  code: GrowthErrorCode,
): Response {
  const safeCode = Object.hasOwn(
    PUBLIC_ERRORS,
    code,
  )
    ? code
    : "INTEGRITY_ERROR";

  const definition = PUBLIC_ERRORS[safeCode];

  const body: GrowthMutationFailure = {
    success: false,
    error: {
      code: safeCode,
      message: definition.message,
    },
  };

  return reply(body, definition.status);
}
