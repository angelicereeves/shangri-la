import { z } from "zod";

import {
  goalDateKeySchema,
  goalEntityIdSchema,
  goalOrderSchema,
  goalPrioritySchema,
  goalTitleSchema,
  goalVersionSchema,
} from "@/lib/validation/goalPrimitives";

import {
  goalActionDurationSchema,
} from "@/lib/validation/goalAction";

export const GOAL_CHILD_MANAGE_CAPABILITY =
  "children.manage";

export const GOAL_CHILD_PROGRESS_CAPABILITY =
  "children.progress";

const baseFields = {
  expectedGoalVersion: goalVersionSchema,
};

const existingChildFields = {
  ...baseFields,
  entityId: goalEntityIdSchema,
  expectedVersion: goalVersionSchema,
};

const presentationFields = {
  title: goalTitleSchema,
  priority: goalPrioritySchema.optional(),
  targetDate: goalDateKeySchema.optional(),
};

const editablePresentationFields = {
  title: goalTitleSchema.optional(),
  priority: goalPrioritySchema.nullable().optional(),
  targetDate: goalDateKeySchema.nullable().optional(),
};

export const collaborativeMilestoneCreateSchema =
  z.strictObject({
    ...baseFields,
    order: goalOrderSchema,
    input: z.strictObject({
      ...presentationFields,
      plannedStartDate: goalDateKeySchema.optional(),
    }),
  });

export const collaborativeActionCreateSchema =
  z.strictObject({
    ...baseFields,
    order: goalOrderSchema,
    input: z.strictObject({
      ...presentationFields,
      milestoneId: goalEntityIdSchema.optional(),
      estimatedDurationMinutes:
        goalActionDurationSchema.optional(),
      isRequired: z.boolean().optional(),
    }),
  });

function hasUpdates(
  updates: Record<string, unknown>,
): boolean {
  return Object.values(updates).some(
    (value) => value !== undefined,
  );
}

export const collaborativeMilestoneEditSchema =
  z.strictObject({
    ...existingChildFields,
    updates: z.strictObject({
      ...editablePresentationFields,
      plannedStartDate:
        goalDateKeySchema.nullable().optional(),
    }).refine(
      hasUpdates,
      "At least one editable field is required.",
    ),
  });

export const collaborativeActionEditSchema =
  z.strictObject({
    ...existingChildFields,
    updates: z.strictObject({
      ...editablePresentationFields,
      milestoneId:
        goalEntityIdSchema.nullable().optional(),
      estimatedDurationMinutes:
        goalActionDurationSchema.nullable().optional(),
      isRequired: z.boolean().optional(),
    }).refine(
      hasUpdates,
      "At least one editable field is required.",
    ),
  });

export const collaborativeChildTransitionSchema =
  z.strictObject({
    ...existingChildFields,
    transition: z.enum([
      "start",
      "complete",
      "skip",
      "cancel",
      "reopen",
      "reinstate",
    ]),
  });

export const collaborativeChildReorderSchema =
  z.strictObject({
    ...baseFields,
    orderedIds: z.array(goalEntityIdSchema)
      .min(1)
      .max(100)
      .refine(
        (ids) => new Set(ids).size === ids.length,
        "Duplicate child identifiers are not permitted.",
      ),
  });

export const collaborativeGoalChildSchemas = {
  milestoneCreate: collaborativeMilestoneCreateSchema,
  milestoneEdit: collaborativeMilestoneEditSchema,
  milestoneTransition: collaborativeChildTransitionSchema,
  milestoneReorder: collaborativeChildReorderSchema,
  actionCreate: collaborativeActionCreateSchema,
  actionEdit: collaborativeActionEditSchema,
  actionTransition: collaborativeChildTransitionSchema,
  actionReorder: collaborativeChildReorderSchema,
} as const;

export type CollaborativeGoalChildOperation =
  keyof typeof collaborativeGoalChildSchemas;
