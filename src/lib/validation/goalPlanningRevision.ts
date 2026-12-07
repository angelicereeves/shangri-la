import { z } from "zod";

import {
  goalRevisionBaseFields,
  validateGoalRevisionSequence,
} from "./goalRevisionBase";

import {
  goalPlanningConfigSchema,
} from "./goalPlanning";

/* =========================================================
   Planning revision validation
   ========================================================= */

/**
 * Validates an individual historical planning revision.
 *
 * Planning configurations preserve their original calendar
 * boundaries, planned dates, and regional week preferences.
 *
 * Predecessor existence, ownership, historical chronology,
 * and compatibility with the corresponding measurement
 * configuration must be verified separately.
 */
export const goalPlanningRevisionSchema =
  z.strictObject({
    ...goalRevisionBaseFields,

    type: z.literal("planning"),

    configuration: goalPlanningConfigSchema,
  }).superRefine(validateGoalRevisionSequence);