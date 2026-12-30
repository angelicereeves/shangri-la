import type {
  SharedScheduleTiming,
} from "@/lib/validation/relationship/projections/schedule";

import {
  scheduleActivityTimingSchema,
} from "@/lib/validation/schedule";

import {
  normalizeCollaborativeTiming,
} from "../../shared/collaboration/scheduleTiming";

export interface ScheduleTimingFormDraft {
  mode: SharedScheduleTiming["mode"];
  startTime: string;
  endTime: string;
  durationMinutes: string;
  endsNextDay: boolean;
}

export function createTimingFormDraft(
  timing?: SharedScheduleTiming,
): ScheduleTimingFormDraft {
  return {
    mode: timing?.mode ?? "fixed",
    startTime: timing?.startTime ?? "09:00",
    endTime: timing?.endTime ?? "10:00",
    durationMinutes: String(
      timing?.durationMinutes ?? 30,
    ),
    endsNextDay: timing?.endsNextDay ?? false,
  };
}

export function validateTimingFormDraft(
  draft: ScheduleTimingFormDraft,
) {
  const candidate =
    draft.mode === "fixed"
      ? {
          mode: draft.mode,
          startTime: draft.startTime,
          endTime: draft.endTime,
          endsNextDay: draft.endsNextDay,
        }
      : draft.mode === "flexible"
        ? {
            mode: draft.mode,
            durationMinutes:
              draft.durationMinutes.trim() === ""
                ? undefined
                : Number(draft.durationMinutes),
          }
        : {
            mode: draft.mode,
          };

  const result =
    scheduleActivityTimingSchema.safeParse(candidate);

  if (!result.success) {
    return {
      success: false as const,
      errors: result.error.issues.map(
        (issue) => issue.message,
      ),
    };
  }

  return {
    success: true as const,
    timing: normalizeCollaborativeTiming(
      result.data,
    ),
  };
}
