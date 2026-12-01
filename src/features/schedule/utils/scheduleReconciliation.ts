import {
  SCHEDULE_LIMITS,
} from "@/config/schedule";

import {
  SCHEDULE_RECONCILIATION_LIMITS,
} from "@/config/scheduleReconciliation";

import {
  dailyScheduleRecordSchema,
  resolvedDailyScheduleSchema,
  reconciliationReasonSchema,
  scheduleEditScopeSchema,
  scheduleTimestampSchema,
} from "@/lib/validation/schedule";

import {
  estimateDocumentSize,
  SAFE_DOCUMENT_SIZE_BYTES,
} from "@/lib/firebase/serialization";

import type {
  DailyActivityRecord,
  DailyScheduleRecord,
  ResolvedDailySchedule,
} from "@/types/schedule";

import type {
  ScheduleReconciliationInput,
  ScheduleReconciliationPreview,
  ScheduleReconciliationResult,
  ScheduleReconciliationChange,
  ScheduleReconciliationStatistics,
  ScheduleReconciliationWarning,
  RemovedDailyActivityRecord,
} from "@/types/scheduleReconciliation";

import {
  matchScheduleActivities,
} from "./activityMatching";

import {
  getDailyRecordLifecycle,
  hasPreservableActivityProgress,
  preserveActivityProgress,
  initializeReconciledActivity,
  preserveRemovedActivity,
  restoreRemovedActivity,
  requiresRemovalConfirmation,
} from "./progressPreservation";

import {
  ScheduleReconciliationError,
} from "./reconciliationErrors";

/* =========================================================
   Internal reconciliation result
========================================================= */

interface ReconciliationPlan {
  record: DailyScheduleRecord;

  preview: ScheduleReconciliationPreview;
}

/* =========================================================
   Initialize reconciliation statistics
========================================================= */

function createReconciliationStatistics():
  ScheduleReconciliationStatistics {
  return {
    unchanged: 0,

    updated: 0,

    added: 0,

    removed: 0,

    preserved: 0,

    restored: 0,

    preservedProgress: 0,

    confirmationRequired: 0,
  };
}

/* =========================================================
   Compare schedule-level metadata
========================================================= */

function hasScheduleMetadataChanged(
  record: DailyScheduleRecord,
  schedule: ResolvedDailySchedule
): boolean {
  return (
    record.source !== schedule.source ||
    record.templateId !== schedule.templateId ||
    record.templateName !== schedule.templateName ||
    record.templateVersion !== schedule.templateVersion ||
    record.assignmentId !== schedule.assignmentId ||
    record.overrideId !== schedule.overrideId ||
    record.dayOfWeek !== schedule.dayOfWeek
  );
}

/* =========================================================
   Compare activity order
========================================================= */

function hasActivityOrderChanged(
  record: DailyScheduleRecord,
  schedule: ResolvedDailySchedule
): boolean {
  if (
    record.activities.length !==
    schedule.activities.length
  ) {
    return true;
  }

  return record.activities.some(
    (item, index) =>
      item.activity.occurrenceId !==
      schedule.activities[index]?.occurrenceId
  );
}

/* =========================================================
   Build a reconciliation plan
========================================================= */

function buildReconciliationPlan(
  input: ScheduleReconciliationInput
): ReconciliationPlan {
  const validatedRecord =
    dailyScheduleRecordSchema.safeParse(
      input.record
    );

  if (!validatedRecord.success) {
    throw new ScheduleReconciliationError(
      "invalid-schedule",

      "The existing daily record is invalid."
    );
  }

  if (
    input.schedule.activities.length >
    SCHEDULE_LIMITS.activitiesPerDay
  ) {
    throw new ScheduleReconciliationError(
      "activity-limit-exceeded",

      "The proposed schedule contains too many activities."
    );
  }

  const validatedSchedule =
    resolvedDailyScheduleSchema.safeParse(
      input.schedule
    );

  if (!validatedSchedule.success) {
    throw new ScheduleReconciliationError(
      "invalid-schedule",

      "The proposed daily schedule is invalid."
    );
  }

  const record = validatedRecord.data;

  const schedule = validatedSchedule.data;

  const scope = scheduleEditScopeSchema.parse(
    input.options.scope
  );

  const now = scheduleTimestampSchema.parse(
    input.options.now ??
      new Date().toISOString()
  );

  const reason =
    input.options.reason === undefined
      ? undefined
      : reconciliationReasonSchema.parse(
          input.options.reason
        );

  const lifecycle =
    getDailyRecordLifecycle(record);

  /* -------------------------------------------------------
     Protect finalized records
  ------------------------------------------------------- */

  if (lifecycle === "finalized") {
    throw new ScheduleReconciliationError(
      "finalized-record",

      "This daily record has been finalized and cannot be reconciled."
    );
  }

  /* -------------------------------------------------------
     Match activities
  ------------------------------------------------------- */

  const matching = matchScheduleActivities(
    record,
    schedule
  );

  const statistics =
    createReconciliationStatistics();

  const changes:
    ScheduleReconciliationChange[] = [];

  const warnings:
    ScheduleReconciliationWarning[] = [];

  const activities:
    DailyActivityRecord[] = [];

  const removedActivities:
    RemovedDailyActivityRecord[] =
      structuredClone(
        matching.unmatchedRemoved
      );

  const requiredConfirmationIds:
    string[] = [];

  /* -------------------------------------------------------
     Reconcile proposed activities
  ------------------------------------------------------- */

  for (const match of matching.matches) {
    if (
      match.source === "active" &&
      match.previous
    ) {
      const preservesProgress =
        hasPreservableActivityProgress(
          match.previous
        );

      activities.push(
        match.changed
          ? preserveActivityProgress(
              match.previous,
              match.next
            )
          : structuredClone(
              match.previous
            )
      );

      const type = match.changed
        ? "updated"
        : "unchanged";

      statistics[type] += 1;

      if (preservesProgress) {
        statistics.preservedProgress += 1;
      }

      changes.push({
        type,

        occurrenceId: match.occurrenceId,

        previous: match.previous,

        next: match.next,

        preservesProgress,

        requiresConfirmation: false,
      });

      continue;
    }

    if (
      match.source === "removed" &&
      match.removedRecord
    ) {
      const preservesProgress =
        hasPreservableActivityProgress(
          match.removedRecord.record
        );

      activities.push(
        restoreRemovedActivity(
          match.removedRecord,
          match.next
        )
      );

      statistics.restored += 1;

      if (preservesProgress) {
        statistics.preservedProgress += 1;
      }

      changes.push({
        type: "restored",

        occurrenceId: match.occurrenceId,

        previous:
          match.removedRecord.record,

        next: match.next,

        preservesProgress,

        requiresConfirmation: false,
      });

      continue;
    }

    activities.push(
      initializeReconciledActivity(
        match.next
      )
    );

    statistics.added += 1;

    changes.push({
      type: "added",

      occurrenceId: match.occurrenceId,

      next: match.next,

      preservesProgress: false,

      requiresConfirmation: false,
    });
  }

  /* -------------------------------------------------------
     Process removed activities
  ------------------------------------------------------- */

  for (
    const previous of
    matching.unmatchedActive
  ) {
    const occurrenceId =
      previous.activity.occurrenceId;

    const preservesProgress =
      hasPreservableActivityProgress(
        previous
      );

    if (!preservesProgress) {
      statistics.removed += 1;

      changes.push({
        type: "removed",

        occurrenceId,

        previous,

        preservesProgress: false,

        requiresConfirmation: false,
      });

      continue;
    }

    const requiresConfirmation =
      requiresRemovalConfirmation(
        previous
      );

    removedActivities.push(
      preserveRemovedActivity(
        previous,
        now,
        reason
      )
    );

    statistics.preserved += 1;

    statistics.preservedProgress += 1;

    changes.push({
      type: "preserved",

      occurrenceId,

      previous,

      preservesProgress: true,

      requiresConfirmation,
    });

    warnings.push({
      code: requiresConfirmation
        ? "in-progress-removal"
        : "recorded-progress-removal",

      message: requiresConfirmation
        ? `"${previous.activity.title}" is currently in progress. Removing it requires confirmation.`
        : `"${previous.activity.title}" will be removed from the active schedule, but its recorded progress will be preserved.`,

      occurrenceId,

      requiresConfirmation,
    });

    if (requiresConfirmation) {
      requiredConfirmationIds.push(
        occurrenceId
      );

      statistics.confirmationRequired += 1;
    }
  }

  /* -------------------------------------------------------
     Schedule-level warnings
  ------------------------------------------------------- */

  if (
    record.templateId &&
    schedule.templateId &&
    record.templateId !== schedule.templateId
  ) {
    warnings.push({
      code: "template-replacement",

      message:
        "The schedule template has changed. Only matching activity occurrences will retain their progress.",

      requiresConfirmation: false,
    });
  }

  if (
    record.activities.length > 0 &&
    schedule.activities.length === 0
  ) {
    warnings.push({
      code: "schedule-cleared",

      message:
        "The active schedule will be cleared. Recorded activity progress will remain in history.",

      requiresConfirmation: false,
    });
  }

  /* -------------------------------------------------------
     Determine whether reconciliation changes anything
  ------------------------------------------------------- */

  const hasChanges =
    changes.some(
      (change) =>
        change.type !== "unchanged"
    ) ||
    hasScheduleMetadataChanged(
      record,
      schedule
    ) ||
    hasActivityOrderChanged(
      record,
      schedule
    );

  const expectedRevision =
    record.reconciliation?.revision ?? 0;

  /* -------------------------------------------------------
     Validate preserved history limits
  ------------------------------------------------------- */

  const historyLimitExceeded =
    removedActivities.length >
    SCHEDULE_RECONCILIATION_LIMITS
      .removedActivitiesPerDay;

  if (historyLimitExceeded) {
    warnings.push({
      code: "history-limit",

      message:
        "The preserved activity history limit has been reached. This change cannot be applied without exceeding the history limit.",

      requiresConfirmation: false,
    });
  }

  /* -------------------------------------------------------
     Determine confirmation state
  ------------------------------------------------------- */

  const confirmedIds = new Set(
    input.options.confirmedRemovalIds ?? []
  );

  const allRemovalsConfirmed =
    requiredConfirmationIds.every(
      (id) => confirmedIds.has(id)
    );

  /* -------------------------------------------------------
     Construct the proposed daily record
  ------------------------------------------------------- */

  const proposedRecord: DailyScheduleRecord =
    hasChanges
      ? {
          ...record,

          source: schedule.source,

          templateId: schedule.templateId,

          templateName:
            schedule.templateName,

          templateVersion:
            schedule.templateVersion,

          assignmentId:
            schedule.assignmentId,

          overrideId:
            schedule.overrideId,

          activities,

          removedActivities,

          reconciliation: {
            revision: expectedRevision + 1,

            lastReconciledAt: now,

            lastEditScope: scope,

            ...(reason
              ? { reason }
              : {}),
          },

          updatedAt: now,
        }
      : structuredClone(record);

  /* -------------------------------------------------------
     Protect document size
  ------------------------------------------------------- */

  const documentSizeExceeded =
    estimateDocumentSize(
      proposedRecord
    ) > SAFE_DOCUMENT_SIZE_BYTES;

  if (documentSizeExceeded) {
    warnings.push({
      code: "document-size-limit",

      message:
        "The reconciled daily record exceeds the safe document size limit.",

      requiresConfirmation: false,
    });
  }

  /* -------------------------------------------------------
     Construct the preview
  ------------------------------------------------------- */

  const preview:
    ScheduleReconciliationPreview = {
      dateKey: record.dateKey,

      lifecycle,

      expectedRecordUpdatedAt:
        record.updatedAt,

      expectedRevision,

      changes,

      statistics,

      warnings,

      requiredConfirmationIds,

      canApply:
        allRemovalsConfirmed &&
        !historyLimitExceeded &&
        !documentSizeExceeded,

      hasChanges,
    };

  return {
    record: proposedRecord,

    preview,
  };
}

/* =========================================================
   Preview reconciliation without modifying a record
========================================================= */

export function previewScheduleReconciliation(
  input: ScheduleReconciliationInput
): ScheduleReconciliationPreview {
  return buildReconciliationPlan(
    input
  ).preview;
}

/* =========================================================
   Apply reconciliation in memory
========================================================= */

export function reconcileDailySchedule(
  input: ScheduleReconciliationInput
): ScheduleReconciliationResult {
  const plan =
    buildReconciliationPlan(input);

  const { preview } = plan;

  if (
    preview.warnings.some(
      (warning) =>
        warning.code === "history-limit"
    )
  ) {
    throw new ScheduleReconciliationError(
      "history-limit-exceeded",

      "The preserved activity history limit would be exceeded."
    );
  }

  if (
    preview.warnings.some(
      (warning) =>
        warning.code === "document-size-limit"
    )
  ) {
    throw new ScheduleReconciliationError(
      "document-size-exceeded",

      "The reconciled record exceeds the safe document size limit."
    );
  }

  if (!preview.canApply) {
    throw new ScheduleReconciliationError(
      "confirmation-required",

      "Confirm the removal of in-progress activities before applying these changes."
    );
  }

  return {
    record: dailyScheduleRecordSchema.parse(
      plan.record
    ),

    preview,

    changed: preview.hasChanges,
  };
}