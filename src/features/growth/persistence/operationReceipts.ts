import { z } from "zod";

import {
  GROWTH_SCHEMA_VERSION,
} from "@/config/growth";

import type {
  GrowthOperationType,
  GrowthOperationReceipt,
  GrowthReceiptResolution,
} from "@/types/growth/operations";

import {
  growthOperationIdSchema,
  growthUserIdSchema,
} from "@/lib/validation/growth/primitives";

import {
  growthOperationTypeSchema,
} from "@/lib/validation/growth/operations";

import {
  createGrowthOperationReceiptSchema,
  growthOperationReceiptInspectionSchema,
  growthRequestFingerprintSchema,
} from "@/lib/validation/growth/receipts";

import {
  prepareValidatedGrowthDocument,
} from "./documentPreparation";

import {
  currentGrowthTimestamp,
} from "@/lib/firebase/growthTimestamps";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  resolveGrowthOperationReceipt,
} from "@/features/growth/shared/operationReceipt";

import type {
  GrowthReceiptLookup,
} from "@/features/growth/shared/operationReceipt";

import {
  parseGrowthStoredReceipt,
} from "./receiptIntegrity";

/* =========================================================
   Operation result schema lookup
========================================================= */

export type GrowthReceiptResultSchemaLookup = (
  operationType: GrowthOperationType,
) => z.ZodType<object> | undefined;

/* =========================================================
   Receipt construction input
========================================================= */

export interface GrowthReceiptConstructionInput<
  Operation extends GrowthOperationType,
  Result,
> {
  readonly userId: string;

  readonly operationId: string;

  readonly operationType: Operation;

  readonly requestFingerprint: string;

  readonly result: Result;

  readonly completedAt?: string;
}

/* =========================================================
   Receipt lookup validation
========================================================= */

const receiptLookupSchema = z.strictObject({
  userId: growthUserIdSchema,

  operationId: growthOperationIdSchema,

  operationType: growthOperationTypeSchema,

  requestFingerprint:
    growthRequestFingerprintSchema,
});

function assertValidLookup(
  lookup: GrowthReceiptLookup,
): void {
  if (!receiptLookupSchema.safeParse(lookup).success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid Growth operation receipt lookup.",
    );
  }
}

/* =========================================================
   Stored receipt resolution
========================================================= */

/**
 * Undefined represents a confirmed missing document.
 *
 * Every existing receipt must pass its own operation-specific
 * schema before it can be classified as a replay or conflict.
 *
 * The supplied schema lookup must use a trusted server-owned
 * operation registry.
 */
export function resolveGrowthStoredOperationReceipt(
  stored: unknown,
  lookup: GrowthReceiptLookup,
  findResultSchema: GrowthReceiptResultSchemaLookup,
): GrowthReceiptResolution<object> {
  assertValidLookup(lookup);

  if (stored === undefined) {
    return resolveGrowthOperationReceipt(
      undefined,
      lookup,
    );
  }

  const inspection = parseGrowthStoredReceipt(
    stored,
    growthOperationReceiptInspectionSchema,
    {
      operationId: lookup.operationId,
      userId: lookup.userId,
    },
  );

  const storedOperation =
    inspection.operationType as GrowthOperationType;

  const resultSchema =
    findResultSchema(storedOperation);

  if (!resultSchema) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Stored Growth receipt references an unsupported operation.",
    );
  }

  const receiptSchema =
    createGrowthOperationReceiptSchema(
      storedOperation,
      resultSchema,
    );

  const receipt = parseGrowthStoredReceipt(
    stored,
    receiptSchema,
    {
      operationId: lookup.operationId,
      userId: lookup.userId,
    },
  );

  return resolveGrowthOperationReceipt(
    receipt,
    lookup,
  );
}

/* =========================================================
   Conflict enforcement
========================================================= */

export function assertNoGrowthOperationReceiptConflict(
  resolution: GrowthReceiptResolution<unknown>,
): void {
  if (resolution.state === "conflict") {
    throw new GrowthDomainError(
      "OPERATION_ID_CONFLICT",
      "The operation identifier has already been used for a different request.",
    );
  }
}

/* =========================================================
   Validated receipt construction
========================================================= */

/**
 * Constructs a validated, serializable receipt.
 *
 * Does not write to Firestore.
 * The caller must create the receipt atomically with
 * the associated mutation.
 */
export function createGrowthOperationReceipt<
  Operation extends GrowthOperationType,
  ResultSchema extends z.ZodType<object>,
>(
  input: GrowthReceiptConstructionInput<
    Operation,
    z.input<ResultSchema>
  >,
  resultSchema: ResultSchema,
): GrowthOperationReceipt<
  Operation,
  z.output<ResultSchema>
> {
  const schema = createGrowthOperationReceiptSchema(
    input.operationType,
    resultSchema,
  );

  const candidate = {
    id: input.operationId,

    userId: input.userId,

    schemaVersion: GROWTH_SCHEMA_VERSION,

    operationType: input.operationType,

    requestFingerprint:
      input.requestFingerprint,

    result: input.result,

    completedAt:
      input.completedAt ?? currentGrowthTimestamp(),
  };

  const serialized =
    prepareValidatedGrowthDocument(
      candidate,
      schema,
    );

  const metadata =
    growthOperationReceiptInspectionSchema.safeParse(
      serialized,
    );

  const validatedResult =
    resultSchema.safeParse(serialized.result);

  if (
    !metadata.success ||
    !validatedResult.success ||
    validatedResult.data === undefined ||
    validatedResult.data === null ||
    typeof validatedResult.data !== "object"
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Growth operation receipt requires a valid structured result.",
    );
  }

  return {
    id: metadata.data.id,
    userId: metadata.data.userId,
    schemaVersion: metadata.data.schemaVersion,
    operationType: input.operationType,
    requestFingerprint:
      metadata.data.requestFingerprint,
    completedAt: metadata.data.completedAt,
    result: validatedResult.data,
  };
}
