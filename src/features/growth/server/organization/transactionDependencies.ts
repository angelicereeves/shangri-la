import "server-only";

import {
  COLLECTIONS,
} from "@/config/database";

import type {
  GrowthOwnerReadableCollection,
} from "@/config/growthPersistence";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  newGrowthAdminDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  currentGrowthTimestamp,
} from "@/lib/firebase/growthTimestamps";

import {
  isGrowthOrganizationCreateOperation,
} from "@/lib/validation/growth/organizationOperations";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import type {
  GrowthOrganizationCreateOperation,
} from "@/types/growth/organizationOperations";

import type {
  GrowthOrganizationTransactionDependencies,
} from "./transactionContracts";

/* =========================================================
   Organization creation persistence destinations
========================================================= */

type GrowthOrganizationCreationCollection =
  | typeof COLLECTIONS.GROWTH_DOMAINS
  | typeof COLLECTIONS.GROWTH_CATEGORIES
  | typeof COLLECTIONS.GROWTH_TAGS;

const CREATION_COLLECTIONS = Object.freeze({
  "organization.createDomain":
    COLLECTIONS.GROWTH_DOMAINS,

  "organization.createCategory":
    COLLECTIONS.GROWTH_CATEGORIES,

  "organization.createSubcategory":
    COLLECTIONS.GROWTH_CATEGORIES,

  "organization.createTag":
    COLLECTIONS.GROWTH_TAGS,
} as const satisfies Record<
  GrowthOrganizationCreateOperation,
  GrowthOrganizationCreationCollection &
    GrowthOwnerReadableCollection
>);

/* =========================================================
   Creation collection resolution
========================================================= */

/**
 * Resolves the authoritative persistence destination
 * for a supported organization creation operation.
 *
 * Categories and subcategories intentionally share
 * the same collection.
 */
export function resolveGrowthOrganizationCreationCollection(
  operationType: GrowthOrganizationCreateOperation,
): GrowthOrganizationCreationCollection {
  if (
    !isGrowthOrganizationCreateOperation(operationType)
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Unsupported organization creation operation.",
    );
  }

  return CREATION_COLLECTIONS[operationType];
}

/* =========================================================
   Default production transaction dependencies
========================================================= */

/**
 * Creates the default server-owned dependencies used
 * by organization mutation services.
 *
 * Firebase Admin initialization is deferred until
 * this factory is invoked.
 *
 * Entity identifier allocation constructs a new
 * document reference without writing a document.
 *
 * The transaction runner determines when timestamps
 * and entity identifiers are allocated.
 */
export function createGrowthOrganizationTransactionDependencies():
  GrowthOrganizationTransactionDependencies {
  const database = getFirebaseAdminFirestore();

  return Object.freeze({
    database,

    createTimestamp: () =>
      currentGrowthTimestamp(),

    generateEntityId: (
      userId: string,
      operationType: GrowthOrganizationCreateOperation,
    ): string => {
      const collection =
        resolveGrowthOrganizationCreationCollection(
          operationType,
        );

      return newGrowthAdminDocument(
        database,
        userId,
        collection,
      ).id;
    },
  });
}
