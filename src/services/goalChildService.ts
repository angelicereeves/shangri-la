import { getDocsFromServer } from "@/lib/firebase/goalStore";

import {
  goalMilestonesCollection,
  goalActionsCollection,
} from "@/lib/firebase/goalReferences";

import {
  deserializeGoalDocument,
} from "@/lib/firebase/goalSerialization";

import {
  goalMilestoneDocumentSchema,
} from "@/lib/validation/goalMilestone";

import {
  goalActionDocumentSchema,
} from "@/lib/validation/goalAction";

import {
  throwIfRequestCancelled,
  type RequestCancellationOptions,
} from "@/lib/utils/requestCancellation";

import type {
  GoalMilestone,
  GoalAction,
} from "@/types/goals";

export interface GoalChildReadOptions
  extends RequestCancellationOptions {
  includeArchived?: boolean;
}

export async function listGoalMilestones(
  uid: string,
  goalId: string,
  options: GoalChildReadOptions = {},
): Promise<GoalMilestone[]> {
  throwIfRequestCancelled(options.signal);

  const snapshot = await getDocsFromServer(
    goalMilestonesCollection(uid, goalId),
  );

  throwIfRequestCancelled(options.signal);

  return snapshot.docs
    .map((document) =>
      deserializeGoalDocument(
        document,
        goalMilestoneDocumentSchema,
        uid,
        goalId,
      ),
    )
    .filter((milestone) =>
      options.includeArchived || !milestone.archivedAt,
    )
    .sort((left, right) =>
      left.order - right.order ||
      left.id.localeCompare(right.id),
    );
}

export async function listGoalActions(
  uid: string,
  goalId: string,
  options: GoalChildReadOptions = {},
): Promise<GoalAction[]> {
  throwIfRequestCancelled(options.signal);

  const snapshot = await getDocsFromServer(
    goalActionsCollection(uid, goalId),
  );

  throwIfRequestCancelled(options.signal);

  return snapshot.docs
    .map((document) =>
      deserializeGoalDocument(
        document,
        goalActionDocumentSchema,
        uid,
        goalId,
      ),
    )
    .filter((action) =>
      options.includeArchived || !action.archivedAt,
    )
    .sort((left, right) =>
      left.order - right.order ||
      left.id.localeCompare(right.id),
    );
}

export async function loadGoalChildren(
  uid: string,
  goalId: string,
  options: RequestCancellationOptions = {},
): Promise<{
  milestones: GoalMilestone[];
  actions: GoalAction[];
}> {
  const [milestones, actions] = await Promise.all([
    listGoalMilestones(uid, goalId, {
      ...options,
      includeArchived: true,
    }),

    listGoalActions(uid, goalId, {
      ...options,
      includeArchived: true,
    }),
  ]);

  throwIfRequestCancelled(options.signal);

  return {
    milestones,
    actions,
  };
}
