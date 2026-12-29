import { describe, expect, it } from "vitest";

import { HABIT_LIMITS } from "@/config/habits";

import {
  HABIT_SHARED_HISTORY_DAYS,
} from "@/features/relationship/shared/collaboration/habitHistoryPolicy";

import {
  sharedHabitStreaksSchema,
  sharedHabitStatisticsSchema,
} from "./habits";

import type {
  SharedHabitStreaks,
  SharedHabitStatistics,
} from "./habits";

/* =========================================================
   Fixtures
========================================================= */

function streaks(
  overrides: Partial<SharedHabitStreaks> = {},
): SharedHabitStreaks {
  return {
    unit: "days",
    current: 2,
    longest: 4,
    lastCompletedDate: "2026-12-29",
    ...overrides,
  };
}

function statistics(
  overrides: Partial<SharedHabitStatistics> = {},
): SharedHabitStatistics {
  return {
    eligiblePeriods: 10,
    completedPeriods: 8,
    missedPeriods: 2,
    completionRate: 80,

    totalRecords: 10,
    totalValue: 60,
    averageValue: 6,
    personalBest: 10,

    streaks: streaks(),

    historyStart: "2026-11-30",
    historyEnd: "2026-12-29",

    complete: false,

    ...overrides,
  };
}

/* =========================================================
   Streak validation
========================================================= */

describe("shared Habit streaks", () => {
  it("preserves daily streaks", () => {
    expect(
      sharedHabitStreaksSchema.parse(streaks()),
    ).toEqual(streaks());
  });

  it("accepts weekly streaks", () => {
    const value = streaks({
      unit: "weeks",
    });

    expect(
      sharedHabitStreaksSchema.parse(value),
    ).toEqual(value);
  });

  it("accepts an empty streak", () => {
    expect(
      sharedHabitStreaksSchema.safeParse(
        streaks({
          current: 0,
          longest: 0,
          lastCompletedDate: null,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts an interrupted streak", () => {
    expect(
      sharedHabitStreaksSchema.safeParse(
        streaks({
          current: 0,
          longest: 4,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts equal current and longest streaks", () => {
    expect(
      sharedHabitStreaksSchema.safeParse(
        streaks({
          current: 4,
          longest: 4,
        }),
      ).success,
    ).toBe(true);
  });

  it.each([
    { unit: "months" },
    { unit: null },
    { current: -1 },
    { current: 1.5 },
    { current: "2" },
    { current: Infinity },
    { current: NaN },
    { current: 5 },
    { longest: -1 },
    { longest: 1.5 },
    {
      longest: HABIT_SHARED_HISTORY_DAYS + 1,
    },
    { lastCompletedDate: "2026-02-29" },
    { lastCompletedDate: "invalid" },
    { lastCompletedDate: undefined },
    { habitId: "private" },
    { records: [] },
    { notes: "private" },
  ])("rejects invalid streaks %#", (changes) => {
    expect(
      sharedHabitStreaksSchema.safeParse({
        ...streaks(),
        ...changes,
      }).success,
    ).toBe(false);
  });

  it("requires every projected streak field", () => {
    for (const field of Object.keys(streaks())) {
      const value = streaks();

      Reflect.deleteProperty(value, field);

      expect(
        sharedHabitStreaksSchema.safeParse(value)
          .success,
      ).toBe(false);
    }
  });
});

/* =========================================================
   Valid statistics
========================================================= */

describe("shared Habit statistics", () => {
  it("preserves the complete statistics projection", () => {
    expect(
      sharedHabitStatisticsSchema.parse(statistics()),
    ).toEqual(statistics());
  });

  it("accepts empty statistics", () => {
    expect(
      sharedHabitStatisticsSchema.safeParse(
        statistics({
          eligiblePeriods: 0,
          completedPeriods: 0,
          missedPeriods: 0,
          completionRate: null,

          totalRecords: 0,
          totalValue: 0,
          averageValue: null,
          personalBest: null,

          streaks: streaks({
            current: 0,
            longest: 0,
            lastCompletedDate: null,
          }),
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts a zero completion rate", () => {
    expect(
      sharedHabitStatisticsSchema.safeParse(
        statistics({
          completedPeriods: 0,
          missedPeriods: 10,
          completionRate: 0,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts a perfect completion rate", () => {
    expect(
      sharedHabitStatisticsSchema.safeParse(
        statistics({
          completedPeriods: 10,
          missedPeriods: 0,
          completionRate: 100,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts fractional statistics", () => {
    expect(
      sharedHabitStatisticsSchema.safeParse(
        statistics({
          eligiblePeriods: 3,
          completedPeriods: 2,
          missedPeriods: 1,
          completionRate: 66.67,
          totalValue: 62.75,
          averageValue: 6.28,
          personalBest: 10.25,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts a zero personal best for limit habits", () => {
    expect(
      sharedHabitStatisticsSchema.safeParse(
        statistics({
          personalBest: 0,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts a null numerical personal best", () => {
    expect(
      sharedHabitStatisticsSchema.safeParse(
        statistics({
          personalBest: null,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts records without compatible measurements", () => {
    expect(
      sharedHabitStatisticsSchema.safeParse(
        statistics({
          totalValue: 0,
          averageValue: null,
          personalBest: null,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts records without finalized periods", () => {
    expect(
      sharedHabitStatisticsSchema.safeParse(
        statistics({
          eligiblePeriods: 0,
          completedPeriods: 0,
          missedPeriods: 0,
          completionRate: null,
          totalRecords: 1,
          totalValue: 4,
          averageValue: 4,
          personalBest: 4,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts the maximum aggregate value", () => {
    expect(
      sharedHabitStatisticsSchema.safeParse(
        statistics({
          totalRecords: HABIT_SHARED_HISTORY_DAYS,

          totalValue:
            HABIT_SHARED_HISTORY_DAYS *
            HABIT_LIMITS.MAX_RECORD_VALUE,

          averageValue:
            HABIT_LIMITS.MAX_RECORD_VALUE,

          personalBest:
            HABIT_LIMITS.MAX_RECORD_VALUE,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts a history window crossing a year boundary", () => {
    expect(
      sharedHabitStatisticsSchema.safeParse(
        statistics({
          historyStart: "2026-12-15",
          historyEnd: "2027-01-13",
        }),
      ).success,
    ).toBe(true);
  });
});

/* =========================================================
   Invalid statistics
========================================================= */

describe("shared Habit statistics integrity", () => {
  it.each([
    { eligiblePeriods: -1 },
    { eligiblePeriods: 1.5 },
    { eligiblePeriods: "10" },
    {
      eligiblePeriods: HABIT_SHARED_HISTORY_DAYS + 1,
    },
    { completedPeriods: -1 },
    { completedPeriods: 1.5 },
    { completedPeriods: 11 },
    { missedPeriods: -1 },
    { missedPeriods: 1.5 },
    { missedPeriods: 3 },
    { completionRate: -1 },
    { completionRate: 101 },
    { completionRate: NaN },
    { completionRate: Infinity },
    { completionRate: "80" },
    { completionRate: null },
    { totalRecords: -1 },
    { totalRecords: 1.5 },
    {
      totalRecords: HABIT_SHARED_HISTORY_DAYS + 1,
    },
    { totalValue: -1 },
    { totalValue: NaN },
    { totalValue: Infinity },
    {
      totalValue:
        HABIT_SHARED_HISTORY_DAYS *
        HABIT_LIMITS.MAX_RECORD_VALUE + 1,
    },
    {
      totalValue:
        10 * HABIT_LIMITS.MAX_RECORD_VALUE + 1,
    },
    { averageValue: -1 },
    { averageValue: Infinity },
    {
      averageValue:
        HABIT_LIMITS.MAX_RECORD_VALUE + 1,
    },
    { personalBest: -1 },
    { personalBest: NaN },
    {
      personalBest:
        HABIT_LIMITS.MAX_RECORD_VALUE + 1,
    },
    { streaks: null },
    { historyStart: "invalid" },
    { historyEnd: "2026-02-29" },
    { historyStart: "2026-12-30" },
    { historyStart: "2026-12-01" },
    { historyStart: "2026-11-29" },
    { complete: true },
    { complete: null },
    { complete: "false" },
  ])("rejects malformed statistics %#", (changes) => {
    expect(
      sharedHabitStatisticsSchema.safeParse({
        ...statistics(),
        ...changes,
      }).success,
    ).toBe(false);
  });

  it("rejects a rate without eligible periods", () => {
    expect(
      sharedHabitStatisticsSchema.safeParse(
        statistics({
          eligiblePeriods: 0,
          completedPeriods: 0,
          missedPeriods: 0,
          completionRate: 0,
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects a nonzero total without records", () => {
    expect(
      sharedHabitStatisticsSchema.safeParse(
        statistics({
          totalRecords: 0,
          totalValue: 1,
          averageValue: null,
          personalBest: null,
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects an average without records", () => {
    expect(
      sharedHabitStatisticsSchema.safeParse(
        statistics({
          totalRecords: 0,
          totalValue: 0,
          averageValue: 0,
          personalBest: null,
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects a personal best without records", () => {
    expect(
      sharedHabitStatisticsSchema.safeParse(
        statistics({
          totalRecords: 0,
          totalValue: 0,
          averageValue: null,
          personalBest: 0,
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects a future streak completion date", () => {
    expect(
      sharedHabitStatisticsSchema.safeParse(
        statistics({
          streaks: streaks({
            lastCompletedDate: "2026-12-30",
          }),
        }),
      ).success,
    ).toBe(false);
  });

  it("requires every projected statistics field", () => {
    for (const field of Object.keys(statistics())) {
      const value = statistics();

      Reflect.deleteProperty(value, field);

      expect(
        sharedHabitStatisticsSchema.safeParse(value)
          .success,
      ).toBe(false);
    }
  });
});

/* =========================================================
   Statistics privacy
========================================================= */

describe("shared Habit statistics privacy", () => {
  it.each([
    "habitId",
    "userId",
    "ownerUserId",
    "records",
    "revisions",
    "measurementRecords",
    "lifetimeStatistics",
    "notes",
    "privateNotes",
    "journalEntryId",
    "createdAt",
    "updatedAt",
  ])("rejects nonprojected statistics field %s", (field) => {
    expect(
      sharedHabitStatisticsSchema.safeParse({
        ...statistics(),
        [field]: "private",
      }).success,
    ).toBe(false);
  });

  it.each([
    "habitId",
    "userId",
    "periods",
    "records",
    "notes",
  ])("rejects private streak field %s", (field) => {
    expect(
      sharedHabitStatisticsSchema.safeParse({
        ...statistics(),
        streaks: {
          ...streaks(),
          [field]: "private",
        },
      }).success,
    ).toBe(false);
  });
});
