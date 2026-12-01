import {
  SCHEDULE_CACHE_LIMITS,
} from "@/config/scheduleState";

import {
  scheduleDateKeySchema,
} from "@/lib/validation/schedule";

import {
  addCalendarDays,
  getWeekStartDate,
  getWeekEndDate,
  dateKeyToCalendarDate,
  calendarDateToDateKey,
} from "@/features/schedule/utils/recurrence";

import type {
  DateKey,
  DayOfWeek,
} from "@/types/common";

import type {
  ScheduleViewId,
} from "@/types/schedule";

import type {
  ScheduleDateRange,
} from "@/types/scheduleState";

/* =========================================================
   Calendar range validation
========================================================= */

export function getScheduleRangeDates(
  range: ScheduleDateRange,

  maximumDays: number =
    SCHEDULE_CACHE_LIMITS.dateRangeDays
): DateKey[] {
  const startDate =
    scheduleDateKeySchema.parse(
      range.startDate
    );

  const endDate =
    scheduleDateKeySchema.parse(
      range.endDate
    );

  if (
    !Number.isInteger(maximumDays) ||
    maximumDays < 1 ||
    maximumDays >
      SCHEDULE_CACHE_LIMITS.dateRangeDays
  ) {
    throw new Error(
      "Invalid maximum calendar range length."
    );
  }

  if (endDate < startDate) {
    throw new Error(
      "The end date cannot be before the start date."
    );
  }

  const dates: DateKey[] = [];

  let currentDate = startDate;

  while (currentDate <= endDate) {
    dates.push(currentDate);

    if (dates.length > maximumDays) {
      throw new Error(
        `A calendar range cannot exceed ${maximumDays} days.`
      );
    }

    if (currentDate === endDate) {
      break;
    }

    currentDate = addCalendarDays(
      currentDate,
      1
    );
  }

  return dates;
}

/* =========================================================
   Single-day range
========================================================= */

export function getSingleDayRange(
  dateKey: DateKey
): ScheduleDateRange {
  const validatedDate =
    scheduleDateKeySchema.parse(dateKey);

  return {
    startDate: validatedDate,

    endDate: validatedDate,
  };
}

/* =========================================================
   Weekly range
========================================================= */

export function getScheduleWeekRange(
  dateKey: DateKey,

  weekStartsOn: DayOfWeek = "monday"
): ScheduleDateRange {
  const validatedDate =
    scheduleDateKeySchema.parse(dateKey);

  return {
    startDate: getWeekStartDate(
      validatedDate,
      weekStartsOn
    ),

    endDate: getWeekEndDate(
      validatedDate,
      weekStartsOn
    ),
  };
}

/* =========================================================
   Monthly range
========================================================= */

export function getScheduleMonthRange(
  dateKey: DateKey
): ScheduleDateRange {
  const validatedDate =
    scheduleDateKeySchema.parse(dateKey);

  const start =
    dateKeyToCalendarDate(validatedDate);

  start.setUTCDate(1);

  const end = new Date(
    start.getTime()
  );

  end.setUTCMonth(
    end.getUTCMonth() + 1
  );

  end.setUTCDate(0);

  return {
    startDate:
      calendarDateToDateKey(start),

    endDate:
      calendarDateToDateKey(end),
  };
}

/* =========================================================
   Historical range
========================================================= */

export function getHistoricalScheduleRange(
  dateKey: DateKey,

  today: DateKey
): ScheduleDateRange | null {
  const validatedToday =
    scheduleDateKeySchema.parse(today);

  const month =
    getScheduleMonthRange(dateKey);

  if (
    month.startDate > validatedToday
  ) {
    return null;
  }

  return {
    startDate: month.startDate,

    endDate:
      month.endDate > validatedToday
        ? validatedToday
        : month.endDate,
  };
}

/* =========================================================
   Active calendar range
========================================================= */

export function getActiveScheduleRange(
  view: ScheduleViewId,

  selectedDate: DateKey,

  today: DateKey,

  weekStartsOn: DayOfWeek = "monday"
): ScheduleDateRange | null {
  switch (view) {
    case "today":
      return getSingleDayRange(
        selectedDate
      );

    case "weekly":
      return getScheduleWeekRange(
        selectedDate,
        weekStartsOn
      );

    case "history":
      return getHistoricalScheduleRange(
        selectedDate,
        today
      );

    case "templates":
      return null;

    default:
      return null;
  }
}

/* =========================================================
   Group consecutive dates
========================================================= */

export function groupConsecutiveScheduleDates(
  dates: readonly DateKey[]
): ScheduleDateRange[] {
  const sortedDates = [
    ...new Set(
      dates.map((dateKey) =>
        scheduleDateKeySchema.parse(dateKey)
      )
    ),
  ].sort();

  if (sortedDates.length === 0) {
    return [];
  }

  const ranges: ScheduleDateRange[] = [];

  let startDate = sortedDates[0];

  let endDate = sortedDates[0];

  for (
    let index = 1;
    index < sortedDates.length;
    index += 1
  ) {
    const dateKey = sortedDates[index];

    const expectedNextDate =
      addCalendarDays(endDate, 1);

    if (dateKey === expectedNextDate) {
      endDate = dateKey;

      continue;
    }

    ranges.push({
      startDate,
      endDate,
    });

    startDate = dateKey;

    endDate = dateKey;
  }

  ranges.push({
    startDate,
    endDate,
  });

  return ranges;
}

/* =========================================================
   Split large ranges
========================================================= */

export function splitScheduleRange(
  range: ScheduleDateRange,

  maximumBatchDays: number =
    SCHEDULE_CACHE_LIMITS.preferredBatchDays
): ScheduleDateRange[] {
  if (
    !Number.isInteger(maximumBatchDays) ||
    maximumBatchDays < 1 ||
    maximumBatchDays >
      SCHEDULE_CACHE_LIMITS.dateRangeDays
  ) {
    throw new Error(
      "Invalid schedule batch size."
    );
  }

  const dates =
    getScheduleRangeDates(range);

  const batches: ScheduleDateRange[] = [];

  for (
    let index = 0;
    index < dates.length;
    index += maximumBatchDays
  ) {
    const batch = dates.slice(
      index,
      index + maximumBatchDays
    );

    batches.push({
      startDate: batch[0],

      endDate: batch[batch.length - 1],
    });
  }

  return batches;
}