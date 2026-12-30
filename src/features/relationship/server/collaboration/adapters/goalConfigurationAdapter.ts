import "server-only";

import { isDeepStrictEqual } from "node:util";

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
  goalReference,
  readGoalSnapshot,
} from "../../resources/adapters/goalAdapterUtilities";

import {
  readScheduleOwnerDate,
} from "../schedule/scheduleOwnerDate";

import {
  collaborativeGoalConfigurationSchema,
  GOAL_CONFIGURATION_OPERATION,
  GOAL_CONFIGURATION_CAPABILITY,
} from "../goals/goalConfigurationPayload";

const editableFields = [
  "title",
  "description",
  "priority",
] as const;

const mutableFields = new Set<string>([
  ...editableFields,
  "version",
  "updatedAt",
  "configurationRevision",
]);

function protectedFields(
  goal: object,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(goal).filter(
      ([key]) => !mutableFields.has(key),
    ),
  );
}

function integrityFailure(): never {
  throw new RelationshipDomainError(
    "INTEGRITY_ERROR",
    "Invalid prepared Goal configuration mutation.",
  );
}

export const goalConfigurationMutationAdapter:
  CollaborativeMutationAdapter = {
    definition: {
      module: "goals",
      resourceType: "goal",
      operation: GOAL_CONFIGURATION_OPERATION,
      requiredCapability: GOAL_CONFIGURATION_CAPABILITY,
    },

    validatePayload(payload) {
      return collaborativeGoalConfigurationSchema.parse(
        payload,
      );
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
        context.operation !==
          GOAL_CONFIGURATION_OPERATION ||
        context.capability !==
          GOAL_CONFIGURATION_CAPABILITY
      ) {
        throw new RelationshipDomainError(
          "PERMISSION_DENIED",
        );
      }

      const {
        expectedVersion,
        updates,
      } = collaborativeGoalConfigurationSchema.parse(
        payload,
      );

      const goalId = context.resource.resourceId;
      const database = getFirebaseAdminFirestore();

      const reference = goalReference(
        context.ownerUserId,
        goalId,
      );

      const snapshot = await transaction.get(reference);

      if (!snapshot.exists) {
        throw new RelationshipDomainError("NOT_FOUND");
      }

      const existing = readGoalSnapshot(
        snapshot,
        context.ownerUserId,
      );

      if (
        !existing ||
        existing.id !== goalId ||
        existing.userId !== context.ownerUserId
      ) {
        return integrityFailure();
      }

      if (existing.archivedAt) {
        throw new RelationshipDomainError("CONFLICT");
      }

      if (existing.version !== expectedVersion) {
        throw new RelationshipDomainError(
          "CONFLICT",
          "The Goal has changed. Refresh before trying again.",
        );
      }

      const effectiveDateKey =
        await readScheduleOwnerDate(
          transaction,
          context.ownerUserId,
          context.occurredAt,
        );

      const [
        { goalOperations },
        { prepareServerGoalOperation },
        {
          GoalConflictError,
          GoalOperationError,
          GoalNotFoundError,
        },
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
            () => goalOperations.updateGoal(
              context.ownerUserId,
              [
                goalId,
                {
                  expectedVersion,
                  input: updates,
                  effectiveDateKey,
                },
              ],
            ),
            {
              goalId,
              allowedChildCollections: [
                "configurationRevisions",
              ],
            },
          );
        } catch (error) {
          if (error instanceof GoalNotFoundError) {
            throw new RelationshipDomainError(
              "NOT_FOUND",
            );
          }

          if (
            error instanceof GoalConflictError ||
            error instanceof GoalOperationError
          ) {
            throw new RelationshipDomainError(
              "CONFLICT",
              "The requested Goal configuration update is unavailable.",
            );
          }

          throw error;
        }
      })();

      const updated = prepared.result;

      if (
        !isDeepStrictEqual(
          protectedFields(existing),
          protectedFields(updated),
        )
      ) {
        return integrityFailure();
      }

      for (const field of editableFields) {
        const requested = updates[field];

        const expected =
          requested === undefined
            ? existing[field]
            : requested === null
              ? undefined
              : requested;

        if (updated[field] !== expected) {
          return integrityFailure();
        }
      }

      const changedFields = editableFields.filter(
        (field) => existing[field] !== updated[field],
      );

      const changed = changedFields.length > 0;
      const titleChanged =
        existing.title !== updated.title;

      const expectedWriteCount = !changed
        ? 0
        : titleChanged
          ? 2
          : 1;

      if (
        prepared.writeCount !== expectedWriteCount ||
        updated.version !==
          existing.version + Number(changed) ||
        updated.configurationRevision !==
          existing.configurationRevision +
            Number(titleChanged)
      ) {
        return integrityFailure();
      }

      if (!changed) {
        if (
          !isDeepStrictEqual(existing, updated)
        ) {
          return integrityFailure();
        }

        return {
          outcome: {
            changed: false,
            change: null,
          },

          apply() {
            // No Goal writes for unchanged configuration.
          },
        };
      }

      return {
        outcome: {
          changed: true,
          change: {
            actionLabel: "Updated Goal configuration",
            resourceTitle: updated.title,
            changedFields: [...changedFields],
          },
        },

        apply(targetTransaction) {
          prepared.apply(targetTransaction);
        },
      };
    },
  };
