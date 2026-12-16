import { z } from "zod";

import {
  GROWTH_PATH_LIMITS,
} from "@/config/growthPaths";

import type {
  GrowthPathProgress,
} from "@/types/growth/paths";

/* =========================================================
   Path progress primitives
========================================================= */

export const growthPathProgressBasisPointsSchema = z
  .number()
  .int()
  .min(0)
  .max(GROWTH_PATH_LIMITS.maximumProgressBasisPoints);

export const growthPathStepCountSchema = z
  .number()
  .int()
  .min(0)
  .max(GROWTH_PATH_LIMITS.maximumSteps);

/* =========================================================
   Exact progress calculation
========================================================= */

export function calculateGrowthPathProgress(
  completedSteps: number,
  totalSteps: number,
): number {
  if (
    !Number.isSafeInteger(completedSteps) ||
    !Number.isSafeInteger(totalSteps) ||
    completedSteps < 0 ||
    totalSteps < 0 ||
    completedSteps > totalSteps ||
    totalSteps > GROWTH_PATH_LIMITS.maximumSteps
  ) {
    throw new RangeError(
      "Invalid development path step counts.",
    );
  }

  if (totalSteps === 0) {
    return 0;
  }

  const numerator =
    BigInt(completedSteps) *
    BigInt(
      GROWTH_PATH_LIMITS.maximumProgressBasisPoints,
    );

  return Number(
    numerator / BigInt(totalSteps),
  );
}

/* =========================================================
   Shared path progress shape
========================================================= */

export const growthPathProgressShape = {
  totalSteps: growthPathStepCountSchema,

  completedSteps: growthPathStepCountSchema,

  progressBasisPoints:
    growthPathProgressBasisPointsSchema,
};

/* =========================================================
   Projection consistency
========================================================= */

export function hasValidGrowthPathProgress(
  progress: GrowthPathProgress,
): boolean {
  if (
    !growthPathStepCountSchema
      .safeParse(progress.totalSteps).success ||
    !growthPathStepCountSchema
      .safeParse(progress.completedSteps).success ||
    !growthPathProgressBasisPointsSchema
      .safeParse(progress.progressBasisPoints).success ||
    progress.completedSteps > progress.totalSteps
  ) {
    return false;
  }

  return (
    progress.progressBasisPoints ===
    calculateGrowthPathProgress(
      progress.completedSteps,
      progress.totalSteps,
    )
  );
}

/* =========================================================
   Standalone progress validation
========================================================= */

export const growthPathProgressSchema = z
  .strictObject(growthPathProgressShape)
  .refine(hasValidGrowthPathProgress, {
    path: ["progressBasisPoints"],
    message: "Development path progress is inconsistent.",
  });
