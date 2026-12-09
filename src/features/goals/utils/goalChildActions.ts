import type {
  GoalMilestone,
  GoalAction,
} from "@/types/goals";

export type GoalChildOperation =
  | "start"
  | "complete"
  | "reopen"
  | "skip"
  | "cancel"
  | "reinstate"
  | "archive"
  | "restore";

export const goalChildOperationLabels: Record<
  GoalChildOperation,
  string
> = {
  start: "Start",
  complete: "Complete",
  reopen: "Reopen",
  skip: "Skip",
  cancel: "Cancel",
  reinstate: "Reinstate",
  archive: "Archive",
  restore: "Restore",
};

export function getMilestoneOperations(
  milestone: GoalMilestone,
): GoalChildOperation[] {
  if (milestone.archivedAt !== undefined) {
    return ["restore"];
  }

  switch (milestone.status) {
    case "not_started":
      return ["start", "complete", "skip", "cancel", "archive"];

    case "in_progress":
      return ["complete", "skip", "cancel", "archive"];

    case "completed":
      return ["reopen", "archive"];

    case "skipped":
    case "cancelled":
      return ["reinstate", "archive"];

    default:
      return ["archive"];
  }
}

export function getActionOperations(
  action: GoalAction,
): GoalChildOperation[] {
  if (action.archivedAt !== undefined) {
    return ["restore"];
  }

  switch (action.status) {
    case "pending":
      return ["start", "complete", "skip", "cancel", "archive"];

    case "in_progress":
      return ["complete", "skip", "cancel", "archive"];

    case "completed":
      return ["reopen", "archive"];

    case "skipped":
    case "cancelled":
      return ["reinstate", "archive"];

    default:
      return ["archive"];
  }
}
