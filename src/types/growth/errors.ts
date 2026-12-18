import type {
  GrowthMutationSuccess,
} from "./operations";

/* =========================================================
   Growth error codes
========================================================= */

export const GROWTH_ERROR_CODES = [
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "NOT_FOUND",
  "VALIDATION_FAILED",
  "VERSION_CONFLICT",
  "INVALID_TRANSITION",
  "DUPLICATE_OPERATION",
  "OPERATION_ID_CONFLICT",
  "REFERENCE_NOT_FOUND",
  "REFERENCE_ARCHIVED",
  "DEPENDENCY_CONFLICT",
  "DEPENDENCY_CYCLE",
  "ACTIVE_TIMER_EXISTS",
  "TIMER_ID_MISMATCH",
  "LIMIT_EXCEEDED",
  "REQUEST_TOO_LARGE",
  "INTEGRITY_ERROR",
  "RATE_LIMITED",
  "TEMPORARILY_UNAVAILABLE",
] as const;

export type GrowthErrorCode =
  (typeof GROWTH_ERROR_CODES)[number];

/* =========================================================
   Field-level validation errors
========================================================= */

export interface GrowthFieldError {
  readonly path: readonly (string | number)[];

  readonly message: string;
}

/* =========================================================
   Public mutation error
========================================================= */

export interface GrowthMutationError {
  readonly code: GrowthErrorCode;

  readonly message: string;

  readonly fieldErrors?: readonly GrowthFieldError[];
}

/* =========================================================
   Mutation response
========================================================= */

export interface GrowthMutationFailure {
  readonly success: false;

  readonly error: GrowthMutationError;
}

export type GrowthMutationResponse<Result> =
  | GrowthMutationSuccess<Result>
  | GrowthMutationFailure;
