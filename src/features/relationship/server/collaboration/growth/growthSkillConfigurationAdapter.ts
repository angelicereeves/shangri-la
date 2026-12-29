import "server-only";

import { getFirebaseAdminFirestore } from "@/lib/firebase/admin";

import { COLLECTIONS } from "@/config/database";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  loadGrowthEntity,
} from "@/features/growth/server/entityPersistence";

import {
  executeGrowthSkillDefinition,
} from "@/features/growth/server/skills/skillMutations";

import {
  parseCanonicalGrowthDocument,
} from "@/features/growth/persistence/documentPreparation";

import {
  growthSkillSchema,
} from "@/lib/validation/growth/skills";

import {
  GROWTH_SKILL_REQUEST_SCHEMAS,
} from "@/lib/validation/growth/skillMutations";

import type {
  CollaborativeMutationAdapter,
} from "../collaborativeMutationAdapter";

import {
  GROWTH_SKILL_CONFIGURATION_OPERATION,
  GROWTH_SKILL_CONFIGURATION_CAPABILITY,
  collaborativeGrowthSkillConfigurationSchema,
} from "./growthSkillConfigurationPayload";

import {
  createGrowthSkillConfigurationScope,
} from "./growthSkillConfigurationScope";

import {
  assertGrowthSkillConfigurationIntegrity,
} from "./growthSkillConfigurationIntegrity";

import {
  createGrowthCollaborativeMutationIdentity,
} from "./growthMutationIdentity";

import {
  prepareGrowthOperationReceipt,
} from "./growthReceiptPersistence";

import {
  withCollaborativeGrowthErrors,
} from "./growthErrorTranslation";

function integrityFailure(): never {
  throw new GrowthDomainError(
    "INTEGRITY_ERROR",
    "Invalid collaborative Skill configuration mutation.",
  );
}

export const growthSkillConfigurationAdapter:
  CollaborativeMutationAdapter = {
    definition: {
      module: "growth",
      resourceType: "skill",
      operation: GROWTH_SKILL_CONFIGURATION_OPERATION,
      requiredCapability:
        GROWTH_SKILL_CONFIGURATION_CAPABILITY,
    },

    validatePayload(payload) {
      return collaborativeGrowthSkillConfigurationSchema.parse(
        payload,
      );
    },

    async prepareMutation(
      transaction,
      context,
      payload,
    ) {
      return withCollaborativeGrowthErrors(async () => {
        if (
          context.resource.module !== "growth" ||
          context.resource.resourceType !== "skill" ||
          context.resource.ownerUserId !== context.ownerUserId ||
          context.actorUserId === context.ownerUserId ||
          context.operation !==
            GROWTH_SKILL_CONFIGURATION_OPERATION ||
          context.capability !==
            GROWTH_SKILL_CONFIGURATION_CAPABILITY
        ) {
          integrityFailure();
        }

        const configuration =
          collaborativeGrowthSkillConfigurationSchema.parse(
            payload,
          );

        const database = getFirebaseAdminFirestore();

        const skillId = context.resource.resourceId;

        const identity =
          createGrowthCollaborativeMutationIdentity({
            actorUserId: context.actorUserId,
            ownerUserId: context.ownerUserId,
            mutationId: context.mutationId,
          });

        const request =
          GROWTH_SKILL_REQUEST_SCHEMAS[
            "skill.updateSkill"
          ].parse({
            operationId: identity.operationId,
            operationType: "skill.updateSkill",

            payload: {
              entityId: skillId,
              expectedVersion:
                configuration.expectedVersion,
              changes: configuration.updates,
            },
          });

        const staging =
          createGrowthSkillConfigurationScope({
            database,
            transaction,
            ownerUserId: context.ownerUserId,
            skillId,
          });

        const canonicalContext = {
          database,
          transaction: staging.transaction,
          userId: context.ownerUserId,
          timestamp: context.occurredAt,
        };

        const loaded = await loadGrowthEntity(
          canonicalContext,
          COLLECTIONS.GROWTH_SKILLS,
          skillId,
          growthSkillSchema,
          {
            archive: "active",
            expectedVersion:
              configuration.expectedVersion,
          },
        );

        const result =
          await executeGrowthSkillDefinition(
            canonicalContext,
            request,
            () => integrityFailure(),
          );

        const prepared = staging.prepare();

        const writes = prepared.inspect();

        if (
          writes.length > 1 ||
          (
            writes.length === 1 &&
            writes[0].kind !== "set"
          )
        ) {
          integrityFailure();
        }

        const proposed =
          writes.length === 0
            ? loaded.entity
            : parseCanonicalGrowthDocument(
                writes[0].data,
                growthSkillSchema,
              );

        const verified =
          assertGrowthSkillConfigurationIntegrity({
            stored: loaded.entity,
            proposed,
            updates: configuration.updates,
            timestamp: context.occurredAt,
            result,
            writeCount: prepared.writeCount,
          });

        const receipt =
          await prepareGrowthOperationReceipt({
            database,
            transaction,
            context,
            operationType: request.operationType,
            payload: request.payload,
            result,
          });

        return {
          outcome: verified.changed
            ? {
                changed: true,
                change: {
                  actionLabel:
                    "Updated Skill configuration",
                  resourceTitle: proposed.title,
                  changedFields: [
                    ...verified.changedFields,
                  ],
                },
              }
            : {
                changed: false,
                change: null,
              },

          apply(targetTransaction) {
            prepared.apply(targetTransaction);
          },

          persistReceipt(targetTransaction) {
            receipt.persist(targetTransaction);
          },
        };
      });
    },
  };
