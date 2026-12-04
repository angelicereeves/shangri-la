import type { DateKey } from "@/types/common";

import type {
  HabitCompletionTrendInput,
} from "./completionTrends";

import {
  enumerateHabitDates,
} from "./calendar";

import {
  resolveHabitStreakPeriods,
} from "./streaks";

import {
  validateHabitStatisticsDateRange,
} from "./statisticsFilters";

/* =========================================================
   Heatmap types
========================================================= */

export type HabitHeatmapIntensity =
  | "unavailable"
  | 0
  | 1
  | 2
  | 3
  | 4;

export type HabitCompletionHeatmapInput =
  HabitCompletionTrendInput;

export interface HabitCompletionHeatmapDay {
  date: DateKey;

  completedPeriods: number;
  missedPeriods: number;
  pendingPeriods: number;
  excludedPeriods: number;
  eligiblePeriods: number;

  completionRate: number | null;

  intensity: HabitHeatmapIntensity;

  isToday: boolean;
}

export interface HabitCompletionHeatmap {
  startDate: DateKey;
  endDate: DateKey;
  today: DateKey;

  days: HabitCompletionHeatmapDay[];

  totalDays: number;
  eligibleDays: number;
  completedDays: number;
  perfectDays: number;
  unavailableDays: number;

  completedPeriods: number;
  missedPeriods: number;
  pendingPeriods: number;
  excludedPeriods: number;
  eligiblePeriods: number;

  completionRate: number | null;
}

/* =========================================================
   Completion intensity
========================================================= */

export function getHabitHeatmapIntensity(
  completionRate: number | null
): HabitHeatmapIntensity {
  if (completionRate === null) {
    return "unavailable";
  }

  if (
    !Number.isFinite(completionRate) ||
    completionRate < 0 ||
    completionRate > 100
  ) {
    throw new Error(
      "Invalid habit heatmap completion rate."
    );
  }

  if (completionRate === 0) {
    return 0;
  }

  if (completionRate <= 25) {
    return 1;
  }

  if (completionRate <= 50) {
    return 2;
  }

  if (completionRate <= 75) {
    return 3;
  }

  return 4;
}

/* =========================================================
   Empty calendar day
========================================================= */

function createEmptyHeatmapDay(
  date: DateKey,
  today: DateKey
): HabitCompletionHeatmapDay {
  return {
    date,

    completedPeriods: 0,
    missedPeriods: 0,
    pendingPeriods: 0,
    excludedPeriods: 0,
    eligiblePeriods: 0,

    completionRate: null,

    intensity: "unavailable",

    isToday: date === today,
  };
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
   Calculate daily completion heatmap
========================================================= */

export function calculateHabitCompletionHeatmap(
  input: HabitCompletionHeatmapInput
): HabitCompletionHeatmap {
  const range = validateHabitStatisticsDateRange(
    {
      startDate: input.startDate,
      endDate: input.endDate,
    },
    input.today
  );

  /* =======================================================
     Initialize every calendar day
  ======================================================= */

  const dates = enumerateHabitDates(
    range.startDate,
    range.endDate
  );

  const days = dates.map((date) =>
    createEmptyHeatmapDay(
      date,
      input.today
    )
  );

  const dayIndex = new Map<
    DateKey,
    HabitCompletionHeatmapDay
  >();

  for (const day of days) {
    dayIndex.set(day.date, day);
  }

  /* =======================================================
     Index historical data
  ======================================================= */

  const revisionsByHabit =
    groupByHabitId(input.revisions);

  const recordsByHabit =
    groupByHabitId(input.records);

  const processedHabitIds =
    new Set<string>();

  /* =======================================================
     Aggregate daily habit periods
  ======================================================= */

  for (const habit of input.habits) {
    if (processedHabitIds.has(habit.id)) {
      throw new Error(
        "Duplicate habit in completion heatmap dataset."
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
      /*
       * Weekly targets are intentionally excluded.
       *
       * A weekly achievement should not be interpreted
       * as a daily completion on an arbitrary date.
       *
       * Historical period units are used rather than
       * the habit's current recurrence configuration.
       */

      if (period.unit !== "days") {
        continue;
      }

      const day = dayIndex.get(
        period.endDate
      );

      if (!day) {
        throw new Error(
          "A resolved habit period falls outside the completion heatmap."
        );
      }

      switch (period.status) {
        case "completed":
          day.completedPeriods += 1;
          break;

        case "missed":
          day.missedPeriods += 1;
          break;

        case "pending":
          day.pendingPeriods += 1;
          break;

        case "excluded":
          day.excludedPeriods += 1;
          break;
      }
    }
  }

  /* =======================================================
     Calculate daily percentages and summary totals
  ======================================================= */

  let eligibleDays = 0;
  let completedDays = 0;
  let perfectDays = 0;
  let unavailableDays = 0;

  let completedPeriods = 0;
  let missedPeriods = 0;
  let pendingPeriods = 0;
  let excludedPeriods = 0;
  let eligiblePeriods = 0;

  for (const day of days) {
    day.eligiblePeriods =
      day.completedPeriods +
      day.missedPeriods;

    day.completionRate =
      day.eligiblePeriods === 0
        ? null
        : (
            day.completedPeriods /
            day.eligiblePeriods
          ) * 100;

    day.intensity =
      getHabitHeatmapIntensity(
        day.completionRate
      );

    if (day.eligiblePeriods > 0) {
      eligibleDays += 1;
    } else {
      unavailableDays += 1;
    }

    if (day.completedPeriods > 0) {
      completedDays += 1;
    }

    if (day.completionRate === 100) {
      perfectDays += 1;
    }

    completedPeriods +=
      day.completedPeriods;

    missedPeriods +=
      day.missedPeriods;

    pendingPeriods +=
      day.pendingPeriods;

    excludedPeriods +=
      day.excludedPeriods;

    eligiblePeriods +=
      day.eligiblePeriods;
  }

  /* =======================================================
     Return complete heatmap report
  ======================================================= */

  return {
    startDate: range.startDate,
    endDate: range.endDate,
    today: input.today,

    days,

    totalDays: days.length,

    eligibleDays,
    completedDays,
    perfectDays,
    unavailableDays,

    completedPeriods,
    missedPeriods,
    pendingPeriods,
    excludedPeriods,
    eligiblePeriods,

    completionRate:
      eligiblePeriods === 0
        ? null
        : (
            completedPeriods /
            eligiblePeriods
          ) * 100,
  };
}

/* =========================================================
   Heatmap availability helpers
========================================================= */

export function hasHabitHeatmapEligibleActivity(
  heatmap: HabitCompletionHeatmap
): boolean {
  return heatmap.eligiblePeriods > 0;
}

export function hasHabitHeatmapCompletedActivity(
  heatmap: HabitCompletionHeatmap
): boolean {
  return heatmap.completedPeriods > 0;
}

/* =========================================================
   Retrieve a specific calendar day
========================================================= */

export function getHabitHeatmapDay(
  heatmap: HabitCompletionHeatmap,
  date: DateKey
): HabitCompletionHeatmapDay | null {
  return (
    heatmap.days.find(
      (day) => day.date === date
    ) ?? null
  );
}