import {
  SCHEDULE_CACHE_LIMITS,
} from "@/config/scheduleState";

import {
  getActiveScheduleRange,
  getScheduleRangeDates,
} from "@/features/schedule/utils/cacheRanges";

import type {
  DateKey,
  DayOfWeek,
} from "@/types/common";

import type {
  ScheduleState,
} from "@/types/scheduleState";

/* =========================================================
   Cache protection options
========================================================= */

export interface ScheduleCacheProtectionOptions {
  today: DateKey;

  weekStartsOn?: DayOfWeek;

  additionalDates?: readonly DateKey[];
}

/* =========================================================
   Protected schedule dates
========================================================= */

export function getProtectedScheduleDates(
  state: ScheduleState,

  options: ScheduleCacheProtectionOptions
): DateKey[] {
  const {
    today,

    weekStartsOn = "monday",

    additionalDates = [],
  } = options;

  const selectedDate =
    state.selection.selectedDate ??
    today;

  const protectedDates =
    new Set<DateKey>();

  /* -------------------------------------------------------
     Current and selected dates
  ------------------------------------------------------- */

  protectedDates.add(today);

  protectedDates.add(selectedDate);

  /* -------------------------------------------------------
     Active calendar dates
  ------------------------------------------------------- */

  const activeRange =
    getActiveScheduleRange(
      state.selection.activeView,
      selectedDate,
      today,
      weekStartsOn
    );

  if (activeRange) {
    const activeDates =
      getScheduleRangeDates(
        activeRange,

        SCHEDULE_CACHE_LIMITS
          .protectedCalendarDates
      );

    for (const dateKey of activeDates) {
      protectedDates.add(dateKey);
    }
  }

  /* -------------------------------------------------------
     Dates involved in pending mutations
  ------------------------------------------------------- */

  for (
    const mutation of Object.values(
      state.mutations
    )
  ) {
    if (
      mutation.status === "pending" &&
      mutation.dateKey
    ) {
      protectedDates.add(
        mutation.dateKey
      );
    }
  }

  /* -------------------------------------------------------
     Additional requested dates
  ------------------------------------------------------- */

  for (
    const dateKey of additionalDates
  ) {
    protectedDates.add(dateKey);
  }

  return [...protectedDates];
}