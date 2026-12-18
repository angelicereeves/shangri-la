import type {
  GrowthLearningItem,
} from "@/types/growth/learning";

import {
  GROWTH_LEARNING_ITEM_STATUSES,
  type GrowthLearningItemStatus,
} from "@/types/growth/lifecycle";

export type LearningLifecycleSnapshot = Pick<
  GrowthLearningItem,
  | "status"
  | "progressMode"
  | "progressBasisPoints"
  | "startedAt"
  | "archivedAt"
>;

export type LearningProgressAction =
  | "progress"
  | "status"
  | "mode";

export function getLearningStatusRestriction(
  item: LearningLifecycleSnapshot,
  target: GrowthLearningItemStatus,
): string | null {
  if (item.archivedAt !== undefined) {
    return "Restore this learning item before changing its status.";
  }

  if (item.status === target) {
    return null;
  }

  switch (target) {
    case "planned":
      return item.startedAt !== undefined ||
        item.progressBasisPoints !== 0
        ? "Started learning cannot return to planned."
        : null;

    case "in-progress":
      return item.progressBasisPoints === 10000
        ? "Reduce completion progress before reopening."
        : null;

    case "paused":
      return item.status !== "in-progress"
        ? "Only in-progress learning can be paused."
        : null;

    case "completed":
      if (item.status === "abandoned") {
        return "Resume abandoned learning before completing it.";
      }

      return item.progressMode === "units" &&
        item.progressBasisPoints !== 10000
        ? "Complete all active learning units first."
        : null;

    case "abandoned":
      return item.status === "completed"
        ? "Completed learning cannot be abandoned."
        : null;
  }
}

export function getAvailableLearningStatuses(
  item: LearningLifecycleSnapshot,
): GrowthLearningItemStatus[] {
  return GROWTH_LEARNING_ITEM_STATUSES.filter(
    (status) =>
      getLearningStatusRestriction(item, status) === null,
  );
}

export function getLearningProgressActionRestriction(
  item: LearningLifecycleSnapshot,
  action: LearningProgressAction,
): string | null {
  if (item.archivedAt !== undefined) {
    return "Restore this learning item before making changes.";
  }

  if (action === "status") {
    return getAvailableLearningStatuses(item).some(
      (status) => status !== item.status,
    )
      ? null
      : "No status changes are currently available.";
  }

  if (item.status === "abandoned") {
    return "Resume this learning item before modifying its progress or tracking method.";
  }

  if (
    action === "progress" &&
    item.progressMode !== "manual"
  ) {
    return "Progress is calculated from your learning units.";
  }

  return null;
}

export function getLearningUnitRestriction(
  item: LearningLifecycleSnapshot,
): string | null {
  if (item.archivedAt !== undefined) {
    return "Restore this learning item before modifying its units.";
  }

  if (item.status === "abandoned") {
    return "Resume this learning item before modifying its units.";
  }

  return null;
}
