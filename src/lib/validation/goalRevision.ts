import { z } from "zod";

import {
  goalConfigurationRevisionSchema,
} from "./goalConfigurationRevision";

import {
  goalMeasurementRevisionSchema,
} from "./goalMeasurementRevision";

import {
  goalPlanningRevisionSchema,
} from "./goalPlanningRevision";

import {
  goalStructuralRevisionSchema,
} from "./goalStructuralRevision";

/* =========================================================
   Unified historical revision validation
   ========================================================= */

/**
 * Validates an individual historical goal revision.
 *
 * The revision discriminator determines which specialized
 * validator is responsible for validating the document.
 *
 * Each specialized validator preserves its own strict
 * object validation, revision sequence requirements,
 * and domain-specific consistency rules.
 *
 * Historical progress record revisions belong to a
 * separate contract and are intentionally excluded.
 *
 * This schema does not establish authenticated ownership,
 * predecessor existence, cross-document consistency,
 * chronological ordering, transactional immutability,
 * or persistence eligibility.
 *
 * Those responsibilities must be enforced separately.
 */
export const goalRevisionSchema =
  z.discriminatedUnion("type", [
    goalConfigurationRevisionSchema,
    goalMeasurementRevisionSchema,
    goalPlanningRevisionSchema,
    goalStructuralRevisionSchema,
  ]);

/* =========================================================
   Inferred validation output
   ========================================================= */

/**
 * The validated output of the unified historical
 * revision schema.
 *
 * Consumers can narrow the revision using its
 * discriminating type property.
 */
export type ParsedGoalRevision =
  z.output<typeof goalRevisionSchema>;