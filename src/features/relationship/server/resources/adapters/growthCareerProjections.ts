import type {
  GrowthCareerPlanningEntity,
  GrowthCareerDirection,
  GrowthCareerRole,
} from "@/types/growth/career";

import type {
  SharedResourceValue,
} from "@/types/relationship/sharedResources";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  projectGrowthPresentation,
} from "./growthProjections";

function projectGrowthCareerPlanningEntity(
  entity: GrowthCareerPlanningEntity,
): Record<string, SharedResourceValue> {
  if (entity.archivedAt !== undefined) {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "Archived career resources cannot be shared.",
    );
  }

  return projectGrowthPresentation(entity);
}

export function projectGrowthCareerDirection(
  direction: GrowthCareerDirection,
): Record<string, SharedResourceValue> {
  return {
    ...projectGrowthCareerPlanningEntity(direction),

    status: direction.status,

    targetDate: direction.targetDate ?? null,
  };
}

export function projectGrowthCareerRole(
  role: GrowthCareerRole,
): Record<string, SharedResourceValue> {
  return projectGrowthCareerPlanningEntity(role);
}
