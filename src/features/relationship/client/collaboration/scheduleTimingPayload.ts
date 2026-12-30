import type {
  SharedScheduleTiming,
} from "@/lib/validation/relationship/projections/schedule";

import {
  scheduleActivityTimingSchema,
} from "@/lib/validation/schedule";

import {
  collaborativeScheduleTimingSchema,
  getTimingStateFingerprint,
  normalizeCollaborativeTiming,
  SCHEDULE_TIMING_OPERATION,
  type CollaborativeScheduleTimingInput,
} from "../../shared/collaboration/scheduleTiming";

import type {
  CollaborativeMutationDraft,
} from "./collaborativeRequest";

export const scheduleTimingPayloadSchema =
  collaborativeScheduleTimingSchema;

export type ScheduleTimingPayload =
  CollaborativeScheduleTimingInput;

export function parseSharedScheduleTiming(
  timing: SharedScheduleTiming,
) {
  return scheduleActivityTimingSchema.parse({
    mode: timing.mode,
    startTime: timing.startTime ?? undefined,
    endTime: timing.endTime ?? undefined,
    durationMinutes:
      timing.durationMinutes ?? undefined,
    endsNextDay:
      timing.endsNextDay ?? undefined,
  });
}

export function getSharedTimingFingerprint(
  timing: SharedScheduleTiming,
): string {
  return getTimingStateFingerprint(
    parseSharedScheduleTiming(timing),
  );
}

export function createScheduleTimingDraft(
  payload: ScheduleTimingPayload,
): CollaborativeMutationDraft {
  const validated =
    scheduleTimingPayloadSchema.parse(payload);

  return {
    operation: SCHEDULE_TIMING_OPERATION,
    payload: scheduleTimingPayloadSchema.parse({
      ...validated,
      timing: normalizeCollaborativeTiming(
        validated.timing,
      ),
    }),
  };
}
