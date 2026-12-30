import { z } from "zod";

import {
  scheduleActivityTimingSchema,
  scheduleEntityIdSchema,
} from "@/lib/validation/schedule";

import {
  normalizeActivityTiming,
} from "@/features/schedule/utils/activities";

import {
  serializeScheduleEditValue,
} from "@/features/schedule/utils/scheduleEditFingerprint";

import type {
  ScheduleActivity,
} from "@/types/schedule";

export const SCHEDULE_TIMING_OPERATION =
  "timing.update" as const;

export const SCHEDULE_TIMING_CAPABILITY =
  "timing.edit" as const;

export const collaborativeScheduleTimingSchema = z
  .object({
    occurrenceId: scheduleEntityIdSchema,

    expectedTimingFingerprint: z
      .string()
      .min(1)
      .max(1024),

    timing: scheduleActivityTimingSchema,
  })
  .strict();

export type CollaborativeScheduleTimingInput =
  z.infer<typeof collaborativeScheduleTimingSchema>;

export function projectCollaborativeTimingState(
  timing: ScheduleActivity["timing"],
) {
  const normalized = normalizeActivityTiming(
    scheduleActivityTimingSchema.parse(timing),
  );

  return {
    mode: normalized.mode,
    startTime: normalized.startTime ?? null,
    endTime: normalized.endTime ?? null,
    durationMinutes: normalized.durationMinutes ?? null,
    endsNextDay: normalized.endsNextDay ?? false,
  };
}

export function getTimingStateFingerprint(
  timing: ScheduleActivity["timing"],
): string {
  return serializeScheduleEditValue(
    projectCollaborativeTimingState(timing),
  );
}

export function normalizeCollaborativeTiming(
  timing: ScheduleActivity["timing"],
): ScheduleActivity["timing"] {
  return scheduleActivityTimingSchema.parse(
    normalizeActivityTiming(
      scheduleActivityTimingSchema.parse(timing),
    ),
  );
}
