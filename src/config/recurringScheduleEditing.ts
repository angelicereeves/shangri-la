/* =========================================================
   Recurring schedule editing configuration
========================================================= */

export const RECURRING_SCHEDULE_EDITING_LIMITS = {
  maximumActivityIdentities: 50,

  maximumDependencyResults: 200,

  maximumContextReadAttempts: 3,

  previewLifetimeMs: 5 * 60 * 1000,
} as const;

/* =========================================================
   Recurring editing policies
========================================================= */

export const RECURRING_SCHEDULE_EDITING_POLICY = {
  useCopyOnWriteTemplates: true,

  preserveOriginalTemplate: true,

  preserveActivityIdentifiers: true,

  preserveRecordedProgress: true,

  preserveHistoricalRecords: true,

  preserveExistingDateOverrides: true,

  requireCurrentScheduleRevision: true,

  requireCurrentDailyRecordVersion: true,

  requireFreshPreview: true,

  allowHistoricalStructuralEditing: false,

  allowFinalizedRecordEditing: false,

  allowAutomaticConflictedWriteRetry: false,

  blockArchiveWithDependencies: true,
} as const;