import { z } from "zod";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  growthHistoricalEventSchema,
} from "@/lib/validation/growth/history";

import {
  serializeGrowthDocument,
} from "@/lib/firebase/growthSerialization";

import type {
  GrowthFirestoreObject,
} from "@/lib/firebase/growthSerialization";

import type {
  GrowthHistoricalEventMetadata,
} from "./historicalMetadata";

import {
  parseGrowthRevisionMetadata,
} from "./revisionMetadata";

import type {
  GrowthPreparedRevisionMetadata,
} from "./revisionMetadata";

import {
  prepareValidatedGrowthDocument,
} from "./documentPreparation";

/* =========================================================
   Protected historical fields
========================================================= */

const historicalIdentityFields = [
  "id",
  "userId",
  "schemaVersion",
  "entityId",
  "operationId",
  "recordedAt",
] as const;

const historicalEventFields = [
  ...historicalIdentityFields,
  "occurredAt",
  "sequence",
] as const;

const historicalRevisionFields = [
  ...historicalIdentityFields,
  "entityType",
  "action",
  "revisionNumber",
  "previousRevisionId",
  "reason",
] as const;

/* =========================================================
   Historical structural validation
========================================================= */

function serializeHistoricalDocument(
  value: unknown,
): GrowthFirestoreObject {
  try {
    return serializeGrowthDocument(value);
  } catch (error) {
    if (
      error instanceof GrowthDomainError &&
      error.code === "VALIDATION_FAILED"
    ) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Growth historical document contains invalid data.",
      );
    }

    throw error;
  }
}

/* =========================================================
   Protected field comparison
========================================================= */

function assertProtectedFields(
  candidate: GrowthFirestoreObject,
  expected: GrowthFirestoreObject,
  fields: readonly string[],
): void {
  for (const field of fields) {
    const candidateHasField =
      Object.hasOwn(candidate, field);

    const expectedHasField =
      Object.hasOwn(expected, field);

    if (
      candidateHasField !== expectedHasField ||
      candidate[field] !== expected[field]
    ) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        `Growth historical document contains unexpected metadata: ${field}.`,
      );
    }
  }
}

/* =========================================================
   Historical event metadata validation
========================================================= */

function validateEventMetadata(
  document: GrowthFirestoreObject,
): void {
  const metadata = Object.fromEntries(
    historicalEventFields.map(
      (field) => [field, document[field]],
    ),
  );

  if (
    !growthHistoricalEventSchema.safeParse(metadata)
      .success
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid Growth historical event metadata.",
    );
  }
}

/**
 * Verifies that a complete historical event preserves
 * the metadata assigned by its trusted constructor.
 */
export function assertGrowthHistoricalEventMetadata(
  candidate: unknown,
  expected: GrowthHistoricalEventMetadata,
): void {
  const document =
    serializeHistoricalDocument(candidate);

  const trusted =
    serializeHistoricalDocument(expected);

  validateEventMetadata(trusted);
  validateEventMetadata(document);

  assertProtectedFields(
    document,
    trusted,
    historicalEventFields,
  );
}

/* =========================================================
   Historical revision metadata validation
========================================================= */

/**
 * Verifies that a complete historical revision preserves
 * its trusted identity, chain and recording metadata.
 */
export function assertGrowthHistoricalRevisionMetadata(
  candidate: unknown,
  expected: GrowthPreparedRevisionMetadata,
): void {
  const document =
    serializeHistoricalDocument(candidate);

  const trusted =
    serializeHistoricalDocument(expected);

  parseGrowthRevisionMetadata(trusted);
  parseGrowthRevisionMetadata(document);

  assertProtectedFields(
    document,
    trusted,
    historicalRevisionFields,
  );
}

/* =========================================================
   Complete historical event preparation
========================================================= */

/**
 * Prepares a complete historical event for persistence.
 *
 * The supplied schema must describe the entire persisted
 * event, including its domain-specific fields.
 *
 * This function does not perform Firestore writes or
 * establish that the target document does not exist.
 */
export function prepareGrowthHistoricalEventDocument(
  candidate: unknown,
  schema: z.ZodType,
  expected: GrowthHistoricalEventMetadata,
): GrowthFirestoreObject {
  assertGrowthHistoricalEventMetadata(
    candidate,
    expected,
  );

  const prepared =
    prepareValidatedGrowthDocument(
      candidate,
      schema,
    );

  assertGrowthHistoricalEventMetadata(
    prepared,
    expected,
  );

  return prepared;
}

/* =========================================================
   Complete historical revision preparation
========================================================= */

/**
 * Prepares a complete historical revision for persistence.
 *
 * The supplied schema must validate the complete revision
 * envelope and its domain-specific snapshot.
 *
 * This function does not authorize transitions, update
 * revision pointers or perform Firestore writes.
 */
export function prepareGrowthHistoricalRevisionDocument(
  candidate: unknown,
  schema: z.ZodType,
  expected: GrowthPreparedRevisionMetadata,
): GrowthFirestoreObject {
  assertGrowthHistoricalRevisionMetadata(
    candidate,
    expected,
  );

  const prepared =
    prepareValidatedGrowthDocument(
      candidate,
      schema,
    );

  assertGrowthHistoricalRevisionMetadata(
    prepared,
    expected,
  );

  return prepared;
}
