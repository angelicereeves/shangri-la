import {
  describe,
  expect,
  it,
} from "vitest";

import {
  HABIT_STATISTICS_DEFAULT_PERIOD,
  HABIT_STATISTICS_MAX_DAYS,
  HABIT_STATISTICS_PERIODS,
  isHabitStatisticsPreset,
  isHabitStatisticsPeriod,
  validateHabitStatisticsDateRange,
  createHabitStatisticsPreset,
  createDefaultHabitStatisticsSelection,
  createCustomHabitStatisticsSelection,
  resolveHabitStatisticsSelection,
  createHabitStatisticsFilters,
  getHabitStatisticsPeriodLength,
  getHabitStatisticsPeriodLabel,
  areHabitStatisticsSelectionsEqual,
} from "./statisticsFilters";

import type {
  HabitStatisticsPreset,
  HabitStatisticsPeriod,
} from "./statisticsFilters";

import {
  TEST_TODAY,
} from "../testing/fixtures";

/* =========================================================
   Reporting configuration
========================================================= */

describe("Habit statistics reporting configuration", () => {
  it("defaults to the last 30 days", () => {
    expect(
      HABIT_STATISTICS_DEFAULT_PERIOD
    ).toBe("30-days");
  });

  it("supports a maximum of 366 days", () => {
    expect(
      HABIT_STATISTICS_MAX_DAYS
    ).toBe(366);
  });

  it("provides all four reporting presets", () => {
    expect(
      HABIT_STATISTICS_PERIODS.map(
        (period) => period.days
      )
    ).toEqual([
      7,
      30,
      90,
      365,
    ]);
  });
});

/* =========================================================
   Reporting period validation
========================================================= */

describe("Habit statistics period validation", () => {
  it.each([
    "7-days",
    "30-days",
    "90-days",
    "365-days",
  ])("recognizes the %s preset", (preset) => {
    expect(
      isHabitStatisticsPreset(preset)
    ).toBe(true);
  });

  it("does not recognize custom as a preset", () => {
    expect(
      isHabitStatisticsPreset("custom")
    ).toBe(false);
  });

  it("recognizes custom as a reporting period", () => {
    expect(
      isHabitStatisticsPeriod("custom")
    ).toBe(true);
  });

  it("recognizes presets as reporting periods", () => {
    expect(
      isHabitStatisticsPeriod("30-days")
    ).toBe(true);
  });

  it.each([
    "",
    "invalid",
    "14-days",
    "all-time",
    null,
    undefined,
    30,
    {},
  ])("rejects unsupported period %s", (value) => {
    expect(
      isHabitStatisticsPreset(value)
    ).toBe(false);

    expect(
      isHabitStatisticsPeriod(value)
    ).toBe(false);
  });
});

/* =========================================================
   Preset reporting periods
========================================================= */

describe("Habit statistics preset ranges", () => {
  it.each([
    ["7-days", "2026-11-28", 7],
    ["30-days", "2026-11-05", 30],
    ["90-days", "2026-09-06", 90],
    ["365-days", "2025-12-05", 365],
  ] as const)(
    "creates an inclusive %s range",
    (preset, expectedStart, expectedDays) => {
      const selection =
        createHabitStatisticsPreset(
          preset,
          TEST_TODAY
        );

      expect(selection).toEqual({
        period: preset,
        startDate: expectedStart,
        endDate: TEST_TODAY,
      });

      expect(
        getHabitStatisticsPeriodLength(
          selection,
          TEST_TODAY
        )
      ).toBe(expectedDays);
    }
  );

  it("creates the default reporting selection", () => {
    expect(
      createDefaultHabitStatisticsSelection(
        TEST_TODAY
      )
    ).toEqual({
      period: "30-days",
      startDate: "2026-11-05",
      endDate: TEST_TODAY,
    });
  });

  it("handles leap years", () => {
    const selection =
      createHabitStatisticsPreset(
        "7-days",
        "2024-03-02"
      );

    expect(selection).toEqual({
      period: "7-days",
      startDate: "2024-02-25",
      endDate: "2024-03-02",
    });
  });

  it("handles calendar year boundaries", () => {
    const selection =
      createHabitStatisticsPreset(
        "7-days",
        "2026-01-03"
      );

    expect(selection).toEqual({
      period: "7-days",
      startDate: "2025-12-28",
      endDate: "2026-01-03",
    });
  });

  it("rejects unsupported presets", () => {
    expect(() =>
      createHabitStatisticsPreset(
        "invalid" as HabitStatisticsPreset,
        TEST_TODAY
      )
    ).toThrow(
      "Invalid habit statistics reporting period."
    );
  });

  it("rejects invalid current dates", () => {
    expect(() =>
      createHabitStatisticsPreset(
        "30-days",
        "2026-02-30"
      )
    ).toThrow();
  });
});

/* =========================================================
   Custom reporting ranges
========================================================= */

describe("Custom habit statistics ranges", () => {
  it("creates a custom reporting selection", () => {
    expect(
      createCustomHabitStatisticsSelection(
        {
          startDate: "2026-11-01",
          endDate: "2026-11-15",
        },
        TEST_TODAY
      )
    ).toEqual({
      period: "custom",
      startDate: "2026-11-01",
      endDate: "2026-11-15",
    });
  });

  it("supports single-day reporting", () => {
    const selection =
      createCustomHabitStatisticsSelection(
        {
          startDate: TEST_TODAY,
          endDate: TEST_TODAY,
        },
        TEST_TODAY
      );

    expect(
      getHabitStatisticsPeriodLength(
        selection,
        TEST_TODAY
      )
    ).toBe(1);
  });

  it("accepts a complete 366-day leap year", () => {
    const selection =
      createCustomHabitStatisticsSelection(
        {
          startDate: "2024-01-01",
          endDate: "2024-12-31",
        },
        TEST_TODAY
      );

    expect(
      getHabitStatisticsPeriodLength(
        selection,
        TEST_TODAY
      )
    ).toBe(366);
  });

  it("rejects ranges exceeding 366 days", () => {
    expect(() =>
      createCustomHabitStatisticsSelection(
        {
          startDate: "2023-12-31",
          endDate: "2024-12-31",
        },
        TEST_TODAY
      )
    ).toThrow(
      "The statistics reporting period cannot exceed 366 days."
    );
  });

  it("rejects reversed ranges", () => {
    expect(() =>
      createCustomHabitStatisticsSelection(
        {
          startDate: "2026-12-04",
          endDate: "2026-12-01",
        },
        TEST_TODAY
      )
    ).toThrow();
  });

  it("rejects future reporting dates", () => {
    expect(() =>
      createCustomHabitStatisticsSelection(
        {
          startDate: TEST_TODAY,
          endDate: "2026-12-05",
        },
        TEST_TODAY
      )
    ).toThrow(
      "The statistics reporting period cannot extend into the future."
    );
  });

  it("rejects invalid starting dates", () => {
    expect(() =>
      createCustomHabitStatisticsSelection(
        {
          startDate: "2026-02-30",
          endDate: TEST_TODAY,
        },
        TEST_TODAY
      )
    ).toThrow();
  });

  it("rejects invalid ending dates", () => {
    expect(() =>
      createCustomHabitStatisticsSelection(
        {
          startDate: "2026-11-01",
          endDate: "invalid-date",
        },
        TEST_TODAY
      )
    ).toThrow();
  });

  it("rejects invalid current dates", () => {
    expect(() =>
      createCustomHabitStatisticsSelection(
        {
          startDate: "2026-11-01",
          endDate: "2026-11-15",
        },
        "invalid-date"
      )
    ).toThrow();
  });

  it("does not mutate the supplied range", () => {
    const range = Object.freeze({
      startDate: "2026-11-01",
      endDate: "2026-11-15",
    });

    const result =
      validateHabitStatisticsDateRange(
        range,
        TEST_TODAY
      );

    expect(result).toEqual(range);
    expect(result).not.toBe(range);
  });
});

/* =========================================================
   Reporting selection resolution
========================================================= */

describe("Habit statistics selection resolution", () => {
  it("advances preset ranges when the current date changes", () => {
    const original =
      createHabitStatisticsPreset(
        "7-days",
        TEST_TODAY
      );

    const resolved =
      resolveHabitStatisticsSelection(
        original,
        "2026-12-05"
      );

    expect(resolved).toEqual({
      period: "7-days",
      startDate: "2026-11-29",
      endDate: "2026-12-05",
    });

    expect(original.endDate).toBe(
      TEST_TODAY
    );
  });

  it("preserves custom ranges when the current date changes", () => {
    const original =
      createCustomHabitStatisticsSelection(
        {
          startDate: "2026-11-01",
          endDate: "2026-11-15",
        },
        TEST_TODAY
      );

    expect(
      resolveHabitStatisticsSelection(
        original,
        "2026-12-05"
      )
    ).toEqual(original);
  });

  it("revalidates custom selections", () => {
    expect(() =>
      resolveHabitStatisticsSelection(
        {
          period: "custom",
          startDate: "2026-12-04",
          endDate: "2026-12-05",
        },
        TEST_TODAY
      )
    ).toThrow();
  });
});

/* =========================================================
   Statistics loader filters
========================================================= */

describe("Habit statistics loader filters", () => {
  it("converts a preset selection into loader filters", () => {
    const selection =
      createHabitStatisticsPreset(
        "7-days",
        TEST_TODAY
      );

    expect(
      createHabitStatisticsFilters(
        selection,
        TEST_TODAY
      )
    ).toEqual({
      startDate: "2026-11-28",
      endDate: TEST_TODAY,
      today: TEST_TODAY,
    });
  });

  it("converts custom selections into loader filters", () => {
    const selection =
      createCustomHabitStatisticsSelection(
        {
          startDate: "2026-11-01",
          endDate: "2026-11-15",
        },
        TEST_TODAY
      );

    expect(
      createHabitStatisticsFilters(
        selection,
        TEST_TODAY
      )
    ).toEqual({
      startDate: "2026-11-01",
      endDate: "2026-11-15",
      today: TEST_TODAY,
    });
  });

  it("refreshes preset dates before creating filters", () => {
    const selection =
      createHabitStatisticsPreset(
        "7-days",
        TEST_TODAY
      );

    expect(
      createHabitStatisticsFilters(
        selection,
        "2026-12-05"
      )
    ).toEqual({
      startDate: "2026-11-29",
      endDate: "2026-12-05",
      today: "2026-12-05",
    });
  });
});

/* =========================================================
   Reporting labels
========================================================= */

describe("Habit statistics reporting labels", () => {
  it.each([
    ["7-days", "Last 7 days"],
    ["30-days", "Last 30 days"],
    ["90-days", "Last 90 days"],
    ["365-days", "Last 365 days"],
    ["custom", "Custom range"],
  ] as const)(
    "returns the label for %s",
    (period, label) => {
      expect(
        getHabitStatisticsPeriodLabel(
          period
        )
      ).toBe(label);
    }
  );

  it("rejects unsupported reporting labels", () => {
    expect(() =>
      getHabitStatisticsPeriodLabel(
        "invalid" as HabitStatisticsPeriod
      )
    ).toThrow();
  });
});

/* =========================================================
   Reporting selection equality
========================================================= */

describe("Habit statistics selection equality", () => {
  const selection =
    createHabitStatisticsPreset(
      "30-days",
      TEST_TODAY
    );

  it("recognizes identical selections", () => {
    expect(
      areHabitStatisticsSelectionsEqual(
        selection,
        { ...selection }
      )
    ).toBe(true);
  });

  it("distinguishes different reporting periods", () => {
    expect(
      areHabitStatisticsSelectionsEqual(
        selection,
        {
          ...selection,
          period: "custom",
        }
      )
    ).toBe(false);
  });

  it("distinguishes different starting dates", () => {
    expect(
      areHabitStatisticsSelectionsEqual(
        selection,
        {
          ...selection,
          startDate: "2026-11-06",
        }
      )
    ).toBe(false);
  });

  it("distinguishes different ending dates", () => {
    expect(
      areHabitStatisticsSelectionsEqual(
        selection,
        {
          ...selection,
          endDate: "2026-12-03",
        }
      )
    ).toBe(false);
  });
});