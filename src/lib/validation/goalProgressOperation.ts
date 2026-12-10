import { z } from "zod";

import {
  goalBasisPointsSchema,
  goalDateKeySchema,
  goalPositiveScaledValueSchema,
  goalRatingSchema,
  goalScaledValueSchema,
} from "./goalPrimitives";

/* =========================================================
   Absolute numerical value
   ========================================================= */

export const setNumericalValueOperationSchema =
  z.strictObject({
    type: z.literal("set_value"),

    value: goalScaledValueSchema,
  });

/* =========================================================
   Positive contribution
   ========================================================= */

export const addContributionOperationSchema =
  z.strictObject({
    type: z.literal("add_contribution"),

    amount: goalPositiveScaledValueSchema,
  });

/* =========================================================
   Contribution subtraction
   ========================================================= */

export const subtractContributionOperationSchema =
  z.strictObject({
    type: z.literal("subtract_contribution"),

    amount: goalPositiveScaledValueSchema,
  });

/* =========================================================
   Manual percentage
   ========================================================= */

export const setPercentageOperationSchema =
  z.strictObject({
    type: z.literal("set_percentage"),

    percentage: goalBasisPointsSchema,
  });

/* =========================================================
   Qualitative assessment
   ========================================================= */

export const recordAssessmentOperationSchema =
  z.strictObject({
    type: z.literal("record_assessment"),

    assessment: goalRatingSchema,
  });

/* =========================================================
   Maintain-range observation
   ========================================================= */

export const recordObservationOperationSchema =
  z.strictObject({
    type: z.literal("record_observation"),

    value: goalScaledValueSchema,

    assessmentSlotKey: goalDateKeySchema,
  });

/* =========================================================
   Combined progress operation
   ========================================================= */

export const goalProgressOperationSchema =
  z.discriminatedUnion("type", [
    setNumericalValueOperationSchema,

    addContributionOperationSchema,

    subtractContributionOperationSchema,

    setPercentageOperationSchema,

    recordAssessmentOperationSchema,

    recordObservationOperationSchema,
  ]);

/* =========================================================
   Operation discriminator
   ========================================================= */

export const goalProgressOperationTypeSchema =
  z.enum([
    "set_value",
    "add_contribution",
    "subtract_contribution",
    "set_percentage",
    "record_assessment",
    "record_observation",
  ]);