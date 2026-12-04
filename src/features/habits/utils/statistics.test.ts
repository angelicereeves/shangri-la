import { describe, expect, it } from "vitest";

import {
  roundHabitStatistic,
  calculateHabitCompletionRate,
  calculateAverageHabitValue,
  calculateHabitPersonalBest,
  getHabitStatisticsRecords,
  calculateHabitStatistics,
  calculateHabitDailyOverview,
  calculateHabitModuleStatistics,
} from "./statistics";

import type {
  Habit,
  HabitRecord,
  HabitRevision,
} from "@/types/habits";

import {
  TEST_HABIT_ID,
  TEST_START_DATE,
  TEST_TODAY,
  createTestHabit,
  createTestHabitRevision,
  createTestHabitRecord,
  createBooleanHabitFixture,
  createQuantityHabitFixture,
  createDurationHabitFixture,
  createLimitHabitFixture,
  createWeeklyFrequencyHabitFixture,
  createWeeklyTotalHabitFixture,
} from "../testing/fixtures";

/* =========================================================
   Shared test helpers
========================================================= */

function createRecords(
  entries: Array<[string, number]>,
  revision?: HabitRevision
): HabitRecord[] {
  return entries.map(([dateKey, value]) =>
    createTestHabitRecord({
      dateKey,
      value,
      ...(revision
        ? {
            habitId: revision.habitId,
            habitRevisionId: revision.id,
            userId: revision.userId,
            timezone: revision.timezone,
          }
        : {}),
    })
  );
}

function createStatisticsInput(
  revisions: HabitRevision[],
  records: HabitRecord[] = [],
  startDate = TEST_START_DATE,
  endDate = TEST_TODAY,
  today = TEST_TODAY
) {
  return {
    habitId: TEST_HABIT_ID,
    revisions,
    records,
    startDate,
    endDate,
    today,
  };
}

function createNamedHabit(
  id: string,
  habitOverrides: Partial<Habit> = {},
  revisionOverrides: Partial<HabitRevision> = {}
) {
  const revision = createTestHabitRevision({
    ...revisionOverrides,
    id: `${id}-revision`,
    habitId: id,
  });

  const habit = createTestHabit({
    name: revision.name,
    description: revision.description,
    category: revision.category,
    customCategory: revision.customCategory,
    color: revision.color,
    icon: revision.icon,
    tracking: revision.tracking,
    recurrence: revision.recurrence,
    startDate: revision.startDate,
    endDate: revision.endDate,
    timezone: revision.timezone,
    status: revision.status,
    ...habitOverrides,
    id,
    currentRevisionId: revision.id,
  });

  return { habit, revision };
}

/* =========================================================
   Numerical helpers
========================================================= */

describe("Habit statistic rounding", () => {
  it("preserves integers", () => {
    expect(roundHabitStatistic(12)).toBe(12);
  });

  it("rounds to two decimal places", () => {
    expect(roundHabitStatistic(12.3456)).toBe(12.35);
  });

  it("rounds repeating decimals", () => {
    expect(roundHabitStatistic(100 / 3)).toBe(33.33);
  });

  it("preserves zero", () => {
    expect(roundHabitStatistic(0)).toBe(0);
  });

  it.each([NaN, Infinity, -Infinity])(
    "rejects non-finite statistic %s",
    (value) => {
      expect(() => roundHabitStatistic(value)).toThrow();
    }
  );
});

/* =========================================================
   Completion rates
========================================================= */

describe("Habit completion rates", () => {
  it("returns null when no periods are eligible", () => {
    expect(calculateHabitCompletionRate(0, 0)).toBeNull();
  });

  it("returns zero when no eligible periods are completed", () => {
    expect(calculateHabitCompletionRate(0, 5)).toBe(0);
  });

  it("returns one hundred for complete success", () => {
    expect(calculateHabitCompletionRate(5, 5)).toBe(100);
  });

  it("calculates partial completion", () => {
    expect(calculateHabitCompletionRate(3, 4)).toBe(75);
  });

  it("rounds repeating percentages", () => {
    expect(calculateHabitCompletionRate(2, 3)).toBe(66.67);
  });

  it.each([
    [-1, 5],
    [0, -1],
    [6, 5],
    [1, 0],
    [1.5, 3],
    [1, 3.5],
    [NaN, 5],
    [1, Infinity],
    [Number.MAX_SAFE_INTEGER + 1, Number.MAX_SAFE_INTEGER + 1],
  ])(
    "rejects invalid completion counts %s and %s",
    (completed, eligible) => {
      expect(() =>
        calculateHabitCompletionRate(completed, eligible)
      ).toThrow();
    }
  );
});

/* =========================================================
   Average recorded values
========================================================= */

describe("Average habit values", () => {
  it("returns null for an empty dataset", () => {
    expect(calculateAverageHabitValue([])).toBeNull();
  });

  it("returns the value of a single measurement", () => {
    expect(calculateAverageHabitValue([15])).toBe(15);
  });

  it("calculates the arithmetic mean", () => {
    expect(calculateAverageHabitValue([10, 20, 30])).toBe(20);
  });

  it("includes explicitly recorded zero values", () => {
    expect(calculateAverageHabitValue([0, 10, 20])).toBe(10);
  });

  it("rounds fractional averages", () => {
    expect(calculateAverageHabitValue([1, 2, 2])).toBe(1.67);
  });

  it("does not mutate the supplied values", () => {
    const values = [30, 10, 20];

    calculateAverageHabitValue(values);

    expect(values).toEqual([30, 10, 20]);
  });

  it("rejects non-finite averages", () => {
    expect(() =>
      calculateAverageHabitValue([10, Infinity])
    ).toThrow();
  });
});

/* =========================================================
   Personal best calculations
========================================================= */

describe("Habit personal bests", () => {
  it("returns null for boolean tracking", () => {
    const { revision } = createBooleanHabitFixture();

    expect(
      calculateHabitPersonalBest([0, 1, 1], revision)
    ).toBeNull();
  });

  it("returns null when no measurements exist", () => {
    const { revision } = createQuantityHabitFixture();

    expect(
      calculateHabitPersonalBest([], revision)
    ).toBeNull();
  });

  it("uses the highest quantity", () => {
    const { revision } = createQuantityHabitFixture();

    expect(
      calculateHabitPersonalBest([10, 25, 15], revision)
    ).toBe(25);
  });

  it("uses the longest recorded duration", () => {
    const { revision } = createDurationHabitFixture();

    expect(
      calculateHabitPersonalBest([30, 90, 45], revision)
    ).toBe(90);
  });

  it("uses the lowest value for limit habits", () => {
    const { revision } = createLimitHabitFixture();

    expect(
      calculateHabitPersonalBest([5, 2, 3], revision)
    ).toBe(2);
  });

  it("recognizes zero as a valid limit personal best", () => {
    const { revision } = createLimitHabitFixture();

    expect(
      calculateHabitPersonalBest([5, 0, 2], revision)
    ).toBe(0);
  });

  it("rounds fractional personal bests", () => {
    const { revision } = createQuantityHabitFixture();

    expect(
      calculateHabitPersonalBest([1.234, 2.456], revision)
    ).toBe(2.46);
  });

  it("does not mutate measurement arrays", () => {
    const { revision } = createQuantityHabitFixture();
    const values = [30, 10, 20];

    calculateHabitPersonalBest(values, revision);

    expect(values).toEqual([30, 10, 20]);
  });
});

/* =========================================================
   Eligible statistics records
========================================================= */

describe("Habit statistics record selection", () => {
  const revision = createTestHabitRevision();

  it("returns an empty array when no records exist", () => {
    expect(
      getHabitStatisticsRecords(
        createStatisticsInput([revision])
      )
    ).toEqual([]);
  });

  it("returns eligible records in chronological order", () => {
    const records = createRecords([
      ["2026-12-03", 1],
      ["2026-12-01", 1],
      ["2026-12-02", 1],
    ]);

    const result = getHabitStatisticsRecords(
      createStatisticsInput([revision], records)
    );

    expect(result.map((record) => record.dateKey)).toEqual([
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
    ]);
  });

  it("excludes records before the reporting range", () => {
    const records = createRecords([
      ["2026-11-30", 1],
      ["2026-12-01", 1],
      ["2026-12-02", 1],
    ]);

    const result = getHabitStatisticsRecords(
      createStatisticsInput(
        [revision],
        records,
        "2026-12-01"
      )
    );

    expect(result).toHaveLength(2);
  });

  it("excludes records after the reporting range", () => {
    const records = createRecords([
      ["2026-12-01", 1],
      ["2026-12-02", 1],
      ["2026-12-03", 1],
    ]);

    const result = getHabitStatisticsRecords(
      createStatisticsInput(
        [revision],
        records,
        TEST_START_DATE,
        "2026-12-02"
      )
    );

    expect(result).toHaveLength(2);
  });

  it("excludes future records", () => {
    const records = createRecords([
      ["2026-12-04", 1],
      ["2026-12-05", 1],
    ]);

    const result = getHabitStatisticsRecords(
      createStatisticsInput(
        [revision],
        records,
        TEST_START_DATE,
        "2026-12-06"
      )
    );

    expect(result).toHaveLength(1);
    expect(result[0].dateKey).toBe(TEST_TODAY);
  });

  it("ignores records belonging to other habits", () => {
    const record = createTestHabitRecord({
      habitId: "unrelated-habit",
    });

    expect(
      getHabitStatisticsRecords(
        createStatisticsInput([revision], [record])
      )
    ).toEqual([]);
  });

  it("preserves explicitly recorded zero values", () => {
    const records = createRecords([
      ["2026-12-01", 0],
    ]);

    const result = getHabitStatisticsRecords(
      createStatisticsInput([revision], records)
    );

    expect(result).toHaveLength(1);
    expect(result[0].value).toBe(0);
  });

  it("rejects duplicate records for the same date", () => {
    const record = createTestHabitRecord();

    expect(() =>
      getHabitStatisticsRecords(
        createStatisticsInput(
          [revision],
          [record, { ...record }]
        )
      )
    ).toThrow();
  });

  it("rejects records referencing missing revisions", () => {
    const record = createTestHabitRecord({
      habitRevisionId: "missing-revision",
    });

    expect(() =>
      getHabitStatisticsRecords(
        createStatisticsInput([revision], [record])
      )
    ).toThrow();
  });

  it("rejects records belonging to a different user", () => {
    const record = createTestHabitRecord({
      userId: "different-user",
    });

    expect(() =>
      getHabitStatisticsRecords(
        createStatisticsInput([revision], [record])
      )
    ).toThrow();
  });

  it("rejects incompatible record timezones", () => {
    const record = createTestHabitRecord({
      timezone: "America/New_York",
    });

    expect(() =>
      getHabitStatisticsRecords(
        createStatisticsInput([revision], [record])
      )
    ).toThrow();
  });

  it("excludes unscheduled weekdays", () => {
    const selectedRevision = createTestHabitRevision({
      recurrence: {
        type: "selected-days",
        days: ["monday", "wednesday", "friday"],
      },
    });

    const records = createRecords([
      ["2026-11-30", 1],
      ["2026-12-01", 1],
      ["2026-12-02", 1],
    ]);

    const result = getHabitStatisticsRecords(
      createStatisticsInput([selectedRevision], records)
    );

    expect(result.map((record) => record.dateKey)).toEqual([
      "2026-11-30",
      "2026-12-02",
    ]);
  });

  it("excludes records during paused periods", () => {
    const paused = createTestHabitRevision({
      id: "paused-revision",
      revisionNumber: 2,
      effectiveFrom: "2026-12-02",
      status: "paused",
    });

    const records = createRecords([
      ["2026-12-01", 1],
      ["2026-12-02", 1],
    ]);

    const result = getHabitStatisticsRecords(
      createStatisticsInput([revision, paused], records)
    );

    expect(result).toHaveLength(1);
    expect(result[0].dateKey).toBe("2026-12-01");
  });

  it("does not mutate the supplied record array", () => {
    const records = createRecords([
      ["2026-12-03", 1],
      ["2026-12-01", 1],
    ]);

    const original = [...records];

    getHabitStatisticsRecords(
      createStatisticsInput([revision], records)
    );

    expect(records).toEqual(original);
  });
});

/* =========================================================
   Boolean habit statistics
========================================================= */

describe("Boolean habit statistics", () => {
  const { revision } = createBooleanHabitFixture();

  it("returns empty statistics without revision history", () => {
    const statistics = calculateHabitStatistics(
      createStatisticsInput([])
    );

    expect(statistics).toEqual({
      habitId: TEST_HABIT_ID,
      eligiblePeriods: 0,
      completedPeriods: 0,
      missedPeriods: 0,
      completionRate: null,
      totalRecords: 0,
      totalValue: 0,
      averageValue: null,
      personalBest: null,
      streaks: {
        unit: "days",
        current: 0,
        longest: 0,
        lastCompletedDate: null,
      },
    });
  });

  it("counts historical missed days without records", () => {
    const statistics = calculateHabitStatistics(
      createStatisticsInput([revision])
    );

    expect(statistics.eligiblePeriods).toBe(4);
    expect(statistics.completedPeriods).toBe(0);
    expect(statistics.missedPeriods).toBe(4);
    expect(statistics.completionRate).toBe(0);
  });

  it("excludes today's pending period from completion rates", () => {
    const records = createRecords([
      ["2026-11-30", 1],
      ["2026-12-01", 1],
      ["2026-12-02", 1],
      ["2026-12-03", 1],
    ]);

    const statistics = calculateHabitStatistics(
      createStatisticsInput([revision], records)
    );

    expect(statistics.eligiblePeriods).toBe(4);
    expect(statistics.completedPeriods).toBe(4);
    expect(statistics.completionRate).toBe(100);
    expect(statistics.streaks.current).toBe(4);
  });

  it("includes today when the habit is completed", () => {
    const records = createRecords([
      ["2026-11-30", 1],
      ["2026-12-01", 1],
      ["2026-12-02", 1],
      ["2026-12-03", 1],
      ["2026-12-04", 1],
    ]);

    const statistics = calculateHabitStatistics(
      createStatisticsInput([revision], records)
    );

    expect(statistics.eligiblePeriods).toBe(5);
    expect(statistics.completedPeriods).toBe(5);
    expect(statistics.totalRecords).toBe(5);
    expect(statistics.completionRate).toBe(100);
  });

  it("calculates mixed completion and failure", () => {
    const records = createRecords([
      ["2026-11-30", 1],
      ["2026-12-01", 0],
      ["2026-12-03", 1],
    ]);

    const statistics = calculateHabitStatistics(
      createStatisticsInput([revision], records)
    );

    expect(statistics.eligiblePeriods).toBe(4);
    expect(statistics.completedPeriods).toBe(2);
    expect(statistics.missedPeriods).toBe(2);
    expect(statistics.completionRate).toBe(50);
    expect(statistics.totalRecords).toBe(3);
    expect(statistics.totalValue).toBe(2);
    expect(statistics.averageValue).toBe(0.67);
    expect(statistics.personalBest).toBeNull();
  });

  it("returns a null rate for an entirely pending range", () => {
    const statistics = calculateHabitStatistics(
      createStatisticsInput(
        [revision],
        [],
        TEST_TODAY,
        TEST_TODAY
      )
    );

    expect(statistics.eligiblePeriods).toBe(0);
    expect(statistics.completionRate).toBeNull();
  });

  it("returns empty statistics for entirely future ranges", () => {
    const statistics = calculateHabitStatistics(
      createStatisticsInput(
        [revision],
        [],
        "2026-12-10",
        "2026-12-15"
      )
    );

    expect(statistics.eligiblePeriods).toBe(0);
    expect(statistics.totalRecords).toBe(0);
    expect(statistics.completionRate).toBeNull();
  });
});

/* =========================================================
   Quantity habit statistics
========================================================= */

describe("Quantity habit statistics", () => {
  const { revision } = createQuantityHabitFixture(10);

  it("calculates totals, averages and personal bests", () => {
    const records = createRecords([
      ["2026-11-30", 10],
      ["2026-12-01", 20],
      ["2026-12-02", 5],
      ["2026-12-03", 15],
    ]);

    const statistics = calculateHabitStatistics(
      createStatisticsInput([revision], records)
    );

    expect(statistics.totalRecords).toBe(4);
    expect(statistics.totalValue).toBe(50);
    expect(statistics.averageValue).toBe(12.5);
    expect(statistics.personalBest).toBe(20);
    expect(statistics.completedPeriods).toBe(3);
    expect(statistics.missedPeriods).toBe(1);
    expect(statistics.completionRate).toBe(75);
  });

  it("includes incomplete measurements in numerical totals", () => {
    const records = createRecords([
      ["2026-12-03", 10],
      ["2026-12-04", 5],
    ]);

    const statistics = calculateHabitStatistics(
      createStatisticsInput(
        [revision],
        records,
        "2026-12-03"
      )
    );

    expect(statistics.totalValue).toBe(15);
    expect(statistics.averageValue).toBe(7.5);
    expect(statistics.totalRecords).toBe(2);
    expect(statistics.completedPeriods).toBe(1);
    expect(statistics.eligiblePeriods).toBe(1);
    expect(statistics.completionRate).toBe(100);
  });

  it("preserves measurements above the target", () => {
    const records = createRecords([
      ["2026-12-04", 100],
    ]);

    const statistics = calculateHabitStatistics(
      createStatisticsInput(
        [revision],
        records,
        TEST_TODAY
      )
    );

    expect(statistics.totalValue).toBe(100);
    expect(statistics.personalBest).toBe(100);
    expect(statistics.completionRate).toBe(100);
  });

  it("supports fractional measurements", () => {
    const records = createRecords([
      ["2026-12-02", 10.25],
      ["2026-12-03", 12.5],
      ["2026-12-04", 11.75],
    ]);

    const statistics = calculateHabitStatistics(
      createStatisticsInput(
        [revision],
        records,
        "2026-12-02"
      )
    );

    expect(statistics.totalValue).toBe(34.5);
    expect(statistics.averageValue).toBe(11.5);
    expect(statistics.personalBest).toBe(12.5);
  });

  it("does not treat missing measurements as zero", () => {
    const records = createRecords([
      ["2026-12-03", 20],
    ]);

    const statistics = calculateHabitStatistics(
      createStatisticsInput([revision], records)
    );

    expect(statistics.totalRecords).toBe(1);
    expect(statistics.averageValue).toBe(20);
  });
});

/* =========================================================
   Duration habit statistics
========================================================= */

describe("Duration habit statistics", () => {
  const { revision } = createDurationHabitFixture(30);

  it("aggregates duration measurements in minutes", () => {
    const records = createRecords([
      ["2026-11-30", 30],
      ["2026-12-01", 45],
      ["2026-12-02", 15],
      ["2026-12-03", 60],
    ]);

    const statistics = calculateHabitStatistics(
      createStatisticsInput([revision], records)
    );

    expect(statistics.totalValue).toBe(150);
    expect(statistics.averageValue).toBe(37.5);
    expect(statistics.personalBest).toBe(60);
    expect(statistics.completedPeriods).toBe(3);
    expect(statistics.completionRate).toBe(75);
  });

  it("returns null measurement averages without records", () => {
    const statistics = calculateHabitStatistics(
      createStatisticsInput([revision])
    );

    expect(statistics.totalValue).toBe(0);
    expect(statistics.averageValue).toBeNull();
    expect(statistics.personalBest).toBeNull();
  });
});

/* =========================================================
   Limit habit statistics
========================================================= */

describe("Limit habit statistics", () => {
  const { revision } = createLimitHabitFixture(0);

  it("counts explicitly recorded abstinence", () => {
    const records = createRecords([
      ["2026-11-30", 0],
      ["2026-12-01", 0],
      ["2026-12-02", 2],
      ["2026-12-03", 0],
    ]);

    const statistics = calculateHabitStatistics(
      createStatisticsInput([revision], records)
    );

    expect(statistics.totalRecords).toBe(4);
    expect(statistics.totalValue).toBe(2);
    expect(statistics.averageValue).toBe(0.5);
    expect(statistics.personalBest).toBe(0);
    expect(statistics.completedPeriods).toBe(3);
    expect(statistics.completionRate).toBe(75);
  });

  it("does not infer abstinence from missing records", () => {
    const statistics = calculateHabitStatistics(
      createStatisticsInput([revision])
    );

    expect(statistics.completedPeriods).toBe(0);
    expect(statistics.totalRecords).toBe(0);
    expect(statistics.averageValue).toBeNull();
    expect(statistics.personalBest).toBeNull();
  });

  it("counts values at or below a nonzero limit", () => {
    const { revision: nonzeroLimit } =
      createLimitHabitFixture(2);

    const records = createRecords([
      ["2026-11-30", 0],
      ["2026-12-01", 1],
      ["2026-12-02", 2],
      ["2026-12-03", 3],
    ]);

    const statistics = calculateHabitStatistics(
      createStatisticsInput([nonzeroLimit], records)
    );

    expect(statistics.completedPeriods).toBe(3);
    expect(statistics.missedPeriods).toBe(1);
    expect(statistics.totalValue).toBe(6);
    expect(statistics.personalBest).toBe(0);
  });
});

/* =========================================================
   Historical measurement compatibility
========================================================= */

describe("Historical habit measurement compatibility", () => {
  it("combines measurements across target changes", () => {
    const { revision: original } =
      createQuantityHabitFixture(10);

    const updated = createTestHabitRevision({
      ...original,
      id: "updated-target",
      revisionNumber: 2,
      effectiveFrom: "2026-12-02",
      tracking: {
        type: "quantity",
        target: 20,
        unit: "pages",
      },
    });

    const records = [
      ...createRecords([
        ["2026-11-30", 10],
        ["2026-12-01", 10],
      ], original),
      ...createRecords([
        ["2026-12-02", 20],
        ["2026-12-03", 20],
      ], updated),
    ];

    const statistics = calculateHabitStatistics(
      createStatisticsInput([original, updated], records)
    );

    expect(statistics.totalRecords).toBe(4);
    expect(statistics.totalValue).toBe(60);
    expect(statistics.averageValue).toBe(15);
    expect(statistics.personalBest).toBe(20);
    expect(statistics.completedPeriods).toBe(4);
    expect(statistics.completionRate).toBe(100);
  });

  it("preserves historical success under earlier targets", () => {
    const { revision: original } =
      createQuantityHabitFixture(10);

    const updated = createTestHabitRevision({
      ...original,
      id: "higher-target",
      revisionNumber: 2,
      effectiveFrom: "2026-12-02",
      tracking: {
        type: "quantity",
        target: 20,
        unit: "pages",
      },
    });

    const records = [
      ...createRecords([
        ["2026-11-30", 10],
        ["2026-12-01", 10],
      ], original),
      ...createRecords([
        ["2026-12-02", 10],
        ["2026-12-03", 20],
      ], updated),
    ];

    const statistics = calculateHabitStatistics(
      createStatisticsInput([original, updated], records)
    );

    expect(statistics.completedPeriods).toBe(3);
    expect(statistics.missedPeriods).toBe(1);
    expect(statistics.completionRate).toBe(75);
  });

  it("does not combine incompatible quantity units", () => {
    const { revision: original } =
      createQuantityHabitFixture(10, "pages");

    const updated = createTestHabitRevision({
      ...original,
      id: "updated-unit",
      revisionNumber: 2,
      effectiveFrom: "2026-12-02",
      tracking: {
        type: "quantity",
        target: 1,
        unit: "chapters",
      },
    });

    const records = [
      ...createRecords([
        ["2026-11-30", 10],
        ["2026-12-01", 20],
      ], original),
      ...createRecords([
        ["2026-12-02", 1],
        ["2026-12-03", 2],
      ], updated),
    ];

    const statistics = calculateHabitStatistics(
      createStatisticsInput([original, updated], records)
    );

    expect(statistics.totalRecords).toBe(4);
    expect(statistics.totalValue).toBe(3);
    expect(statistics.averageValue).toBe(1.5);
    expect(statistics.personalBest).toBe(2);
    expect(statistics.completedPeriods).toBe(4);
  });

  it("does not combine incompatible tracking methods", () => {
    const original = createTestHabitRevision();

    const updated = createTestHabitRevision({
      ...original,
      id: "duration-revision",
      revisionNumber: 2,
      effectiveFrom: "2026-12-02",
      tracking: {
        type: "duration",
        target: 30,
      },
    });

    const records = [
      ...createRecords([
        ["2026-11-30", 1],
        ["2026-12-01", 1],
      ], original),
      ...createRecords([
        ["2026-12-02", 30],
        ["2026-12-03", 60],
      ], updated),
    ];

    const statistics = calculateHabitStatistics(
      createStatisticsInput([original, updated], records)
    );

    expect(statistics.totalRecords).toBe(4);
    expect(statistics.totalValue).toBe(90);
    expect(statistics.averageValue).toBe(45);
    expect(statistics.personalBest).toBe(60);
    expect(statistics.completedPeriods).toBe(4);
  });

  it("uses the measurement configuration at the reporting end", () => {
    const { revision: original } =
      createQuantityHabitFixture(10, "pages");

    const updated = createTestHabitRevision({
      ...original,
      id: "future-unit",
      revisionNumber: 2,
      effectiveFrom: "2026-12-02",
      tracking: {
        type: "quantity",
        target: 1,
        unit: "chapters",
      },
    });

    const records = createRecords([
      ["2026-11-30", 10],
      ["2026-12-01", 20],
    ], original);

    const statistics = calculateHabitStatistics(
      createStatisticsInput(
        [original, updated],
        records,
        TEST_START_DATE,
        "2026-12-01"
      )
    );

    expect(statistics.totalValue).toBe(30);
    expect(statistics.averageValue).toBe(15);
    expect(statistics.personalBest).toBe(20);
  });

  it("preserves measurements across presentation changes", () => {
    const { revision: original } =
      createQuantityHabitFixture();

    const updated = createTestHabitRevision({
      ...original,
      id: "renamed-revision",
      revisionNumber: 2,
      effectiveFrom: "2026-12-02",
      name: "Read More Books",
      color: "purple",
    });

    const records = [
      ...createRecords([
        ["2026-11-30", 10],
        ["2026-12-01", 20],
      ], original),
      ...createRecords([
        ["2026-12-02", 30],
        ["2026-12-03", 40],
      ], updated),
    ];

    const statistics = calculateHabitStatistics(
      createStatisticsInput([original, updated], records)
    );

    expect(statistics.totalValue).toBe(100);
    expect(statistics.averageValue).toBe(25);
    expect(statistics.personalBest).toBe(40);
  });
});

/* =========================================================
   Historical lifecycle statistics
========================================================= */

describe("Historical habit lifecycle statistics", () => {
  const original = createTestHabitRevision();

  it("excludes paused periods from completion rates", () => {
    const paused = createTestHabitRevision({
      ...original,
      id: "paused",
      revisionNumber: 2,
      effectiveFrom: "2026-12-02",
      status: "paused",
    });

    const records = createRecords([
      ["2026-11-30", 1],
      ["2026-12-01", 1],
    ]);

    const statistics = calculateHabitStatistics(
      createStatisticsInput([original, paused], records)
    );

    expect(statistics.eligiblePeriods).toBe(2);
    expect(statistics.completedPeriods).toBe(2);
    expect(statistics.missedPeriods).toBe(0);
    expect(statistics.completionRate).toBe(100);
  });

  it("preserves historical statistics after archiving", () => {
    const archived = createTestHabitRevision({
      ...original,
      id: "archived",
      revisionNumber: 2,
      effectiveFrom: "2026-12-02",
      status: "archived",
    });

    const records = createRecords([
      ["2026-11-30", 1],
      ["2026-12-01", 1],
    ]);

    const statistics = calculateHabitStatistics(
      createStatisticsInput([original, archived], records)
    );

    expect(statistics.totalRecords).toBe(2);
    expect(statistics.completedPeriods).toBe(2);
    expect(statistics.completionRate).toBe(100);
  });

  it("excludes days outside the habit lifespan", () => {
    const revision = createTestHabitRevision({
      startDate: "2026-12-01",
      effectiveFrom: "2026-12-01",
      endDate: "2026-12-02",
    });

    const records = createRecords([
      ["2026-12-01", 1],
      ["2026-12-02", 1],
    ]);

    const statistics = calculateHabitStatistics(
      createStatisticsInput([revision], records)
    );

    expect(statistics.eligiblePeriods).toBe(2);
    expect(statistics.completedPeriods).toBe(2);
    expect(statistics.completionRate).toBe(100);
  });

  it("excludes unscheduled weekdays from completion rates", () => {
    const revision = createTestHabitRevision({
      recurrence: {
        type: "selected-days",
        days: ["monday", "wednesday", "friday"],
      },
    });

    const records = createRecords([
      ["2026-11-30", 1],
      ["2026-12-02", 1],
    ]);

    const statistics = calculateHabitStatistics(
      createStatisticsInput([revision], records)
    );

    expect(statistics.eligiblePeriods).toBe(2);
    expect(statistics.completedPeriods).toBe(2);
    expect(statistics.completionRate).toBe(100);
  });
});

/* =========================================================
   Weekly habit statistics
========================================================= */

describe("Weekly habit statistics", () => {
  it("counts completed weeks rather than individual days", () => {
    const { revision } =
      createWeeklyFrequencyHabitFixture(3);

    const records = createRecords([
      ["2026-11-30", 1],
      ["2026-12-01", 1],
      ["2026-12-02", 1],
    ]);

    const statistics = calculateHabitStatistics(
      createStatisticsInput([revision], records)
    );

    expect(statistics.completedPeriods).toBe(1);
    expect(statistics.totalRecords).toBe(3);
    expect(statistics.streaks.unit).toBe("weeks");
    expect(statistics.completionRate).toBe(100);
  });

  it("excludes unfinished weekly targets from completion rates", () => {
    const { revision } =
      createWeeklyFrequencyHabitFixture(3);

    const records = createRecords([
      ["2026-11-30", 1],
      ["2026-12-01", 1],
    ]);

    const statistics = calculateHabitStatistics(
      createStatisticsInput([revision], records)
    );

    expect(statistics.totalRecords).toBe(2);
    expect(statistics.eligiblePeriods).toBe(0);
    expect(statistics.completionRate).toBeNull();
  });

  it("counts finalized unsuccessful weeks as missed", () => {
    const { revision } =
      createWeeklyFrequencyHabitFixture(3);

    const records = createRecords([
      ["2026-11-30", 1],
      ["2026-12-01", 1],
    ]);

    const statistics = calculateHabitStatistics(
      createStatisticsInput(
        [revision],
        records,
        TEST_START_DATE,
        "2026-12-06",
        "2026-12-07"
      )
    );

    expect(statistics.eligiblePeriods).toBe(1);
    expect(statistics.missedPeriods).toBe(1);
    expect(statistics.completionRate).toBe(0);
  });

  it("aggregates cumulative weekly measurements", () => {
    const { revision } =
      createWeeklyTotalHabitFixture(150);

    const records = createRecords([
      ["2026-11-30", 50],
      ["2026-12-01", 60],
      ["2026-12-02", 40],
    ]);

    const statistics = calculateHabitStatistics(
      createStatisticsInput([revision], records)
    );

    expect(statistics.completedPeriods).toBe(1);
    expect(statistics.totalValue).toBe(150);
    expect(statistics.averageValue).toBe(50);
    expect(statistics.personalBest).toBe(60);
    expect(statistics.completionRate).toBe(100);
  });

  it("calculates completion rates across multiple weeks", () => {
    const { revision } =
      createWeeklyFrequencyHabitFixture(3);

    const records = createRecords([
      ["2026-11-30", 1],
      ["2026-12-01", 1],
      ["2026-12-02", 1],
      ["2026-12-07", 1],
    ]);

    const statistics = calculateHabitStatistics(
      createStatisticsInput(
        [revision],
        records,
        TEST_START_DATE,
        "2026-12-13",
        "2026-12-14"
      )
    );

    expect(statistics.eligiblePeriods).toBe(2);
    expect(statistics.completedPeriods).toBe(1);
    expect(statistics.missedPeriods).toBe(1);
    expect(statistics.completionRate).toBe(50);
    expect(statistics.streaks.current).toBe(0);
    expect(statistics.streaks.longest).toBe(1);
  });

  it("keeps daily and weekly completion periods separate", () => {
    const original = createTestHabitRevision();

    const weekly = createTestHabitRevision({
      ...original,
      id: "weekly-revision",
      revisionNumber: 2,
      effectiveFrom: "2026-12-07",
      recurrence: {
        type: "weekly-frequency",
        targetDays: 3,
        weekStartsOn: "monday",
      },
    });

    const records = [
      ...createRecords([
        ["2026-11-30", 1],
        ["2026-12-01", 1],
      ], original),
      ...createRecords([
        ["2026-12-07", 1],
        ["2026-12-08", 1],
        ["2026-12-09", 1],
      ], weekly),
    ];

    const statistics = calculateHabitStatistics(
      createStatisticsInput(
        [original, weekly],
        records,
        TEST_START_DATE,
        "2026-12-10",
        "2026-12-10"
      )
    );

    expect(statistics.streaks.unit).toBe("weeks");
    expect(statistics.completedPeriods).toBe(1);
    expect(statistics.eligiblePeriods).toBe(1);
    expect(statistics.totalRecords).toBe(5);
    expect(statistics.completionRate).toBe(100);
  });
});

/* =========================================================
   Daily habit overview
========================================================= */

describe("Daily habit overview", () => {
  it("returns an empty overview without habits", () => {
    expect(
      calculateHabitDailyOverview({
        habits: [],
        revisions: [],
        records: [],
        dateKey: TEST_TODAY,
        today: TEST_TODAY,
      })
    ).toEqual({
      dateKey: TEST_TODAY,
      totalHabits: 0,
      completedHabits: 0,
      inProgressHabits: 0,
      pendingHabits: 0,
      missedHabits: 0,
      completionRate: null,
      progress: [],
    });
  });

  it("counts completed, pending and in-progress habits", () => {
    const completed = createNamedHabit("completed");
    const pending = createNamedHabit("pending");

    const partial = createNamedHabit(
      "partial",
      {},
      {
        tracking: {
          type: "quantity",
          target: 10,
          unit: "pages",
        },
      }
    );

    const overview = calculateHabitDailyOverview({
      habits: [
        completed.habit,
        pending.habit,
        partial.habit,
      ],
      revisions: [
        completed.revision,
        pending.revision,
        partial.revision,
      ],
      records: [
        ...createRecords([
          [TEST_TODAY, 1],
        ], completed.revision),
        ...createRecords([
          [TEST_TODAY, 5],
        ], partial.revision),
      ],
      dateKey: TEST_TODAY,
      today: TEST_TODAY,
    });

    expect(overview.totalHabits).toBe(3);
    expect(overview.completedHabits).toBe(1);
    expect(overview.pendingHabits).toBe(1);
    expect(overview.inProgressHabits).toBe(1);
    expect(overview.missedHabits).toBe(0);
    expect(overview.completionRate).toBe(33.33);
  });

  it("counts missed habits on historical dates", () => {
    const { habit, revision } =
      createBooleanHabitFixture();

    const overview = calculateHabitDailyOverview({
      habits: [habit],
      revisions: [revision],
      records: [],
      dateKey: "2026-12-03",
      today: TEST_TODAY,
    });

    expect(overview.totalHabits).toBe(1);
    expect(overview.missedHabits).toBe(1);
    expect(overview.pendingHabits).toBe(0);
    expect(overview.completionRate).toBe(0);
  });

  it("excludes paused and archived habits", () => {
    const active = createNamedHabit("active");

    const paused = createNamedHabit(
      "paused",
      {},
      { status: "paused" }
    );

    const archived = createNamedHabit(
      "archived",
      {},
      { status: "archived" }
    );

    const overview = calculateHabitDailyOverview({
      habits: [
        active.habit,
        paused.habit,
        archived.habit,
      ],
      revisions: [
        active.revision,
        paused.revision,
        archived.revision,
      ],
      records: [],
      dateKey: TEST_TODAY,
      today: TEST_TODAY,
    });

    expect(overview.totalHabits).toBe(1);
    expect(overview.progress[0].habitId).toBe("active");
  });

  it("excludes habits not scheduled for the selected weekday", () => {
    const { habit, revision } =
      createBooleanHabitFixture({
        recurrence: {
          type: "selected-days",
          days: ["monday"],
        },
      });

    const overview = calculateHabitDailyOverview({
      habits: [habit],
      revisions: [revision],
      records: [],
      dateKey: TEST_TODAY,
      today: TEST_TODAY,
    });

    expect(overview.totalHabits).toBe(0);
    expect(overview.completionRate).toBeNull();
  });

  it("excludes future habits", () => {
    const future = createNamedHabit(
      "future",
      {},
      {
        startDate: "2026-12-10",
        effectiveFrom: "2026-12-10",
      }
    );

    const overview = calculateHabitDailyOverview({
      habits: [future.habit],
      revisions: [future.revision],
      records: [],
      dateKey: TEST_TODAY,
      today: TEST_TODAY,
    });

    expect(overview.totalHabits).toBe(0);
  });

  it("returns no eligible habits for future dates", () => {
    const { habit, revision } =
      createBooleanHabitFixture();

    const overview = calculateHabitDailyOverview({
      habits: [habit],
      revisions: [revision],
      records: [],
      dateKey: "2026-12-05",
      today: TEST_TODAY,
    });

    expect(overview.totalHabits).toBe(0);
    expect(overview.completionRate).toBeNull();
  });

  it("excludes weekly cumulative habits from daily completion rates", () => {
    const daily = createNamedHabit("daily");

    const weekly = createNamedHabit(
      "weekly",
      {},
      {
        tracking: {
          type: "duration",
          target: 150,
        },
        recurrence: {
          type: "weekly-total",
          weekStartsOn: "monday",
        },
      }
    );

    const overview = calculateHabitDailyOverview({
      habits: [daily.habit, weekly.habit],
      revisions: [daily.revision, weekly.revision],
      records: [
        ...createRecords([
          [TEST_TODAY, 1],
        ], daily.revision),
        ...createRecords([
          [TEST_TODAY, 30],
        ], weekly.revision),
      ],
      dateKey: TEST_TODAY,
      today: TEST_TODAY,
    });

    expect(overview.totalHabits).toBe(2);
    expect(overview.completedHabits).toBe(1);
    expect(overview.inProgressHabits).toBe(1);
    expect(overview.completionRate).toBe(100);
  });

  it("returns a null daily rate for weekly cumulative habits alone", () => {
    const { habit, revision } =
      createWeeklyTotalHabitFixture();

    const overview = calculateHabitDailyOverview({
      habits: [habit],
      revisions: [revision],
      records: [],
      dateKey: TEST_TODAY,
      today: TEST_TODAY,
    });

    expect(overview.totalHabits).toBe(1);
    expect(overview.pendingHabits).toBe(1);
    expect(overview.completionRate).toBeNull();
  });

  it("includes successful weekly frequency check-ins in daily rates", () => {
    const { habit, revision } =
      createWeeklyFrequencyHabitFixture();

    const overview = calculateHabitDailyOverview({
      habits: [habit],
      revisions: [revision],
      records: createRecords([
        [TEST_TODAY, 1],
      ], revision),
      dateKey: TEST_TODAY,
      today: TEST_TODAY,
    });

    expect(overview.completedHabits).toBe(1);
    expect(overview.completionRate).toBe(100);
  });
});

/* =========================================================
   Module-wide statistics
========================================================= */

describe("Habit module statistics", () => {
  it("returns empty statistics without habits", () => {
    expect(
      calculateHabitModuleStatistics({
        habits: [],
        revisions: [],
        records: [],
        startDate: TEST_START_DATE,
        endDate: TEST_TODAY,
        today: TEST_TODAY,
      })
    ).toEqual({
      totalHabits: 0,
      activeHabits: 0,
      pausedHabits: 0,
      archivedHabits: 0,
      totalRecords: 0,
      totalCompletions: 0,
      averageCompletionRate: null,
    });
  });

  it("counts habits by lifecycle status", () => {
    const active = createNamedHabit("active");

    const paused = createNamedHabit(
      "paused",
      {},
      { status: "paused" }
    );

    const archived = createNamedHabit(
      "archived",
      {},
      { status: "archived" }
    );

    const statistics = calculateHabitModuleStatistics({
      habits: [
        active.habit,
        paused.habit,
        archived.habit,
      ],
      revisions: [
        active.revision,
        paused.revision,
        archived.revision,
      ],
      records: [],
      startDate: TEST_START_DATE,
      endDate: TEST_TODAY,
      today: TEST_TODAY,
    });

    expect(statistics.totalHabits).toBe(3);
    expect(statistics.activeHabits).toBe(1);
    expect(statistics.pausedHabits).toBe(1);
    expect(statistics.archivedHabits).toBe(1);
  });

  it("aggregates records and completions across habits", () => {
    const first = createNamedHabit("first");
    const second = createNamedHabit("second");

    const records = [
      ...createRecords([
        ["2026-11-30", 1],
        ["2026-12-01", 1],
        ["2026-12-02", 1],
        ["2026-12-03", 1],
      ], first.revision),
      ...createRecords([
        ["2026-11-30", 1],
        ["2026-12-01", 1],
      ], second.revision),
    ];

    const statistics = calculateHabitModuleStatistics({
      habits: [first.habit, second.habit],
      revisions: [first.revision, second.revision],
      records,
      startDate: TEST_START_DATE,
      endDate: TEST_TODAY,
      today: TEST_TODAY,
    });

    expect(statistics.totalRecords).toBe(6);
    expect(statistics.totalCompletions).toBe(6);
    expect(statistics.averageCompletionRate).toBe(75);
  });

  it("excludes null rates from the module average", () => {
    const active = createNamedHabit("active");

    const paused = createNamedHabit(
      "paused",
      {},
      { status: "paused" }
    );

    const records = createRecords([
      ["2026-11-30", 1],
      ["2026-12-01", 1],
      ["2026-12-02", 1],
      ["2026-12-03", 1],
    ], active.revision);

    const statistics = calculateHabitModuleStatistics({
      habits: [active.habit, paused.habit],
      revisions: [active.revision, paused.revision],
      records,
      startDate: TEST_START_DATE,
      endDate: TEST_TODAY,
      today: TEST_TODAY,
    });

    expect(statistics.averageCompletionRate).toBe(100);
  });

  it("returns a null average when all rates are null", () => {
    const paused = createNamedHabit(
      "paused",
      {},
      { status: "paused" }
    );

    const statistics = calculateHabitModuleStatistics({
      habits: [paused.habit],
      revisions: [paused.revision],
      records: [],
      startDate: TEST_START_DATE,
      endDate: TEST_TODAY,
      today: TEST_TODAY,
    });

    expect(statistics.averageCompletionRate).toBeNull();
  });

  it("weights each habit equally in the average completion rate", () => {
    const daily = createNamedHabit("daily");

    const selected = createNamedHabit(
      "selected",
      {},
      {
        recurrence: {
          type: "selected-days",
          days: ["monday"],
        },
      }
    );

    const records = createRecords([
      ["2026-11-30", 1],
      ["2026-12-01", 1],
      ["2026-12-02", 1],
      ["2026-12-03", 1],
    ], daily.revision);

    const statistics = calculateHabitModuleStatistics({
      habits: [daily.habit, selected.habit],
      revisions: [daily.revision, selected.revision],
      records,
      startDate: TEST_START_DATE,
      endDate: TEST_TODAY,
      today: TEST_TODAY,
    });

    expect(statistics.averageCompletionRate).toBe(50);
  });

  it("uses effective historical revisions for current lifecycle status", () => {
    const original = createNamedHabit("habit");

    const paused = createTestHabitRevision({
      ...original.revision,
      id: "habit-paused",
      revisionNumber: 2,
      effectiveFrom: "2026-12-02",
      status: "paused",
    });

    const statistics = calculateHabitModuleStatistics({
      habits: [original.habit],
      revisions: [original.revision, paused],
      records: [],
      startDate: TEST_START_DATE,
      endDate: TEST_TODAY,
      today: TEST_TODAY,
    });

    expect(statistics.activeHabits).toBe(0);
    expect(statistics.pausedHabits).toBe(1);
  });

  it("does not apply future lifecycle revisions prematurely", () => {
    const original = createNamedHabit("habit");

    const future = createTestHabitRevision({
      ...original.revision,
      id: "future-archive",
      revisionNumber: 2,
      effectiveFrom: "2026-12-10",
      status: "archived",
    });

    const statistics = calculateHabitModuleStatistics({
      habits: [
        {
          ...original.habit,
          status: "archived",
          currentRevisionId: future.id,
          version: 2,
        },
      ],
      revisions: [original.revision, future],
      records: [],
      startDate: TEST_START_DATE,
      endDate: TEST_TODAY,
      today: TEST_TODAY,
    });

    expect(statistics.activeHabits).toBe(1);
    expect(statistics.archivedHabits).toBe(0);
  });

  it("falls back to the habit status without revision history", () => {
    const habit = createTestHabit({
      status: "archived",
    });

    const statistics = calculateHabitModuleStatistics({
      habits: [habit],
      revisions: [],
      records: [],
      startDate: TEST_START_DATE,
      endDate: TEST_TODAY,
      today: TEST_TODAY,
    });

    expect(statistics.archivedHabits).toBe(1);
    expect(statistics.averageCompletionRate).toBeNull();
  });

  it("preserves historical completions for archived habits", () => {
    const original = createNamedHabit("habit");

    const archived = createTestHabitRevision({
      ...original.revision,
      id: "archived-revision",
      revisionNumber: 2,
      effectiveFrom: "2026-12-02",
      status: "archived",
    });

    const records = createRecords([
      ["2026-11-30", 1],
      ["2026-12-01", 1],
    ], original.revision);

    const statistics = calculateHabitModuleStatistics({
      habits: [original.habit],
      revisions: [original.revision, archived],
      records,
      startDate: TEST_START_DATE,
      endDate: TEST_TODAY,
      today: TEST_TODAY,
    });

    expect(statistics.archivedHabits).toBe(1);
    expect(statistics.totalRecords).toBe(2);
    expect(statistics.totalCompletions).toBe(2);
    expect(statistics.averageCompletionRate).toBe(100);
  });

  it("ignores records belonging to habits outside the module input", () => {
    const included = createNamedHabit("included");
    const unrelated = createNamedHabit("unrelated");

    const records = [
      ...createRecords([
        [TEST_TODAY, 1],
      ], included.revision),
      ...createRecords([
        [TEST_TODAY, 1],
      ], unrelated.revision),
    ];

    const statistics = calculateHabitModuleStatistics({
      habits: [included.habit],
      revisions: [
        included.revision,
        unrelated.revision,
      ],
      records,
      startDate: TEST_START_DATE,
      endDate: TEST_TODAY,
      today: TEST_TODAY,
    });

    expect(statistics.totalHabits).toBe(1);
    expect(statistics.totalRecords).toBe(1);
    expect(statistics.totalCompletions).toBe(1);
  });
});

/* =========================================================
   Invalid reporting parameters
========================================================= */

describe("Invalid habit statistics parameters", () => {
  const revision = createTestHabitRevision();

  it("rejects reversed date ranges", () => {
    expect(() =>
      calculateHabitStatistics(
        createStatisticsInput(
          [revision],
          [],
          "2026-12-04",
          "2026-12-01"
        )
      )
    ).toThrow();
  });

  it("rejects invalid current dates", () => {
    expect(() =>
      calculateHabitStatistics(
        createStatisticsInput(
          [revision],
          [],
          TEST_START_DATE,
          TEST_TODAY,
          "2026-02-30"
        )
      )
    ).toThrow();
  });

  it("rejects invalid daily overview dates", () => {
    expect(() =>
      calculateHabitDailyOverview({
        habits: [],
        revisions: [],
        records: [],
        dateKey: "invalid-date",
        today: TEST_TODAY,
      })
    ).toThrow();
  });

  it("rejects reversed module statistics ranges", () => {
    expect(() =>
      calculateHabitModuleStatistics({
        habits: [],
        revisions: [],
        records: [],
        startDate: "2026-12-04",
        endDate: "2026-12-01",
        today: TEST_TODAY,
      })
    ).toThrow();
  });
});