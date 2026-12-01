import type {
  DailyActivityRecord,
  DailyScheduleRecord,
  DailyScheduleStatistics,
  ResolvedDailySchedule,
} from "@/types/schedule";

import {
  getActivityDuration,
} from "./activities";

import {
  createDailyActivityRecords,
  getActivityCompletionPercentage,
} from "./progress";

/* =========================================================
   Empty statistics
========================================================= */

export function createEmptyScheduleStatistics():
  DailyScheduleStatistics {
  return {
    totalActivities: 0,

    requiredActivities: 0,

    optionalActivities: 0,

    pendingActivities: 0,

    inProgressActivities: 0,

    completedActivities: 0,

    partiallyCompletedActivities: 0,

    skippedActivities: 0,

    cancelledActivities: 0,

    plannedMinutes: 0,

    completedMinutes: 0,

    recordedActualMinutes: 0,

    completionPercentage: 0,
  };
}

/* =========================================================
   Calculate activity statistics
========================================================= */

export function calculateActivityStatistics(
  records: readonly DailyActivityRecord[]
): DailyScheduleStatistics {
  const statistics =
    createEmptyScheduleStatistics();

  let eligibleActivities = 0;

  let completionTotal = 0;

  for (const record of records) {
    const {
      activity,
      progress,
    } = record;

    const plannedMinutes =
      getActivityDuration(activity.timing);

    const completionPercentage =
      getActivityCompletionPercentage(
        progress
      );

    statistics.totalActivities += 1;

    if (activity.optional) {
      statistics.optionalActivities += 1;
    } else {
      statistics.requiredActivities += 1;
    }

    if (progress.status !== "cancelled") {
      statistics.plannedMinutes +=
        plannedMinutes;
    }

    statistics.recordedActualMinutes +=
      progress.actualDurationMinutes ?? 0;

    switch (progress.status) {
      case "pending":
        statistics.pendingActivities += 1;

        break;

      case "in-progress":
        statistics.inProgressActivities += 1;

        break;

      case "completed":
        statistics.completedActivities += 1;

        statistics.completedMinutes +=
          plannedMinutes;

        break;

      case "partially-completed":
        statistics.partiallyCompletedActivities += 1;

        statistics.completedMinutes +=
          plannedMinutes *
          (completionPercentage / 100);

        break;

      case "skipped":
        statistics.skippedActivities += 1;

        break;

      case "cancelled":
        statistics.cancelledActivities += 1;

        break;
    }

    // Optional activities and cancelled
    // activities do not reduce the main
    // daily completion percentage.

    if (
      !activity.optional &&
      progress.status !== "cancelled"
    ) {
      eligibleActivities += 1;

      completionTotal +=
        completionPercentage;
    }
  }

  statistics.completedMinutes =
    Math.round(
      statistics.completedMinutes
    );

  statistics.completionPercentage =
    eligibleActivities > 0
      ? Math.round(
          completionTotal /
          eligibleActivities
        )
      : 0;

  return statistics;
}

/* =========================================================
   Calculate recorded daily statistics
========================================================= */

export function calculateDailyStatistics(
  record: DailyScheduleRecord
): DailyScheduleStatistics {
  return calculateActivityStatistics(
    record.activities
  );
}

/* =========================================================
   Calculate unrecorded schedule statistics
========================================================= */

export function calculatePlannedStatistics(
  schedule: ResolvedDailySchedule
): DailyScheduleStatistics {
  return calculateActivityStatistics(
    createDailyActivityRecords(schedule)
  );
}

/* =========================================================
   Convert minutes into a readable duration
========================================================= */

export function formatScheduleDuration(
  minutes: number
): string {
  const roundedMinutes = Math.max(
    0,
    Math.round(minutes)
  );

  const hours = Math.floor(
    roundedMinutes / 60
  );

  const remainingMinutes =
    roundedMinutes % 60;

  if (hours === 0) {
    return `${remainingMinutes}m`;
  }

  if (remainingMinutes === 0) {
    return `${hours}h`;
  }

  return `${hours}h ${remainingMinutes}m`;
}

/* =========================================================
   Calculate remaining planned minutes
========================================================= */

export function getRemainingPlannedMinutes(
  records: readonly DailyActivityRecord[]
): number {
  return Math.round(
    records.reduce(
      (total, record) => {
        if (
          record.progress.status === "cancelled" ||
          record.progress.status === "skipped"
        ) {
          return total;
        }

        const duration =
          getActivityDuration(
            record.activity.timing
          );

        const completion =
          getActivityCompletionPercentage(
            record.progress
          );

        return (
          total +
          duration *
          (1 - completion / 100)
        );
      },
      0
    )
  );
}