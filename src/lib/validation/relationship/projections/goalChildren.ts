import { z } from "zod";

import {
  goalEntityIdSchema,
  goalTitleSchema,
  goalMilestoneStatusSchema,
  goalActionStatusSchema,
  goalOrderSchema,
  goalPrioritySchema,
  goalDateKeySchema,
  goalTimestampSchema,
  goalVersionSchema,
  goalSequenceSchema,
  goalBasisPointsSchema,
} from "@/lib/validation/goalPrimitives";

import {
  goalActionDurationSchema,
} from "@/lib/validation/goalAction";

import {
  goalProgressOperationSchema,
} from "@/lib/validation/goalProgressOperation";

import {
  goalProgressRecordStatusSchema,
} from "@/lib/validation/goalProgressRecord";

export const sharedGoalMilestoneSchema =
  z.strictObject({
    id: goalEntityIdSchema,
    title: goalTitleSchema,
    status: goalMilestoneStatusSchema,
    order: goalOrderSchema,
    priority: goalPrioritySchema.nullable(),
    weight: goalBasisPointsSchema.nullable(),
    plannedStartDate: goalDateKeySchema.nullable(),
    targetDate: goalDateKeySchema.nullable(),
    completedAt: goalTimestampSchema.nullable(),
    version: goalVersionSchema,
  });

export const sharedGoalActionSchema =
  z.strictObject({
    id: goalEntityIdSchema,
    milestoneId: goalEntityIdSchema.nullable(),
    title: goalTitleSchema,
    status: goalActionStatusSchema,
    order: goalOrderSchema,
    priority: goalPrioritySchema.nullable(),
    isRequired: z.boolean(),
    targetDate: goalDateKeySchema.nullable(),
    estimatedDurationMinutes:
      goalActionDurationSchema.nullable(),
    completedAt: goalTimestampSchema.nullable(),
    version: goalVersionSchema,
  });

export const sharedGoalProgressRecordSchema =
  z.strictObject({
    id: goalEntityIdSchema,
    sequence: goalSequenceSchema,
    version: goalVersionSchema,
    currentRevision: goalVersionSchema,
    measurementRevision: goalVersionSchema,
    effectiveDateKey: goalDateKeySchema,
    recordedAt: goalTimestampSchema,
    status: goalProgressRecordStatusSchema,
    operation: goalProgressOperationSchema,
    formattedValue: z.string().nullable(),
  });

function validateOrderedChildren(
  items: readonly {
    id: string;
    order: number;
  }[],
  context: z.RefinementCtx,
): void {
  const ids = new Set<string>();

  for (const [index, item] of items.entries()) {
    if (ids.has(item.id)) {
      context.addIssue({
        code: "custom",
        path: ["items", index, "id"],
        message: "Duplicate shared Goal child.",
      });
    }

    ids.add(item.id);

    if (
      index > 0 &&
      items[index - 1].order > item.order
    ) {
      context.addIssue({
        code: "custom",
        path: ["items", index, "order"],
        message: "Shared Goal children must be ordered.",
      });
    }
  }
}

export const sharedGoalMilestonesSchema =
  z.strictObject({
    items: z.array(sharedGoalMilestoneSchema).max(100),
    hasMore: z.boolean(),
  }).superRefine((page, context) => {
    validateOrderedChildren(page.items, context);

    if (page.hasMore && page.items.length !== 100) {
      context.addIssue({
        code: "custom",
        path: ["hasMore"],
        message: "Truncated milestone pages must be full.",
      });
    }
  });

export const sharedGoalActionsSchema =
  z.strictObject({
    items: z.array(sharedGoalActionSchema).max(100),
    hasMore: z.boolean(),
  }).superRefine((page, context) => {
    validateOrderedChildren(page.items, context);

    if (page.hasMore && page.items.length !== 100) {
      context.addIssue({
        code: "custom",
        path: ["hasMore"],
        message: "Truncated action pages must be full.",
      });
    }
  });

export const sharedGoalProgressHistorySchema =
  z.strictObject({
    items: z.array(sharedGoalProgressRecordSchema).max(50),
    hasMore: z.boolean(),
    limit: z.literal(50),
  }).superRefine((page, context) => {
    const ids = new Set<string>();

    for (const [index, item] of page.items.entries()) {
      if (ids.has(item.id)) {
        context.addIssue({
          code: "custom",
          path: ["items", index, "id"],
          message: "Duplicate Goal progress record.",
        });
      }

      ids.add(item.id);

      if (
        index > 0 &&
        page.items[index - 1].sequence <= item.sequence
      ) {
        context.addIssue({
          code: "custom",
          path: ["items", index, "sequence"],
          message:
            "Goal progress history must have descending sequences.",
        });
      }
    }

    if (page.hasMore && page.items.length !== page.limit) {
      context.addIssue({
        code: "custom",
        path: ["hasMore"],
        message: "Truncated history pages must be full.",
      });
    }
  });

export type SharedGoalMilestone =
  z.output<typeof sharedGoalMilestoneSchema>;

export type SharedGoalAction =
  z.output<typeof sharedGoalActionSchema>;

export type SharedGoalProgressRecord =
  z.output<typeof sharedGoalProgressRecordSchema>;
