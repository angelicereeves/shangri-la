import {
  getScheduleAssignmentCollaborationEligibility,
} from "../../../shared/collaboration/scheduleAssignmentEligibility";

import type {
  ScheduleActivity,
  ScheduleTemplate,
  ScheduleAssignment,
  DailyScheduleRecord,
} from "@/types/schedule";

import type {
  SharedResourceValue,
} from "@/types/relationship/sharedResources";

import {
  projectCollaborativeAssignmentState,
  getAssignmentStateFingerprint,
} from "../../../shared/collaboration/scheduleAssignmentState";

export function projectScheduleActivity(
  activity: ScheduleActivity,
): SharedResourceValue {
  return {
    id: activity.id,
    title: activity.title,
    description: activity.description ?? null,
    category: activity.category,
    color: activity.color,
    icon: activity.icon,
    priority: activity.priority,
    optional: activity.optional,
    sortOrder: activity.sortOrder,

    timing: {
      mode: activity.timing.mode,
      startTime:
        activity.timing.startTime ?? null,
      endTime:
        activity.timing.endTime ?? null,
      durationMinutes:
        activity.timing.durationMinutes ?? null,
      endsNextDay:
        activity.timing.endsNextDay ?? false,
    },
  };
}

export function projectScheduleTemplate(
  template: ScheduleTemplate,
  structuralEditable = false,
): Record<string, SharedResourceValue> {
  const canEditStructure =
    structuralEditable &&
    !template.archived &&
    template.version < Number.MAX_SAFE_INTEGER;

  return {
    name: template.name,
    description: template.description ?? null,
    type: template.type,
    color: template.color,
    icon: template.icon,
    version: template.version,
    archived: template.archived,

    collaboration: {
      structuralEditable: canEditStructure,
    },

    activities: template.activities.map((activity) => {
      const editable =
        canEditStructure &&
        !activity.link &&
        !activity.reminder;

      return {
        ...(projectScheduleActivity(activity) as Record<
          string,
          SharedResourceValue
        >),

        collaboration: {
          editable,
          removable:
            editable &&
            !activity.notes?.trim(),
        },
      };
    }),
  };
}

export function projectScheduleAssignment(
  assignment: ScheduleAssignment,
  referenceDate: string | null = null,
): Record<string, SharedResourceValue> {
  const eligibility =
    getScheduleAssignmentCollaborationEligibility(
      assignment,
      referenceDate,
    );

  return {
    ...projectCollaborativeAssignmentState(assignment),

    stateFingerprint:
      getAssignmentStateFingerprint(assignment),

    collaboration: {
      detailsEditable: eligibility.detailsEditable,
      priorityEditable: eligibility.priorityEditable,
      recurrenceEditable: eligibility.recurrenceEditable,
      referenceDate: eligibility.referenceDate,
    },
  };
}

export function projectDailyScheduleRecord(
  record: DailyScheduleRecord,
): Record<string, SharedResourceValue> {
  return {
    dateKey: record.dateKey,
    dayOfWeek: record.dayOfWeek,
    timezone: record.timezone,
    source: record.source,
    templateName: record.templateName ?? null,
    finalizedAt: record.finalizedAt ?? null,

    activities: record.activities.map(
      ({ activity, progress }) => ({
        activity:
          projectScheduleActivity(activity),

        occurrenceId:
          activity.occurrenceId,

        collaboration: {
          progressEditable:
            !record.finalizedAt &&
            !activity.link &&
            !progress.linkedRecordId,

          timingEditable:
            !record.finalizedAt &&
            !activity.link &&
            !progress.linkedRecordId &&
            !activity.reminder,
        },

        progress: {
          status: progress.status,
          startedAt:
            progress.startedAt ?? null,
          completedAt:
            progress.completedAt ?? null,
          actualDurationMinutes:
            progress.actualDurationMinutes ?? null,
          completionPercentage:
            progress.completionPercentage ?? null,
        },
      }),
    ),
  };
}
