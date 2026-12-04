import { describe, expect, it } from "vitest";

import {
  calculateHabitCompletionHeatmap,
  hasHabitHeatmapEligibleActivity,
  hasHabitHeatmapCompletedActivity,
  type HabitCompletionHeatmapInput,
} from "./completionHeatmap";

import {
  createTestHabit,
  createTestHabitRevision,
  createTestHabitRecord,
  TEST_START_DATE,
  TEST_TODAY,
} from "../testing/fixtures";

/* =========================================================
   Test helpers
========================================================= */

function createInput(
  overrides: Partial<HabitCompletionHeatmapInput> = {}
): HabitCompletionHeatmapInput {
  return {
    habits: [createTestHabit()],
    revisions: [createTestHabitRevision()],
    records: [],

    startDate: TEST_START_DATE,
    endDate: TEST_TODAY,
    today: TEST_TODAY,

    ...overrides,
  };
}

function createSecondHabit() {
  const revision = createTestHabitRevision({
    id: "second-revision",
    habitId: "second-habit",
    name: "Second Habit",
  });

  const habit = createTestHabit({
    id: "second-habit",
    name: revision.name,
    currentRevisionId: revision.id,
  });

  return { habit, revision };
}

/* =========================================================
   Daily activity
========================================================= */

describe("Daily heatmap activity", () => {
  it("counts completed daily periods", () => {
    const result = calculateHabitCompletionHeatmap(
      createInput({
        records: [
          createTestHabitRecord({
            dateKey: TEST_START_DATE,
            value: 1,
          }),
        ],
      })
    );

    expect(result.days[0]).toMatchObject({
      completedPeriods: 1,
      missedPeriods: 0,
      eligiblePeriods: 1,
      completionRate: 100,
      intensity: 4,
    });
  });

  it("counts missed historical periods", () => {
    const result = calculateHabitCompletionHeatmap(
      createInput()
    );

    expect(result.days[0]).toMatchObject({
      completedPeriods: 0,
      missedPeriods: 1,
      eligiblePeriods: 1,
      completionRate: 0,
      intensity: 0,
    });
  });

  it("keeps unfinished current-day periods pending", () => {
    const result = calculateHabitCompletionHeatmap(
      createInput()
    );

    expect(result.days.at(-1)).toMatchObject({
      completedPeriods: 0,
      missedPeriods: 0,
      pendingPeriods: 1,
      eligiblePeriods: 0,
      completionRate: null,
      intensity: "unavailable",
      isToday: true,
    });
  });

  it("includes completed current-day activity", () => {
    const result = calculateHabitCompletionHeatmap(
      createInput({
        records: [
          createTestHabitRecord({
            dateKey: TEST_TODAY,
            value: 1,
          }),
        ],
      })
    );

    expect(result.days.at(-1)).toMatchObject({
      completedPeriods: 1,
      missedPeriods: 0,
      pendingPeriods: 0,
      eligiblePeriods: 1,
      completionRate: 100,
      intensity: 4,
      isToday: true,
    });
  });

  it("does not fabricate activity before habit creation", () => {
    const result = calculateHabitCompletionHeatmap(
      createInput({
        startDate: "2026-11-28",
      })
    );

    expect(result.days[0]).toMatchObject({
      eligiblePeriods: 0,
      completionRate: null,
      intensity: "unavailable",
    });

    expect(result.days[1]).toMatchObject({
      eligiblePeriods: 0,
      completionRate: null,
      intensity: "unavailable",
    });
  });
});

/* =========================================================
   Lifecycle exclusions
========================================================= */

describe("Historical lifecycle exclusions", () => {
  it.each(["paused", "archived"] as const)(
    "excludes %s habit periods",
    (status) => {
      const result = calculateHabitCompletionHeatmap(
        createInput({
          habits: [
            createTestHabit({ status }),
          ],

          revisions: [
            createTestHabitRevision({ status }),
          ],
        })
      );

      for (const day of result.days) {
        expect(day).toMatchObject({
          completedPeriods: 0,
          missedPeriods: 0,
          excludedPeriods: 1,
          eligiblePeriods: 0,
          completionRate: null,
          intensity: "unavailable",
        });
      }
    }
  );

  it("does not let paused habits reduce completion percentages", () => {
    const second = createSecondHabit();

    const result = calculateHabitCompletionHeatmap(
      createInput({
        habits: [
          createTestHabit(),
          {
            ...second.habit,
            status: "paused",
          },
        ],

        revisions: [
          createTestHabitRevision(),
          {
            ...second.revision,
            status: "paused",
          },
        ],

        records: [
          createTestHabitRecord({
            dateKey: TEST_START_DATE,
            value: 1,
          }),
        ],
      })
    );

    expect(result.days[0]).toMatchObject({
      completedPeriods: 1,
      missedPeriods: 0,
      excludedPeriods: 1,
      eligiblePeriods: 1,
      completionRate: 100,
    });
  });
});

/* =========================================================
   Multiple habits
========================================================= */

describe("Multiple-habit heatmap aggregation", () => {
  it("aggregates completed and missed habits on the same date", () => {
    const second = createSecondHabit();

    const result = calculateHabitCompletionHeatmap(
      createInput({
        habits: [
          createTestHabit(),
          second.habit,
        ],

        revisions: [
          createTestHabitRevision(),
          second.revision,
        ],

        records: [
          createTestHabitRecord({
            dateKey: TEST_START_DATE,
            value: 1,
          }),
        ],
      })
    );

    expect(result.days[0]).toMatchObject({
      completedPeriods: 1,
      missedPeriods: 1,
      eligiblePeriods: 2,
      completionRate: 50,
      intensity: 2,
    });
  });

  it("excludes pending habits from current-day completion rates", () => {
    const second = createSecondHabit();

    const result = calculateHabitCompletionHeatmap(
      createInput({
        habits: [
          createTestHabit(),
          second.habit,
        ],

        revisions: [
          createTestHabitRevision(),
          second.revision,
        ],

        records: [
          createTestHabitRecord({
            dateKey: TEST_TODAY,
            value: 1,
          }),
        ],
      })
    );

    expect(result.days.at(-1)).toMatchObject({
      completedPeriods: 1,
      missedPeriods: 0,
      pendingPeriods: 1,
      eligiblePeriods: 1,
      completionRate: 100,
      intensity: 4,
    });
  });

  it("calculates weighted completion across the reporting range", () => {
    const second = createSecondHabit();

    const result = calculateHabitCompletionHeatmap(
      createInput({
        habits: [
          createTestHabit(),
          second.habit,
        ],

        revisions: [
          createTestHabitRevision(),
          second.revision,
        ],

        records: [
          createTestHabitRecord({
            dateKey: TEST_START_DATE,
            value: 1,
          }),

          createTestHabitRecord({
            dateKey: TEST_TODAY,
            value: 1,
          }),
        ],
      })
    );

    expect(result.completedPeriods).toBe(2);
    expect(result.missedPeriods).toBe(7);
    expect(result.pendingPeriods).toBe(1);
    expect(result.eligiblePeriods).toBe(9);

    expect(result.completionRate).toBeCloseTo(
      (2 / 9) * 100
    );
  });

  it("rejects duplicate habits", () => {
    expect(() =>
      calculateHabitCompletionHeatmap(
        createInput({
          habits: [
            createTestHabit(),
            createTestHabit(),
          ],
        })
      )
    ).toThrow(
      "Duplicate habit in completion heatmap dataset."
    );
  });
});

/* =========================================================
   Weekly activity exclusion
========================================================= */

describe("Weekly habit exclusion", () => {
  const weeklyRecurrence = {
    type: "weekly-frequency",
    targetDays: 3,
    weekStartsOn: "monday",
  } as const;

  it("does not assign weekly achievements to calendar days", () => {
    const result = calculateHabitCompletionHeatmap(
      createInput({
        habits: [
          createTestHabit({
            recurrence: weeklyRecurrence,
          }),
        ],

        revisions: [
          createTestHabitRevision({
            recurrence: weeklyRecurrence,
          }),
        ],

        records: [
          createTestHabitRecord({
            dateKey: "2026-11-30",
            value: 1,
          }),

          createTestHabitRecord({
            dateKey: "2026-12-01",
            value: 1,
          }),

          createTestHabitRecord({
            dateKey: "2026-12-02",
            value: 1,
          }),
        ],
      })
    );

    expect(result.completedPeriods).toBe(0);
    expect(result.missedPeriods).toBe(0);
    expect(result.pendingPeriods).toBe(0);
    expect(result.eligiblePeriods).toBe(0);
    expect(result.completionRate).toBeNull();

    for (const day of result.days) {
      expect(day.intensity).toBe("unavailable");
    }
  });

  it("preserves daily activity alongside weekly habits", () => {
    const second = createSecondHabit();

    const result = calculateHabitCompletionHeatmap(
      createInput({
        habits: [
          createTestHabit(),
          {
            ...second.habit,
            recurrence: weeklyRecurrence,
          },
        ],

        revisions: [
          createTestHabitRevision(),
          {
            ...second.revision,
            recurrence: weeklyRecurrence,
          },
        ],

        records: [
          createTestHabitRecord({
            dateKey: TEST_START_DATE,
            value: 1,
          }),
        ],
      })
    );

    expect(result.days[0]).toMatchObject({
      completedPeriods: 1,
      missedPeriods: 0,
      eligiblePeriods: 1,
      completionRate: 100,
    });

    expect(result.completedPeriods).toBe(1);
    expect(result.missedPeriods).toBe(3);
    expect(result.pendingPeriods).toBe(1);
    expect(result.eligiblePeriods).toBe(4);
    expect(result.completionRate).toBe(25);
  });
});

/* =========================================================
   Summary accuracy
========================================================= */

describe("Heatmap summary accuracy", () => {
  it("calculates calendar and activity totals", () => {
    const result = calculateHabitCompletionHeatmap(
      createInput({
        records: [
          createTestHabitRecord({
            dateKey: "2026-11-30",
            value: 1,
          }),

          createTestHabitRecord({
            dateKey: "2026-12-01",
            value: 1,
          }),
        ],
      })
    );

    expect(result).toMatchObject({
      totalDays: 5,
      eligibleDays: 4,
      completedDays: 2,
      perfectDays: 2,
      unavailableDays: 1,

      completedPeriods: 2,
      missedPeriods: 2,
      pendingPeriods: 1,
      eligiblePeriods: 4,

      completionRate: 50,
    });
  });

  it("distinguishes missed activity from unavailable activity", () => {
    const result = calculateHabitCompletionHeatmap(
      createInput()
    );

    expect(
      hasHabitHeatmapEligibleActivity(result)
    ).toBe(true);

    expect(
      hasHabitHeatmapCompletedActivity(result)
    ).toBe(false);
  });

  it("recognizes successful activity", () => {
    const result = calculateHabitCompletionHeatmap(
      createInput({
        records: [
          createTestHabitRecord({
            dateKey: TEST_START_DATE,
            value: 1,
          }),
        ],
      })
    );

    expect(
      hasHabitHeatmapEligibleActivity(result)
    ).toBe(true);

    expect(
      hasHabitHeatmapCompletedActivity(result)
    ).toBe(true);
  });

  it("keeps summary totals consistent with individual days", () => {
    const result = calculateHabitCompletionHeatmap(
      createInput({
        records: [
          createTestHabitRecord({
            dateKey: TEST_START_DATE,
            value: 1,
          }),
        ],
      })
    );

    const fields = [
      "completedPeriods",
      "missedPeriods",
      "pendingPeriods",
      "excludedPeriods",
      "eligiblePeriods",
    ] as const;

    for (const field of fields) {
      expect(result[field]).toBe(
        result.days.reduce(
          (total, day) => total + day[field],
          0
        )
      );
    }
  });

  it("does not mutate historical input data", () => {
    const input = createInput({
      records: [
        createTestHabitRecord({
          dateKey: TEST_START_DATE,
          value: 1,
        }),
      ],
    });

    const original = structuredClone(input);

    Object.freeze(input.habits);
    Object.freeze(input.revisions);
    Object.freeze(input.records);

    for (const habit of input.habits) {
      Object.freeze(habit);
    }

    for (const revision of input.revisions) {
      Object.freeze(revision);
    }

    for (const record of input.records) {
      Object.freeze(record);
    }

    Object.freeze(input);

    calculateHabitCompletionHeatmap(input);

    expect(input).toEqual(original);
  });
});