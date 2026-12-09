import type { Goal } from "@/types/goals";

export type GoalLifecycleAction =
  | "start"
  | "pause"
  | "resume"
  | "complete"
  | "reopen"
  | "abandon"
  | "reinstate";

export type GoalManagementAction =
  | GoalLifecycleAction
  | "archive"
  | "restore";

export const goalActionLabels: Record<
  GoalManagementAction,
  string
> = {
  start: "Start goal",
  pause: "Pause goal",
  resume: "Resume goal",
  complete: "Complete goal",
  reopen: "Reopen goal",
  abandon: "Abandon goal",
  reinstate: "Reinstate goal",
  archive: "Archive goal",
  restore: "Restore goal",
};

export const goalActionDescriptions: Record<
  GoalManagementAction,
  string
> = {
  start:
    "Activate this goal and begin working toward it.",
  pause:
    "Temporarily pause this goal. Your existing progress will be preserved.",
  resume:
    "Resume working toward this goal.",
  complete:
    "Mark this goal as completed and celebrate your achievement.",
  reopen:
    "Return this completed goal to an active state.",
  abandon:
    "Stop pursuing this goal. Its existing history will be preserved.",
  reinstate:
    "Return this abandoned goal to your ongoing goals.",
  archive:
    "Move this goal out of your current collection without deleting its history.",
  restore:
    "Return this archived goal to your current collection.",
};

export function getGoalManagementActions(
  goal: Goal,
): GoalManagementAction[] {
  if (goal.archivedAt !== undefined) {
    return ["restore"];
  }

  switch (goal.status) {
    case "not_started":
      return ["start", "complete", "abandon", "archive"];

    case "active":
      return ["pause", "complete", "abandon", "archive"];

    case "paused":
      return ["resume", "complete", "abandon", "archive"];

    case "completed":
      return ["reopen", "archive"];

    case "abandoned":
      return ["reinstate", "archive"];
  }
}
