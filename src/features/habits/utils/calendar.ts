import { HABIT_WEEKDAYS } from "@/config/habits";

import {
  habitDateKeySchema,
  habitWeekdaySchema,
} from "@/lib/validation/habits";

import type {
  DateKey,
  DayOfWeek,
} from "@/types/common";

/* =========================================================
   Calendar date conversion
========================================================= */

export function habitDateToUTC(
  dateKey: DateKey
): Date {
  const validatedDate =
    habitDateKeySchema.parse(dateKey);

  return new Date(
    `${validatedDate}T00:00:00.000Z`
  );
}

export function utcToHabitDate(
  date: Date
): DateKey {
  if (Number.isNaN(date.getTime())) {
    throw new Error("Invalid calendar date.");
  }

  return habitDateKeySchema.parse(
    date.toISOString().slice(0, 10)
  );
}

/* =========================================================
   Calendar date arithmetic
========================================================= */

export function shiftHabitDate(
  dateKey: DateKey,
  days: number
): DateKey {
  if (!Number.isSafeInteger(days)) {
    throw new Error(
      "Calendar offsets must be whole numbers."
    );
  }

  const date = habitDateToUTC(dateKey);

  date.setUTCDate(
    date.getUTCDate() + days
  );

  return utcToHabitDate(date);
}

/* =========================================================
   Difference between calendar dates
========================================================= */

export function getHabitDateDifference(
  startDate: DateKey,
  endDate: DateKey
): number {
  const start = habitDateToUTC(startDate);

  const end = habitDateToUTC(endDate);

  return Math.round(
    (end.getTime() - start.getTime()) /
      86400000
  );
}

/* =========================================================
   Day of week
========================================================= */

export function getHabitDayOfWeek(
  dateKey: DateKey
): DayOfWeek {
  const date = habitDateToUTC(dateKey);

  return HABIT_WEEKDAYS[
    date.getUTCDay()
  ];
}

/* =========================================================
   Date comparisons
========================================================= */

export function isHabitDateWithinRange(
  dateKey: DateKey,
  startDate: DateKey,
  endDate: DateKey | null = null
): boolean {
  habitDateKeySchema.parse(dateKey);
  habitDateKeySchema.parse(startDate);

  if (endDate !== null) {
    habitDateKeySchema.parse(endDate);
  }

  return (
    dateKey >= startDate &&
    (
      endDate === null ||
      dateKey <= endDate
    )
  );
}

/* =========================================================
   Week boundaries
========================================================= */

export interface HabitWeekRange {
  startDate: DateKey;
  endDate: DateKey;
}

export function getHabitWeekStart(
  dateKey: DateKey,
  weekStartsOn: DayOfWeek = "monday"
): DateKey {
  const validatedWeekStart =
    habitWeekdaySchema.parse(
      weekStartsOn
    );

  const date = habitDateToUTC(dateKey);

  const currentDay = date.getUTCDay();

  const startDay =
    HABIT_WEEKDAYS.indexOf(
      validatedWeekStart
    );

  const offset =
    (currentDay - startDay + 7) % 7;

  return shiftHabitDate(
    dateKey,
    -offset
  );
}

export function getHabitWeekEnd(
  dateKey: DateKey,
  weekStartsOn: DayOfWeek = "monday"
): DateKey {
  return shiftHabitDate(
    getHabitWeekStart(
      dateKey,
      weekStartsOn
    ),
    6
  );
}

export function getHabitWeekRange(
  dateKey: DateKey,
  weekStartsOn: DayOfWeek = "monday"
): HabitWeekRange {
  const startDate = getHabitWeekStart(
    dateKey,
    weekStartsOn
  );

  return {
    startDate,

    endDate: shiftHabitDate(
      startDate,
      6
    ),
  };
}

/* =========================================================
   Month boundaries
========================================================= */

export interface HabitMonthRange {
  startDate: DateKey;
  endDate: DateKey;
}

export function getHabitMonthStart(
  dateKey: DateKey
): DateKey {
  const date = habitDateToUTC(dateKey);

  date.setUTCDate(1);

  return utcToHabitDate(date);
}

export function getHabitMonthEnd(
  dateKey: DateKey
): DateKey {
  const date = habitDateToUTC(dateKey);

  date.setUTCDate(1);

  date.setUTCMonth(
    date.getUTCMonth() + 1
  );

  date.setUTCDate(0);

  return utcToHabitDate(date);
}

export function getHabitMonthRange(
  dateKey: DateKey
): HabitMonthRange {
  return {
    startDate: getHabitMonthStart(
      dateKey
    ),

    endDate: getHabitMonthEnd(
      dateKey
    ),
  };
}

/* =========================================================
   Shift calendar months

   Clamp the day to the last valid day of the destination
   month when necessary.
========================================================= */

export function shiftHabitMonth(
  dateKey: DateKey,
  months: number
): DateKey {
  if (!Number.isSafeInteger(months)) {
    throw new Error(
      "Month offsets must be whole numbers."
    );
  }

  const date = habitDateToUTC(dateKey);

  const originalDay =
    date.getUTCDate();

  date.setUTCDate(1);

  date.setUTCMonth(
    date.getUTCMonth() + months
  );

  const destinationMonth =
    utcToHabitDate(date);

  const lastDay = habitDateToUTC(
    getHabitMonthEnd(destinationMonth)
  ).getUTCDate();

  date.setUTCDate(
    Math.min(
      originalDay,
      lastDay
    )
  );

  return utcToHabitDate(date);
}

/* =========================================================
   Enumerate calendar dates

   Both boundaries are inclusive.
========================================================= */

export const MAX_HABIT_DATE_RANGE_DAYS =
  3660;

export function enumerateHabitDates(
  startDate: DateKey,
  endDate: DateKey
): DateKey[] {
  const difference =
    getHabitDateDifference(
      startDate,
      endDate
    );

  if (difference < 0) {
    throw new Error(
      "The end date cannot be before the start date."
    );
  }

  const numberOfDates =
    difference + 1;

  if (
    numberOfDates >
    MAX_HABIT_DATE_RANGE_DAYS
  ) {
    throw new Error(
      "The requested calendar range is too large."
    );
  }

  return Array.from(
    {
      length: numberOfDates,
    },

    (_, index) =>
      shiftHabitDate(
        startDate,
        index
      )
  );
}

/* =========================================================
   Enumerate dates within a week
========================================================= */

export function getHabitWeekDates(
  dateKey: DateKey,
  weekStartsOn: DayOfWeek = "monday"
): DateKey[] {
  const range = getHabitWeekRange(
    dateKey,
    weekStartsOn
  );

  return enumerateHabitDates(
    range.startDate,
    range.endDate
  );
}

/* =========================================================
   Enumerate dates within a month
========================================================= */

export function getHabitMonthDates(
  dateKey: DateKey
): DateKey[] {
  const range =
    getHabitMonthRange(dateKey);

  return enumerateHabitDates(
    range.startDate,
    range.endDate
  );
}

/* =========================================================
   Calendar period state
========================================================= */

export type HabitCalendarPeriodState =
  | "past"
  | "current"
  | "future";

export function getHabitCalendarPeriodState(
  startDate: DateKey,
  endDate: DateKey,
  today: DateKey
): HabitCalendarPeriodState {
  habitDateKeySchema.parse(startDate);
  habitDateKeySchema.parse(endDate);
  habitDateKeySchema.parse(today);

  if (endDate < startDate) {
    throw new Error(
      "Invalid calendar period."
    );
  }

  if (today > endDate) {
    return "past";
  }

  if (today < startDate) {
    return "future";
  }

  return "current";
}