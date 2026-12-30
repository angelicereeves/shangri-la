import type {
  ScheduleAssignment,
} from "@/types/schedule";

import {
  serializeScheduleEditValue,
} from "@/features/schedule/utils/scheduleEditFingerprint";

export function projectCollaborativeAssignmentState(
  assignment: ScheduleAssignment,
) {
  return {
    label: assignment.label?.trim() || null,
    enabled: assignment.enabled,
    priority: assignment.priority,

    recurrence: {
      type: assignment.recurrence.type,
      startDate: assignment.recurrence.startDate,
      endDate: assignment.recurrence.endDate ?? null,
      daysOfWeek: [
        ...(assignment.recurrence.daysOfWeek ?? []),
      ].sort(),
    },
  };
}

export function createAssignmentStateFingerprint(
  state: ReturnType<
    typeof projectCollaborativeAssignmentState
  >,
): string {
  return serializeScheduleEditValue(state);
}

export function getAssignmentStateFingerprint(
  assignment: ScheduleAssignment,
): string {
  return createAssignmentStateFingerprint(
    projectCollaborativeAssignmentState(assignment),
  );
}
