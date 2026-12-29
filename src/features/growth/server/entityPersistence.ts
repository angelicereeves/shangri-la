import "server-only";

import type { z } from "zod";

import type {
  Firestore,
  Transaction,
  DocumentReference,
} from "firebase-admin/firestore";

import type {
  GrowthCollectionName,
} from "@/config/growthPersistence";

import type {
  GrowthEntity,
} from "@/types/growth/common";

import {
  growthAdminDocument,
  growthAdminCollection,
} from "@/lib/firebase/growthAdminReferences";

import {
  parseCanonicalGrowthDocument,
  prepareValidatedGrowthDocument,
} from "@/features/growth/persistence/documentPreparation";

import {
  assertGrowthStoredEntityIntegrity,
} from "@/features/growth/persistence/entityIntegrity";

import {
  resolveGrowthEntityUpdateMetadata,
} from "@/features/growth/persistence/entityMetadata";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import { isDeepStrictEqual } from "node:util";

/**
 * Transaction capabilities required by canonical Growth persistence.
 *
 * Native Firebase Admin transactions satisfy this contract.
 * Prepared operations may provide an implementation that defers
 * writes until the authoritative transaction is ready to commit.
 */
export interface GrowthPersistenceTransaction {
  readonly get: Transaction["get"];

  create(
    ...args: Parameters<Transaction["create"]>
  ): void;

  set(
    reference: DocumentReference,
    data: FirebaseFirestore.DocumentData,
  ): void;

  delete(
    ...args: Parameters<Transaction["delete"]>
  ): void;
}

export interface GrowthPersistenceContext<
  TransactionType extends GrowthPersistenceTransaction =
    GrowthPersistenceTransaction,
> {
  readonly userId: string;
  readonly timestamp: string;
  readonly database: Firestore;
  readonly transaction: TransactionType;
}

export interface GrowthLoadedEntity<Entity> {
  readonly reference: DocumentReference;
  readonly entity: Entity;
}

export interface GrowthEntityLoadPolicy {
  readonly purpose?: "target" | "reference";
  readonly archive?: "active" | "archived" | "any";
  readonly expectedVersion?: number;
}

/* =========================================================
   Authoritative entity retrieval
========================================================= */

export async function loadGrowthEntity<
  Schema extends z.ZodType<GrowthEntity>,
>(
  context: GrowthPersistenceContext,
  collectionName: GrowthCollectionName,
  entityId: string,
  schema: Schema,
  policy: GrowthEntityLoadPolicy = {},
): Promise<GrowthLoadedEntity<z.output<Schema>>> {
  const reference = growthAdminDocument(
    context.database,
    context.userId,
    collectionName,
    entityId,
  );

  const snapshot =
    await context.transaction.get(reference);

  if (!snapshot.exists) {
    throw new GrowthDomainError(
      policy.purpose === "reference"
        ? "REFERENCE_NOT_FOUND"
        : "NOT_FOUND",
      "Growth entity does not exist.",
    );
  }

  const entity = parseCanonicalGrowthDocument(
    snapshot.data(),
    schema,
  );

  assertGrowthStoredEntityIntegrity(entity, {
    documentId: entityId,
    userId: context.userId,
  });

  if (
    policy.expectedVersion !== undefined &&
    entity.version !== policy.expectedVersion
  ) {
    throw new GrowthDomainError(
      "VERSION_CONFLICT",
      "Growth entity version has changed.",
    );
  }

  const archived =
    "archivedAt" in entity &&
    entity.archivedAt !== undefined;

  if (policy.archive === "active" && archived) {
    throw new GrowthDomainError(
      policy.purpose === "reference"
        ? "REFERENCE_ARCHIVED"
        : "INVALID_TRANSITION",
      "Growth entity is archived.",
    );
  }

  if (policy.archive === "archived" && !archived) {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "Growth entity is already active.",
    );
  }

  return {
    reference,
    entity,
  };
}

/* =========================================================
   Authoritative collection retrieval
========================================================= */

export async function loadGrowthEntityCollection<
  Schema extends z.ZodType<GrowthEntity>,
>(
  context: GrowthPersistenceContext,
  collectionName: GrowthCollectionName,
  schema: Schema,
): Promise<z.output<Schema>[]> {
  const reference = growthAdminCollection(
    context.database,
    context.userId,
    collectionName,
  );

  const snapshot =
    await context.transaction.get(reference);

  return snapshot.docs.map((document) => {
    const entity = parseCanonicalGrowthDocument(
      document.data(),
      schema,
    );

    assertGrowthStoredEntityIntegrity(entity, {
      documentId: document.id,
      userId: context.userId,
    });

    return entity;
  });
}

/* =========================================================
   Canonical entity creation
========================================================= */

export function stageGrowthEntityCreation<
  Entity extends GrowthEntity,
>(
  context: GrowthPersistenceContext,
  collectionName: GrowthCollectionName,
  candidate: Entity,
  schema: z.ZodType<Entity>,
): Entity {
  assertGrowthStoredEntityIntegrity(candidate, {
    documentId: candidate.id,
    userId: context.userId,
  });

  if (
    candidate.version !== 1 ||
    candidate.createdAt !== context.timestamp ||
    candidate.updatedAt !== context.timestamp
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid Growth creation metadata.",
    );
  }

  const document = prepareValidatedGrowthDocument(
    candidate,
    schema,
  );

  const reference = growthAdminDocument(
    context.database,
    context.userId,
    collectionName,
    candidate.id,
  );

  context.transaction.create(
    reference,
    document,
  );

  return candidate;
}

/* =========================================================
   Canonical entity updates
========================================================= */

export function stageGrowthEntityUpdate<
  Entity extends GrowthEntity,
>(
  context: GrowthPersistenceContext,
  loaded: GrowthLoadedEntity<Entity>,
  candidate: Entity,
  expectedVersion: number,
  schema: z.ZodType<Entity>,
): {
  entity: Entity;
  changed: boolean;
} {
  const stored = loaded.entity;

  if (
    candidate.id !== stored.id ||
    candidate.userId !== stored.userId ||
    candidate.schemaVersion !== stored.schemaVersion ||
    candidate.createdAt !== stored.createdAt ||
    candidate.updatedAt !== stored.updatedAt ||
    candidate.version !== stored.version
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Controlled Growth metadata cannot be modified.",
    );
  }

  const changed = !isDeepStrictEqual(
    stored,
    candidate,
  );

  const metadata =
    resolveGrowthEntityUpdateMetadata({
      stored,
      documentId: loaded.reference.id,
      userId: context.userId,
      expectedVersion,
      changed,
      timestamp: context.timestamp,
    });

  if (!changed) {
    return {
      entity: stored,
      changed: false,
    };
  }

  const entity = {
    ...candidate,
    ...metadata,
  };

  const document = prepareValidatedGrowthDocument(
    entity,
    schema,
  );

  context.transaction.set(
    loaded.reference,
    document,
  );

  return {
    entity,
    changed: true,
  };
}
