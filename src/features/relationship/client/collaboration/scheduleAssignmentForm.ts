import type { z } from "zod";

import {
  collaborativeAssignmentUpdateSchema,
  collaborativeRecurrenceUpdateSchema,
} from "../../shared/collaboration/scheduleAssignment";

import type {
  CollaborativeMutationDraft,
} from "./collaborativeRequest";

export type ScheduleAssignmentUpdatePayload = z.input<
  typeof collaborativeAssignmentUpdateSchema
>;

export type ScheduleRecurrenceUpdatePayload = z.input<
  typeof collaborativeRecurrenceUpdateSchema
>;

export function createScheduleAssignmentDraft(
  payload: ScheduleAssignmentUpdatePayload,
): CollaborativeMutationDraft {
  return {
    operation: "assignment.update",
    payload:
      collaborativeAssignmentUpdateSchema.parse(payload),
  };
}

export function createScheduleRecurrenceDraft(
  payload: ScheduleRecurrenceUpdatePayload,
): CollaborativeMutationDraft {
  return {
    operation: "recurrence.update",
    payload:
      collaborativeRecurrenceUpdateSchema.parse(payload),
  };
}
