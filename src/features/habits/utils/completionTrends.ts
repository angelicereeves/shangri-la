import type { DateKey } from "@/types/common";

import type {
  Habit,
  HabitRecord,
  HabitRevision,
} from "@/types/habits";

import {
  enumerateHabitDates,
  shiftHabitDate,
} from "./calendar";

import {
  resolveHabitStreakPeriods,
} from "./streaks";

import {
  validateHabitStatisticsDateRange,
} from "./statisticsFilters";

export type HabitCompletionTrendResolution =
  | "daily"
  | "weekly"
  | "monthly";

export interface HabitCompletionTrendInput {
  habits: readonly Habit[];
  revisions: readonly HabitRevision[];
  records: readonly HabitRecord[];
  startDate: DateKey;
  endDate: DateKey;
  today: DateKey;
}

export interface HabitCompletionTrendPoint {
  startDate: DateKey;
  endDate: DateKey;
  completedPeriods: number;
  missedPeriods: number;
  pendingPeriods: number;
  excludedPeriods: number;
  eligiblePeriods: number;
  completionRate: number | null;
}

export interface HabitCompletionTrend {
  resolution: HabitCompletionTrendResolution;
  points: HabitCompletionTrendPoint[];
}

/* =========================================================
   Chart resolution
========================================================= */

export function getHabitCompletionTrendResolution(
  days: number
): HabitCompletionTrendResolution {
  if (!Number.isInteger(days) || days < 1 || days > 366) {
    throw new Error(
      "Invalid completion trend reporting length."
    );
  }

  if (days <= 31) {
    return "daily";
  }

  if (days <= 90) {
    return "weekly";
  }

  return "monthly";
}

/* =========================================================
   Reporting intervals
========================================================= */

function createEmptyTrendPoint(
  startDate: DateKey,
  endDate: DateKey
): HabitCompletionTrendPoint {
  return {
    startDate,
    endDate,
    completedPeriods: 0,
    missedPeriods: 0,
    pendingPeriods: 0,
    excludedPeriods: 0,
    eligiblePeriods: 0,
    completionRate: null,
  };
}

function getMonthlyIntervalEnd(
  startDate: DateKey
): DateKey {
  const [year, month] = startDate
    .split("-")
    .map(Number);

  const nextMonth =
    month === 12 ? 1 : month + 1;

  const nextYear =
    month === 12 ? year + 1 : year;

  const nextMonthStart =
    `${String(nextYear).padStart(4, "0")}-${String(
      nextMonth
    ).padStart(2, "0")}-01` as DateKey;

  return shiftHabitDate(nextMonthStart, -1);
}

function createTrendPoints(
  startDate: DateKey,
  endDate: DateKey,
  resolution: HabitCompletionTrendResolution
): HabitCompletionTrendPoint[] {
  const points: HabitCompletionTrendPoint[] = [];

  let cursor = startDate;

  while (cursor <= endDate) {
    let intervalEnd: DateKey;

    switch (resolution) {
      case "daily":
        intervalEnd = cursor;
        break;

      case "weekly":
        intervalEnd = shiftHabitDate(cursor, 6);
        break;

      case "monthly":
        intervalEnd = getMonthlyIntervalEnd(cursor);
        break;
    }

    if (intervalEnd > endDate) {
      intervalEnd = endDate;
    }

    points.push(
      createEmptyTrendPoint(cursor, intervalEnd)
    );

    if (intervalEnd === endDate) {
      break;
    }

    cursor = shiftHabitDate(intervalEnd, 1);
  }

  return points;
}

/* =========================================================
   Date-to-interval index
========================================================= */

function createTrendPointIndex(
  points: readonly HabitCompletionTrendPoint[]
): Map<DateKey, HabitCompletionTrendPoint> {
  const index = new Map<
    DateKey,
    HabitCompletionTrendPoint
  >();

  for (const point of points) {
    const dates = enumerateHabitDates(
      point.startDate,
      point.endDate
    );

    for (const date of dates) {
      index.set(date, point);
    }
  }

  return index;
}

/* =========================================================
   Group historical data by habit
========================================================= */

function groupByHabitId<
  T extends { habitId: string }
>(
  items: readonly T[]
): Map<string, T[]> {
  const groups = new Map<string, T[]>();

  for (const item of items) {
    const existing = groups.get(item.habitId);

    if (existing) {
      existing.push(item);
    } else {
      groups.set(item.habitId, [item]);
    }
  }

  return groups;
}

/* =========================================================
   Calculate completion trends
========================================================= */

export function calculateHabitCompletionTrend(
  input: HabitCompletionTrendInput
): HabitCompletionTrend {
  const range = validateHabitStatisticsDateRange(
    {
      startDate: input.startDate,
      endDate: input.endDate,
    },
    input.today
  );

  const days = enumerateHabitDates(
    range.startDate,
    range.endDate
  ).length;

  const resolution =
    getHabitCompletionTrendResolution(days);

  const points = createTrendPoints(
    range.startDate,
    range.endDate,
    resolution
  );

  const pointIndex =
    createTrendPointIndex(points);

  const revisionsByHabit =
    groupByHabitId(input.revisions);

  const recordsByHabit =
    groupByHabitId(input.records);

  const processedHabitIds = new Set<string>();

  for (const habit of input.habits) {
    if (processedHabitIds.has(habit.id)) {
      throw new Error(
        "Duplicate habit in completion trend dataset."
      );
    }

    processedHabitIds.add(habit.id);

    const periods = resolveHabitStreakPeriods({
      habitId: habit.id,
      revisions:
        revisionsByHabit.get(habit.id) ?? [],
      records:
        recordsByHabit.get(habit.id) ?? [],
      startDate: range.startDate,
      endDate: range.endDate,
      today: input.today,
    });

    for (const period of periods) {
      const point = pointIndex.get(
        period.endDate
      );

      if (!point) {
        throw new Error(
          "A resolved habit period falls outside the completion trend."
        );
      }

      switch (period.status) {
        case "completed":
          point.completedPeriods += 1;
          break;

        case "missed":
          point.missedPeriods += 1;
          break;

        case "pending":
          point.pendingPeriods += 1;
          break;

        case "excluded":
          point.excludedPeriods += 1;
          break;
      }
    }
  }

  for (const point of points) {
    point.eligiblePeriods =
      point.completedPeriods +
      point.missedPeriods;

    point.completionRate =
      point.eligiblePeriods === 0
        ? null
        : (
            point.completedPeriods /
            point.eligiblePeriods
          ) * 100;
  }

  return {
    resolution,
    points,
  };
}