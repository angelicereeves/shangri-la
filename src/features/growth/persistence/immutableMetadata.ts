import { z } from "zod";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  assertGrowthStoredEntityIntegrity,
} from "./entityIntegrity";

import type {
  GrowthEntityMetadata,
} from "./entityMetadata";

import {
  prepareValidatedGrowthDocument,
} from "./documentPreparation";

import type {
  GrowthFirestoreObject,
} from "@/lib/firebase/growthSerialization";

/* =========================================================
   Protected metadata fields
========================================================= */

const immutableMetadataFields = [
  "id",
  "userId",
  "schemaVersion",
  "createdAt",
] as const;

const controlledMetadataFields = [
  ...immutableMetadataFields,
  "version",
  "updatedAt",
] as const;

/* =========================================================
   Immutable identity enforcement
========================================================= */

/**
 * Verifies that an ordinary entity mutation preserves
 * immutable identity and creation metadata.
 *
 * Both documents must represent the same authoritative
 * Growth entity.
 */
export function assertGrowthImmutableMetadata(
  previous: unknown,
  candidate: unknown,
  documentId: string,
  userId: string,
): void {
  const expectation = {
    documentId,
    userId,
  };

  assertGrowthStoredEntityIntegrity(
    previous,
    expectation,
  );

  assertGrowthStoredEntityIntegrity(
    candidate,
    expectation,
  );

  const before =
    previous as Record<string, unknown>;

  const after =
    candidate as Record<string, unknown>;

  for (const field of immutableMetadataFields) {
    if (before[field] !== after[field]) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        `Growth entity mutation changed immutable metadata: ${field}.`,
      );
    }
  }
}

/* =========================================================
   Controlled metadata enforcement
========================================================= */

/**
 * Verifies that a complete document contains exactly the
 * metadata selected by the trusted metadata constructor.
 */
export function assertGrowthControlledMetadata(
  candidate: unknown,
  expected: GrowthEntityMetadata,
): void {
  const expectation = {
    documentId: expected.id,
    userId: expected.userId,
  };

  assertGrowthStoredEntityIntegrity(
    expected,
    expectation,
  );

  assertGrowthStoredEntityIntegrity(
    candidate,
    expectation,
  );

  const document =
    candidate as Record<string, unknown>;

  for (const field of controlledMetadataFields) {
    if (document[field] !== expected[field]) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        `Growth document contains unexpected metadata: ${field}.`,
      );
    }
  }
}

/* =========================================================
   Complete entity document preparation
========================================================= */

/**
 * Prepares a complete versioned Growth entity document.
 *
 * The candidate must already contain trusted metadata.
 * Metadata mismatches are rejected rather than overwritten.
 *
 * The supplied schema must describe the entire persisted
 * document.
 */
export function prepareGrowthEntityDocument(
  candidate: unknown,
  schema: z.ZodType,
  expected: GrowthEntityMetadata,
): GrowthFirestoreObject {
  assertGrowthControlledMetadata(
    candidate,
    expected,
  );

  const prepared =
    prepareValidatedGrowthDocument(
      candidate,
      schema,
    );

  assertGrowthControlledMetadata(
    prepared,
    expected,
  );

  return prepared;
}
