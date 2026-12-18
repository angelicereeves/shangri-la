import "server-only";

import { isDeepStrictEqual } from "node:util";

import type { z } from "zod";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import type {
  GrowthEntityMutationResult,
} from "./executeEntityMutation";

/* =========================================================
   Authoritative mutation result validation
========================================================= */

/**
 * Validates a mutation result against both its authoritative
 * operation schema and its typed execution schema.
 *
 * Neither schema may silently remove, introduce, or
 * transform result data.
 *
 * The returned result is derived from runtime validation,
 * rather than an unchecked TypeScript assertion.
 */
export function validateGrowthEntityMutationResult<
  Result extends GrowthEntityMutationResult,
>(
  value: unknown,
  authoritativeSchema: z.ZodType<object>,
  executionSchema: z.ZodType<Result>,
): Result {
  const authoritative =
    authoritativeSchema.safeParse(value);

  if (!authoritative.success) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid Growth mutation result.",
    );
  }

  if (!isDeepStrictEqual(
    value,
    authoritative.data,
  )) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Authoritative Growth result validation changed result data.",
    );
  }

  const execution =
    executionSchema.safeParse(value);

  if (!execution.success) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Growth mutation result does not match its execution contract.",
    );
  }

  if (!isDeepStrictEqual(
    authoritative.data,
    execution.data,
  )) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Growth result validation contracts disagree.",
    );
  }

  return execution.data;
}
