import { z } from "zod";

import {
  completionMeasurementConfigSchema,
  numericalMeasurementConfigSchema,
  percentageMeasurementConfigSchema,
  milestoneMeasurementConfigSchema,
  hybridMeasurementConfigSchema,
} from "@/lib/validation/goalMeasurement";

import {
  goalRatingSchema,
} from "@/lib/validation/goalPrimitives";

export const sharedGoalQualitativeMeasurementSchema =
  z.strictObject({
    type: z.literal("qualitative"),
    initialAssessment: goalRatingSchema.nullable(),
    targetAssessment: goalRatingSchema.nullable(),
  });

export const sharedGoalMeasurementSchema =
  z.discriminatedUnion("type", [
    completionMeasurementConfigSchema,
    numericalMeasurementConfigSchema,
    percentageMeasurementConfigSchema,
    milestoneMeasurementConfigSchema,
    sharedGoalQualitativeMeasurementSchema,
    hybridMeasurementConfigSchema,
  ]);

export type SharedGoalMeasurement =
  z.output<typeof sharedGoalMeasurementSchema>;
