import { z } from "zod";

import {
  goalBasisPointsSchema,
  goalDecimalPlacesSchema,
  goalDescriptionSchema,
  goalNameSchema,
  goalNonNegativeScaledValueSchema,
  goalPositiveBasisPointsSchema,
  goalPositiveScaledValueSchema,
  goalRatingSchema,
  goalScaledValueSchema,
} from "./goalPrimitives";

/* =========================================================
   Completion measurement
   ========================================================= */

export const completionMeasurementConfigSchema =
  z.strictObject({
    type: z.literal("completion"),
  });

/* =========================================================
   Shared numerical configuration
   ========================================================= */

const numericalMeasurementFields = {
  type: z.literal("numerical"),
  unit: goalNameSchema,
  decimalPlaces: goalDecimalPlacesSchema,
};

/* =========================================================
   Increasing numerical measurement
   ========================================================= */

export const increaseMeasurementConfigSchema =
  z.strictObject({
    ...numericalMeasurementFields,

    mode: z.literal("increase"),

    baseline: goalScaledValueSchema,
    target: goalScaledValueSchema,
  }).refine(
    (configuration) =>
      configuration.target > configuration.baseline,
    {
      path: ["target"],
      message: "Target must be greater than baseline.",
    },
  );

/* =========================================================
   Decreasing numerical measurement
   ========================================================= */

export const decreaseMeasurementConfigSchema =
  z.strictObject({
    ...numericalMeasurementFields,

    mode: z.literal("decrease"),

    baseline: goalScaledValueSchema,
    target: goalScaledValueSchema,
  }).refine(
    (configuration) =>
      configuration.target < configuration.baseline,
    {
      path: ["target"],
      message: "Target must be less than baseline.",
    },
  );

/* =========================================================
   Accumulative numerical measurement
   ========================================================= */

export const accumulateMeasurementConfigSchema =
  z.strictObject({
    ...numericalMeasurementFields,

    mode: z.literal("accumulate"),

    startingValue: goalNonNegativeScaledValueSchema,
    target: goalPositiveScaledValueSchema,
  });

/* =========================================================
   Maintain-range numerical measurement
   ========================================================= */

export const goalAssessmentFrequencySchema = z.enum([
  "daily",
  "weekly",
  "monthly",
]);

export const maintainRangeMeasurementConfigSchema =
  z.strictObject({
    ...numericalMeasurementFields,

    mode: z.literal("maintain_range"),

    minimum: goalScaledValueSchema,
    maximum: goalScaledValueSchema,

    assessmentFrequency: goalAssessmentFrequencySchema,
  }).refine(
    (configuration) =>
      configuration.minimum <= configuration.maximum,
    {
      path: ["maximum"],
      message: "Maximum cannot be less than minimum.",
    },
  );

/* =========================================================
   Combined numerical configurations
   ========================================================= */

export const directionalNumericalMeasurementConfigSchema =
  z.discriminatedUnion("mode", [
    increaseMeasurementConfigSchema,
    decreaseMeasurementConfigSchema,
    accumulateMeasurementConfigSchema,
  ]);

export const numericalMeasurementConfigSchema =
  z.discriminatedUnion("mode", [
    increaseMeasurementConfigSchema,
    decreaseMeasurementConfigSchema,
    accumulateMeasurementConfigSchema,
    maintainRangeMeasurementConfigSchema,
  ]);

/* =========================================================
   Percentage measurement
   ========================================================= */

export const percentageMeasurementConfigSchema =
  z.strictObject({
    type: z.literal("percentage"),

    startingPercentage: goalBasisPointsSchema,
  });

/* =========================================================
   Milestone measurement
   ========================================================= */

export const milestoneWeightingModeSchema = z.enum([
  "equal",
  "custom",
]);

export const milestoneMeasurementConfigSchema =
  z.strictObject({
    type: z.literal("milestone"),

    weightingMode: milestoneWeightingModeSchema,
  });

/* =========================================================
   Qualitative measurement
   ========================================================= */

export const qualitativeMeasurementConfigSchema =
  z.strictObject({
    type: z.literal("qualitative"),

    assessmentPrompt: goalDescriptionSchema.optional(),

    initialAssessment: goalRatingSchema.optional(),
    targetAssessment: goalRatingSchema.optional(),
  });

/* =========================================================
   Hybrid measurement
   ========================================================= */

export const hybridSecondaryMeasurementConfigSchema =
  z.discriminatedUnion("type", [
    directionalNumericalMeasurementConfigSchema,
    percentageMeasurementConfigSchema,
  ]);

export const hybridMeasurementConfigSchema =
  z.strictObject({
    type: z.literal("hybrid"),

    milestoneComponent: milestoneMeasurementConfigSchema,

    secondaryComponent:
      hybridSecondaryMeasurementConfigSchema,

    milestoneWeight: goalPositiveBasisPointsSchema,
    secondaryWeight: goalPositiveBasisPointsSchema,
  }).refine(
    (configuration) =>
      configuration.milestoneWeight +
        configuration.secondaryWeight ===
      10_000,
    {
      path: ["secondaryWeight"],
      message: "Hybrid component weights must total 100%.",
    },
  );

/* =========================================================
   Combined measurement configuration
   ========================================================= */

export const goalMeasurementConfigSchema =
  z.discriminatedUnion("type", [
    completionMeasurementConfigSchema,
    numericalMeasurementConfigSchema,
    percentageMeasurementConfigSchema,
    milestoneMeasurementConfigSchema,
    qualitativeMeasurementConfigSchema,
    hybridMeasurementConfigSchema,
  ]);