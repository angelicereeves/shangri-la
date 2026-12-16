import {
  GROWTH_VALIDATION_LIMITS,
} from "./growth";

import {
  GROWTH_PATH_COMPLETE_PROGRESS,
} from "@/types/growth/paths";

/* =========================================================
   Development path limits
========================================================= */

export const GROWTH_PATH_LIMITS = Object.freeze({
  maximumSteps: 200,

  maximumDependenciesPerStep:
    GROWTH_VALIDATION_LIMITS.associationCount,

  maximumSkillAssociations:
    GROWTH_VALIDATION_LIMITS.associationCount,

  maximumLearningAssociations:
    GROWTH_VALIDATION_LIMITS.associationCount,

  maximumPracticeAssociations:
    GROWTH_VALIDATION_LIMITS.associationCount,

  maximumProgressBasisPoints:
    GROWTH_PATH_COMPLETE_PROGRESS,

  initialEventSequence: 1,
} as const);

/* =========================================================
   Initial development path progress
========================================================= */

export const GROWTH_INITIAL_PATH_PROGRESS = Object.freeze({
  totalSteps: 0,

  completedSteps: 0,

  progressBasisPoints: 0,
} as const);
