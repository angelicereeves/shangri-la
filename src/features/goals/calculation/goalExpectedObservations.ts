import type { DateKey } from "@/types/common";

import {
  goalDateKeySchema,
} from "@/lib/validation/goalPrimitives";

import {
  maintainRangeMeasurementConfigSchema,
} from "@/lib/validation/goalMeasurement";

import type {
  GoalHistoricalAssessmentPeriod,
} from "./goalAssessmentPeriods";

import {
  countGoalAssessmentSlots,
  getGoalAssessmentSlotKey,
  type GoalAssessmentFrequency,
} from "./goalAssessmentSlots";

/* =========================================================
   Expected observation contracts
   ========================================================= */

export interface GoalExpectedObservationInterval {
  readonly frequency: GoalAssessmentFrequency;
  readonly firstSlotKey: DateKey;
  readonly lastSlotKey: DateKey;
}

export type GoalExpectedObservationResult =
  | {
      status: "success";
      expectedObservationCount: number;
      intervals: GoalExpectedObservationInterval[];
    }
  | {
      status: "error";
      errorCode:
        | "invalid_period"
        | "invalid_configuration"
        | "arithmetic_overflow";
    };

const FREQUENCIES = [
  "daily",
  "weekly",
  "monthly",
] as const;

/* =========================================================
   Expected observation counting
   ========================================================= */

/**
 * Counts unique assessment slots across resolved historical
 * assessment periods.
 *
 * Slot identity consists of frequency and canonical date key.
 *
 * Overlapping slots of the same frequency are counted once,
 * regardless of measurement revision.
 *
 * Different frequencies remain independent.
 *
 * Calendar slots are never individually enumerated.
 */
export function countGoalExpectedObservations(
  periods: readonly Readonly<GoalHistoricalAssessmentPeriod>[],
): GoalExpectedObservationResult {
  const groupedIntervals = new Map<
    GoalAssessmentFrequency,
    GoalExpectedObservationInterval[]
  >();

  for (const frequency of FREQUENCIES) {
    groupedIntervals.set(frequency, []);
  }

  /* ---------------------------------------------------------
     Validate and normalize historical periods
     --------------------------------------------------------- */

  for (const period of periods) {
    const start = goalDateKeySchema.safeParse(
      period.startDateKey,
    );

    const end = goalDateKeySchema.safeParse(
      period.endDateKey,
    );

    if (
      !start.success ||
      !end.success ||
      end.data < start.data
    ) {
      return {
        status: "error",
        errorCode: "invalid_period",
      };
    }

    const configuration =
      maintainRangeMeasurementConfigSchema.safeParse(
        period.configuration,
      );

    if (!configuration.success) {
      return {
        status: "error",
        errorCode: "invalid_configuration",
      };
    }

    const frequency =
      configuration.data.assessmentFrequency;

    const interval: GoalExpectedObservationInterval = {
      frequency,

      firstSlotKey: getGoalAssessmentSlotKey(
        start.data,
        frequency,
      ),

      lastSlotKey: getGoalAssessmentSlotKey(
        end.data,
        frequency,
      ),
    };

    groupedIntervals.get(frequency)!.push(interval);
  }

  /* ---------------------------------------------------------
     Merge overlapping canonical slot intervals
     --------------------------------------------------------- */

  const mergedIntervals: GoalExpectedObservationInterval[] =
    [];

  for (const frequency of FREQUENCIES) {
    const intervals =
      groupedIntervals.get(frequency)!;

    intervals.sort((first, second) => {
      if (first.firstSlotKey < second.firstSlotKey) {
        return -1;
      }

      if (first.firstSlotKey > second.firstSlotKey) {
        return 1;
      }

      if (first.lastSlotKey < second.lastSlotKey) {
        return -1;
      }

      if (first.lastSlotKey > second.lastSlotKey) {
        return 1;
      }

      return 0;
    });

    let current:
      | GoalExpectedObservationInterval
      | undefined;

    for (const interval of intervals) {
      if (!current) {
        current = { ...interval };
        continue;
      }

      if (
        interval.firstSlotKey <= current.lastSlotKey
      ) {
        current = {
          frequency,

          firstSlotKey: current.firstSlotKey,

          lastSlotKey:
            interval.lastSlotKey > current.lastSlotKey
              ? interval.lastSlotKey
              : current.lastSlotKey,
        };

        continue;
      }

      mergedIntervals.push(current);
      current = { ...interval };
    }

    if (current) {
      mergedIntervals.push(current);
    }
  }

  /* ---------------------------------------------------------
     Count merged intervals without enumeration
     --------------------------------------------------------- */

  let expectedObservationCount = 0;

  for (const interval of mergedIntervals) {
    const count = countGoalAssessmentSlots(
      {
        startDateKey: interval.firstSlotKey,
        endDateKey: interval.lastSlotKey,
        asOfDateKey: interval.lastSlotKey,
      },
      interval.frequency,
    );

    const nextCount =
      expectedObservationCount + count;

    if (
      !Number.isSafeInteger(count) ||
      count < 0 ||
      !Number.isSafeInteger(nextCount)
    ) {
      return {
        status: "error",
        errorCode: "arithmetic_overflow",
      };
    }

    expectedObservationCount = nextCount;
  }

  return {
    status: "success",
    expectedObservationCount,
    intervals: mergedIntervals,
  };
}
