import "server-only";

import { isDeepStrictEqual } from "node:util";

import type { z } from "zod";

import {
  growthEntitySchema,
} from "@/lib/validation/growth/common";

import type {
  GrowthDomain,
  GrowthCategory,
  GrowthSubcategory,
  GrowthTag,
} from "@/types/growth/organization";

import {
  growthDomainSchema,
  growthCategorySchema,
  growthSubcategorySchema,
  growthTagSchema,
} from "@/lib/validation/growth/organizationDocuments";

import {
  resolveGrowthEntityUpdateMetadata,
} from "@/features/growth/persistence/entityMetadata";

import {
  assertGrowthImmutableMetadata,
  assertGrowthControlledMetadata,
  prepareGrowthEntityDocument,
} from "@/features/growth/persistence/immutableMetadata";

import {
  parseCanonicalGrowthDocument,
} from "@/features/growth/persistence/documentPreparation";

import {
  assertGrowthExpectedVersion,
} from "@/features/growth/shared/concurrency";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  assertCanonicalGrowthTimestamp,
} from "@/lib/firebase/growthTimestamps";

import type {
  GrowthFirestoreObject,
} from "@/lib/firebase/growthSerialization";

/* =========================================================
   Update preparation contracts
========================================================= */

export type GrowthUpdatableOrganizationEntity =
  | GrowthDomain
  | GrowthCategory
  | GrowthSubcategory
  | GrowthTag;

export interface GrowthOrganizationUpdateContext {
  readonly userId: string;

  readonly documentId: string;

  readonly expectedVersion: number;

  readonly timestamp: string;
}

export interface GrowthOrganizationUpdateInput<
  Entity extends GrowthUpdatableOrganizationEntity,
> {
  readonly stored: Readonly<Entity>;

  readonly candidate: Readonly<NoInfer<Entity>>;

  readonly changed: boolean;
}

interface GrowthPreparedUpdateBase<Entity> {
  readonly entity: Readonly<Entity>;

  readonly version: number;
}

export type GrowthPreparedOrganizationUpdate<Entity> =
  | (
      GrowthPreparedUpdateBase<Entity> & {
        readonly changed: true;

        readonly document: GrowthFirestoreObject;
      }
    )
  | (
      GrowthPreparedUpdateBase<Entity> & {
        readonly changed: false;

        readonly document: null;
      }
    );

/* =========================================================
   Shared update preparation
========================================================= */

function prepareUpdate<
  Schema extends z.ZodType<
    GrowthUpdatableOrganizationEntity
  >,
>(
  context: GrowthOrganizationUpdateContext,
  input: GrowthOrganizationUpdateInput<
    GrowthUpdatableOrganizationEntity
  >,
  schema: Schema,
): GrowthPreparedOrganizationUpdate<
  z.output<Schema>
> {
  const {
    stored,
    candidate,
    changed,
  } = input;

  if (typeof context.timestamp !== "string") {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Organization update requires a server timestamp.",
    );
  }

  assertCanonicalGrowthTimestamp(
    context.timestamp,
  );

  const previous = parseCanonicalGrowthDocument(
    stored,
    schema,
  );

  assertGrowthExpectedVersion(
    previous.version,
    context.expectedVersion,
  );

  const previousMetadata = growthEntitySchema.parse({
    id: previous.id,
    userId: previous.userId,
    schemaVersion: previous.schemaVersion,
    version: previous.version,
    createdAt: previous.createdAt,
    updatedAt: previous.updatedAt,
  });

  // Verify authoritative stored identity before preparing
  // any intermediate mutation candidate.
  assertGrowthImmutableMetadata(
    previous,
    previous,
    context.documentId,
    context.userId,
  );

  // Validate only controlled metadata at this stage.
  // An intermediate archive candidate may legitimately
  // contain an archivedAt later than its old updatedAt.
  assertGrowthControlledMetadata(
    {
      id: candidate.id,
      userId: candidate.userId,
      schemaVersion: candidate.schemaVersion,
      version: candidate.version,
      createdAt: candidate.createdAt,
      updatedAt: candidate.updatedAt,
    },
    previousMetadata,
  );

  if (typeof changed !== "boolean") {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid organization update change indicator.",
    );
  }

  const actuallyChanged =
    !isDeepStrictEqual(previous, candidate);

  if (actuallyChanged !== changed) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Organization update change indicator does not match the candidate.",
    );
  }

  const metadata =
    resolveGrowthEntityUpdateMetadata({
      stored: previous,
      documentId: context.documentId,
      userId: context.userId,
      expectedVersion: context.expectedVersion,
      changed,
      timestamp: context.timestamp,
    });

  if (!changed) {
    return {
      entity: previous,
      version: metadata.version,
      changed: false,
      document: null,
    };
  }

  const finalCandidate = {
    ...candidate,
    ...metadata,
  };

  // Validate after applying the trusted update timestamp.
  // This is necessary for archive operations, whose new
  // archivedAt value may exceed the old updatedAt value.
  const entity = parseCanonicalGrowthDocument(
    finalCandidate,
    schema,
  );

  assertGrowthImmutableMetadata(
    previous,
    entity,
    context.documentId,
    context.userId,
  );

  const document = prepareGrowthEntityDocument(
    entity,
    schema,
    metadata,
  );

  return {
    entity,
    version: metadata.version,
    changed: true,
    document,
  };
}

/* =========================================================
   Typed organization update preparation
========================================================= */

export function prepareGrowthDomainUpdate(
  context: GrowthOrganizationUpdateContext,
  input: GrowthOrganizationUpdateInput<GrowthDomain>,
): GrowthPreparedOrganizationUpdate<GrowthDomain> {
  return prepareUpdate(
    context,
    input,
    growthDomainSchema,
  );
}

export function prepareGrowthCategoryUpdate(
  context: GrowthOrganizationUpdateContext,
  input: GrowthOrganizationUpdateInput<GrowthCategory>,
): GrowthPreparedOrganizationUpdate<GrowthCategory> {
  return prepareUpdate(
    context,
    input,
    growthCategorySchema,
  );
}

export function prepareGrowthSubcategoryUpdate(
  context: GrowthOrganizationUpdateContext,
  input: GrowthOrganizationUpdateInput<GrowthSubcategory>,
): GrowthPreparedOrganizationUpdate<GrowthSubcategory> {
  return prepareUpdate(
    context,
    input,
    growthSubcategorySchema,
  );
}

export function prepareGrowthTagUpdate(
  context: GrowthOrganizationUpdateContext,
  input: GrowthOrganizationUpdateInput<GrowthTag>,
): GrowthPreparedOrganizationUpdate<GrowthTag> {
  return prepareUpdate(
    context,
    input,
    growthTagSchema,
  );
}
