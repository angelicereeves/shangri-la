import { z } from "zod";

import {
  updateHabitSchema,
  habitExpectedVersionSchema,
} from "@/lib/validation/habits";

export const HABIT_CONFIGURATION_OPERATION =
  "configuration.update" as const;

export const HABIT_CONFIGURATION_CAPABILITY =
  "configuration.edit" as const;

export const collaborativeHabitPresentationSchema = z
  .object({
    name: z.string().optional(),
    description: z.string().optional(),
    category: z.string().optional(),
    customCategory: z.string().nullable().optional(),
    color: z.string().nullable().optional(),
    icon: z.string().nullable().optional(),
  })
  .strict()
  .refine(
    (value) => Object.values(value).some(
      (field) => field !== undefined,
    ),
    "At least one presentation field is required.",
  )
  .transform((value, context) => {
    const result = updateHabitSchema.safeParse(value);

    if (!result.success) {
      context.addIssue({
        code: "custom",
        message: "Invalid Habit presentation configuration.",
      });

      return z.NEVER;
    }

    return result.data;
  });

export const collaborativeHabitConfigurationSchema = z
  .object({
    expectedVersion: habitExpectedVersionSchema,
    updates: collaborativeHabitPresentationSchema,
  })
  .strict();

export type CollaborativeHabitConfigurationInput = z.infer<
  typeof collaborativeHabitConfigurationSchema
>;
