import { z } from "zod";

import type {
  GoalMeasurementConfig,
} from "@/types/goals";

import {
  goalAssociationIdsSchema,
  goalDescriptionSchema,
  goalEntityIdSchema,
  goalPrioritySchema,
  goalTagsSchema,
  goalTitleSchema,
} from "./goalPrimitives";

import {
  goalMeasurementConfigSchema,
} from "./goalMeasurement";

import {
  goalPlanningConfigSchema,
} from "./goalPlanning";

/* =========================================================
   Goal associations
   ========================================================= */

const goalAssociationFields = {
  categoryId: goalEntityIdSchema.optional(),

  visionIds: goalAssociationIdsSchema,
  valueIds: goalAssociationIdsSchema,
  aspirationIds: goalAssociationIdsSchema,

  tags: goalTagsSchema,
};

export const goalAssociationsSchema =
  z.strictObject(goalAssociationFields);

export const goalAssociationInputSchema =
  goalAssociationsSchema.partial();

/* =========================================================
   Measurement and planning compatibility
   ========================================================= */

export function supportsGoalLinearPacing(
  measurement: GoalMeasurementConfig,
): boolean {
  switch (measurement.type) {
    case "numerical":
      return measurement.mode !== "maintain_range";

    case "percentage":
      return true;

    case "completion":
    case "milestone":
    case "qualitative":
    case "hybrid":
      return false;
  }
}

/* =========================================================
   Goal creation input
   ========================================================= */

export const createGoalInputSchema =
  z.strictObject({
    title: goalTitleSchema,

    description: goalDescriptionSchema.optional(),
    motivation: goalDescriptionSchema.optional(),
    successCriteria: goalDescriptionSchema.optional(),

    measurement:
      goalMeasurementConfigSchema.optional(),

    planning:
      goalPlanningConfigSchema.optional(),

    associations:
      goalAssociationInputSchema.optional(),

    priority: goalPrioritySchema.optional(),

    isFavorite: z.boolean().optional(),
    isPinned: z.boolean().optional(),

    startImmediately: z.boolean().optional(),
  }).superRefine((input, context) => {
    if (!input.planning?.linearPacingEnabled) {
      return;
    }

    const measurement = input.measurement ?? {
      type: "completion",
    };

    if (!supportsGoalLinearPacing(measurement)) {
      context.addIssue({
        code: "custom",
        path: ["planning", "linearPacingEnabled"],
        message:
          "Linear pacing is not supported by this measurement type.",
      });
    }
  });

/* =========================================================
   Normalized goal creation input
   ========================================================= */

export const normalizedCreateGoalInputSchema =
  createGoalInputSchema.transform((input) => ({
    ...input,

    measurement: input.measurement ?? {
      type: "completion" as const,
    },

    planning: input.planning ?? {
      type: "open_ended" as const,
      linearPacingEnabled: false,
    },

    associations: {
      ...input.associations,

      visionIds: input.associations?.visionIds ?? [],
      valueIds: input.associations?.valueIds ?? [],
      aspirationIds:
        input.associations?.aspirationIds ?? [],

      tags: input.associations?.tags ?? [],
    },

    isFavorite: input.isFavorite ?? false,
    isPinned: input.isPinned ?? false,

    startImmediately: input.startImmediately ?? false,
  }));

export type NormalizedCreateGoalInput = z.infer<
  typeof normalizedCreateGoalInputSchema
>;