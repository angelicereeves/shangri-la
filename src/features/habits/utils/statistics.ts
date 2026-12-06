import type { DateKey } from "@/types/common";

import type {
  Habit,
  HabitRecord,
  HabitRevision,
  HabitStatistics,
  HabitDailyOverview,
  HabitModuleStatistics,
} from "@/types/habits";

import {
  habitDateKeySchema,
  habitDateRangeSchema,
} from "@/lib/validation/habits";

import {
  calculateHabitDailyProgress,
  normalizeHabitPercentage,
} from "./progress";

import {
  calculateHabitStreaks,
  resolveHabitStreakPeriods,
} from "./streaks";

import {
  getHabitRevisionForDate,
  getHistoricalHabitEligibility,
} from "./revisions";

/* =========================================================
   Numerical helpers
========================================================= */

export function roundHabitStatistic(
  value: number
): number {
  if (!Number.isFinite(value)) {
    throw new Error(
      "Invalid habit statistic."
    );
  }

  return Math.round(value * 100) / 100;
}

/* =========================================================
   Completion rate
========================================================= */

export function calculateHabitCompletionRate(
  completedPeriods: number,
  eligiblePeriods: number
): number | null {
  if (
    !Number.isSafeInteger(completedPeriods) ||
    !Number.isSafeInteger(eligiblePeriods) ||
    completedPeriods < 0 ||
    eligiblePeriods < 0 ||
    completedPeriods > eligiblePeriods
  ) {
    throw new Error(
      "Invalid habit completion counts."
    );
  }

  if (eligiblePeriods === 0) {
    return null;
  }

  return normalizeHabitPercentage(
    (completedPeriods / eligiblePeriods) * 100
  );
}

/* =========================================================
   Average recorded value
========================================================= */

export function calculateAverageHabitValue(
  values: readonly number[]
): number | null {
  if (values.length === 0) {
    return null;
  }

  const total = values.reduce(
    (sum, value) => sum + value,
    0
  );

  return roundHabitStatistic(
    total / values.length
  );
}

/* =========================================================
   Measurement compatibility

   Values can be aggregated when their tracking methods
   and measurement units are compatible.

   Changes to numerical targets do not invalidate
   historical measurement totals.
========================================================= */

function hasCompatibleHabitMeasurement(
  first: HabitRevision,
  second: HabitRevision
): boolean {
  const previous = first.tracking;

  const current = second.tracking;

  if (previous.type !== current.type) {
    return false;
  }

  switch (previous.type) {
    case "boolean":
      return true;

    case "duration":
      return true;

    case "quantity":
      return (
        current.type === "quantity" &&
        previous.unit === current.unit
      );

    case "limit":
      return (
        current.type === "limit" &&
        previous.unit === current.unit
      );
  }
}

/* =========================================================
   Individual habit statistics parameters
========================================================= */

export interface CalculateHabitStatisticsInput {
  habitId: string;

  revisions: readonly HabitRevision[];

  records: readonly HabitRecord[];

  startDate: DateKey;

  endDate: DateKey;

  today: DateKey;
}

/* =========================================================
   Resolve eligible records within a date range
========================================================= */

export function getHabitStatisticsRecords(
  input: CalculateHabitStatisticsInput
): HabitRecord[] {
  habitDateRangeSchema.parse({
    startDate: input.startDate,

    endDate: input.endDate,
  });

  habitDateKeySchema.parse(input.today);

  const revisions = input.revisions.filter(
    (revision) =>
      revision.habitId === input.habitId
  );

  const effectiveEndDate =
    input.endDate > input.today
      ? input.today
      : input.endDate;

  const records = input.records.filter(
    (record) =>
      record.habitId === input.habitId &&
      record.dateKey >= input.startDate &&
      record.dateKey <= effectiveEndDate
  );

  const seenDates = new Set<DateKey>();

  const eligibleRecords: HabitRecord[] = [];

  for (const record of records) {
    if (seenDates.has(record.dateKey)) {
      throw new Error(
        "Multiple habit records exist for the same date."
      );
    }

    seenDates.add(record.dateKey);

    const eligibility =
      getHistoricalHabitEligibility(
        revisions,
        record.dateKey,
        input.today
      );

    if (!eligibility.eligible) {
      continue;
    }

    const progress =
      calculateHabitDailyProgress({
        habitId: input.habitId,

        revisions,

        records: [record],

        dateKey: record.dateKey,

        today: input.today,
      });

    if (
      progress.eligible &&
      progress.record !== null
    ) {
      eligibleRecords.push(
        progress.record
      );
    }
  }

  return eligibleRecords.sort(
    (first, second) =>
      first.dateKey.localeCompare(
        second.dateKey
      )
  );
}

/* =========================================================
   Resolve compatible measurement records
========================================================= */

function getCompatibleMeasurementRecords(
  records: readonly HabitRecord[],
  revisions: readonly HabitRevision[],
  referenceRevision: HabitRevision
): HabitRecord[] {
  const revisionMap = new Map(
    revisions.map(
      (revision) =>
        [revision.id, revision] as const
    )
  );

  return records.filter((record) => {
    const revision = revisionMap.get(
      record.habitRevisionId
    );

    if (!revision) {
      throw new Error(
        "The habit record's historical revision is missing."
      );
    }

    return hasCompatibleHabitMeasurement(
      revision,
      referenceRevision
    );
  });
}

/* =========================================================
   Personal best

   Quantity and duration:
   Highest recorded daily value.

   Limit:
   Lowest recorded daily value.

   Boolean:
   No numerical personal best.
========================================================= */

export function calculateHabitPersonalBest(
  values: readonly number[],
  revision: HabitRevision
): number | null {
  if (
    values.length === 0 ||
    revision.tracking.type === "boolean"
  ) {
    return null;
  }

  let best = values[0];

  for (const value of values) {
    best =
      revision.tracking.type === "limit"
        ? Math.min(best, value)
        : Math.max(best, value);
  }

  return roundHabitStatistic(best);
}

/* =========================================================
   Calculate individual habit statistics
========================================================= */

export function calculateHabitStatistics(
  input: CalculateHabitStatisticsInput
): HabitStatistics {
  habitDateRangeSchema.parse({
    startDate: input.startDate,

    endDate: input.endDate,
  });

  habitDateKeySchema.parse(input.today);

  const revisions = input.revisions.filter(
    (revision) =>
      revision.habitId === input.habitId
  );

  const referenceDate =
    input.endDate > input.today
      ? input.today
      : input.endDate;

  const referenceRevision =
    getHabitRevisionForDate(
      revisions,
      referenceDate
    );

  const periods =
    resolveHabitStreakPeriods(input);

  const streaks =
    calculateHabitStreaks(input);

  /*
   * Only completed or missed periods contribute
   * to the completion rate.
   *
   * Pending and excluded periods do not penalize
   * the user.
   *
   * Daily and weekly tracking periods are kept
   * separate because their units are incompatible.
   */

  const compatiblePeriods = periods.filter(
    (period) =>
      period.unit === streaks.unit
  );

  const completedPeriods =
    compatiblePeriods.filter(
      (period) =>
        period.status === "completed"
    ).length;

  const missedPeriods =
    compatiblePeriods.filter(
      (period) =>
        period.status === "missed"
    ).length;

  const eligiblePeriods =
    completedPeriods + missedPeriods;

  const eligibleRecords =
    getHabitStatisticsRecords(input);

  const measurementRecords =
    referenceRevision !== null
      ? getCompatibleMeasurementRecords(
          eligibleRecords,
          revisions,
          referenceRevision
        )
      : [];

  const values = measurementRecords.map(
    (record) => record.value
  );

  const totalValue = roundHabitStatistic(
    values.reduce(
      (sum, value) => sum + value,
      0
    )
  );

  return {
    habitId: input.habitId,

    eligiblePeriods,

    completedPeriods,

    missedPeriods,

    completionRate:
      calculateHabitCompletionRate(
        completedPeriods,
        eligiblePeriods
      ),

    totalRecords:
      eligibleRecords.length,

    totalValue,

    averageValue:
      calculateAverageHabitValue(values),

    personalBest:
      referenceRevision !== null
        ? calculateHabitPersonalBest(
            values,
            referenceRevision
          )
        : null,

    streaks,
  };
}

/* =========================================================
   Daily overview parameters
========================================================= */

export interface CalculateHabitDailyOverviewInput {
  habits: readonly Habit[];

  revisions: readonly HabitRevision[];

  records: readonly HabitRecord[];

  dateKey: DateKey;

  today: DateKey;
}

/* =========================================================
   Calculate daily habit overview
========================================================= */

export function calculateHabitDailyOverview(
  input: CalculateHabitDailyOverviewInput
): HabitDailyOverview {
  habitDateKeySchema.parse(input.dateKey);

  habitDateKeySchema.parse(input.today);

  const progress = input.habits
    .map((habit) =>
      calculateHabitDailyProgress({
        habitId: habit.id,

        revisions: input.revisions,

        records: input.records,

        dateKey: input.dateKey,

        today: input.today,
      })
    )
    .filter(
      (item) => item.eligible
    );

  const completedHabits = progress.filter(
    (item) =>
      item.status === "completed"
  ).length;

  const inProgressHabits = progress.filter(
    (item) =>
      item.status === "in-progress"
  ).length;

  const pendingHabits = progress.filter(
    (item) =>
      item.status === "pending"
  ).length;

  const missedHabits = progress.filter(
    (item) =>
      item.status === "missed"
  ).length;

  /*
   * Weekly-total habits contribute to the daily
   * overview but are excluded from the daily
   * completion-rate denominator.
   *
   * Their completion is measured separately at
   * the weekly level.
   */

  const dailyRateProgress = progress.filter(
    (item) => {
      const revision =
        getHabitRevisionForDate(
          input.revisions.filter(
            (candidate) =>
              candidate.habitId === item.habitId
          ),
          input.dateKey
        );

      return (
        revision !== null &&
        revision.recurrence.type !== "weekly-total"
      );
    }
  );

  const dailyRateCompleted =
    dailyRateProgress.filter(
      (item) =>
        item.status === "completed"
    ).length;

  return {
    dateKey: input.dateKey,

    totalHabits: progress.length,

    completedHabits,

    inProgressHabits,

    pendingHabits,

    missedHabits,

    completionRate:
      calculateHabitCompletionRate(
        dailyRateCompleted,
        dailyRateProgress.length
      ),

    progress,
  };
}

/* =========================================================
   Module-wide statistics parameters
========================================================= */

export interface CalculateHabitModuleStatisticsInput {
  habits: readonly Habit[];

  revisions: readonly HabitRevision[];

  records: readonly HabitRecord[];

  startDate: DateKey;

  endDate: DateKey;

  today: DateKey;
}

/* =========================================================
   Calculate module-wide statistics
========================================================= */

export function calculateHabitModuleStatistics(
  input: CalculateHabitModuleStatisticsInput,
  statisticsByHabitId?: ReadonlyMap<
    string,
    ReturnType<typeof calculateHabitStatistics>
  >
): HabitModuleStatistics {
  habitDateRangeSchema.parse({
    startDate: input.startDate,

    endDate: input.endDate,
  });

  habitDateKeySchema.parse(input.today);

  let activeHabits = 0;

  let pausedHabits = 0;

  let archivedHabits = 0;

  let totalRecords = 0;

  let totalCompletions = 0;

  const completionRates: number[] = [];

  for (const habit of input.habits) {
    const revisions = input.revisions.filter(
      (revision) =>
        revision.habitId === habit.id
    );

    const currentRevision =
      getHabitRevisionForDate(
        revisions,
        input.today
      );

    const status =
      currentRevision?.status ??
      habit.status;

    switch (status) {
      case "active":
        activeHabits += 1;

        break;

      case "paused":
        pausedHabits += 1;

        break;

      case "archived":
        archivedHabits += 1;

        break;
    }

    const statistics =
      statisticsByHabitId?.get(habit.id) ??
      calculateHabitStatistics({
        habitId: habit.id,

        revisions,

        records: input.records.filter(
          (record) =>
            record.habitId === habit.id
        ),

        startDate: input.startDate,

        endDate: input.endDate,

        today: input.today,
      });

    totalRecords +=
      statistics.totalRecords;

    totalCompletions +=
      statistics.completedPeriods;

    if (
      statistics.completionRate !== null
    ) {
      completionRates.push(
        statistics.completionRate
      );
    }
  }

  return {
    totalHabits: input.habits.length,

    activeHabits,

    pausedHabits,

    archivedHabits,

    totalRecords,

    totalCompletions,

    averageCompletionRate:
      calculateAverageHabitValue(
        completionRates
      ),
  };
}