import { z } from "zod";

import {
  goalTitleSchema,
  goalVersionSchema,
} from "./goalPrimitives";

import {
  goalRevisionBaseFields,
  validateGoalRevisionSequence,
} from "./goalRevisionBase";

import {
  goalAssociationsSchema,
} from "./goals";

/* =========================================================
   Configuration revision validation
   ========================================================= */

/**
 * Validates an individual historical configuration revision.
 *
 * Configuration revisions preserve the goal title,
 * organizational associations, and references to independent
 * measurement, planning, and structural histories.
 *
 * Revision counters are validated independently.
 *
 * Referenced revision existence, ownership, historical
 * chronology, and cross-document consistency must be
 * verified separately.
 */
export const goalConfigurationRevisionSchema =
  z.strictObject({
    ...goalRevisionBaseFields,

    type: z.literal("configuration"),

    title: goalTitleSchema,

    measurementRevision: goalVersionSchema,

    planningRevision: goalVersionSchema,

    structuralVersion: goalVersionSchema,

    associations: goalAssociationsSchema,
  }).superRefine(validateGoalRevisionSequence);