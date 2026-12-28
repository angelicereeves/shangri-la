import { z } from "zod";

import {
  createScheduleTemplateSchema,
  updateScheduleActivitySchema,
  scheduleEntityIdSchema,
} from "@/lib/validation/schedule";

import { SCHEDULE_LIMITS } from "@/config/schedule";

const expectedVersion = z
  .number()
  .int()
  .min(1)
  .max(Number.MAX_SAFE_INTEGER);

const templateChangesSchema =
  createScheduleTemplateSchema
    .pick({
      name: true,
      description: true,
      color: true,
      icon: true,
    })
    .partial()
    .strict()
    .refine(
      (changes) => Object.keys(changes).length > 0,
      "At least one template change is required.",
    );

const activityFieldsSchema =
  updateScheduleActivitySchema
    .pick({
      title: true,
      description: true,
      category: true,
      color: true,
      icon: true,
      timing: true,
      priority: true,
      optional: true,
    })
    .strict();

const activityChangesSchema =
  activityFieldsSchema.refine(
    (changes) => Object.keys(changes).length > 0,
    "At least one activity change is required.",
  );

const newActivitySchema =
  activityFieldsSchema.required({
    title: true,
    category: true,
    color: true,
    icon: true,
    timing: true,
    priority: true,
    optional: true,
  });

export const collaborativeTemplateUpdateSchema =
  z.object({
    expectedVersion,
    changes: templateChangesSchema,
  }).strict();

export const collaborativeTemplateActivityAddSchema =
  z.object({
    expectedVersion,
    activity: newActivitySchema,
  }).strict();

export const collaborativeTemplateActivityUpdateSchema =
  z.object({
    expectedVersion,
    activityId: scheduleEntityIdSchema,
    changes: activityChangesSchema,
  }).strict();

export const collaborativeTemplateActivityRemoveSchema =
  z.object({
    expectedVersion,
    activityId: scheduleEntityIdSchema,
  }).strict();

export const collaborativeTemplateActivityReorderSchema =
  z.object({
    expectedVersion,
    activityIds: z
      .array(scheduleEntityIdSchema)
      .max(SCHEDULE_LIMITS.activitiesPerTemplate)
      .refine(
        (ids) => new Set(ids).size === ids.length,
        "Activity identifiers must be unique.",
      ),
  }).strict();

export const SCHEDULE_TEMPLATE_OPERATIONS = {
  "template.update": {
    capability: "template.edit",
    schema: collaborativeTemplateUpdateSchema,
    structural: false,
  },

  "activity.add": {
    capability: "activities.add",
    schema: collaborativeTemplateActivityAddSchema,
    structural: true,
  },

  "activity.update": {
    capability: "activities.edit",
    schema: collaborativeTemplateActivityUpdateSchema,
    structural: true,
  },

  "activity.remove": {
    capability: "activities.remove",
    schema: collaborativeTemplateActivityRemoveSchema,
    structural: true,
  },

  "activity.reorder": {
    capability: "activities.reorder",
    schema: collaborativeTemplateActivityReorderSchema,
    structural: true,
  },
} as const;

export type ScheduleTemplateOperation =
  keyof typeof SCHEDULE_TEMPLATE_OPERATIONS;
