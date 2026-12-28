import "server-only";

import type { z } from "zod";

import type {
  DocumentSnapshot,
  Transaction,
} from "firebase-admin/firestore";

import type {
  GrowthEntity,
} from "@/types/growth/common";

import type {
  RelationshipResourceReference,
  ResourceDefinition,
} from "@/types/relationship/resources";

import type {
  GrowthCollectionName,
} from "@/config/growthPersistence";

import {
  COLLECTIONS,
} from "@/config/database";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  growthAdminCollection,
  growthAdminDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  parseCanonicalGrowthDocument,
} from "@/features/growth/persistence/documentPreparation";

import {
  assertGrowthStoredEntityIntegrity,
} from "@/features/growth/persistence/entityIntegrity";

import {
  growthEntityIdSchema,
  growthUserIdSchema,
} from "@/lib/validation/growth/primitives";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  resourceIntegrityFailure,
} from "./adapterUtilities";

export const GROWTH_SHAREABLE_COLLECTIONS = Object.freeze({
  skill: COLLECTIONS.GROWTH_SKILLS,
  "learning-item": COLLECTIONS.GROWTH_LEARNING_ITEMS,
  path: COLLECTIONS.GROWTH_PATHS,
  interest: COLLECTIONS.GROWTH_INTERESTS,
  "development-area": COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
  "career-direction": COLLECTIONS.GROWTH_CAREER_DIRECTIONS,
  "career-role": COLLECTIONS.GROWTH_CAREER_ROLES,
} as const satisfies Record<string, GrowthCollectionName>);

export type GrowthShareableResourceType =
  keyof typeof GROWTH_SHAREABLE_COLLECTIONS;

export type GrowthShareableCollection =
  (typeof GROWTH_SHAREABLE_COLLECTIONS)[
    GrowthShareableResourceType
  ];

export function resolveGrowthShareableCollection(
  resourceType: unknown,
): GrowthShareableCollection {
  if (
    typeof resourceType !== "string" ||
    !Object.hasOwn(
      GROWTH_SHAREABLE_COLLECTIONS,
      resourceType,
    )
  ) {
    return resourceIntegrityFailure();
  }

  return GROWTH_SHAREABLE_COLLECTIONS[
    resourceType as GrowthShareableResourceType
  ];
}

export function assertGrowthAdapterReference(
  definition: ResourceDefinition,
  reference: RelationshipResourceReference,
): void {
  if (
    definition.module !== "growth" ||
    reference.module !== "growth" ||
    reference.resourceType !== definition.resourceType ||
    !growthUserIdSchema.safeParse(
      reference.ownerUserId,
    ).success ||
    !growthEntityIdSchema.safeParse(
      reference.resourceId,
    ).success
  ) {
    return resourceIntegrityFailure();
  }

  resolveGrowthShareableCollection(
    reference.resourceType,
  );
}

export function growthResourceCollection(
  ownerUserId: string,
  resourceType: GrowthShareableResourceType,
) {
  if (
    !growthUserIdSchema.safeParse(
      ownerUserId,
    ).success
  ) {
    return resourceIntegrityFailure();
  }

  return growthAdminCollection(
    getFirebaseAdminFirestore(),
    ownerUserId,
    resolveGrowthShareableCollection(resourceType),
  );
}

export function readGrowthResourceSnapshot<
  Schema extends z.ZodType<GrowthEntity>,
>(
  snapshot: DocumentSnapshot,
  ownerUserId: string,
  schema: Schema,
): z.output<Schema> | null {
  if (
    !growthUserIdSchema.safeParse(
      ownerUserId,
    ).success ||
    !growthEntityIdSchema.safeParse(
      snapshot.id,
    ).success
  ) {
    return resourceIntegrityFailure();
  }

  if (!snapshot.exists) {
    return null;
  }

  try {
    const entity = parseCanonicalGrowthDocument(
      snapshot.data(),
      schema,
    );

    assertGrowthStoredEntityIntegrity(entity, {
      documentId: snapshot.id,
      userId: ownerUserId,
    });

    return entity;
  } catch (error) {
    if (error instanceof GrowthDomainError) {
      return resourceIntegrityFailure();
    }

    throw error;
  }
}

export async function readGrowthResourceEntity<
  Schema extends z.ZodType<GrowthEntity>,
>(
  transaction: Transaction,
  definition: ResourceDefinition,
  reference: RelationshipResourceReference,
  schema: Schema,
): Promise<z.output<Schema> | null> {
  assertGrowthAdapterReference(
    definition,
    reference,
  );

  const document = growthAdminDocument(
    getFirebaseAdminFirestore(),
    reference.ownerUserId,
    resolveGrowthShareableCollection(
      reference.resourceType,
    ),
    reference.resourceId,
  );

  const snapshot = await transaction.get(document);

  if (snapshot.id !== reference.resourceId) {
    return resourceIntegrityFailure();
  }

  return readGrowthResourceSnapshot(
    snapshot,
    reference.ownerUserId,
    schema,
  );
}
