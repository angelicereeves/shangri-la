import { z } from "zod";

import type {
  GrowthOperationType,
} from "@/types/growth/operations";

import {
  growthOperationIdSchema,
  growthUserIdSchema,
  growthSchemaVersionSchema,
} from "./primitives";

import {
  growthOperationTypeSchema,
} from "./operations";

import {
  growthCanonicalTimestampSchema,
} from "@/lib/firebase/growthTimestamps";

/* =========================================================
   Request fingerprints
========================================================= */

export const growthRequestFingerprintSchema = z
  .string()
  .regex(
    /^[a-f0-9]{64}$/,
    "Expected a lowercase SHA-256 request fingerprint.",
  );

/* =========================================================
   Operation receipt metadata
========================================================= */

export const growthOperationReceiptMetadataShape = {
  id: growthOperationIdSchema,

  userId: growthUserIdSchema,

  schemaVersion: growthSchemaVersionSchema,

  requestFingerprint:
    growthRequestFingerprintSchema,

  completedAt:
    growthCanonicalTimestampSchema,
};

/* =========================================================
   Operation-specific receipt schemas
========================================================= */

export function createGrowthOperationReceiptSchema<
  Operation extends GrowthOperationType,
  Result extends z.ZodType,
>(
  operationType: Operation,
  resultSchema: Result,
) {
  growthOperationTypeSchema.parse(operationType);

  return z.strictObject({
    ...growthOperationReceiptMetadataShape,

    operationType: z.literal(operationType),

    result: resultSchema,
  });
}

/* =========================================================
   Receipt inspection schema

   Used only to identify the stored operation before
   selecting its explicit operation-specific result schema.
   Passing this schema alone does not establish integrity.
========================================================= */

export const growthOperationReceiptInspectionSchema =
  z.strictObject({
    ...growthOperationReceiptMetadataShape,

    operationType: growthOperationTypeSchema,

    result: z.unknown(),
  }).refine(
    (receipt) => receipt.result !== undefined,
    "Operation receipt result is required.",
  );
