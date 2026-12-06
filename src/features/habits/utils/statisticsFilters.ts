import type { DateKey } from "@/types/common";

import {
  habitDateKeySchema,
  habitDateRangeSchema,
} from "@/lib/validation/habits";

import {
  enumerateHabitDates,
  getHabitDateDifference,
  shiftHabitDate,
} from "./calendar";

import type {
  HabitStatisticsFilters,
} from "../services/habitStatisticsLoader";

/* =========================================================
   Reporting period configuration
========================================================= */

export const HABIT_STATISTICS_DEFAULT_PERIOD = "30-days";

export const HABIT_STATISTICS_MAX_DAYS = 366;

export const HABIT_STATISTICS_PERIODS = [
  {
    value: "7-days",
    label: "Last 7 days",
    days: 7,
  },
  {
    value: "30-days",
    label: "Last 30 days",
    days: 30,
  },
  {
    value: "90-days",
    label: "Last 90 days",
    days: 90,
  },
  {
    value: "365-days",
    label: "Last 365 days",
    days: 365,
  },
] as const;

/* =========================================================
   Reporting period types
========================================================= */

export type HabitStatisticsPreset =
  (typeof HABIT_STATISTICS_PERIODS)[number]["value"];

export type HabitStatisticsPeriod =
  | HabitStatisticsPreset
  | "custom";

export interface HabitStatisticsDateRange {
  startDate: DateKey;
  endDate: DateKey;
}

export interface HabitStatisticsSelection
  extends HabitStatisticsDateRange {
  period: HabitStatisticsPeriod;
}

/* =========================================================
   Preset validation
========================================================= */

export function isHabitStatisticsPreset(
  value: unknown
): value is HabitStatisticsPreset {
  return HABIT_STATISTICS_PERIODS.some(
    (period) => period.value === value
  );
}

export function isHabitStatisticsPeriod(
  value: unknown
): value is HabitStatisticsPeriod {
  return (
    value === "custom" ||
    isHabitStatisticsPreset(value)
  );
}

/* =========================================================
   Reporting range validation
========================================================= */

export function validateHabitStatisticsDateRange(
  range: HabitStatisticsDateRange,
  today: DateKey
): HabitStatisticsDateRange {
  habitDateKeySchema.parse(today);

  habitDateRangeSchema.parse({
    startDate: range.startDate,
    endDate: range.endDate,
  });

  if (range.endDate > today) {
    throw new Error(
      "The statistics reporting period cannot extend into the future."
    );
  }

  /*
   * Check the maximum range before enumerating dates.
   * This avoids creating unnecessarily large date arrays.
   */

  const numberOfDays =
    getHabitDateDifference(
      range.startDate,
      range.endDate
    ) + 1;

  if (numberOfDays > HABIT_STATISTICS_MAX_DAYS) {
    throw new Error(
      `The statistics reporting period cannot exceed ${HABIT_STATISTICS_MAX_DAYS} days.`
    );
  }

  return {
    startDate: range.startDate,
    endDate: range.endDate,
  };
}

/* =========================================================
   Create preset reporting periods
========================================================= */

export function createHabitStatisticsPreset(
  preset: HabitStatisticsPreset,
  today: DateKey
): HabitStatisticsSelection {
  habitDateKeySchema.parse(today);

  const configuration =
    HABIT_STATISTICS_PERIODS.find(
      (period) => period.value === preset
    );

  if (!configuration) {
    throw new Error(
      "Invalid habit statistics reporting period."
    );
  }

  const range = validateHabitStatisticsDateRange(
    {
      startDate: shiftHabitDate(
        today,
        -(configuration.days - 1)
      ),
      endDate: today,
    },
    today
  );

  return {
    period: preset,
    ...range,
  };
}

/* =========================================================
   Default reporting period
========================================================= */

export function createDefaultHabitStatisticsSelection(
  today: DateKey
): HabitStatisticsSelection {
  return createHabitStatisticsPreset(
    HABIT_STATISTICS_DEFAULT_PERIOD,
    today
  );
}

/* =========================================================
   Custom reporting periods
========================================================= */

export function createCustomHabitStatisticsSelection(
  range: HabitStatisticsDateRange,
  today: DateKey
): HabitStatisticsSelection {
  return {
    period: "custom",
    ...validateHabitStatisticsDateRange(
      range,
      today
    ),
  };
}

/* =========================================================
   Resolve reporting selection
========================================================= */

export function resolveHabitStatisticsSelection(
  selection: HabitStatisticsSelection,
  today: DateKey
): HabitStatisticsSelection {
  if (selection.period === "custom") {
    return createCustomHabitStatisticsSelection(
      selection,
      today
    );
  }

  return createHabitStatisticsPreset(
    selection.period,
    today
  );
}

/* =========================================================
   Convert selection to loader filters
========================================================= */

export function createHabitStatisticsFilters(
  selection: HabitStatisticsSelection,
  today: DateKey
): HabitStatisticsFilters {
  const resolved =
    resolveHabitStatisticsSelection(
      selection,
      today
    );

  return {
    startDate: resolved.startDate,
    endDate: resolved.endDate,
    today,
  };
}

/* =========================================================
   Reporting period length
========================================================= */

export function getHabitStatisticsPeriodLength(
  range: HabitStatisticsDateRange,
  today: DateKey
): number {
  const validated =
    validateHabitStatisticsDateRange(
      range,
      today
    );

  return enumerateHabitDates(
    validated.startDate,
    validated.endDate
  ).length;
}

/* =========================================================
   Reporting period labels
========================================================= */

export function getHabitStatisticsPeriodLabel(
  period: HabitStatisticsPeriod
): string {
  if (period === "custom") {
    return "Custom range";
  }

  const configuration =
    HABIT_STATISTICS_PERIODS.find(
      (item) => item.value === period
    );

  if (!configuration) {
    throw new Error(
      "Invalid habit statistics reporting period."
    );
  }

  return configuration.label;
}

/* =========================================================
   Compare reporting selections
========================================================= */

export function areHabitStatisticsSelectionsEqual(
  first: HabitStatisticsSelection,
  second: HabitStatisticsSelection
): boolean {
  return (
    first.period === second.period &&
    first.startDate === second.startDate &&
    first.endDate === second.endDate
  );
}