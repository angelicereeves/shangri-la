import { z } from "zod";

import {
  goalTitleSchema,
  goalDescriptionSchema,
  goalPrioritySchema,
  goalVersionSchema,
} from "@/lib/validation/goalPrimitives";

export const GOAL_CONFIGURATION_OPERATION =
  "configuration.update";

export const GOAL_CONFIGURATION_CAPABILITY =
  "configuration.edit";

export const collaborativeGoalConfigurationUpdatesSchema =
  z.strictObject({
    title: goalTitleSchema.optional(),
    description: goalDescriptionSchema.nullable().optional(),
    priority: goalPrioritySchema.nullable().optional(),
  }).refine(
    (updates) =>
      Object.values(updates).some(
        (value) => value !== undefined,
      ),
    "At least one presentation field is required.",
  );

export const collaborativeGoalConfigurationSchema =
  z.strictObject({
    expectedVersion: goalVersionSchema,
    updates: collaborativeGoalConfigurationUpdatesSchema,
  });

export type CollaborativeGoalConfiguration =
  z.infer<typeof collaborativeGoalConfigurationSchema>;
