import type {
  DailyActivityRecord,
  DailyScheduleRecord,
  ResolvedScheduleActivity,
} from "@/types/schedule";

import type {
  DailyRecordLifecycle,
  RemovedDailyActivityRecord,
} from "@/types/scheduleReconciliation";

import type {
  ISODateTime,
} from "@/types/common";

import {
  createDailyActivityRecord,
  hasRecordedActivityProgress,
} from "./progress";

/* =========================================================
   Meaningful activity progress
========================================================= */

export function hasPreservableActivityProgress(
  record: DailyActivityRecord
): boolean {
  const progress = record.progress;

  return (
    hasRecordedActivityProgress(record) ||
    Boolean(progress.statusUpdatedAt) ||
    (progress.completionPercentage ?? 0) > 0
  );
}

/* =========================================================
   Meaningful daily progress
========================================================= */

export function hasPreservableDailyProgress(
  record: DailyScheduleRecord
): boolean {
  return (
    record.activities.some(
      hasPreservableActivityProgress
    ) ||
    (record.removedActivities ?? []).some(
      (item) =>
        hasPreservableActivityProgress(
          item.record
        )
    ) ||
    Boolean(record.notes?.trim())
  );
}

/* =========================================================
   Determine daily record lifecycle
========================================================= */

export function getDailyRecordLifecycle(
  record?: DailyScheduleRecord | null
): DailyRecordLifecycle {
  if (!record) {
    return "unrecorded";
  }

  if (record.finalizedAt) {
    return "finalized";
  }

  if (hasPreservableDailyProgress(record)) {
    return "with-progress";
  }

  return "recorded";
}

/* =========================================================
   Preserve progress for an updated activity
========================================================= */

export function preserveActivityProgress(
  previous: DailyActivityRecord,
  next: ResolvedScheduleActivity
): DailyActivityRecord {
  if (
    previous.activity.occurrenceId !==
    next.occurrenceId
  ) {
    throw new Error(
      "Progress cannot be transferred between different activity occurrences."
    );
  }

  const snapshot = structuredClone(next);
  if (snapshot.link?.feature === "library") delete snapshot.link;
  if (previous.activity.link?.feature === "library" && !snapshot.link) {
    snapshot.link = structuredClone(previous.activity.link);
  }

  return {
    activity: {
      ...snapshot,

      createdAt: previous.activity.createdAt,
    },

    progress: structuredClone(
      previous.progress
    ),
  };
}

/* =========================================================
   Initialize a new activity
========================================================= */

export function initializeReconciledActivity(
  activity: ResolvedScheduleActivity
): DailyActivityRecord {
  return createDailyActivityRecord(activity);
}

/* =========================================================
   Preserve a removed activity
========================================================= */

export function preserveRemovedActivity(
  record: DailyActivityRecord,
  removedAt: ISODateTime,
  reason?: string
): RemovedDailyActivityRecord {
  return {
    record: structuredClone(record),

    removedAt,

    ...(reason?.trim()
      ? { reason: reason.trim() }
      : {}),
  };
}

/* =========================================================
   Restore a previously removed activity
========================================================= */

export function restoreRemovedActivity(
  removed: RemovedDailyActivityRecord,
  next: ResolvedScheduleActivity
): DailyActivityRecord {
  return preserveActivityProgress(
    removed.record,
    next
  );
}

/* =========================================================
   Determine whether removal requires confirmation
========================================================= */

export function requiresRemovalConfirmation(
  record: DailyActivityRecord
): boolean {
  return record.progress.status === "in-progress";
}