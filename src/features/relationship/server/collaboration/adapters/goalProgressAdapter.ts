import "server-only";

import { createHash } from "node:crypto";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  RelationshipDomainError,
} from "../../../shared/relationshipError";

import type {
  CollaborativeMutationAdapter,
} from "../collaborativeMutationAdapter";

import {
  readScheduleOwnerDate,
} from "../schedule/scheduleOwnerDate";

import {
  collaborativeGoalProgressSchemas,
  type CollaborativeGoalProgressType,
} from "../goals/goalProgressPayloads";

const operationDefinitions = {
  create: {
    operation: "progress.add",
    capability: "progress.add",
    actionLabel: "Recorded Goal progress",
  },
  correct: {
    operation: "progress.correct",
    capability: "history.edit",
    actionLabel: "Corrected Goal progress",
  },
  void: {
    operation: "progress.void",
    capability: "history.edit",
    actionLabel: "Voided Goal progress",
  },
  restore: {
    operation: "progress.restore",
    capability: "history.edit",
    actionLabel: "Restored Goal progress",
  },
} as const;

/**
 * Scope the internal Goal operation identity to the actor
 * and collaborative request, rather than accepting an
 * arbitrary operation ID from the recipient.
 */
function createGoalOperationId(
  actorUserId: string,
  mutationId: string,
): string {
  return createHash("sha256")
    .update(JSON.stringify([
      "relationship-goal-progress",
      actorUserId,
      mutationId,
    ]))
    .digest("hex")
    .slice(0, 32);
}

function createGoalProgressAdapter(
  type: CollaborativeGoalProgressType,
): CollaborativeMutationAdapter {
  const definition = operationDefinitions[type];
  const schema = collaborativeGoalProgressSchemas[type];

  return {
    definition: {
      module: "goals",
      resourceType: "goal",
      operation: definition.operation,
      requiredCapability: definition.capability,
    },

    validatePayload(payload) {
      return schema.parse(payload);
    },

    async prepareMutation(
      transaction,
      context,
      payload,
    ) {
      if (
        context.resource.module !== "goals" ||
        context.resource.resourceType !== "goal" ||
        context.resource.ownerUserId !==
          context.ownerUserId ||
        context.actorUserId === context.ownerUserId ||
        context.operation !== definition.operation ||
        context.capability !== definition.capability
      ) {
        throw new RelationshipDomainError(
          "PERMISSION_DENIED",
        );
      }

      const parsed = schema.parse(payload);

      const {
        expectedGoalVersion,
        ...progressInput
      } = parsed;

      const database = getFirebaseAdminFirestore();

      const asOfDateKey = await readScheduleOwnerDate(
        transaction,
        context.ownerUserId,
        context.occurredAt,
      );

      const goalId = context.resource.resourceId;

      const operationId = createGoalOperationId(
        context.actorUserId,
        context.mutationId,
      );

      const [
        { goalOperations },
        { prepareServerGoalOperation },
        { GoalConflictError, GoalOperationError },
      ] = await Promise.all([
        import("@/services/server/goalOperations"),
        import("@/services/server/goalTransaction"),
        import("@/services/goalService"),
      ]);

      const prepared = await (async () => {
        try {
          return await prepareServerGoalOperation(
            database,
            transaction,
            context.ownerUserId,
            () => goalOperations.persistGoalProgress(
              context.ownerUserId,
              [
                goalId,
                type,
                {
                  expectedGoalVersion,
                  asOfDateKey,
                  input: {
                    ...progressInput,
                    goalId,
                    operationId,
                  },
                },
              ],
            ),
            {
              goalId,
              allowedChildCollections: [
                "progressRecords",
                "progressRevisions",
                "historyEvents",
              ],
            },
          );
        } catch (error) {
          if (error instanceof GoalConflictError) {
            throw new RelationshipDomainError(
              "CONFLICT",
              "The Goal has changed. Refresh before trying again.",
            );
          }

          if (error instanceof GoalOperationError) {
            throw new RelationshipDomainError(
              "CONFLICT",
              "The requested Goal progress operation is unavailable.",
            );
          }

          throw error;
        }
      })();

      if (
        prepared.writeCount !== 4 ||
        prepared.result.goal.id !== goalId ||
        prepared.result.goal.userId !==
          context.ownerUserId ||
        prepared.result.record.goalId !== goalId ||
        prepared.result.record.userId !==
          context.ownerUserId
      ) {
        throw new RelationshipDomainError(
          "INTEGRITY_ERROR",
          "Invalid prepared Goal progress mutation.",
        );
      }

      return {
        outcome: {
          changed: true,
          change: {
            actionLabel: definition.actionLabel,
            resourceTitle: prepared.result.goal.title,
            changedFields: ["progress", "progressHistory"],
          },
        },

        apply(targetTransaction) {
          prepared.apply(targetTransaction);
        },
      };
    },
  };
}

export const goalProgressMutationAdapters = [
  createGoalProgressAdapter("create"),
  createGoalProgressAdapter("correct"),
  createGoalProgressAdapter("void"),
  createGoalProgressAdapter("restore"),
] as const;
