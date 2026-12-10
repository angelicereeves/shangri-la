import { z } from "zod";

import {
  goalActionStatusSchema,
  goalDateKeySchema,
  goalDescriptionSchema,
  goalEntityIdSchema,
  goalNotesSchema,
  goalOrderSchema,
  goalPrioritySchema,
  goalTimestampSchema,
  goalTitleSchema,
} from "./goalPrimitives";

import {
  goalOwnedEntityFields,
  validateGoalEntityTimestamps,
} from "./goalEntity";

/* =========================================================
   Action-specific validation limits
   ========================================================= */

export const GOAL_ACTION_VALIDATION_LIMITS =
  Object.freeze({
    maximumEstimatedDurationMinutes: 525_600,
  });

export const goalActionDurationSchema =
  z.number()
    .int()
    .min(1)
    .max(
      GOAL_ACTION_VALIDATION_LIMITS
        .maximumEstimatedDurationMinutes,
    );

/* =========================================================
   Shared action fields
   ========================================================= */

const actionFields = {
  goalId: goalEntityIdSchema,

  milestoneId:
    goalEntityIdSchema.optional(),

  title: goalTitleSchema,

  description:
    goalDescriptionSchema.optional(),

  notes:
    goalNotesSchema.optional(),

  priority:
    goalPrioritySchema.optional(),

  targetDate:
    goalDateKeySchema.optional(),

  estimatedDurationMinutes:
    goalActionDurationSchema.optional(),
};

/* =========================================================
   Action creation input
   ========================================================= */

export const createGoalActionInputSchema =
  z.strictObject({
    ...actionFields,

    isRequired:
      z.boolean().optional(),
  });

/* =========================================================
   Normalized action creation input
   ========================================================= */

export const normalizedCreateGoalActionInputSchema =
  createGoalActionInputSchema.transform(
    (input) => ({
      ...input,

      isRequired:
        input.isRequired ?? true,
    }),
  );

export type NormalizedCreateGoalActionInput =
  z.infer<
    typeof normalizedCreateGoalActionInputSchema
  >;

/* =========================================================
   Persisted action entity
   ========================================================= */

export const goalActionDocumentSchema =
  z.strictObject({
    ...goalOwnedEntityFields,
    ...actionFields,

    status: goalActionStatusSchema,

    isRequired: z.boolean(),

    order: goalOrderSchema,

    firstActivatedAt:
      goalTimestampSchema.optional(),

    statusChangedAt:
      goalTimestampSchema,

    completedAt:
      goalTimestampSchema.optional(),

    completionDateKey:
      goalDateKeySchema.optional(),

    skippedAt:
      goalTimestampSchema.optional(),

    cancelledAt:
      goalTimestampSchema.optional(),
  }).superRefine((action, context) => {
    /* -----------------------------------------------------
       Shared entity timestamps
       ----------------------------------------------------- */

    validateGoalEntityTimestamps(
      action,
      context,
    );

    /* -----------------------------------------------------
       Lifecycle timestamp boundaries
       ----------------------------------------------------- */

    const createdAt =
      Date.parse(action.createdAt);

    const updatedAt =
      Date.parse(action.updatedAt);

    const statusChangedAt =
      Date.parse(action.statusChangedAt);

    const lifecycleTimestampFields = [
      "firstActivatedAt",
      "statusChangedAt",
      "completedAt",
      "skippedAt",
      "cancelledAt",
    ] as const;

    for (const field of lifecycleTimestampFields) {
      const value = action[field];

      if (value === undefined) {
        continue;
      }

      const timestamp = Date.parse(value);

      if (
        timestamp < createdAt ||
        timestamp > updatedAt
      ) {
        context.addIssue({
          code: "custom",
          path: [field],
          message:
            "Lifecycle timestamp must fall within the action's recorded lifetime.",
        });
      }
    }

    /* -----------------------------------------------------
       First activation chronology
       ----------------------------------------------------- */

    if (
      action.firstActivatedAt !== undefined &&
      Date.parse(action.firstActivatedAt) >
        statusChangedAt
    ) {
      context.addIssue({
        code: "custom",
        path: ["firstActivatedAt"],
        message:
          "First activation cannot follow the latest status change.",
      });
    }

    /* -----------------------------------------------------
       Activation requirements
       ----------------------------------------------------- */

    if (
      action.status === "in_progress" &&
      action.firstActivatedAt === undefined
    ) {
      context.addIssue({
        code: "custom",
        path: ["firstActivatedAt"],
        message:
          "An in-progress action requires an activation timestamp.",
      });
    }

    /* -----------------------------------------------------
       Status-specific timestamp requirements
       ----------------------------------------------------- */

    const statusTimestampFields = [
      {
        status: "completed",
        field: "completedAt",
      },
      {
        status: "skipped",
        field: "skippedAt",
      },
      {
        status: "cancelled",
        field: "cancelledAt",
      },
    ] as const;

    for (
      const { status, field }
      of statusTimestampFields
    ) {
      const value = action[field];

      if (action.status === status) {
        if (value === undefined) {
          context.addIssue({
            code: "custom",
            path: [field],
            message:
              `Status ${status} requires ${field}.`,
          });

          continue;
        }

        if (
          Date.parse(value) !== statusChangedAt
        ) {
          context.addIssue({
            code: "custom",
            path: [field],
            message:
              "Current lifecycle timestamp must match the latest status change.",
          });
        }
      } else if (value !== undefined) {
        context.addIssue({
          code: "custom",
          path: [field],
          message:
            `Field ${field} is incompatible with status ${action.status}.`,
        });
      }
    }

    /* -----------------------------------------------------
       Completion date consistency
       ----------------------------------------------------- */

    if (
      action.status === "completed" &&
      action.completionDateKey === undefined
    ) {
      context.addIssue({
        code: "custom",
        path: ["completionDateKey"],
        message:
          "A completed action requires a completion date.",
      });
    }

    if (
      action.status !== "completed" &&
      action.completionDateKey !== undefined
    ) {
      context.addIssue({
        code: "custom",
        path: ["completionDateKey"],
        message:
          "Only completed actions may have a current completion date.",
      });
    }
  });