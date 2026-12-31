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

/**
 * Structural editing is opt-in during local development so an accidentally
 * misconfigured local client cannot write to a live Firebase project. Deployed
 * environments use the existing authenticated and transactional write paths by
 * default, with an explicit false value available for a deliberate read-only
 * deployment.
 */
export function isScheduleStructuralWritesEnabled(
  nodeEnvironment = process.env.NODE_ENV,
  configuredValue = process.env.NEXT_PUBLIC_ENABLE_SCHEDULE_WRITES,
): boolean {
  if (configuredValue === "false") {
    return false;
  }

  return nodeEnvironment !== "development" || configuredValue === "true";
}
