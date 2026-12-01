import type {
  ScheduleViewId,
} from "@/types/schedule";

/* =========================================================
   Default schedule selection
========================================================= */

export const DEFAULT_SCHEDULE_VIEW:
  ScheduleViewId = "today";

/* =========================================================
   Cache lifetimes
========================================================= */

export const SCHEDULE_CACHE_TTL = {
  templates: 5 * 60 * 1000,

  assignments: 5 * 60 * 1000,

  overrides: 5 * 60 * 1000,

  dailyRecords: 60 * 1000,

  historicalRecords: 15 * 60 * 1000,

  finalizedRecords: 60 * 60 * 1000,

  futureRecords: 5 * 60 * 1000,

  missingHistoricalRecords: 15 * 60 * 1000,

  missingFutureRecords: 5 * 60 * 1000,
} as const;

/* =========================================================
   Cache limits
========================================================= */

export const SCHEDULE_CACHE_LIMITS = {
  overrideDates: 90,

  dailyRecordDates: 90,

  recentMutations: 30,

  dateRangeDays: 31,

  preferredBatchDays: 7,

  protectedCalendarDates: 31,
} as const;

/* =========================================================
   Synchronization configuration
========================================================= */

export const SCHEDULE_SYNC_CONFIG = {
  refreshOnWindowFocus: true,

  refreshOnReconnect: true,

  minimumRefreshIntervalMs: 30 * 1000,

  maximumReadRetries: 2,

  initialRetryDelayMs: 1000,

  maximumRetryDelayMs: 5000,
} as const;

/* =========================================================
   Mutation configuration
========================================================= */

export const SCHEDULE_MUTATION_CONFIG = {
  retainSuccessfulMutationsMs: 10 * 1000,

  retainFailedMutationsMs: 5 * 60 * 1000,

  preventDuplicateMutations: true,
} as const;

/* =========================================================
   Cache maintenance configuration
========================================================= */

export const SCHEDULE_CACHE_MAINTENANCE = {
  enabled: true,

  minimumIntervalMs: 60 * 1000,

  cleanupOnVisibilityChange: true,

  cleanupAfterMutation: true,
} as const;