import type { ScheduleAssignment } from "@/types/schedule";

export interface ScheduleAssignmentCollaborationEligibility {
  detailsEditable: boolean;
  priorityEditable: boolean;
  recurrenceEditable: boolean;
  referenceDate: string | null;
}

export function getScheduleAssignmentCollaborationEligibility(
  assignment: Pick<ScheduleAssignment, "enabled" | "recurrence">,
  referenceDate: string | null,
): ScheduleAssignmentCollaborationEligibility {
  const readOnly: ScheduleAssignmentCollaborationEligibility = {
    detailsEditable: false,
    priorityEditable: false,
    recurrenceEditable: false,
    referenceDate,
  };

  if (!referenceDate || !assignment.enabled) {
    return readOnly;
  }

  const { startDate, endDate } = assignment.recurrence;

  if (endDate && endDate < referenceDate) {
    return readOnly;
  }

  const futureAssignment = startDate > referenceDate;

  return {
    detailsEditable: true,
    priorityEditable: futureAssignment,
    recurrenceEditable: futureAssignment,
    referenceDate,
  };
}
