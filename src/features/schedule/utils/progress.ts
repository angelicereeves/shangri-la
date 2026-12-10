import type {
  ActivityStatus,
  ISODateTime,
} from "@/types/common";

import type {
  ScheduleActivityProgress,
  ResolvedScheduleActivity,
  ResolvedDailySchedule,
  DailyActivityRecord,
  DailyScheduleRecord,
  UpdateScheduleActivityProgressInput,
} from "@/types/schedule";

import {
  scheduleActivityProgressSchema,
  updateScheduleActivityProgressSchema,
} from "@/lib/validation/schedule";

/* =========================================================
   Default activity progress
========================================================= */

export function createActivityProgress(
  occurrenceId: string
): ScheduleActivityProgress {
  return scheduleActivityProgressSchema.parse({
    occurrenceId,

    status: "pending",

    completionPercentage: 0,
  });
}

/* =========================================================
   Create an activity record
========================================================= */

export function createDailyActivityRecord(
  activity: ResolvedScheduleActivity
): DailyActivityRecord {
  const snapshot = structuredClone(activity);
  if (snapshot.link?.feature === "library") delete snapshot.link;

  return {
    activity: snapshot,

    progress: createActivityProgress(
      activity.occurrenceId
    ),
  };
}

/* =========================================================
   Create initial daily activity records
========================================================= */

export function createDailyActivityRecords(
  schedule: ResolvedDailySchedule
): DailyActivityRecord[] {
  return schedule.activities.map(
    createDailyActivityRecord
  );
}

/* =========================================================
   Terminal activity statuses
========================================================= */

export function isActivityFinished(
  status: ActivityStatus
): boolean {
  return [
    "completed",
    "partially-completed",
    "skipped",
    "cancelled",
  ].includes(status);
}

/* =========================================================
   Calculate completion percentage
========================================================= */

export function getActivityCompletionPercentage(
  progress: ScheduleActivityProgress
): number {
  switch (progress.status) {
    case "completed":
      return 100;

    case "partially-completed":
      return progress.completionPercentage ?? 50;

    case "in-progress":
      return progress.completionPercentage ?? 0;

    default:
      return 0;
  }
}

/* =========================================================
   Update activity progress
========================================================= */

export function applyActivityProgressUpdate(
  existing: ScheduleActivityProgress,
  input: UpdateScheduleActivityProgressInput,
  now: ISODateTime = new Date().toISOString()
): ScheduleActivityProgress {
  const changes =
    updateScheduleActivityProgressSchema.parse(
      input
    );

  const status =
    changes.status ?? existing.status;

  const statusChanged =
    status !== existing.status;

  const progress: ScheduleActivityProgress = {
    ...existing,

    ...changes,

    occurrenceId: existing.occurrenceId,

    status,
  };

  if (statusChanged) {
    progress.statusUpdatedAt = now;

    switch (status) {
      case "pending": {
        delete progress.startedAt;

        delete progress.completedAt;

        delete progress.actualDurationMinutes;

        delete progress.linkedRecordId;

        progress.completionPercentage = 0;

        break;
      }

      case "in-progress": {
        progress.startedAt =
          existing.startedAt ?? now;

        delete progress.completedAt;

        progress.completionPercentage =
          changes.completionPercentage ??
          (
            existing.status ===
            "partially-completed"
              ? existing.completionPercentage ?? 50
              : 0
          );

        break;
      }

      case "completed": {
        progress.completedAt = now;

        progress.completionPercentage = 100;

        break;
      }

      case "partially-completed": {
        delete progress.completedAt;

        progress.completionPercentage =
          changes.completionPercentage ??
          (
            existing.completionPercentage &&
            existing.completionPercentage < 100
              ? existing.completionPercentage
              : 50
          );

        break;
      }

      case "skipped":
      case "cancelled": {
        delete progress.completedAt;

        progress.completionPercentage = 0;

        break;
      }
    }
  }

  if (status === "completed") {
    progress.completionPercentage = 100;
  }

  if (
    status === "pending" ||
    status === "skipped" ||
    status === "cancelled"
  ) {
    progress.completionPercentage = 0;
  }

  return scheduleActivityProgressSchema.parse(
    progress
  );
}

/* =========================================================
   Find an activity record
========================================================= */

export function findDailyActivityRecord(
  record: DailyScheduleRecord,
  occurrenceId: string
): DailyActivityRecord | undefined {
  return record.activities.find(
    (item) =>
      item.activity.occurrenceId === occurrenceId
  );
}

/* =========================================================
   Update a daily activity record
========================================================= */

export function updateDailyActivityRecord(
  record: DailyActivityRecord,
  changes: UpdateScheduleActivityProgressInput
): DailyActivityRecord {
  return {
    activity: record.activity,

    progress: applyActivityProgressUpdate(
      record.progress,
      changes
    ),
  };
}

/* =========================================================
   Reset activity progress
========================================================= */

export function resetActivityProgress(
  occurrenceId: string
): ScheduleActivityProgress {
  return createActivityProgress(
    occurrenceId
  );
}

/* =========================================================
   Check for recorded progress
========================================================= */

export function hasRecordedActivityProgress(
  record: DailyActivityRecord
): boolean {
  const progress = record.progress;

  return (
    progress.status !== "pending" ||
    Boolean(progress.startedAt) ||
    Boolean(progress.completedAt) ||
    Boolean(progress.notes?.trim()) ||
    Boolean(progress.linkedRecordId) ||
    (progress.actualDurationMinutes ?? 0) > 0
  );
}

/* =========================================================
   Check for meaningful daily progress
========================================================= */

export function hasRecordedDailyProgress(
  record: DailyScheduleRecord
): boolean {
  return (
    record.activities.some(
      hasRecordedActivityProgress
    ) ||
    Boolean(record.notes?.trim())
  );
}