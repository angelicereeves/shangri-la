import { z } from "zod";

import {
  GROWTH_OPERATION_NAMESPACES,
} from "@/types/growth/operations";

import {
  GROWTH_ERROR_CODES,
} from "@/types/growth/errors";

import {
  growthEntityIdSchema,
  growthOperationIdSchema,
  growthEntityVersionSchema,
} from "./primitives";

/* =========================================================
   Operation naming
========================================================= */

const operationNamespaces = new Set<string>(
  GROWTH_OPERATION_NAMESPACES,
);

export const growthOperationTypeSchema = z
  .string()
  .min(1)
  .max(100)
  .refine((value) => {
    const parts = value.split(".");

    return (
      parts.length === 2 &&
      operationNamespaces.has(parts[0]) &&
      /^[a-z][a-zA-Z0-9]*$/.test(parts[1])
    );
  }, "Invalid operation name.");

/* =========================================================
   Operation envelope factory
========================================================= */

/**
 * Each operation must provide its own exact name and
 * strict payload schema.
 */
export function createGrowthMutationRequestSchema<
  Operation extends string,
  Payload extends z.ZodType,
>(
  operationType: Operation,
  payloadSchema: Payload,
) {
  growthOperationTypeSchema.parse(operationType);

  return z.strictObject({
    operationId: growthOperationIdSchema,

    operationType: z.literal(operationType),

    payload: payloadSchema,
  });
}

/* =========================================================
   Versioned mutation payload
========================================================= */

export const growthVersionedMutationShape = {
  entityId: growthEntityIdSchema,

  expectedVersion: growthEntityVersionSchema,
};

export const growthVersionedMutationSchema =
  z.strictObject(growthVersionedMutationShape);

/* =========================================================
   Mutation results
========================================================= */

export const growthEntityMutationResultSchema =
  z.strictObject({
    entityId: growthEntityIdSchema,

    version: growthEntityVersionSchema,

    changed: z.boolean(),
  });

/* =========================================================
   Public errors
========================================================= */

export const growthErrorCodeSchema =
  z.enum(GROWTH_ERROR_CODES);

export const growthFieldErrorSchema =
  z.strictObject({
    path: z.array(
      z.union([
        z.string().max(200),
        z.number().int().nonnegative(),
      ]),
    ).max(20),

    message: z.string().min(1).max(1000),
  });

export const growthMutationErrorSchema =
  z.strictObject({
    code: growthErrorCodeSchema,

    message: z.string().min(1).max(1000),

    fieldErrors: z
      .array(growthFieldErrorSchema)
      .max(100)
      .optional(),
  });

export const growthMutationFailureSchema =
  z.strictObject({
    success: z.literal(false),

    error: growthMutationErrorSchema,
  });
