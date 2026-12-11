import { z } from "zod";

import {
  resolveGrowthMutationVersion,
} from "@/features/growth/shared/concurrency";

import {
  GROWTH_SCHEMA_VERSION,
  GROWTH_INITIAL_ENTITY_VERSION,
} from "@/config/growth";

import {
  growthEntitySchema,
} from "@/lib/validation/growth/common";

import {
  currentGrowthTimestamp,
  assertCanonicalGrowthTimestamp,
} from "@/lib/firebase/growthTimestamps";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  assertGrowthStoredEntityIntegrity,
} from "./entityIntegrity";

/* =========================================================
   Entity metadata contracts
========================================================= */

export type GrowthEntityMetadata =
  z.output<typeof growthEntitySchema>;

export interface GrowthEntityCreationMetadataInput {
  readonly documentId: string;

  readonly userId: string;

  readonly timestamp?: string;
}

/* =========================================================
   Entity creation metadata
========================================================= */

/**
 * Constructs trusted metadata for a newly created Growth entity.
 *
 * The document identifier and user identifier must originate
 * from trusted server-side mutation context.
 *
 * A supplied timestamp must be a canonical server-generated
 * timestamp. It must not originate directly from a client.
 *
 * This function does not perform authorization or persistence.
 */
export function createGrowthEntityMetadata(
  input: GrowthEntityCreationMetadataInput,
): GrowthEntityMetadata {
  const timestamp =
    input.timestamp === undefined
      ? currentGrowthTimestamp()
      : input.timestamp;

  assertCanonicalGrowthTimestamp(timestamp);

  const candidate = {
    id: input.documentId,

    userId: input.userId,

    schemaVersion: GROWTH_SCHEMA_VERSION,

    version: GROWTH_INITIAL_ENTITY_VERSION,

    createdAt: timestamp,

    updatedAt: timestamp,
  };

  const parsed =
    growthEntitySchema.safeParse(candidate);

  if (!parsed.success) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Cannot construct valid Growth entity metadata.",
    );
  }

  assertGrowthStoredEntityIntegrity(
    parsed.data,
    {
      documentId: input.documentId,
      userId: input.userId,
    },
  );

  return parsed.data;
}

/* =========================================================
   Entity update metadata
========================================================= */

export interface GrowthEntityUpdateMetadataInput {
  readonly stored: unknown;

  readonly documentId: string;

  readonly userId: string;

  readonly expectedVersion: number;

  readonly changed: boolean;

  readonly timestamp?: string;
}

/**
 * Resolves metadata for an existing Growth entity.
 *
 * The stored document must originate from authoritative
 * persistence state, not from a client-supplied snapshot.
 *
 * The caller determines whether a meaningful domain
 * change has occurred.
 */
export function resolveGrowthEntityUpdateMetadata(
  input: GrowthEntityUpdateMetadataInput,
): GrowthEntityMetadata {
  assertGrowthStoredEntityIntegrity(
    input.stored,
    {
      documentId: input.documentId,
      userId: input.userId,
    },
  );

  const stored =
    input.stored as Record<string, unknown>;

  const parsed = growthEntitySchema.safeParse({
    id: stored.id,
    userId: stored.userId,
    schemaVersion: stored.schemaVersion,
    version: stored.version,
    createdAt: stored.createdAt,
    updatedAt: stored.updatedAt,
  });

  if (!parsed.success) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Cannot resolve invalid Growth entity metadata.",
    );
  }

  const current = parsed.data;

  const version = resolveGrowthMutationVersion(
    current.version,
    input.expectedVersion,
    input.changed,
  );

  if (!input.changed) {
    return current;
  }

  const timestamp =
    input.timestamp === undefined
      ? currentGrowthTimestamp()
      : input.timestamp;

  assertCanonicalGrowthTimestamp(timestamp);

  if (timestamp < current.updatedAt) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Growth entity update timestamp precedes its previous update.",
    );
  }

  const candidate = {
    ...current,
    version,
    updatedAt: timestamp,
  };

  const updated =
    growthEntitySchema.safeParse(candidate);

  if (!updated.success) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Cannot construct valid updated Growth entity metadata.",
    );
  }

  assertGrowthStoredEntityIntegrity(
    updated.data,
    {
      documentId: input.documentId,
      userId: input.userId,
    },
  );

  return updated.data;
}
