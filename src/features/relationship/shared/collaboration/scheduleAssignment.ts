import { z } from "zod";

import {
  createScheduleAssignmentSchema,
  scheduleRecurrenceSchema,
  scheduleTimestampSchema,
} from "@/lib/validation/schedule";

const assignmentChangesSchema =
  createScheduleAssignmentSchema
    .pick({
      label: true,
      priority: true,
    })
    .partial()
    .strict()
    .refine(
      (changes) =>
        changes.label !== undefined ||
        changes.priority !== undefined,
      "At least one assignment change is required.",
    );

export const collaborativeAssignmentUpdateSchema =
  z.object({
    expectedUpdatedAt: scheduleTimestampSchema,
    expectedStateFingerprint: z.string().min(1).max(8192),
    changes: assignmentChangesSchema,
  }).strict();

export const collaborativeRecurrenceUpdateSchema =
  z.object({
    expectedUpdatedAt: scheduleTimestampSchema,
    expectedStateFingerprint: z.string().min(1).max(8192),
    recurrence: scheduleRecurrenceSchema,
  }).strict();

export const SCHEDULE_ASSIGNMENT_OPERATIONS = {
  "assignment.update": {
    capability: "assignment.edit",
    schema: collaborativeAssignmentUpdateSchema,
  },

  "recurrence.update": {
    capability: "recurrence.edit",
    schema: collaborativeRecurrenceUpdateSchema,
  },
} as const;

export type ScheduleAssignmentOperation =
  keyof typeof SCHEDULE_ASSIGNMENT_OPERATIONS;
