/* =========================================================
   Reconciliation limits
========================================================= */

export const SCHEDULE_RECONCILIATION_LIMITS = {
  removedActivitiesPerDay: 100,

  reasonLength: 500,

  minimumRevision: 0,

  maximumRevision: Number.MAX_SAFE_INTEGER,
} as const;

/* =========================================================
   Reconciliation defaults
========================================================= */

export const SCHEDULE_RECONCILIATION_DEFAULTS = {
  initialRevision: 0,

  preserveRecordedProgress: true,

  preserveRemovedActivities: true,

  requireInProgressRemovalConfirmation: true,

  allowFinalizedRecordEditing: false,

  allowAutomaticHistoricalReconciliation: false,
} as const;