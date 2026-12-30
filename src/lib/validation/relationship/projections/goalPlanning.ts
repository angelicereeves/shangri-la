import { z } from "zod";

import {
  goalPlanningConfigSchema,
} from "@/lib/validation/goalPlanning";

import {
  goalDateKeySchema,
  goalDayOfWeekSchema,
} from "@/lib/validation/goalPrimitives";

import {
  projectionNullToUndefined,
} from "./primitives";

const sharedPlanningFields = {
  plannedStartDate: goalDateKeySchema.nullable(),
  targetDate: goalDateKeySchema.nullable(),
  linearPacingEnabled: z.boolean(),
};

const boundedPlanningFields = {
  ...sharedPlanningFields,
  periodStartDate: goalDateKeySchema,
  periodEndDate: goalDateKeySchema,
};

export const sharedGoalPlanningSchema =
  z.discriminatedUnion("type", [
    z.strictObject({
      ...sharedPlanningFields,
      type: z.literal("open_ended"),
    }),

    z.strictObject({
      ...boundedPlanningFields,
      type: z.literal("daily"),
    }),

    z.strictObject({
      ...boundedPlanningFields,
      type: z.literal("weekly"),
      weekStartsOn: goalDayOfWeekSchema,
    }),

    z.strictObject({
      ...boundedPlanningFields,
      type: z.literal("monthly"),
    }),

    z.strictObject({
      ...boundedPlanningFields,
      type: z.literal("quarterly"),
    }),

    z.strictObject({
      ...boundedPlanningFields,
      type: z.literal("annual"),
    }),

    z.strictObject({
      ...boundedPlanningFields,
      type: z.literal("multi_year"),
    }),

    z.strictObject({
      ...boundedPlanningFields,
      type: z.literal("custom"),
    }),
  ]).superRefine((planning, context) => {
    const result = goalPlanningConfigSchema.safeParse({
      ...planning,
      plannedStartDate: projectionNullToUndefined(
        planning.plannedStartDate,
      ),
      targetDate: projectionNullToUndefined(
        planning.targetDate,
      ),
    });

    if (!result.success) {
      for (const issue of result.error.issues) {
        context.addIssue({
          code: "custom",
          path: issue.path,
          message: issue.message,
        });
      }
    }
  });

export type SharedGoalPlanning =
  z.output<typeof sharedGoalPlanningSchema>;
