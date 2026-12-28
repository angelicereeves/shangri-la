import type {
  GrowthPersonalEntity,
  GrowthInterest,
  GrowthDevelopmentArea,
} from "@/types/growth/personal";

import type {
  SharedResourceValue,
} from "@/types/relationship/sharedResources";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  projectGrowthPresentation,
} from "./growthProjections";

function projectGrowthPersonalEntity(
  entity: GrowthPersonalEntity,
): Record<string, SharedResourceValue> {
  if (entity.archivedAt !== undefined) {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "Archived personal growth resources cannot be shared.",
    );
  }

  return projectGrowthPresentation(entity);
}

export function projectGrowthInterest(
  interest: GrowthInterest,
): Record<string, SharedResourceValue> {
  return projectGrowthPersonalEntity(interest);
}

export function projectGrowthDevelopmentArea(
  area: GrowthDevelopmentArea,
): Record<string, SharedResourceValue> {
  return projectGrowthPersonalEntity(area);
}
