import type {
  CollaborativeMutationDraft,
} from "./collaborativeRequest";

import {
  collaborativeScheduleProgressSchema,
  SCHEDULE_PROGRESS_OPERATION,
  type CollaborativeScheduleProgressInput,
} from "../../shared/collaboration/scheduleProgress";

export const scheduleProgressPayloadSchema =
  collaborativeScheduleProgressSchema;

export type ScheduleProgressPayload =
  CollaborativeScheduleProgressInput;

export function createScheduleProgressDraft(
  payload: ScheduleProgressPayload,
): CollaborativeMutationDraft {
  return {
    operation: SCHEDULE_PROGRESS_OPERATION,
    payload: scheduleProgressPayloadSchema.parse(
      payload,
    ),
  };
}
