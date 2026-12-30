import { z } from "zod";

import type {
  RelationshipApiErrorCode,
} from "@/types/relationship/api";

export const relationshipApiErrorCodes = [
  "UNAUTHENTICATED",
  "ACCOUNT_UNAVAILABLE",
  "EMAIL_VERIFICATION_REQUIRED",
  "VALIDATION_FAILED",
  "PERMISSION_DENIED",
  "NOT_FOUND",
  "CONFLICT",
  "SELF_CONNECTION",
  "REQUEST_TOO_LARGE",
  "RATE_LIMITED",
  "TEMPORARILY_UNAVAILABLE",
  "INTERNAL_ERROR",
] as const satisfies readonly RelationshipApiErrorCode[];

type MissingErrorCodes = Exclude<
  RelationshipApiErrorCode,
  (typeof relationshipApiErrorCodes)[number]
>;

export const relationshipApiErrorCodesComplete:
  MissingErrorCodes extends never ? true : never = true;

export const relationshipApiErrorStatus = {
  UNAUTHENTICATED: 401,
  ACCOUNT_UNAVAILABLE: 403,
  EMAIL_VERIFICATION_REQUIRED: 403,
  VALIDATION_FAILED: 400,
  PERMISSION_DENIED: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  SELF_CONNECTION: 400,
  REQUEST_TOO_LARGE: 413,
  RATE_LIMITED: 429,
  TEMPORARILY_UNAVAILABLE: 503,
  INTERNAL_ERROR: 500,
} as const satisfies Record<RelationshipApiErrorCode, number>;

export const relationshipApiFailureSchema =
  z.strictObject({
    ok: z.literal(false),

    error: z.strictObject({
      code: z.enum(relationshipApiErrorCodes),

      message: z.string().min(1).max(1000),
    }),
  });

export function createRelationshipResponseEnvelopeSchema<
  Schema extends z.ZodType,
>(resultSchema: Schema) {
  return z.discriminatedUnion("ok", [
    z.strictObject({
      ok: z.literal(true),
      data: resultSchema,
    }),

    relationshipApiFailureSchema,
  ]);
}
