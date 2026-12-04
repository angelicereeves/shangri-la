import {
  describe,
  expect,
  it,
} from "vitest";

import {
  calculateHabitCompletionHeatmap,
  getHabitHeatmapIntensity,
  getHabitHeatmapDay,
  hasHabitHeatmapEligibleActivity,
  hasHabitHeatmapCompletedActivity,
  type HabitCompletionHeatmapInput,
} from "./completionHeatmap";

/* =========================================================
   Test helpers
========================================================= */

function createInput(
  overrides: Partial<HabitCompletionHeatmapInput> = {}
): HabitCompletionHeatmapInput {
  return {
    habits: [],
    revisions: [],
    records: [],

    startDate: "2026-11-30",
    endDate: "2026-12-04",
    today: "2026-12-04",

    ...overrides,
  };
}

/* =========================================================
   Intensity thresholds
========================================================= */

describe("getHabitHeatmapIntensity", () => {
  it.each([
    [null, "unavailable"],
    [0, 0],
    [0.01, 1],
    [1, 1],
    [25, 1],
    [25.01, 2],
    [50, 2],
    [50.01, 3],
    [75, 3],
    [75.01, 4],
    [99.99, 4],
    [100, 4],
  ] as const)(
    "maps %s to intensity %s",
    (rate, expected) => {
      expect(
        getHabitHeatmapIntensity(rate)
      ).toBe(expected);
    }
  );

  it.each([
    -1,
    -0.01,
    100.01,
    101,
    NaN,
    Infinity,
    -Infinity,
  ])(
    "rejects invalid completion rate %s",
    (rate) => {
      expect(() =>
        getHabitHeatmapIntensity(rate)
      ).toThrow(
        "Invalid habit heatmap completion rate."
      );
    }
  );
});

/* =========================================================
   Calendar generation
========================================================= */

describe("calculateHabitCompletionHeatmap", () => {
  it("includes every date in the reporting range", () => {
    const result =
      calculateHabitCompletionHeatmap(
        createInput()
      );

    expect(
      result.days.map((day) => day.date)
    ).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
    ]);

    expect(result.totalDays).toBe(5);
  });

  it("preserves reporting metadata", () => {
    const result =
      calculateHabitCompletionHeatmap(
        createInput()
      );

    expect(result.startDate).toBe(
      "2026-11-30"
    );

    expect(result.endDate).toBe(
      "2026-12-04"
    );

    expect(result.today).toBe(
      "2026-12-04"
    );
  });

  it("supports a single-day range", () => {
    const result =
      calculateHabitCompletionHeatmap(
        createInput({
          startDate: "2026-12-04",
          endDate: "2026-12-04",
        })
      );

    expect(result.totalDays).toBe(1);
    expect(result.days).toHaveLength(1);
    expect(result.days[0].isToday).toBe(true);
  });

  it("supports a 365-day range", () => {
    const result =
      calculateHabitCompletionHeatmap(
        createInput({
          startDate: "2026-01-01",
          endDate: "2026-12-31",
          today: "2026-12-31",
        })
      );

    expect(result.totalDays).toBe(365);

    expect(result.days[0].date).toBe(
      "2026-01-01"
    );

    expect(result.days[364].date).toBe(
      "2026-12-31"
    );
  });

  it("supports a 366-day leap year", () => {
    const result =
      calculateHabitCompletionHeatmap(
        createInput({
          startDate: "2024-01-01",
          endDate: "2024-12-31",
          today: "2024-12-31",
        })
      );

    expect(result.totalDays).toBe(366);

    expect(
      result.days.some(
        (day) => day.date === "2024-02-29"
      )
    ).toBe(true);
  });

  it("handles a year boundary", () => {
    const result =
      calculateHabitCompletionHeatmap(
        createInput({
          startDate: "2025-12-30",
          endDate: "2026-01-02",
          today: "2026-01-02",
        })
      );

    expect(
      result.days.map((day) => day.date)
    ).toEqual([
      "2025-12-30",
      "2025-12-31",
      "2026-01-01",
      "2026-01-02",
    ]);
  });

  it("handles a leap-day boundary", () => {
    const result =
      calculateHabitCompletionHeatmap(
        createInput({
          startDate: "2024-02-28",
          endDate: "2024-03-01",
          today: "2024-03-01",
        })
      );

    expect(
      result.days.map((day) => day.date)
    ).toEqual([
      "2024-02-28",
      "2024-02-29",
      "2024-03-01",
    ]);
  });

  /* =======================================================
     Empty activity
  ======================================================= */

  it("returns unavailable days for an empty collection", () => {
    const result =
      calculateHabitCompletionHeatmap(
        createInput()
      );

    for (const day of result.days) {
      expect(day).toMatchObject({
        completedPeriods: 0,
        missedPeriods: 0,
        pendingPeriods: 0,
        excludedPeriods: 0,
        eligiblePeriods: 0,
        completionRate: null,
        intensity: "unavailable",
      });
    }
  });

  it("returns correct empty summary totals", () => {
    const result =
      calculateHabitCompletionHeatmap(
        createInput()
      );

    expect(result).toMatchObject({
      totalDays: 5,
      eligibleDays: 0,
      completedDays: 0,
      perfectDays: 0,
      unavailableDays: 5,

      completedPeriods: 0,
      missedPeriods: 0,
      pendingPeriods: 0,
      excludedPeriods: 0,
      eligiblePeriods: 0,

      completionRate: null,
    });
  });

  /* =======================================================
     Current day identification
  ======================================================= */

  it("identifies only the current regional date", () => {
    const result =
      calculateHabitCompletionHeatmap(
        createInput()
      );

    expect(
      result.days
        .filter((day) => day.isToday)
        .map((day) => day.date)
    ).toEqual([
      "2026-12-04",
    ]);
  });

  it("does not mark a historical date as today", () => {
    const result =
      calculateHabitCompletionHeatmap(
        createInput({
          endDate: "2026-12-03",
        })
      );

    expect(
      result.days.some((day) => day.isToday)
    ).toBe(false);
  });

  /* =======================================================
     Reporting range validation
  ======================================================= */

  it("rejects reversed date ranges", () => {
    expect(() =>
      calculateHabitCompletionHeatmap(
        createInput({
          startDate: "2026-12-04",
          endDate: "2026-11-30",
        })
      )
    ).toThrow();
  });

  it("rejects future reporting dates", () => {
    expect(() =>
      calculateHabitCompletionHeatmap(
        createInput({
          endDate: "2026-12-05",
        })
      )
    ).toThrow();
  });

  it("rejects ranges longer than 366 days", () => {
    expect(() =>
      calculateHabitCompletionHeatmap(
        createInput({
          startDate: "2025-01-01",
          endDate: "2026-01-02",
          today: "2026-01-02",
        })
      )
    ).toThrow();
  });

  /* =======================================================
     Result consistency
  ======================================================= */

  it("accounts for every calendar day", () => {
    const result =
      calculateHabitCompletionHeatmap(
        createInput()
      );

    expect(
      result.eligibleDays +
      result.unavailableDays
    ).toBe(result.totalDays);
  });

  it("returns independent results for repeated calculations", () => {
    const input = createInput();

    const first =
      calculateHabitCompletionHeatmap(input);

    const second =
      calculateHabitCompletionHeatmap(input);

    expect(first).toEqual(second);

    expect(first).not.toBe(second);

    expect(first.days).not.toBe(second.days);

    expect(first.days[0]).not.toBe(
      second.days[0]
    );
  });

  it("does not mutate its input", () => {
    const input = createInput();

    const original = structuredClone(input);

    Object.freeze(input.habits);
    Object.freeze(input.revisions);
    Object.freeze(input.records);
    Object.freeze(input);

    calculateHabitCompletionHeatmap(input);

    expect(input).toEqual(original);
  });
});

/* =========================================================
   Calendar day lookup
========================================================= */

describe("getHabitHeatmapDay", () => {
  it("returns the requested calendar day", () => {
    const result =
      calculateHabitCompletionHeatmap(
        createInput()
      );

    expect(
      getHabitHeatmapDay(
        result,
        "2026-12-02"
      )
    ).toBe(result.days[2]);
  });

  it("returns null before the reporting range", () => {
    const result =
      calculateHabitCompletionHeatmap(
        createInput()
      );

    expect(
      getHabitHeatmapDay(
        result,
        "2026-11-29"
      )
    ).toBeNull();
  });

  it("returns null after the reporting range", () => {
    const result =
      calculateHabitCompletionHeatmap(
        createInput()
      );

    expect(
      getHabitHeatmapDay(
        result,
        "2026-12-05"
      )
    ).toBeNull();
  });
});

/* =========================================================
   Activity availability
========================================================= */

describe("heatmap activity availability", () => {
  it("reports no eligible activity for an empty collection", () => {
    const result =
      calculateHabitCompletionHeatmap(
        createInput()
      );

    expect(
      hasHabitHeatmapEligibleActivity(result)
    ).toBe(false);
  });

  it("reports no completed activity for an empty collection", () => {
    const result =
      calculateHabitCompletionHeatmap(
        createInput()
      );

    expect(
      hasHabitHeatmapCompletedActivity(result)
    ).toBe(false);
  });

  it("distinguishes eligible activity from completed activity", () => {
    const result =
      calculateHabitCompletionHeatmap(
        createInput()
      );

    const missedActivity = {
      ...result,
      eligiblePeriods: 5,
      missedPeriods: 5,
      completedPeriods: 0,
      completionRate: 0,
    };

    expect(
      hasHabitHeatmapEligibleActivity(
        missedActivity
      )
    ).toBe(true);

    expect(
      hasHabitHeatmapCompletedActivity(
        missedActivity
      )
    ).toBe(false);
  });

  it("recognizes completed activity", () => {
    const result =
      calculateHabitCompletionHeatmap(
        createInput()
      );

    const completedActivity = {
      ...result,
      eligiblePeriods: 5,
      completedPeriods: 3,
      missedPeriods: 2,
      completionRate: 60,
    };

    expect(
      hasHabitHeatmapEligibleActivity(
        completedActivity
      )
    ).toBe(true);

    expect(
      hasHabitHeatmapCompletedActivity(
        completedActivity
      )
    ).toBe(true);
  });
});