import "server-only";

import type { z } from "zod";

import type {
  GrowthOwnerReadableCollection,
} from "@/config/growthPersistence";

import {
  growthAdminDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  growthEntityIdSchema,
  growthUserIdSchema,
} from "@/lib/validation/growth/primitives";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  assertGrowthStoredEntityIntegrity,
} from "@/features/growth/persistence/entityIntegrity";

import {
  parseCanonicalGrowthDocument,
} from "@/features/growth/persistence/documentPreparation";

import {
  assertGrowthDocumentLoadingPolicy,
  enforceGrowthDocumentLoadingPolicy,
  throwGrowthDocumentNotFound,
} from "./documentLoadingPolicy";

import type {
  GrowthDocumentLoadingContext,
  GrowthDocumentLoadingInput,
  GrowthLoadedDocument,
} from "./documentLoadingContracts";

/* =========================================================
   Authoritative document requirements
========================================================= */

interface GrowthLoadableEntity {
  readonly id: string;
  readonly userId: string;
  readonly version: number;
  readonly archivedAt?: string;
}

/* =========================================================
   Generic authoritative document loader
========================================================= */

/**
 * Loads and validates an owner-scoped Growth document
 * using the caller's existing transaction.
 *
 * This function never performs writes, starts transactions,
 * repairs persisted data or initializes another database.
 */
export async function loadGrowthDocument<
  Entity extends GrowthLoadableEntity,
>(
  context: GrowthDocumentLoadingContext,
  input: GrowthDocumentLoadingInput,
  collection: GrowthOwnerReadableCollection,
  schema: z.ZodType<Entity>,
): Promise<GrowthLoadedDocument<Entity>> {
  if (
    !growthUserIdSchema.safeParse(
      context.userId,
    ).success
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid Growth document loading identity.",
    );
  }

  if (
    !growthEntityIdSchema.safeParse(
      input.entityId,
    ).success
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid Growth document loading identifier.",
    );
  }

  assertGrowthDocumentLoadingPolicy(
    input.policy,
  );

  const reference = growthAdminDocument(
    context.database,
    context.userId,
    collection,
    input.entityId,
  );

  const snapshot =
    await context.transaction.get(reference);

  if (!snapshot.exists) {
    return throwGrowthDocumentNotFound(
      input.policy,
    );
  }

  if (snapshot.id !== input.entityId) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Growth document snapshot identifier does not match its reference.",
    );
  }

  const stored = snapshot.data();

  assertGrowthStoredEntityIntegrity(
    stored,
    {
      documentId: input.entityId,
      userId: context.userId,
    },
  );

  const entity =
    parseCanonicalGrowthDocument(
      stored,
      schema,
    );

  enforceGrowthDocumentLoadingPolicy(
    entity,
    input.policy,
  );

  return {
    reference,
    entity,
  };
}
