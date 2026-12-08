import { z } from "zod";

import {
  goalBasisPointsSchema,
} from "@/lib/validation/goalPrimitives";

/* =========================================================
   Assessment policy validation
   ========================================================= */

export const goalAssessmentPolicySchema =
  z.strictObject({
    minimumObservations: z
      .number()
      .int()
      .min(1)
      .max(Number.MAX_SAFE_INTEGER),

    minimumCoverage: goalBasisPointsSchema,

    targetConsistency: goalBasisPointsSchema,
  });

export type GoalAssessmentPolicy = z.infer<
  typeof goalAssessmentPolicySchema
>;

/* =========================================================
   Default assessment policy
   ========================================================= */

/**
 * Coverage and consistency thresholds use basis points.
 *
 * 8000 = 80%
 * 10000 = 100%
 *
 * These defaults are calculation policy decisions,
 * not persisted measurement configuration requirements.
 */
export const DEFAULT_GOAL_ASSESSMENT_POLICY:
  Readonly<GoalAssessmentPolicy> = Object.freeze({
    minimumObservations: 1,
    minimumCoverage: 8000,
    targetConsistency: 10000,
  });