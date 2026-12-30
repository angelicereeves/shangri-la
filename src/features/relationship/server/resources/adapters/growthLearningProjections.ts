import type {
  GrowthLearningItem,
  GrowthLearningUnit,
} from "@/types/growth/learning";

import type {
  SharedResourceValue,
} from "@/types/relationship/sharedResources";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  projectGrowthPresentation,
  projectGrowthChild,
  projectGrowthChildren,
} from "./growthProjections";

export function projectGrowthLearningUnit(
  unit: GrowthLearningUnit,
): Record<string, SharedResourceValue> {
  return {
    ...projectGrowthChild(unit),
    estimatedDurationMs: unit.estimatedDurationMs ?? null,
  };
}

export function projectGrowthLearningItem(
  item: GrowthLearningItem,
  units: readonly GrowthLearningUnit[],
): Record<string, SharedResourceValue> {
  if (item.archivedAt !== undefined) {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "Archived learning cannot be shared.",
    );
  }

  const seenUnitIds = new Set<string>();

  for (const unit of units) {
    if (
      unit.learningItemId !== item.id ||
      unit.userId !== item.userId ||
      seenUnitIds.has(unit.id)
    ) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Invalid shared learning unit identity.",
      );
    }

    seenUnitIds.add(unit.id);
  }

  return {
    ...projectGrowthPresentation(item),
    type: item.type,
    status: item.status,
    targetCompletionDate: item.targetCompletionDate ?? null,
    startedAt: item.startedAt ?? null,
    completedAt: item.completedAt ?? null,
    progress: {
      progressMode: item.progressMode,
      progressBasisPoints: item.progressBasisPoints,
      totalUnits: item.totalUnits,
      completedUnits: item.completedUnits,
    },
    units: projectGrowthChildren(
      units,
      projectGrowthLearningUnit,
    ),
  };
}
