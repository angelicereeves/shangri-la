import "server-only";

import type {
  Firestore,
  Transaction,
} from "firebase-admin/firestore";

import { COLLECTIONS } from "@/config/database";

import type {
  GrowthCollectionName,
} from "@/config/growthPersistence";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  createGrowthWriteAuthorization,
} from "./growthWriteScope";

import {
  createGrowthTransactionStaging,
} from "./growthTransactionStaging";

import type {
  GrowthSimpleConfigurationResourceType,
} from "./growthSimpleConfigurationPayload";

const RESOURCE_COLLECTIONS = Object.freeze({
  interest: COLLECTIONS.GROWTH_INTERESTS,

  "development-area":
    COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,

  "career-direction":
    COLLECTIONS.GROWTH_CAREER_DIRECTIONS,

  "career-role":
    COLLECTIONS.GROWTH_CAREER_ROLES,
} satisfies Record<
  GrowthSimpleConfigurationResourceType,
  GrowthCollectionName
>);

export function resolveGrowthSimpleConfigurationCollection(
  resourceType: GrowthSimpleConfigurationResourceType,
): GrowthCollectionName {
  if (
    typeof resourceType !== "string" ||
    !Object.hasOwn(RESOURCE_COLLECTIONS, resourceType)
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Unsupported collaborative Growth configuration resource.",
    );
  }

  return RESOURCE_COLLECTIONS[resourceType];
}

export interface GrowthSimpleConfigurationScopeInput {
  readonly database: Firestore;
  readonly transaction: Transaction;
  readonly ownerUserId: string;
  readonly resourceType: GrowthSimpleConfigurationResourceType;
  readonly entityId: string;
}

/**
 * Restricts collaborative presentation mutations to one
 * canonical owner-controlled Growth entity.
 *
 * Existing associations remain unchanged. Organization,
 * tags, skills, paths, career history and unrelated entities
 * remain outside the authorized transaction scope.
 *
 * Growth operation receipts are persisted separately.
 */
export function createGrowthSimpleConfigurationScope(
  input: GrowthSimpleConfigurationScopeInput,
) {
  const {
    database,
    transaction,
    ownerUserId,
    resourceType,
    entityId,
  } = input;

  const collection =
    resolveGrowthSimpleConfigurationCollection(
      resourceType,
    );

  const authorizeWrite =
    createGrowthWriteAuthorization(
      database,
      {
        ownerUserId,
        documents: [
          {
            collection,
            documentId: entityId,
            kind: "set",
          },
        ],
      },
    );

  return createGrowthTransactionStaging({
    database,
    transaction,
    authorizeWrite,

    readScope: {
      ownerUserId,

      documents: [
        {
          collection,
          documentId: entityId,
        },
      ],

      queries: [],
    },
  });
}
