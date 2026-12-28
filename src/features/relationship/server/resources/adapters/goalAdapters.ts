import "server-only";

import type {
  RelationshipResourceReference,
  RelationshipResourceSummary,
} from "@/types/relationship/resources";

import {
  relationshipResourceReferenceSchema,
} from "@/lib/validation/relationship/resources";

import {
  GOAL_RESOURCE_DEFINITIONS,
} from "../../../shared/resources/goalResourceDefinitions";

import type {
  RelationshipResourceAdapter,
} from "../resourceAdapter";

import {
  validateAdapterSummary,
} from "../adapterIntegrity";

import {
  validateSharedResourceContent,
} from "../sharedContentIntegrity";

import {
  discoverUncategorizedResources,
  resourceIntegrityFailure,
} from "./adapterUtilities";

import {
  goalCollection,
  goalReference,
  readGoalSnapshot,
  type StoredGoal,
} from "./goalAdapterUtilities";

import {
  projectGoalSharedContent,
} from "./goalProjections";

import {
  readGoalSharedChildren,
} from "./goalChildRetrieval";

function assertReference(
  input: RelationshipResourceReference,
) {
  const reference =
    relationshipResourceReferenceSchema.parse(input);

  if (
    reference.module !== "goals" ||
    reference.resourceType !== "goal"
  ) {
    return resourceIntegrityFailure();
  }

  return reference;
}

function summarize(
  goal: StoredGoal,
): RelationshipResourceSummary {
  const reference =
    relationshipResourceReferenceSchema.parse({
      module: "goals",
      resourceType: "goal",
      resourceId: goal.id,
      ownerUserId: goal.userId,
    });

  return validateAdapterSummary(reference, {
    reference,
    title: goal.title,
    description: goal.description ?? null,
    categoryId: null,
    categoryLabel: null,
    archived: goal.archivedAt !== undefined,
    updatedAt: goal.updatedAt,
  });
}

export const goalResourceAdapter:
  RelationshipResourceAdapter = {
    definition: GOAL_RESOURCE_DEFINITIONS.goal,

    async discoverOwnedResources(request) {
      return discoverUncategorizedResources(
        goalCollection(request.ownerUserId),
        request,
        (snapshot) => {
          const goal = readGoalSnapshot(
            snapshot,
            request.ownerUserId,
          );

          if (goal === null) {
            return resourceIntegrityFailure();
          }

          return summarize(goal);
        },
      );
    },

    async readOwnedSummary(transaction, input) {
      const reference = assertReference(input);

      const snapshot = await transaction.get(
        goalReference(
          reference.ownerUserId,
          reference.resourceId,
        ),
      );

      const goal = readGoalSnapshot(
        snapshot,
        reference.ownerUserId,
      );

      return goal === null
        ? null
        : summarize(goal);
    },

    async readSharedContent(transaction, input) {
      const reference = assertReference(input);

      const snapshot = await transaction.get(
        goalReference(
          reference.ownerUserId,
          reference.resourceId,
        ),
      );

      const goal = readGoalSnapshot(
        snapshot,
        reference.ownerUserId,
      );

      if (goal === null) {
        return null;
      }

      const summary = summarize(goal);

      if (summary.archived) {
        return null;
      }

      const children = await readGoalSharedChildren(
        transaction,
        goal,
      );

      return {
        summary,
        content: validateSharedResourceContent({
          ...projectGoalSharedContent(goal),
          ...children,
        }),
      };
    },
  };

export const goalResourceAdapters = [
  goalResourceAdapter,
] as const;
