/* =========================================================
   Schedule revision document configuration
========================================================= */

export const SCHEDULE_REVISION_COLLECTION =
  "scheduleMetadata";

export const SCHEDULE_REVISION_DOCUMENT =
  "state";

/* =========================================================
   Schedule revision limits
========================================================= */

export const SCHEDULE_REVISION_LIMITS = {
  initialRevision: 0,

  minimumStoredRevision: 1,

  maximumRevision: Number.MAX_SAFE_INTEGER,
} as const;