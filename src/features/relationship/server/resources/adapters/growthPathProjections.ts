import type {
  GrowthPath,
  GrowthPathStep,
} from "@/types/growth/paths";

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

export function projectGrowthPathStep(
  step: GrowthPathStep,
): Record<string, SharedResourceValue> {
  return {
    ...projectGrowthChild(step),
    targetCompletionDate:
      step.targetCompletionDate ?? null,
  };
}

export function projectGrowthPath(
  path: GrowthPath,
  steps: readonly GrowthPathStep[],
): Record<string, SharedResourceValue> {
  if (path.archivedAt !== undefined) {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "Archived development paths cannot be shared.",
    );
  }

  const seenStepIds = new Set<string>();

  for (const step of steps) {
    if (
      step.pathId !== path.id ||
      step.userId !== path.userId ||
      seenStepIds.has(step.id)
    ) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Invalid shared development path step identity.",
      );
    }

    seenStepIds.add(step.id);
  }

  return {
    ...projectGrowthPresentation(path),

    status: path.status,

    targetCompletionDate:
      path.targetCompletionDate ?? null,

    startedAt: path.startedAt ?? null,

    completedAt: path.completedAt ?? null,

    progress: {
      totalSteps: path.totalSteps,
      completedSteps: path.completedSteps,
      progressBasisPoints:
        path.progressBasisPoints,
    },

    steps: projectGrowthChildren(
      steps,
      projectGrowthPathStep,
    ),
  };
}
