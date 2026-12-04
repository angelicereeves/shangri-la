import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  HabitTracking,
  HabitStatistics,
} from "@/types/habits";

import type {
  HabitStatisticsItem,
} from "../hooks/useHabitStatistics";

import {
  createTestHabit,
  createTestHabitRevision,
} from "../testing/fixtures";

import {
  UNAVAILABLE_STATISTIC,
  formatHabitStatisticNumber,
  formatHabitStatisticPercentage,
  formatHabitStatisticDuration,
  formatHabitStatisticMeasurement,
  formatHabitStatisticStreak,
  getHabitStatisticsTrackingLabel,
  hasHabitStatisticsMeasurements,
  hasHistoricalMeasurementDifference,
  getHabitMeasurementStatistics,
} from "./statisticsFormatting";

/* =========================================================
   Test configuration
========================================================= */

const LOCALE = "en-US";

/* =========================================================
   Tracking configurations
========================================================= */

const BOOLEAN_TRACKING: HabitTracking = {
  type: "boolean",
};

const QUANTITY_TRACKING: HabitTracking = {
  type: "quantity",
  target: 8,
  unit: "glasses",
};

const DURATION_TRACKING: HabitTracking = {
  type: "duration",
  target: 30,
};

const LIMIT_TRACKING: HabitTracking = {
  type: "limit",
  target: 0,
  unit: "cigarettes",
};

/* =========================================================
   Statistics fixtures
========================================================= */

interface StatisticsFixtureOptions {
  tracking?: HabitTracking;

  historicalTracking?: HabitTracking | null;

  statistics?: Partial<HabitStatistics>;
}

function createStatisticsItem({
  tracking = QUANTITY_TRACKING,
  historicalTracking = tracking,
  statistics: overrides = {},
}: StatisticsFixtureOptions = {}): HabitStatisticsItem {
  const habit = createTestHabit({
    tracking,
  });

  const referenceRevision =
    historicalTracking === null
      ? null
      : createTestHabitRevision({
          habitId: habit.id,
          tracking: historicalTracking,
        });

  const statistics: HabitStatistics = {
    habitId: habit.id,

    eligiblePeriods: 10,
    completedPeriods: 8,
    missedPeriods: 2,

    completionRate: 80,

    totalRecords: 10,
    totalValue: 50,
    averageValue: 5,
    personalBest: 8,

    streaks: {
      unit: "days",
      current: 3,
      longest: 5,
      lastCompletedDate: null,
    },

    ...overrides,
  };

  return {
    habit,
    referenceRevision,
    statistics,
  };
}

/* =========================================================
   Unavailable statistic
========================================================= */

describe("UNAVAILABLE_STATISTIC", () => {
  it("uses an em dash for unavailable values", () => {
    expect(UNAVAILABLE_STATISTIC).toBe("—");
  });
});

/* =========================================================
   Number formatting
========================================================= */

describe("formatHabitStatisticNumber", () => {
  it("formats whole numbers", () => {
    expect(
      formatHabitStatisticNumber(25, LOCALE)
    ).toBe("25");
  });

  it("preserves genuine zero values", () => {
    expect(
      formatHabitStatisticNumber(0, LOCALE)
    ).toBe("0");
  });

  it("formats thousands separators", () => {
    expect(
      formatHabitStatisticNumber(1500, LOCALE)
    ).toBe("1,500");
  });

  it("formats decimal values", () => {
    expect(
      formatHabitStatisticNumber(2.5, LOCALE)
    ).toBe("2.5");
  });

  it("rounds to two decimal places", () => {
    expect(
      formatHabitStatisticNumber(2.456, LOCALE)
    ).toBe("2.46");
  });

  it("does not add unnecessary decimal places", () => {
    expect(
      formatHabitStatisticNumber(5.0, LOCALE)
    ).toBe("5");
  });

  it("uses locale-specific decimal separators", () => {
    expect(
      formatHabitStatisticNumber(1234.5, "de-DE")
    ).toBe("1.234,5");
  });

  it.each([
    null,
    -1,
    NaN,
    Infinity,
    -Infinity,
  ])("rejects unavailable or invalid value %s", (value) => {
    expect(
      formatHabitStatisticNumber(value, LOCALE)
    ).toBe(UNAVAILABLE_STATISTIC);
  });
});

/* =========================================================
   Percentage formatting
========================================================= */

describe("formatHabitStatisticPercentage", () => {
  it("formats zero percent", () => {
    expect(
      formatHabitStatisticPercentage(0, LOCALE)
    ).toBe("0%");
  });

  it("formats full completion", () => {
    expect(
      formatHabitStatisticPercentage(100, LOCALE)
    ).toBe("100%");
  });

  it("formats intermediate percentages", () => {
    expect(
      formatHabitStatisticPercentage(75, LOCALE)
    ).toBe("75%");
  });

  it("rounds to one decimal place", () => {
    expect(
      formatHabitStatisticPercentage(87.456, LOCALE)
    ).toBe("87.5%");
  });

  it("formats fractional percentages correctly", () => {
    expect(
      formatHabitStatisticPercentage(0.5, LOCALE)
    ).toBe("0.5%");
  });

  it("uses locale-specific percentage formatting", () => {
    const expected = new Intl.NumberFormat("de-DE", {
      style: "percent",
      maximumFractionDigits: 1,
    }).format(0.875);

    expect(
      formatHabitStatisticPercentage(87.5, "de-DE")
    ).toBe(expected);
  });

  it.each([
    null,
    -1,
    100.01,
    150,
    NaN,
    Infinity,
    -Infinity,
  ])("rejects invalid percentage %s", (value) => {
    expect(
      formatHabitStatisticPercentage(value, LOCALE)
    ).toBe(UNAVAILABLE_STATISTIC);
  });
});

/* =========================================================
   Duration formatting
========================================================= */

describe("formatHabitStatisticDuration", () => {
  it("preserves zero minutes", () => {
    expect(
      formatHabitStatisticDuration(0, LOCALE)
    ).toBe("0 min");
  });

  it("formats a single minute", () => {
    expect(
      formatHabitStatisticDuration(1, LOCALE)
    ).toBe("1 min");
  });

  it("formats durations below one hour", () => {
    expect(
      formatHabitStatisticDuration(30, LOCALE)
    ).toBe("30 min");
  });

  it("formats an exact hour", () => {
    expect(
      formatHabitStatisticDuration(60, LOCALE)
    ).toBe("1 hr");
  });

  it("formats multiple exact hours", () => {
    expect(
      formatHabitStatisticDuration(180, LOCALE)
    ).toBe("3 hr");
  });

  it("formats hours and remaining minutes", () => {
    expect(
      formatHabitStatisticDuration(95, LOCALE)
    ).toBe("1 hr 35 min");
  });

  it("preserves fractional minutes", () => {
    expect(
      formatHabitStatisticDuration(30.5, LOCALE)
    ).toBe("30.5 min");
  });

  it("preserves fractional minutes after an hour", () => {
    expect(
      formatHabitStatisticDuration(90.5, LOCALE)
    ).toBe("1 hr 30.5 min");
  });

  it("rounds fractional minutes to two decimal places", () => {
    expect(
      formatHabitStatisticDuration(30.456, LOCALE)
    ).toBe("30.46 min");
  });

  it("handles rounding across an hour boundary", () => {
    expect(
      formatHabitStatisticDuration(59.999, LOCALE)
    ).toBe("1 hr");
  });

  it("handles rounding across multiple hour boundaries", () => {
    expect(
      formatHabitStatisticDuration(119.999, LOCALE)
    ).toBe("2 hr");
  });

  it("does not convert long durations into calendar days", () => {
    expect(
      formatHabitStatisticDuration(1500, LOCALE)
    ).toBe("25 hr");
  });

  it("uses locale-specific duration formatting", () => {
    const hours = new Intl.NumberFormat("de-DE", {
      style: "unit",
      unit: "hour",
      unitDisplay: "short",
      maximumFractionDigits: 0,
    }).format(1);

    const minutes = new Intl.NumberFormat("de-DE", {
      style: "unit",
      unit: "minute",
      unitDisplay: "short",
      maximumFractionDigits: 2,
    }).format(30.5);

    expect(
      formatHabitStatisticDuration(90.5, "de-DE")
    ).toBe(`${hours} ${minutes}`);
  });

  it.each([
    null,
    -1,
    NaN,
    Infinity,
    -Infinity,
  ])("rejects invalid duration %s", (value) => {
    expect(
      formatHabitStatisticDuration(value, LOCALE)
    ).toBe(UNAVAILABLE_STATISTIC);
  });
});

/* =========================================================
   Measurement formatting
========================================================= */

describe("formatHabitStatisticMeasurement", () => {
  it("formats quantity measurements with their units", () => {
    expect(
      formatHabitStatisticMeasurement(
        8,
        QUANTITY_TRACKING,
        LOCALE
      )
    ).toBe("8 glasses");
  });

  it("formats fractional quantities", () => {
    expect(
      formatHabitStatisticMeasurement(
        2.456,
        QUANTITY_TRACKING,
        LOCALE
      )
    ).toBe("2.46 glasses");
  });

  it("formats large quantities", () => {
    expect(
      formatHabitStatisticMeasurement(
        1500,
        {
          type: "quantity",
          target: 1000,
          unit: "steps",
        },
        LOCALE
      )
    ).toBe("1,500 steps");
  });

  it("formats duration measurements", () => {
    expect(
      formatHabitStatisticMeasurement(
        95,
        DURATION_TRACKING,
        LOCALE
      )
    ).toBe("1 hr 35 min");
  });

  it("formats limit measurements", () => {
    expect(
      formatHabitStatisticMeasurement(
        3,
        LIMIT_TRACKING,
        LOCALE
      )
    ).toBe("3 cigarettes");
  });

  it("preserves explicit zero limit measurements", () => {
    expect(
      formatHabitStatisticMeasurement(
        0,
        LIMIT_TRACKING,
        LOCALE
      )
    ).toBe("0 cigarettes");
  });

  it("does not invent numerical boolean measurements", () => {
    expect(
      formatHabitStatisticMeasurement(
        1,
        BOOLEAN_TRACKING,
        LOCALE
      )
    ).toBe(UNAVAILABLE_STATISTIC);
  });

  it("preserves custom measurement units", () => {
    expect(
      formatHabitStatisticMeasurement(
        3,
        {
          type: "quantity",
          target: 5,
          unit: "km",
        },
        LOCALE
      )
    ).toBe("3 km");
  });

  it("trims surrounding unit whitespace", () => {
    expect(
      formatHabitStatisticMeasurement(
        3,
        {
          type: "quantity",
          target: 5,
          unit: "  km  ",
        },
        LOCALE
      )
    ).toBe("3 km");
  });

  it("handles an empty measurement unit defensively", () => {
    expect(
      formatHabitStatisticMeasurement(
        3,
        {
          type: "quantity",
          target: 5,
          unit: "",
        },
        LOCALE
      )
    ).toBe("3");
  });

  it.each([
    null,
    -1,
    NaN,
    Infinity,
    -Infinity,
  ])("rejects invalid measurement %s", (value) => {
    expect(
      formatHabitStatisticMeasurement(
        value,
        QUANTITY_TRACKING,
        LOCALE
      )
    ).toBe(UNAVAILABLE_STATISTIC);
  });
});

/* =========================================================
   Streak formatting
========================================================= */

describe("formatHabitStatisticStreak", () => {
  it("formats a zero-day streak", () => {
    expect(
      formatHabitStatisticStreak(0, "days", LOCALE)
    ).toBe("0 days");
  });

  it("uses the singular day label", () => {
    expect(
      formatHabitStatisticStreak(1, "days", LOCALE)
    ).toBe("1 day");
  });

  it("uses the plural day label", () => {
    expect(
      formatHabitStatisticStreak(12, "days", LOCALE)
    ).toBe("12 days");
  });

  it("formats a zero-week streak", () => {
    expect(
      formatHabitStatisticStreak(0, "weeks", LOCALE)
    ).toBe("0 weeks");
  });

  it("uses the singular week label", () => {
    expect(
      formatHabitStatisticStreak(1, "weeks", LOCALE)
    ).toBe("1 week");
  });

  it("uses the plural week label", () => {
    expect(
      formatHabitStatisticStreak(3, "weeks", LOCALE)
    ).toBe("3 weeks");
  });

  it("preserves the original streak unit", () => {
    expect(
      formatHabitStatisticStreak(7, "days", LOCALE)
    ).toBe("7 days");

    expect(
      formatHabitStatisticStreak(7, "weeks", LOCALE)
    ).toBe("7 weeks");
  });

  it("supports locale-specific streak formatting", () => {
    const expected = new Intl.NumberFormat("de-DE", {
      style: "unit",
      unit: "week",
      unitDisplay: "long",
      maximumFractionDigits: 0,
    }).format(3);

    expect(
      formatHabitStatisticStreak(3, "weeks", "de-DE")
    ).toBe(expected);
  });

  it.each([
    null,
    -1,
    1.5,
    NaN,
    Infinity,
    -Infinity,
  ])("rejects invalid streak value %s", (value) => {
    expect(
      formatHabitStatisticStreak(
        value,
        "days",
        LOCALE
      )
    ).toBe(UNAVAILABLE_STATISTIC);
  });
});

/* =========================================================
   Tracking type labels
========================================================= */

describe("getHabitStatisticsTrackingLabel", () => {
  it("labels boolean habits", () => {
    expect(
      getHabitStatisticsTrackingLabel(
        BOOLEAN_TRACKING
      )
    ).toBe("Completion");
  });

  it("labels quantity habits", () => {
    expect(
      getHabitStatisticsTrackingLabel(
        QUANTITY_TRACKING
      )
    ).toBe("Quantity");
  });

  it("labels duration habits", () => {
    expect(
      getHabitStatisticsTrackingLabel(
        DURATION_TRACKING
      )
    ).toBe("Duration");
  });

  it("labels limit habits", () => {
    expect(
      getHabitStatisticsTrackingLabel(
        LIMIT_TRACKING
      )
    ).toBe("Limit");
  });
});

/* =========================================================
   Measurement availability
========================================================= */

describe("hasHabitStatisticsMeasurements", () => {
  it("recognizes available quantity measurements", () => {
    expect(
      hasHabitStatisticsMeasurements(
        createStatisticsItem()
      )
    ).toBe(true);
  });

  it("recognizes available duration measurements", () => {
    expect(
      hasHabitStatisticsMeasurements(
        createStatisticsItem({
          tracking: DURATION_TRACKING,
        })
      )
    ).toBe(true);
  });

  it("recognizes available limit measurements", () => {
    expect(
      hasHabitStatisticsMeasurements(
        createStatisticsItem({
          tracking: LIMIT_TRACKING,
        })
      )
    ).toBe(true);
  });

  it("recognizes explicit zero measurements", () => {
    expect(
      hasHabitStatisticsMeasurements(
        createStatisticsItem({
          tracking: LIMIT_TRACKING,

          statistics: {
            totalValue: 0,
            averageValue: 0,
            personalBest: 0,
          },
        })
      )
    ).toBe(true);
  });

  it("rejects boolean measurements", () => {
    expect(
      hasHabitStatisticsMeasurements(
        createStatisticsItem({
          tracking: BOOLEAN_TRACKING,
        })
      )
    ).toBe(false);
  });

  it("rejects measurements without a reference revision", () => {
    expect(
      hasHabitStatisticsMeasurements(
        createStatisticsItem({
          historicalTracking: null,
        })
      )
    ).toBe(false);
  });

  it("rejects missing compatible measurements", () => {
    expect(
      hasHabitStatisticsMeasurements(
        createStatisticsItem({
          statistics: {
            totalValue: 0,
            averageValue: null,
            personalBest: null,
          },
        })
      )
    ).toBe(false);
  });

  it("does not infer availability from total records alone", () => {
    expect(
      hasHabitStatisticsMeasurements(
        createStatisticsItem({
          statistics: {
            totalRecords: 20,
            averageValue: null,
          },
        })
      )
    ).toBe(false);
  });

  it.each([
    -1,
    NaN,
    Infinity,
    -Infinity,
  ])("rejects invalid average value %s", (averageValue) => {
    expect(
      hasHabitStatisticsMeasurements(
        createStatisticsItem({
          statistics: {
            averageValue,
          },
        })
      )
    ).toBe(false);
  });
});

/* =========================================================
   Historical measurement differences
========================================================= */

describe("hasHistoricalMeasurementDifference", () => {
  it("returns false for identical configurations", () => {
    expect(
      hasHistoricalMeasurementDifference(
        createStatisticsItem()
      )
    ).toBe(false);
  });

  it("returns false without a reference revision", () => {
    expect(
      hasHistoricalMeasurementDifference(
        createStatisticsItem({
          historicalTracking: null,
        })
      )
    ).toBe(false);
  });

  it("detects changes in tracking type", () => {
    expect(
      hasHistoricalMeasurementDifference(
        createStatisticsItem({
          tracking: DURATION_TRACKING,
          historicalTracking: QUANTITY_TRACKING,
        })
      )
    ).toBe(true);
  });

  it("detects historical boolean tracking", () => {
    expect(
      hasHistoricalMeasurementDifference(
        createStatisticsItem({
          tracking: QUANTITY_TRACKING,
          historicalTracking: BOOLEAN_TRACKING,
        })
      )
    ).toBe(true);
  });

  it("detects historical quantity unit changes", () => {
    expect(
      hasHistoricalMeasurementDifference(
        createStatisticsItem({
          tracking: {
            type: "quantity",
            target: 2,
            unit: "liters",
          },

          historicalTracking: QUANTITY_TRACKING,
        })
      )
    ).toBe(true);
  });

  it("detects historical limit unit changes", () => {
    expect(
      hasHistoricalMeasurementDifference(
        createStatisticsItem({
          tracking: {
            type: "limit",
            target: 10,
            unit: "mg",
          },

          historicalTracking: LIMIT_TRACKING,
        })
      )
    ).toBe(true);
  });

  it("does not treat a quantity target change as a unit change", () => {
    expect(
      hasHistoricalMeasurementDifference(
        createStatisticsItem({
          tracking: {
            ...QUANTITY_TRACKING,
            target: 12,
          },

          historicalTracking: QUANTITY_TRACKING,
        })
      )
    ).toBe(false);
  });

  it("does not treat a duration target change as a measurement change", () => {
    expect(
      hasHistoricalMeasurementDifference(
        createStatisticsItem({
          tracking: {
            type: "duration",
            target: 60,
          },

          historicalTracking: DURATION_TRACKING,
        })
      )
    ).toBe(false);
  });

  it("does not treat a limit target change as a unit change", () => {
    expect(
      hasHistoricalMeasurementDifference(
        createStatisticsItem({
          tracking: {
            ...LIMIT_TRACKING,
            target: 5,
          },

          historicalTracking: LIMIT_TRACKING,
        })
      )
    ).toBe(false);
  });

  it("recognizes unchanged boolean tracking", () => {
    expect(
      hasHistoricalMeasurementDifference(
        createStatisticsItem({
          tracking: BOOLEAN_TRACKING,
        })
      )
    ).toBe(false);
  });
});

/* =========================================================
   Display-ready measurement statistics
========================================================= */

describe("getHabitMeasurementStatistics", () => {
  it("returns no numerical measurements for boolean habits", () => {
    expect(
      getHabitMeasurementStatistics(
        createStatisticsItem({
          tracking: BOOLEAN_TRACKING,
        }),
        LOCALE
      )
    ).toEqual([]);
  });

  it("returns no measurements without a reference revision", () => {
    expect(
      getHabitMeasurementStatistics(
        createStatisticsItem({
          historicalTracking: null,
        }),
        LOCALE
      )
    ).toEqual([]);
  });

  it("returns three quantity measurement statistics", () => {
    const result =
      getHabitMeasurementStatistics(
        createStatisticsItem(),
        LOCALE
      );

    expect(result).toHaveLength(3);

    expect(
      result.map((measurement) => measurement.key)
    ).toEqual([
      "total",
      "average",
      "personal-best",
    ]);
  });

  it("formats quantity measurement labels and values", () => {
    const result =
      getHabitMeasurementStatistics(
        createStatisticsItem(),
        LOCALE
      );

    expect(
      result.map(({ label, value }) => ({
        label,
        value,
      }))
    ).toEqual([
      {
        label: "Total recorded value",
        value: "50 glasses",
      },
      {
        label: "Average recorded value",
        value: "5 glasses",
      },
      {
        label: "Personal best",
        value: "8 glasses",
      },
    ]);
  });

  it("formats duration measurement labels and values", () => {
    const result =
      getHabitMeasurementStatistics(
        createStatisticsItem({
          tracking: DURATION_TRACKING,

          statistics: {
            totalValue: 180,
            averageValue: 45,
            personalBest: 90,
          },
        }),
        LOCALE
      );

    expect(
      result.map(({ label, value }) => ({
        label,
        value,
      }))
    ).toEqual([
      {
        label: "Total duration",
        value: "3 hr",
      },
      {
        label: "Average duration",
        value: "45 min",
      },
      {
        label: "Personal best",
        value: "1 hr 30 min",
      },
    ]);
  });

  it("uses the lowest recorded value label for limit habits", () => {
    const result =
      getHabitMeasurementStatistics(
        createStatisticsItem({
          tracking: LIMIT_TRACKING,

          statistics: {
            totalValue: 15,
            averageValue: 3,
            personalBest: 0,
          },
        }),
        LOCALE
      );

    expect(
      result.map(({ label, value }) => ({
        label,
        value,
      }))
    ).toEqual([
      {
        label: "Total recorded value",
        value: "15 cigarettes",
      },
      {
        label: "Average recorded value",
        value: "3 cigarettes",
      },
      {
        label: "Lowest recorded value",
        value: "0 cigarettes",
      },
    ]);
  });

  it("distinguishes missing records from explicit zero values", () => {
    const missing =
      getHabitMeasurementStatistics(
        createStatisticsItem({
          tracking: LIMIT_TRACKING,

          statistics: {
            totalRecords: 0,
            totalValue: 0,
            averageValue: null,
            personalBest: null,
          },
        }),
        LOCALE
      );

    const recordedZero =
      getHabitMeasurementStatistics(
        createStatisticsItem({
          tracking: LIMIT_TRACKING,

          statistics: {
            totalRecords: 3,
            totalValue: 0,
            averageValue: 0,
            personalBest: 0,
          },
        }),
        LOCALE
      );

    expect(
      missing.map((measurement) => measurement.value)
    ).toEqual([
      UNAVAILABLE_STATISTIC,
      UNAVAILABLE_STATISTIC,
      UNAVAILABLE_STATISTIC,
    ]);

    expect(
      recordedZero.map((measurement) => measurement.value)
    ).toEqual([
      "0 cigarettes",
      "0 cigarettes",
      "0 cigarettes",
    ]);
  });

  it("uses unavailable values when no records are compatible", () => {
    const result =
      getHabitMeasurementStatistics(
        createStatisticsItem({
          statistics: {
            totalRecords: 15,
            totalValue: 0,
            averageValue: null,
            personalBest: null,
          },
        }),
        LOCALE
      );

    expect(
      result.map((measurement) => measurement.value)
    ).toEqual([
      UNAVAILABLE_STATISTIC,
      UNAVAILABLE_STATISTIC,
      UNAVAILABLE_STATISTIC,
    ]);
  });

  it("uses historical quantity units instead of current units", () => {
    const result =
      getHabitMeasurementStatistics(
        createStatisticsItem({
          tracking: {
            type: "quantity",
            target: 2,
            unit: "liters",
          },

          historicalTracking: QUANTITY_TRACKING,
        }),
        LOCALE
      );

    expect(
      result.map((measurement) => measurement.value)
    ).toEqual([
      "50 glasses",
      "5 glasses",
      "8 glasses",
    ]);
  });

  it("uses historical duration tracking instead of current quantity tracking", () => {
    const result =
      getHabitMeasurementStatistics(
        createStatisticsItem({
          tracking: QUANTITY_TRACKING,

          historicalTracking: DURATION_TRACKING,

          statistics: {
            totalValue: 120,
            averageValue: 30,
            personalBest: 60,
          },
        }),
        LOCALE
      );

    expect(
      result.map((measurement) => measurement.value)
    ).toEqual([
      "2 hr",
      "30 min",
      "1 hr",
    ]);
  });

  it("uses historical limit semantics instead of current quantity semantics", () => {
    const result =
      getHabitMeasurementStatistics(
        createStatisticsItem({
          tracking: QUANTITY_TRACKING,
          historicalTracking: LIMIT_TRACKING,

          statistics: {
            totalValue: 10,
            averageValue: 2,
            personalBest: 0,
          },
        }),
        LOCALE
      );

    expect(result[2]?.label).toBe(
      "Lowest recorded value"
    );

    expect(result[2]?.value).toBe(
      "0 cigarettes"
    );
  });

  it("returns no numerical measurements for historical boolean tracking", () => {
    expect(
      getHabitMeasurementStatistics(
        createStatisticsItem({
          tracking: QUANTITY_TRACKING,
          historicalTracking: BOOLEAN_TRACKING,
        }),
        LOCALE
      )
    ).toEqual([]);
  });

  it("supports historical quantity tracking for a current boolean habit", () => {
    const result =
      getHabitMeasurementStatistics(
        createStatisticsItem({
          tracking: BOOLEAN_TRACKING,
          historicalTracking: QUANTITY_TRACKING,
        }),
        LOCALE
      );

    expect(result).toHaveLength(3);
    expect(result[0]?.value).toBe("50 glasses");
  });

  it("provides descriptions for every measurement", () => {
    const result =
      getHabitMeasurementStatistics(
        createStatisticsItem(),
        LOCALE
      );

    for (const measurement of result) {
      expect(
        measurement.description.length
      ).toBeGreaterThan(0);

      expect(
        measurement.description
      ).toContain("compatible");
    }
  });

  it("describes limit personal bests as the lowest recorded value", () => {
    const result =
      getHabitMeasurementStatistics(
        createStatisticsItem({
          tracking: LIMIT_TRACKING,
        }),
        LOCALE
      );

    expect(
      result[2]?.description
    ).toContain("Lowest");
  });

  it("formats measurements using the requested locale", () => {
    const result =
      getHabitMeasurementStatistics(
        createStatisticsItem({
          statistics: {
            totalValue: 1234.5,
            averageValue: 12.5,
            personalBest: 50,
          },
        }),
        "de-DE"
      );

    expect(result[0]?.value).toBe(
      "1.234,5 glasses"
    );

    expect(result[1]?.value).toBe(
      "12,5 glasses"
    );
  });
});

/* =========================================================
   Collection safety
========================================================= */

describe("measurement statistics safety", () => {
  it("does not mutate the statistics item", () => {
    const item = createStatisticsItem();

    const original = structuredClone(item);

    getHabitMeasurementStatistics(
      item,
      LOCALE
    );

    expect(item).toEqual(original);
  });

  it("supports frozen statistics items", () => {
    const item = createStatisticsItem();

    Object.freeze(item.statistics);
    Object.freeze(item.habit);

    if (item.referenceRevision) {
      Object.freeze(item.referenceRevision);
    }

    Object.freeze(item);

    expect(() =>
      getHabitMeasurementStatistics(
        item,
        LOCALE
      )
    ).not.toThrow();
  });

  it("returns independent result arrays", () => {
    const item = createStatisticsItem();

    const first =
      getHabitMeasurementStatistics(
        item,
        LOCALE
      );

    const second =
      getHabitMeasurementStatistics(
        item,
        LOCALE
      );

    expect(first).not.toBe(second);
    expect(first).toEqual(second);

    first.pop();

    expect(first).toHaveLength(2);
    expect(second).toHaveLength(3);
  });

  it("returns independent measurement objects", () => {
    const item = createStatisticsItem();

    const first =
      getHabitMeasurementStatistics(
        item,
        LOCALE
      );

    const second =
      getHabitMeasurementStatistics(
        item,
        LOCALE
      );

    expect(first[0]).not.toBe(second[0]);
  });
});