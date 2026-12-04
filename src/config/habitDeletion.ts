/* =========================================================
   Habit Deletion Phases
========================================================= */

export const HABIT_DELETION_PHASES = [
  "records",
  "revisions",
  "finalizing",
] as const;

/* =========================================================
   Habit Deletion Limits
========================================================= */

export const HABIT_DELETION_LIMITS = {
  DEFAULT_BATCH_SIZE: 50,

  MAX_BATCH_SIZE: 100,

  MAX_COUNTER: Number.MAX_SAFE_INTEGER,
} as const;