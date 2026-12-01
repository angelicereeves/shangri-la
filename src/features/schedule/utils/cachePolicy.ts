import {
  SCHEDULE_CACHE_TTL,
} from "@/config/scheduleState";

import {
  getDateKey,
} from "@/lib/utils/datetime";

import type {
  DateKey,
} from "@/types/common";

import type {
  DailyScheduleRecord,
} from "@/types/schedule";

import type {
  ScheduleResourceState,
} from "@/types/scheduleState";

/* =========================================================
   Cache resource types
========================================================= */

export type ScheduleCacheResourceType =
  | "templates"
  | "assignments"
  | "overrides"
  | "daily-records";

/* =========================================================
   Daily record cache lifetime
========================================================= */

export function getDailyRecordCacheTTL(
  dateKey: DateKey,
  record: DailyScheduleRecord | null,
  timezone: string,
  now: Date = new Date()
): number {
  if (record?.finalizedAt) {
    return SCHEDULE_CACHE_TTL.finalizedRecords;
  }

  const today = getDateKey(
    now,
    timezone
  );

  /* -------------------------------------------------------
     Historical dates
  ------------------------------------------------------- */

  if (dateKey < today) {
    return record
      ? SCHEDULE_CACHE_TTL.historicalRecords
      : SCHEDULE_CACHE_TTL.missingHistoricalRecords;
  }

  /* -------------------------------------------------------
     Future dates
  ------------------------------------------------------- */

  if (dateKey > today) {
    return record
      ? SCHEDULE_CACHE_TTL.futureRecords
      : SCHEDULE_CACHE_TTL.missingFutureRecords;
  }

  /* -------------------------------------------------------
     Current date
  ------------------------------------------------------- */

  return SCHEDULE_CACHE_TTL.dailyRecords;
}

/* =========================================================
   Resource cache age
========================================================= */

export function getScheduleResourceAge<T>(
  resource:
    | ScheduleResourceState<T>
    | undefined,

  now: number = Date.now()
): number | null {
  if (
    !resource ||
    resource.fetchedAt === null
  ) {
    return null;
  }

  return Math.max(
    0,
    now - resource.fetchedAt
  );
}

/* =========================================================
   Negative cache detection
========================================================= */

export function isNegativeCacheEntry<T>(
  resource:
    | ScheduleResourceState<T | null>
    | undefined
): boolean {
  return Boolean(
    resource &&
    resource.status === "success" &&
    resource.fetchedAt !== null &&
    resource.data === null &&
    !resource.invalidated
  );
}

/* =========================================================
   Resource expiration
========================================================= */

export function isScheduleCacheExpired<T>(
  resource:
    | ScheduleResourceState<T>
    | undefined,

  ttl: number,

  now: number = Date.now()
): boolean {
  if (
    !resource ||
    resource.invalidated ||
    resource.status !== "success" ||
    resource.fetchedAt === null
  ) {
    return true;
  }

  const age =
    now - resource.fetchedAt;

  return (
    age < 0 ||
    age >= ttl
  );
}

/* =========================================================
   Remaining cache lifetime
========================================================= */

export function getRemainingCacheLifetime<T>(
  resource:
    | ScheduleResourceState<T>
    | undefined,

  ttl: number,

  now: number = Date.now()
): number {
  if (
    isScheduleCacheExpired(
      resource,
      ttl,
      now
    )
  ) {
    return 0;
  }

  const age =
    getScheduleResourceAge(
      resource,
      now
    );

  if (age === null) {
    return 0;
  }

  return Math.max(
    0,
    ttl - age
  );
}