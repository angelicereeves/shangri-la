import type { DateKey } from "@/types/common";

import type {
  HabitRecord,
  HabitRevision,
  HabitStreaks,
  HabitStreakUnit,
} from "@/types/habits";

import {
  habitDateRangeSchema,
  habitDateKeySchema,
} from "@/lib/validation/habits";

import {
  enumerateHabitDates,
  getHabitWeekRange,
} from "./calendar";

import {
  isWeeklyHabitRecurrence,
  getHabitRecurrenceWeekStart,
} from "./recurrence";

import {
  getHabitRevisionForDate,
} from "./revisions";

import {
  calculateHabitDailyProgress,
  calculateHabitWeeklyProgress,
} from "./progress";

/* =========================================================
   Streak period definitions
========================================================= */

export type HabitStreakPeriodStatus =
  | "completed"
  | "missed"
  | "pending"
  | "excluded";

export interface HabitStreakPeriod {
  startDate: DateKey;
  endDate: DateKey;
  unit: HabitStreakUnit;
  status: HabitStreakPeriodStatus;
}

/* =========================================================
   Streak calculation parameters
========================================================= */

export interface CalculateHabitStreaksInput {
  habitId: string;
  revisions: readonly HabitRevision[];
  records: readonly HabitRecord[];
  startDate: DateKey;
  endDate: DateKey;
  today: DateKey;
}

/* =========================================================
   Reporting boundaries
========================================================= */

function getEffectiveReportingEnd(
  input: CalculateHabitStreaksInput
): DateKey {
  return input.endDate > input.today
    ? input.today
    : input.endDate;
}

function getReportingRecords(
  input: CalculateHabitStreaksInput
): HabitRecord[] {
  const effectiveEndDate =
    getEffectiveReportingEnd(input);

  return input.records.filter(
    (record) =>
      record.habitId === input.habitId &&
      record.dateKey >= input.startDate &&
      record.dateKey <= effectiveEndDate
  );
}

/* =========================================================
   Empty streak result
========================================================= */

export function createEmptyHabitStreaks(
  unit: HabitStreakUnit = "days"
): HabitStreaks {
  return {
    unit,
    current: 0,
    longest: 0,
    lastCompletedDate: null,
  };
}

/* =========================================================
   Resolve streak unit
========================================================= */

export function getHabitStreakUnit(
  revision: HabitRevision
): HabitStreakUnit {
  return isWeeklyHabitRecurrence(
    revision.recurrence
  )
    ? "weeks"
    : "days";
}

/* =========================================================
   Daily streak period
========================================================= */

function resolveDailyStreakPeriod(
  input: CalculateHabitStreaksInput,
  dateKey: DateKey
): HabitStreakPeriod {
  const progress =
    calculateHabitDailyProgress({
      habitId: input.habitId,
      revisions: input.revisions,
      records: input.records,
      dateKey,
      today: input.today,
    });

  let status: HabitStreakPeriodStatus;

  if (!progress.eligible) {
    status = "excluded";
  } else if (progress.status === "completed") {
    status = "completed";
  } else if (progress.status === "missed") {
    status = "missed";
  } else {
    status = "pending";
  }

  return {
    startDate: dateKey,
    endDate: dateKey,
    unit: "days",
    status,
  };
}

/* =========================================================
   Weekly streak period

   Reporting boundaries restrict contributing records.

   The actual current date determines whether the
   calendar week has ended.

   A report ending before the final day of a week
   cannot finalize that week's result.
========================================================= */

function resolveWeeklyStreakPeriod(
  input: CalculateHabitStreaksInput,
  dateKey: DateKey,
  revision: HabitRevision
): HabitStreakPeriod {
  const weekStartsOn =
    getHabitRecurrenceWeekStart(
      revision.recurrence
    );

  const range = getHabitWeekRange(
    dateKey,
    weekStartsOn
  );

  const effectiveEndDate =
    getEffectiveReportingEnd(input);

  const reportingStart =
    range.startDate < input.startDate
      ? input.startDate
      : range.startDate;

  const reportingEnd =
    range.endDate > effectiveEndDate
      ? effectiveEndDate
      : range.endDate;

  const truncatedStart =
    reportingStart > range.startDate;

  const truncatedEnd =
    reportingEnd < range.endDate;

  /*
   * Records have already been restricted to the
   * reporting range.
   *
   * Using the actual current date here allows a
   * historical report ending on the final day of
   * a week to recognize that week as finalized.
   */

  const progress =
    calculateHabitWeeklyProgress({
      habitId: input.habitId,
      revisions: input.revisions,
      records: input.records,
      dateKey,
      today: input.today,
    });

  const finalized =
    progress !== null &&
    progress.finalized &&
    !truncatedEnd;

  const requiresFinalization =
    revision.recurrence.type === "weekly-total" &&
    revision.tracking.type === "limit";

  let status: HabitStreakPeriodStatus =
    "excluded";

  if (
    progress !== null &&
    progress.eligibleDays > 0
  ) {
    const completed =
      progress.completed &&
      (!requiresFinalization || finalized);

    if (completed) {
      status = "completed";
    } else if (!finalized) {
      status = "pending";
    } else if (
      truncatedStart ||
      progress.eligibleDays < 7
    ) {
      status = "excluded";
    } else {
      status = "missed";
    }
  }

  return {
    startDate: reportingStart,
    endDate: reportingEnd,
    unit: "weeks",
    status,
  };
}

/* =========================================================
   Resolve historical streak periods
========================================================= */

export function resolveHabitStreakPeriods(
  input: CalculateHabitStreaksInput
): HabitStreakPeriod[] {
  habitDateRangeSchema.parse({
    startDate: input.startDate,
    endDate: input.endDate,
  });

  habitDateKeySchema.parse(input.today);

  const effectiveEndDate =
    getEffectiveReportingEnd(input);

  if (effectiveEndDate < input.startDate) {
    return [];
  }

  const revisions =
    input.revisions.filter(
      (revision) =>
        revision.habitId === input.habitId
    );

  const records =
    getReportingRecords(input);

  const reportingInput: CalculateHabitStreaksInput =
    {
      ...input,
      revisions,
      records,
    };

  const dates = enumerateHabitDates(
    input.startDate,
    effectiveEndDate
  );

  const periods: HabitStreakPeriod[] = [];

  const processedWeeks = new Set<string>();

  for (const dateKey of dates) {
    const revision =
      getHabitRevisionForDate(
        revisions,
        dateKey
      );

    if (!revision) {
      continue;
    }

    if (
      !isWeeklyHabitRecurrence(
        revision.recurrence
      )
    ) {
      periods.push(
        resolveDailyStreakPeriod(
          reportingInput,
          dateKey
        )
      );

      continue;
    }

    const weekStartsOn =
      getHabitRecurrenceWeekStart(
        revision.recurrence
      );

    const range = getHabitWeekRange(
      dateKey,
      weekStartsOn
    );

    const weekKey = [
      range.startDate,
      range.endDate,
      revision.recurrence.type,
    ].join(":");

    if (processedWeeks.has(weekKey)) {
      continue;
    }

    processedWeeks.add(weekKey);

    periods.push(
      resolveWeeklyStreakPeriod(
        reportingInput,
        dateKey,
        revision
      )
    );
  }

  return periods.sort(
    (first, second) =>
      first.startDate.localeCompare(
        second.startDate
      ) ||
      first.endDate.localeCompare(
        second.endDate
      )
  );
}

/* =========================================================
   Calculate streaks from resolved periods

   Completed periods extend the streak.

   Missed periods reset the streak.

   Pending and excluded periods preserve it.

   Changes between daily and weekly tracking reset
   the running streak because the units differ.
========================================================= */

export function calculateStreaksFromPeriods(
  periods: readonly HabitStreakPeriod[],
  unit: HabitStreakUnit
): HabitStreaks {
  const orderedPeriods = [...periods].sort(
    (first, second) =>
      first.startDate.localeCompare(
        second.startDate
      ) ||
      first.endDate.localeCompare(
        second.endDate
      )
  );

  let current = 0;
  let longest = 0;

  let lastCompletedDate: DateKey | null =
    null;

  for (const period of orderedPeriods) {
    if (period.unit !== unit) {
      current = 0;
      lastCompletedDate = null;

      continue;
    }

    switch (period.status) {
      case "completed":
        current += 1;

        longest = Math.max(
          longest,
          current
        );

        lastCompletedDate =
          period.endDate;

        break;

      case "missed":
        current = 0;

        break;

      case "pending":
      case "excluded":
        break;
    }
  }

  return {
    unit,
    current,
    longest,
    lastCompletedDate,
  };
}

/* =========================================================
   Calculate habit streaks
========================================================= */

export function calculateHabitStreaks(
  input: CalculateHabitStreaksInput
): HabitStreaks {
  habitDateRangeSchema.parse({
    startDate: input.startDate,
    endDate: input.endDate,
  });

  habitDateKeySchema.parse(input.today);

  const revisions =
    input.revisions.filter(
      (revision) =>
        revision.habitId === input.habitId
    );

  const referenceDate =
    getEffectiveReportingEnd(input);

  const referenceRevision =
    getHabitRevisionForDate(
      revisions,
      referenceDate
    );

  if (!referenceRevision) {
    return createEmptyHabitStreaks();
  }

  const unit = getHabitStreakUnit(
    referenceRevision
  );

  if (referenceDate < input.startDate) {
    return createEmptyHabitStreaks(unit);
  }

  const periods =
    resolveHabitStreakPeriods(input);

  const streaks =
    calculateStreaksFromPeriods(
      periods,
      unit
    );

  return {
    ...streaks,

    lastCompletedDate:
      streaks.lastCompletedDate !== null &&
      streaks.lastCompletedDate > referenceDate
        ? referenceDate
        : streaks.lastCompletedDate,
  };
}

/* =========================================================
   Determine whether a streak is active
========================================================= */

export function hasActiveHabitStreak(
  streaks: HabitStreaks
): boolean {
  return streaks.current > 0;
}

/* =========================================================
   Determine whether the current streak matches
   the historical personal best
========================================================= */

export function isHabitStreakPersonalBest(
  streaks: HabitStreaks
): boolean {
  return (
    streaks.current > 0 &&
    streaks.current === streaks.longest
  );
}

/* =========================================================
   Remaining periods until a new personal best
========================================================= */

export function getPeriodsUntilHabitStreakRecord(
  streaks: HabitStreaks
): number {
  return Math.max(
    1,
    streaks.longest -
      streaks.current +
      1
  );
}