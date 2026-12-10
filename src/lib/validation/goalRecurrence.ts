import { z } from "zod";

import {
  goalDateKeySchema,
  goalEntityIdSchema,
  goalVersionSchema,
} from "./goalPrimitives";

export const GOAL_RECURRENCE_FREQUENCIES = [
  "daily",
  "weekly",
  "monthly",
  "quarterly",
  "yearly",
] as const;

export const goalRecurrenceFrequencySchema = z.enum(
  GOAL_RECURRENCE_FREQUENCIES,
);

export const goalRecurrenceConfigurationSchema = z
  .strictObject({
    frequency: goalRecurrenceFrequencySchema,
    startDateKey: goalDateKeySchema,
    endDateKey: goalDateKeySchema.optional(),
    enabled: z.boolean(),
  })
  .superRefine((configuration, context) => {
    if (
      configuration.endDateKey !== undefined &&
      configuration.endDateKey < configuration.startDateKey
    ) {
      context.addIssue({
        code: "custom",
        path: ["endDateKey"],
        message:
          "Recurrence cannot end before its start date.",
      });
    }
  });

export const goalOccurrencePeriodSchema = z
  .strictObject({
    periodStartDateKey: goalDateKeySchema,
    periodEndDateKey: goalDateKeySchema,
  })
  .superRefine((period, context) => {
    if (
      period.periodEndDateKey <
      period.periodStartDateKey
    ) {
      context.addIssue({
        code: "custom",
        path: ["periodEndDateKey"],
        message:
          "Occurrence period cannot end before it begins.",
      });
    }
  });

export const goalOccurrenceProvenanceSchema = z
  .strictObject({
    definitionId: goalEntityIdSchema,
    definitionRevision: goalVersionSchema,
    periodStartDateKey: goalDateKeySchema,
    periodEndDateKey: goalDateKeySchema,
  })
  .superRefine((occurrence, context) => {
    if (
      occurrence.periodEndDateKey <
      occurrence.periodStartDateKey
    ) {
      context.addIssue({
        code: "custom",
        path: ["periodEndDateKey"],
        message:
          "Occurrence period cannot end before it begins.",
      });
    }
  });

export type GoalRecurrenceFrequency = z.infer<
  typeof goalRecurrenceFrequencySchema
>;

export type GoalRecurrenceConfiguration = z.infer<
  typeof goalRecurrenceConfigurationSchema
>;

export type GoalOccurrencePeriod = z.infer<
  typeof goalOccurrencePeriodSchema
>;

export type GoalOccurrenceProvenance = z.infer<
  typeof goalOccurrenceProvenanceSchema
>;
