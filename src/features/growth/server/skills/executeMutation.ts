import "server-only";

import type {
  Firestore,
} from "firebase-admin/firestore";

import { assertGrowthMutationTarget } from "@/features/growth/shared/mutationTarget";
import { COLLECTIONS } from "@/config/database";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  growthAdminOperationReceiptDocument,
  newGrowthAdminDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  currentGrowthTimestamp,
} from "@/lib/firebase/growthTimestamps";

import {
  growthUserIdSchema,
  growthEntityIdSchema,
} from "@/lib/validation/growth/primitives";

import {
  growthEntityMutationResultSchema,
} from "@/lib/validation/growth/operations";

import {
  parseGrowthSkillRequest,
} from "@/lib/validation/growth/skillDispatch";

import {
  findGrowthMutationResultSchema,
} from "@/lib/validation/growth/mutationResultRegistry";

import {
  createGrowthRequestFingerprint,
} from "@/features/growth/persistence/requestFingerprint";

import {
  resolveGrowthStoredOperationReceipt,
  assertNoGrowthOperationReceiptConflict,
  createGrowthOperationReceipt,
} from "@/features/growth/persistence/operationReceipts";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  executeGrowthSkillDefinition,
} from "./skillMutations";

import type {
  GrowthSkillMutationResult,
} from "./skillMutations";

import {
  executeGrowthAssessmentMutation,
} from "./assessmentMutations";

import type {
  GrowthPersistenceContext,
} from "../entityPersistence";

export interface GrowthSkillTransactionDependencies {
  readonly database: Firestore;
  readonly createTimestamp: () => string;
}

export function createGrowthSkillTransactionDependencies():
  GrowthSkillTransactionDependencies {
  return {
    database: getFirebaseAdminFirestore(),
    createTimestamp: currentGrowthTimestamp,
  };
}

function requireGeneratedId(
  value: string | undefined,
): string {
  const result =
    growthEntityIdSchema.safeParse(value);

  if (!result.success) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid generated Growth identifier.",
    );
  }

  return result.data;
}

export async function executeGrowthSkillMutation(
  input: {
    readonly userId: string;
    readonly request: unknown;
  },
  dependencies: GrowthSkillTransactionDependencies,
): Promise<GrowthSkillMutationResult> {
  const owner =
    growthUserIdSchema.safeParse(input.userId);

  if (!owner.success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid Growth user identifier.",
    );
  }

  const userId = owner.data;

  const request =
    parseGrowthSkillRequest(input.request);

  const requestFingerprint =
    createGrowthRequestFingerprint(
      request.operationType,
      request.payload,
    );

  const database = dependencies.database;

  const resultSchema =
    findGrowthMutationResultSchema(
      request.operationType,
    );

  if (!resultSchema) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Skill result contract is missing.",
    );
  }

  const receiptReference =
    growthAdminOperationReceiptDocument(
      database,
      userId,
      request.operationId,
    );

  /*
   * Allocate identifiers once so transaction retries
   * reuse the same authoritative identifiers.
   */

  const skillId =
    request.operationType === "skill.createSkill"
      ? newGrowthAdminDocument(
          database,
          userId,
          COLLECTIONS.GROWTH_SKILLS,
        ).id
      : undefined;

  const assessmentId =
    request.operationType === "skill.recordAssessment"
      ? newGrowthAdminDocument(
          database,
          userId,
          COLLECTIONS.GROWTH_SKILL_ASSESSMENTS,
        ).id
      : undefined;

  const revisionId =
    request.operationType === "skill.recordAssessment" ||
    request.operationType === "skill.correctAssessment" ||
    request.operationType === "skill.voidAssessment" ||
    request.operationType === "skill.restoreAssessment"
      ? newGrowthAdminDocument(
          database,
          userId,
          COLLECTIONS.GROWTH_RECORD_REVISIONS,
        ).id
      : undefined;

  return database.runTransaction(
    async (transaction) => {
      const receiptSnapshot =
        await transaction.get(receiptReference);

      const resolution =
        resolveGrowthStoredOperationReceipt(
          receiptSnapshot.exists
            ? receiptSnapshot.data()
            : undefined,
          {
            userId,
            operationId: request.operationId,
            operationType: request.operationType,
            requestFingerprint,
          },
          findGrowthMutationResultSchema,
        );

      assertNoGrowthOperationReceiptConflict(
        resolution,
      );

      if (resolution.state === "replay") {
        const replay = growthEntityMutationResultSchema.parse(
          resolution.result,
        );
        assertGrowthMutationTarget(request.operationType, request.payload, replay);
        return replay;
      }

      // Refresh the trusted timestamp for each transaction
      // attempt while preserving generated identifiers.
      const timestamp =
        dependencies.createTimestamp();

      const context: GrowthPersistenceContext = {
        database,
        transaction,
        userId,
        timestamp,
      };

      let result: GrowthSkillMutationResult;

      switch (request.operationType) {
        case "skill.createSkill":
        case "skill.updateSkill":
        case "skill.archiveSkill":
        case "skill.restoreSkill":
          result =
            await executeGrowthSkillDefinition(
              context,
              request,
              () => requireGeneratedId(skillId),
            );

          break;

        case "skill.recordAssessment":
        case "skill.correctAssessment":
        case "skill.voidAssessment":
        case "skill.restoreAssessment":
          result =
            await executeGrowthAssessmentMutation(
              context,
              request,
              {
                assessmentId,
                revisionId:
                  requireGeneratedId(revisionId),
              },
            );

          break;
      }

      const validated =
        growthEntityMutationResultSchema.safeParse(
          result,
        );

      if (
        !validated.success ||
        !resultSchema.safeParse(result).success
      ) {
        throw new GrowthDomainError(
          "INTEGRITY_ERROR",
          "Invalid skill mutation result.",
        );
      }

      assertGrowthMutationTarget(request.operationType, request.payload, validated.data);

      const receipt =
        createGrowthOperationReceipt(
          {
            userId,
            operationId: request.operationId,
            operationType: request.operationType,
            requestFingerprint,
            result: validated.data,
            completedAt: timestamp,
          },
          resultSchema,
        );

      transaction.create(
        receiptReference,
        receipt,
      );

      return validated.data;
    },
  );
}
