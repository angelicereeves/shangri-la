import { z } from "zod";

import {
  goalAssociationIdsSchema,
  goalDateKeySchema,
  goalDescriptionSchema,
  goalEntityIdSchema,
  goalMilestoneStatusSchema,
  goalNotesSchema,
  goalOrderSchema,
  goalPositiveBasisPointsSchema,
  goalPrioritySchema,
  goalTimestampSchema,
  goalTitleSchema,
} from "./goalPrimitives";

import {
  goalOwnedEntityFields,
  validateGoalEntityTimestamps,
} from "./goalEntity";

/* =========================================================
   Shared milestone fields
   ========================================================= */

const milestoneFields = {
  goalId: goalEntityIdSchema,

  title: goalTitleSchema,

  description: goalDescriptionSchema.optional(),
  successCriteria: goalDescriptionSchema.optional(),
  notes: goalNotesSchema.optional(),

  priority: goalPrioritySchema.optional(),

  plannedStartDate: goalDateKeySchema.optional(),
  targetDate: goalDateKeySchema.optional(),

  weight: goalPositiveBasisPointsSchema.optional(),
};

/* =========================================================
   Planned date consistency
   ========================================================= */

interface MilestonePlanningDates {
  plannedStartDate?: string;
  targetDate?: string;
}

function validateMilestonePlanningDates(
  milestone: MilestonePlanningDates,
  context: z.RefinementCtx,
): void {
  if (
    milestone.plannedStartDate !== undefined &&
    milestone.targetDate !== undefined &&
    milestone.plannedStartDate > milestone.targetDate
  ) {
    context.addIssue({
      code: "custom",
      path: ["targetDate"],
      message:
        "Milestone target date cannot precede its planned start date.",
    });
  }
}

/* =========================================================
   Milestone creation input
   ========================================================= */

export const createGoalMilestoneInputSchema =
  z.strictObject({
    ...milestoneFields,

    dependencyIds:
      goalAssociationIdsSchema.optional(),
  }).superRefine(
    validateMilestonePlanningDates,
  );

/* =========================================================
   Normalized milestone creation input
   ========================================================= */

export const normalizedCreateGoalMilestoneInputSchema =
  createGoalMilestoneInputSchema.transform(
    (input) => ({
      ...input,

      dependencyIds:
        input.dependencyIds ?? [],
    }),
  );

export type NormalizedCreateGoalMilestoneInput =
  z.infer<
    typeof normalizedCreateGoalMilestoneInputSchema
  >;

/* =========================================================
   Persisted milestone entity
   ========================================================= */

export const goalMilestoneDocumentSchema =
  z.strictObject({
    ...goalOwnedEntityFields,
    ...milestoneFields,

    status: goalMilestoneStatusSchema,

    dependencyIds: goalAssociationIdsSchema,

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
  }).superRefine((milestone, context) => {
    /* -----------------------------------------------------
       Shared validation
       ----------------------------------------------------- */

    validateGoalEntityTimestamps(
      milestone,
      context,
    );

    validateMilestonePlanningDates(
      milestone,
      context,
    );

    /* -----------------------------------------------------
       Dependency identity
       ----------------------------------------------------- */

    if (
      milestone.dependencyIds.includes(
        milestone.id,
      )
    ) {
      context.addIssue({
        code: "custom",
        path: ["dependencyIds"],
        message:
          "A milestone cannot depend on itself.",
      });
    }

    /* -----------------------------------------------------
       Lifecycle timestamp boundaries
       ----------------------------------------------------- */

    const createdAt =
      Date.parse(milestone.createdAt);

    const updatedAt =
      Date.parse(milestone.updatedAt);

    const statusChangedAt =
      Date.parse(milestone.statusChangedAt);

    const lifecycleTimestampFields = [
      "firstActivatedAt",
      "statusChangedAt",
      "completedAt",
      "skippedAt",
      "cancelledAt",
    ] as const;

    for (const field of lifecycleTimestampFields) {
      const value = milestone[field];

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
            "Lifecycle timestamp must fall within the milestone's recorded lifetime.",
        });
      }
    }

    if (
      milestone.firstActivatedAt !== undefined &&
      Date.parse(milestone.firstActivatedAt) >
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
      milestone.status === "in_progress" &&
      milestone.firstActivatedAt === undefined
    ) {
      context.addIssue({
        code: "custom",
        path: ["firstActivatedAt"],
        message:
          "An in-progress milestone requires an activation timestamp.",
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
      const value = milestone[field];

      if (milestone.status === status) {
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
            `Field ${field} is incompatible with status ${milestone.status}.`,
        });
      }
    }

    /* -----------------------------------------------------
       Completion date consistency
       ----------------------------------------------------- */

    if (
      milestone.status === "completed" &&
      milestone.completionDateKey === undefined
    ) {
      context.addIssue({
        code: "custom",
        path: ["completionDateKey"],
        message:
          "A completed milestone requires a completion date.",
      });
    }

    if (
      milestone.status !== "completed" &&
      milestone.completionDateKey !== undefined
    ) {
      context.addIssue({
        code: "custom",
        path: ["completionDateKey"],
        message:
          "Only completed milestones may have a current completion date.",
      });
    }
  });