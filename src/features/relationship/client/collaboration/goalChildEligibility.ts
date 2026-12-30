import {
  getMilestoneOperations,
  getActionOperations,
} from "@/features/goals/utils/goalChildActions";

import type {
  SharedGoalContent,
} from "@/lib/validation/relationship/projections/goals";

import {
  GOAL_CHILD_MANAGE_CAPABILITY,
  GOAL_CHILD_PROGRESS_CAPABILITY,
} from "../../shared/collaboration/goalChildren";

import type {
  GoalCollaborationPermissions,
} from "./goalProgressEligibility";

import type {
  GoalChildKind,
  GoalChildTransition,
} from "./goalChildPayload";

import type {
  SharedGoalChild,
} from "./goalChildForm";

import {
  getNextGoalChildOrder,
} from "./goalChildForm";

export function canAdvanceGoalChildVersion(
  version: number,
): boolean {
  return (
    Number.isSafeInteger(version) &&
    version >= 1 &&
    version < Number.MAX_SAFE_INTEGER
  );
}

export function getGoalChildCollection(
  content: SharedGoalContent,
  kind: GoalChildKind,
) {
  return kind === "milestone"
    ? content.milestones
    : content.actions;
}

export function isGoalActionParentAvailable(
  content: SharedGoalContent,
  milestoneId: string | null,
): boolean {
  if (milestoneId === null) {
    return true;
  }

  const parent = content.milestones.items.find(
    (milestone) => milestone.id === milestoneId,
  );

  return (
    parent !== undefined &&
    (
      parent.status === "not_started" ||
      parent.status === "in_progress"
    )
  );
}

export function getGoalChildEligibility(
  permissions: GoalCollaborationPermissions,
  content: SharedGoalContent,
  kind: GoalChildKind,
) {
  const writable =
    permissions.canCollaborate &&
    !["archived", "completed", "abandoned"].includes(
      content.goal.status,
    ) &&
    canAdvanceGoalChildVersion(
      content.concurrency.version,
    );

  const canManage =
    writable &&
    permissions.capabilities.includes(
      GOAL_CHILD_MANAGE_CAPABILITY,
    );

  const canProgress =
    writable &&
    permissions.capabilities.includes(
      GOAL_CHILD_PROGRESS_CAPABILITY,
    );

  const collection = getGoalChildCollection(
    content,
    kind,
  );

  const completeCollection = !collection.hasMore;

  let validNextOrder = false;

  if (completeCollection) {
    try {
      getNextGoalChildOrder(collection.items);
      validNextOrder = true;
    } catch {
      validNextOrder = false;
    }
  }

  return {
    canManage,
    canProgress,

    canCreate:
      canManage &&
      completeCollection &&
      collection.items.length < 100 &&
      validNextOrder,

    canReorder:
      canManage &&
      completeCollection &&
      collection.items.length > 1 &&
      collection.items.every((child) =>
        canAdvanceGoalChildVersion(child.version),
      ),
  };
}

export function getGoalChildTransitions(
  child: SharedGoalChild,
): GoalChildTransition[] {
  const operations =
    "plannedStartDate" in child
      ? getMilestoneOperations({
          status: child.status,
        })
      : getActionOperations({
          status: child.status,
        });

  return operations.filter(
    (operation): operation is GoalChildTransition =>
      operation !== "archive" &&
      operation !== "restore",
  );
}

export function getGoalChildItemEligibility(
  permissions: GoalCollaborationPermissions,
  content: SharedGoalContent,
  kind: GoalChildKind,
  child: SharedGoalChild | null,
) {
  const eligibility = getGoalChildEligibility(
    permissions,
    content,
    kind,
  );

  const validChild =
    child !== null &&
    canAdvanceGoalChildVersion(child.version) &&
    getGoalChildCollection(content, kind)
      .items.some((item) => item.id === child.id);

  const parentAvailable =
    child !== null &&
    (
      !("milestoneId" in child) ||
      isGoalActionParentAvailable(
        content,
        child.milestoneId,
      )
    );

  return {
    canEdit:
      eligibility.canManage &&
      validChild &&
      parentAvailable,

    transitions:
      eligibility.canProgress &&
      validChild &&
      parentAvailable &&
      child !== null
        ? getGoalChildTransitions(child).filter(
            (transition) =>
              content.goal.status === "active" ||
              (
                transition !== "start" &&
                transition !== "complete"
              ),
          )
        : [],
  };
}

export function getGoalChildResourceFingerprint(
  content: SharedGoalContent,
  kind: GoalChildKind,
): string {
  return JSON.stringify({
    status: content.goal.status,
    concurrency: content.concurrency,
    measurement: content.measurement,
    kind,
    milestones: content.milestones,
    actions: content.actions,
  });
}
