import "server-only";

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
  collaborativeGoalChildSchemas,
  GOAL_CHILD_MANAGE_CAPABILITY,
  GOAL_CHILD_PROGRESS_CAPABILITY,
  type CollaborativeGoalChildOperation,
} from "../goals/goalChildPayloads";

const definitions = {
  milestoneCreate: {
    operation: "milestone.create",
    capability: GOAL_CHILD_MANAGE_CAPABILITY,
    actionLabel: "Created Goal milestone",
    changedFields: ["milestones"],
  },
  milestoneEdit: {
    operation: "milestone.edit",
    capability: GOAL_CHILD_MANAGE_CAPABILITY,
    actionLabel: "Edited Goal milestone",
    changedFields: ["milestones"],
  },
  milestoneTransition: {
    operation: "milestone.transition",
    capability: GOAL_CHILD_PROGRESS_CAPABILITY,
    actionLabel: "Updated Goal milestone status",
    changedFields: ["milestones", "progress"],
  },
  milestoneReorder: {
    operation: "milestone.reorder",
    capability: GOAL_CHILD_MANAGE_CAPABILITY,
    actionLabel: "Reordered Goal milestones",
    changedFields: ["milestones"],
  },
  actionCreate: {
    operation: "action.create",
    capability: GOAL_CHILD_MANAGE_CAPABILITY,
    actionLabel: "Created Goal action",
    changedFields: ["actions"],
  },
  actionEdit: {
    operation: "action.edit",
    capability: GOAL_CHILD_MANAGE_CAPABILITY,
    actionLabel: "Edited Goal action",
    changedFields: ["actions"],
  },
  actionTransition: {
    operation: "action.transition",
    capability: GOAL_CHILD_PROGRESS_CAPABILITY,
    actionLabel: "Updated Goal action status",
    changedFields: ["actions", "progress"],
  },
  actionReorder: {
    operation: "action.reorder",
    capability: GOAL_CHILD_MANAGE_CAPABILITY,
    actionLabel: "Reordered Goal actions",
    changedFields: ["actions"],
  },
} as const;

export function createGoalChildMutationAdapter(
  type: CollaborativeGoalChildOperation,
): CollaborativeMutationAdapter {
  const definition = definitions[type];
  const schema = collaborativeGoalChildSchemas[type];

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

    async prepareMutation(transaction, context, payload) {
      if (
        context.resource.module !== "goals" ||
        context.resource.resourceType !== "goal" ||
        context.resource.ownerUserId !== context.ownerUserId ||
        context.actorUserId === context.ownerUserId ||
        context.operation !== definition.operation ||
        context.capability !== definition.capability
      ) {
        throw new RelationshipDomainError(
          "PERMISSION_DENIED",
        );
      }

      const parsedPayload = schema.parse(payload);

      const isMilestone = type.startsWith("milestone");
      const isReorder = type.endsWith("Reorder");
      const isCreate = type.endsWith("Create");

      const childCollection =
        isMilestone ? "milestones" : "actions";

      const database = getFirebaseAdminFirestore();

      const goalId = context.resource.resourceId;

      const effectiveDateKey = await readScheduleOwnerDate(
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

      const schemas = collaborativeGoalChildSchemas;
      const owner = context.ownerUserId;

      const execute = async () => {
        switch (type) {
          case "milestoneCreate": {
            const parsed =
              schemas.milestoneCreate.parse(payload);

            return goalOperations.createGoalMilestone(
              owner,
              [
                goalId,
                {
                  ...parsed,
                  effectiveDateKey,
                  input: {
                    ...parsed.input,
                    goalId,
                  },
                },
              ],
            );
          }

          case "actionCreate": {
            const parsed =
              schemas.actionCreate.parse(payload);

            return goalOperations.createGoalAction(
              owner,
              [
                goalId,
                {
                  ...parsed,
                  effectiveDateKey,
                  input: {
                    ...parsed.input,
                    goalId,
                  },
                },
              ],
            );
          }

          case "milestoneEdit":
          case "actionEdit": {
            const {
              updates,
              ...parsed
            } = schemas[type].parse(payload);

            const operation =
              type === "milestoneEdit"
                ? goalOperations.mutateGoalMilestone
                : goalOperations.mutateGoalAction;

            return operation(owner, [
              goalId,
              {
                ...parsed,
                effectiveDateKey,
                input: {
                  operation: "edit",
                  changes: updates,
                },
              },
            ]);
          }

          case "milestoneTransition":
          case "actionTransition": {
            const {
              transition,
              ...parsed
            } = schemas[type].parse(payload);

            const operation =
              type === "milestoneTransition"
                ? goalOperations.mutateGoalMilestone
                : goalOperations.mutateGoalAction;

            return operation(owner, [
              goalId,
              {
                ...parsed,
                effectiveDateKey,
                input: {
                  operation: transition,
                },
              },
            ]);
          }

          case "milestoneReorder":
          case "actionReorder": {
            const parsed = schemas[type].parse(payload);

            return goalOperations.reorderGoalChildren(
              owner,
              [
                goalId,
                {
                  ...parsed,
                  kind:
                    type === "milestoneReorder"
                      ? "milestone"
                      : "action",
                },
              ],
            );
          }
        }
      };

      const prepared = await (async () => {
        try {
          return await prepareServerGoalOperation(
            database,
            transaction,
            owner,
            execute,
            {
              goalId,
              allowedChildCollections: isReorder
                ? [childCollection]
                : [
                    childCollection,
                    "structuralRevisions",
                    "measurementRevisions",
                    "configurationRevisions",
                    "historyEvents",
                    "derivationEvidence",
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
              "The requested Goal child operation is unavailable.",
            );
          }

          throw error;
        }
      })();

      const result = prepared.result;

      const goal =
        "goal" in result ? result.goal : result;

      const changed = prepared.writeCount > 0;

      function integrityFailure(): never {
        throw new RelationshipDomainError(
          "INTEGRITY_ERROR",
          "Invalid prepared Goal child mutation.",
        );
      }

      if (
        goal.id !== goalId ||
        goal.userId !== owner ||
        goal.archivedAt !== undefined ||
        goal.version !==
          parsedPayload.expectedGoalVersion + Number(changed)
      ) {
        return integrityFailure();
      }

      if ("entity" in result) {
        const entity = result.entity;

        if (
          isReorder ||
          result.changed !== changed ||
          entity.userId !== owner ||
          entity.goalId !== goalId ||
          entity.archivedAt !== undefined
        ) {
          return integrityFailure();
        }

        if (isCreate) {
          if (
            !changed ||
            entity.version !== 1 ||
            entity.description !== undefined ||
            entity.notes !== undefined ||
            (
              "successCriteria" in entity &&
              entity.successCriteria !== undefined
            )
          ) {
            return integrityFailure();
          }
        } else {
          if (
            !("entityId" in parsedPayload) ||
            entity.id !== parsedPayload.entityId ||
            entity.version !==
              parsedPayload.expectedVersion + Number(changed)
          ) {
            return integrityFailure();
          }
        }

        if (
          changed &&
          (
            prepared.writeCount < 2 ||
            prepared.writeCount > 7
          )
        ) {
          return integrityFailure();
        }
      } else {
        if (
          !isReorder ||
          !("orderedIds" in parsedPayload) ||
          (
            changed &&
            (
              prepared.writeCount < 2 ||
              prepared.writeCount >
                parsedPayload.orderedIds.length + 1
            )
          )
        ) {
          return integrityFailure();
        }
      }

      if (!changed) {
        return {
          outcome: {
            changed: false,
            change: null,
          },

          apply() {
            // No writes for unchanged operations.
          },
        };
      }

      return {
        outcome: {
          changed: true,
          change: {
            actionLabel: definition.actionLabel,
            resourceTitle: goal.title,
            changedFields: [...definition.changedFields],
          },
        },

        apply(targetTransaction) {
          prepared.apply(targetTransaction);
        },
      };
    },
  };
}

export const goalChildMutationAdapters = [
  createGoalChildMutationAdapter("milestoneCreate"),
  createGoalChildMutationAdapter("milestoneEdit"),
  createGoalChildMutationAdapter("milestoneTransition"),
  createGoalChildMutationAdapter("milestoneReorder"),
  createGoalChildMutationAdapter("actionCreate"),
  createGoalChildMutationAdapter("actionEdit"),
  createGoalChildMutationAdapter("actionTransition"),
  createGoalChildMutationAdapter("actionReorder"),
] as const;
