/* =========================================================
   Schedule editing limits
========================================================= */

export const SCHEDULE_EDITING_LIMITS = {
  previewLifetimeMs: 5 * 60 * 1000,

  maximumContextReadAttempts: 3,

  maximumTemplates: 100,

  maximumAssignments: 200,

  maximumConfirmationIds: 50,

  maximumFingerprintLength: 128,
} as const;

/* =========================================================
   Schedule editing behavior
========================================================= */

export const SCHEDULE_EDITING_DEFAULTS = {
  requireCurrentStructuralRevision: true,

  requireCurrentDailyRecordVersion: true,

  requireFreshPreview: true,

  preserveRecordedProgress: true,

  preserveRemovedActivityHistory: true,

  allowHistoricalStructureEdits: false,

  allowFinalizedRecordEdits: false,

  automaticallyRetryConflictedWrites: false,
} as const;