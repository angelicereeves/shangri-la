import type {
  GrowthSkill,
} from "@/types/growth/skills";

import type {
  SharedResourceValue,
} from "@/types/relationship/sharedResources";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  projectGrowthPresentation,
} from "./growthProjections";

export function projectGrowthSkill(
  skill: GrowthSkill,
): Record<string, SharedResourceValue> {
  if (skill.archivedAt !== undefined) {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "Archived skills cannot be shared.",
    );
  }

  return {
    ...projectGrowthPresentation(skill),
    currentProficiency: skill.currentProficiency,
    targetProficiency: skill.targetProficiency ?? null,
  };
}
