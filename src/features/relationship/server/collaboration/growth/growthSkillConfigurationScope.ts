import "server-only";

import type {
  Firestore,
  Transaction,
} from "firebase-admin/firestore";

import { COLLECTIONS } from "@/config/database";

import {
  createGrowthWriteAuthorization,
} from "./growthWriteScope";

import {
  createGrowthTransactionStaging,
} from "./growthTransactionStaging";

export interface GrowthSkillConfigurationScopeInput {
  readonly database: Firestore;
  readonly transaction: Transaction;
  readonly ownerUserId: string;
  readonly skillId: string;
}

/**
 * Restricts collaborative Skill presentation mutations
 * to one canonical owner-controlled Skill document.
 *
 * Organization, tags, dependencies, assessments and
 * unrelated Growth records remain outside this scope.
 *
 * Operation receipts are handled separately by the
 * transaction-bound Growth receipt infrastructure.
 */
export function createGrowthSkillConfigurationScope(
  input: GrowthSkillConfigurationScopeInput,
) {
  const {
    database,
    transaction,
    ownerUserId,
    skillId,
  } = input;

  const authorizeWrite =
    createGrowthWriteAuthorization(
      database,
      {
        ownerUserId,
        documents: [
          {
            collection: COLLECTIONS.GROWTH_SKILLS,
            documentId: skillId,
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
          collection: COLLECTIONS.GROWTH_SKILLS,
          documentId: skillId,
        },
      ],

      queries: [],
    },
  });
}
