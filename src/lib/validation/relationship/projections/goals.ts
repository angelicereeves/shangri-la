import { z } from "zod";

import {
  goalTitleSchema,
  goalDescriptionSchema,
  goalStatusSchema,
  goalPrioritySchema,
  goalVersionSchema,
} from "@/lib/validation/goalPrimitives";

import {
  sharedGoalMeasurementSchema,
} from "./goalMeasurement";

import {
  sharedGoalPlanningSchema,
} from "./goalPlanning";

import {
  sharedGoalProgressSchema,
} from "./goalProgress";

import {
  sharedGoalMilestonesSchema,
  sharedGoalActionsSchema,
  sharedGoalProgressHistorySchema,
} from "./goalChildren";

export const sharedGoalCalculatedProgressSchema =
  z.strictObject({
    status: z.string().min(1).max(80),
    reason: z.string().min(1).max(100).nullable(),
    rawPercentage: z.number().finite().nullable(),
    displayPercentage: z.number().min(0).max(100).nullable(),
    targetReached: z.boolean().nullable(),
    targetExceeded: z.boolean().nullable(),
  }).superRefine((progress, context) => {
    if (progress.status === "unavailable") {
      if (progress.reason === null) {
        context.addIssue({
          code: "custom",
          path: ["reason"],
          message: "Unavailable progress requires a reason.",
        });
      }

      for (const field of [
        "rawPercentage",
        "displayPercentage",
        "targetReached",
        "targetExceeded",
      ] as const) {
        if (progress[field] !== null) {
          context.addIssue({
            code: "custom",
            path: [field],
            message:
              "Unavailable progress cannot expose calculated values.",
          });
        }
      }
    } else if (progress.reason !== null) {
      context.addIssue({
        code: "custom",
        path: ["reason"],
        message:
          "Available progress cannot have an unavailable reason.",
      });
    }
  });

export const sharedGoalConcurrencySchema =
  z.strictObject({
    version: goalVersionSchema,
    configurationRevision: goalVersionSchema,
    measurementRevision: goalVersionSchema,
    planningRevision: goalVersionSchema,
    structuralVersion: goalVersionSchema,
    historyVersion: z.number().int().nonnegative().safe(),
  });

export const sharedGoalPresentationSchema =
  z.strictObject({
    title: goalTitleSchema,
    description: goalDescriptionSchema.nullable(),
    status: goalStatusSchema,
    priority: goalPrioritySchema.nullable(),
    measurementType: z.enum([
      "completion",
      "numerical",
      "percentage",
      "milestone",
      "qualitative",
      "hybrid",
    ]),
    planningType: z.enum([
      "open_ended",
      "daily",
      "weekly",
      "monthly",
      "quarterly",
      "annual",
      "multi_year",
      "custom",
    ]),
  });

export const sharedGoalContentSchema =
  z.strictObject({
    goal: sharedGoalPresentationSchema,
    measurement: sharedGoalMeasurementSchema,
    progress: sharedGoalProgressSchema,
    calculatedProgress: sharedGoalCalculatedProgressSchema,
    planning: sharedGoalPlanningSchema,
    concurrency: sharedGoalConcurrencySchema,
    milestones: sharedGoalMilestonesSchema,
    actions: sharedGoalActionsSchema,
    progressHistory: sharedGoalProgressHistorySchema,
  }).superRefine((content, context) => {
    if (
      content.goal.measurementType !==
      content.measurement.type
    ) {
      context.addIssue({
        code: "custom",
        path: ["goal", "measurementType"],
        message:
          "Goal measurement type does not match its configuration.",
      });
    }

    if (
      content.goal.planningType !==
      content.planning.type
    ) {
      context.addIssue({
        code: "custom",
        path: ["goal", "planningType"],
        message:
          "Goal planning type does not match its configuration.",
      });
    }

    if (
      content.progress.available &&
      content.progress.state.type !== content.measurement.type
    ) {
      context.addIssue({
        code: "custom",
        path: ["progress", "state", "type"],
        message:
          "Measurement state does not match the current configuration.",
      });
    }

    if (!content.progress.available) {
      if (
        content.calculatedProgress.status !== "unavailable" ||
        content.calculatedProgress.reason !== "projection_unavailable"
      ) {
        context.addIssue({
          code: "custom",
          path: ["calculatedProgress"],
          message:
            "Unavailable measurement state cannot expose calculated progress.",
        });
      }
    }

    if (
      content.progress.available &&
      content.measurement.type === "numerical" &&
      content.measurement.mode === "maintain_range"
    ) {
      if (
        content.calculatedProgress.status !== "unavailable" ||
        content.calculatedProgress.reason !==
          "assessment_history_required"
      ) {
        context.addIssue({
          code: "custom",
          path: ["calculatedProgress"],
          message:
            "Maintain-range progress requires assessment history.",
        });
      }
    }
  });

export type SharedGoalContent =
  z.output<typeof sharedGoalContentSchema>;

export type SharedGoalCalculatedProgress =
  z.output<typeof sharedGoalCalculatedProgressSchema>;

export type SharedGoalConcurrency =
  z.output<typeof sharedGoalConcurrencySchema>;
