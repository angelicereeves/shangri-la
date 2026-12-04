import { describe, expect, it } from "vitest";

import {
  calculateHabitCompletionTrend,
  getHabitCompletionTrendResolution,
  type HabitCompletionTrendInput,
} from "./completionTrends";

import {
  createTestHabit,
  createTestHabitRevision,
  createTestHabitRecord,
  TEST_START_DATE,
  TEST_TODAY,
} from "../testing/fixtures";

function createInput(
  overrides: Partial<HabitCompletionTrendInput> = {}
): HabitCompletionTrendInput {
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

/* =========================================================
   Resolution selection
========================================================= */

describe("Completion trend resolution", () => {
  it.each([1, 7, 30, 31])(
    "uses daily resolution for %i days",
    (days) => {
      expect(
        getHabitCompletionTrendResolution(days)
      ).toBe("daily");
    }
  );

  it.each([32, 60, 90])(
    "uses weekly resolution for %i days",
    (days) => {
      expect(
        getHabitCompletionTrendResolution(days)
      ).toBe("weekly");
    }
  );

  it.each([91, 180, 365, 366])(
    "uses monthly resolution for %i days",
    (days) => {
      expect(
        getHabitCompletionTrendResolution(days)
      ).toBe("monthly");
    }
  );

  it.each([
    0,
    -1,
    367,
    1.5,
    NaN,
    Infinity,
  ])("rejects invalid length %s", (days) => {
    expect(() =>
      getHabitCompletionTrendResolution(days)
    ).toThrow();
  });
});

/* =========================================================
   Daily trends
========================================================= */

describe("Daily completion trends", () => {
  it("creates one point per reporting date", () => {
    const result = calculateHabitCompletionTrend(
      createInput()
    );

    expect(result.resolution).toBe("daily");

    expect(
      result.points.map((point) => point.startDate)
    ).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
    ]);
  });

  it("counts completed daily periods", () => {
    const result = calculateHabitCompletionTrend(
      createInput({
        records: [
          createTestHabitRecord({
            dateKey: TEST_START_DATE,
            value: 1,
          }),
        ],
      })
    );

    expect(result.points[0]).toMatchObject({
      completedPeriods: 1,
      missedPeriods: 0,
      eligiblePeriods: 1,
      completionRate: 100,
    });
  });

  it("counts missed historical periods", () => {
    const result = calculateHabitCompletionTrend(
      createInput()
    );

    expect(result.points[0]).toMatchObject({
      completedPeriods: 0,
      missedPeriods: 1,
      eligiblePeriods: 1,
      completionRate: 0,
    });
  });

  it("excludes pending today from the denominator", () => {
    const result = calculateHabitCompletionTrend(
      createInput()
    );

    expect(result.points.at(-1)).toMatchObject({
      completedPeriods: 0,
      missedPeriods: 0,
      pendingPeriods: 1,
      eligiblePeriods: 0,
      completionRate: null,
    });
  });

  it("includes a completed check-in today", () => {
    const result = calculateHabitCompletionTrend(
      createInput({
        records: [
          createTestHabitRecord({
            dateKey: TEST_TODAY,
            value: 1,
          }),
        ],
      })
    );

    expect(result.points.at(-1)).toMatchObject({
      completedPeriods: 1,
      eligiblePeriods: 1,
      completionRate: 100,
    });
  });

  it("supports a single-day report", () => {
    const result = calculateHabitCompletionTrend(
      createInput({
        startDate: TEST_TODAY,
        endDate: TEST_TODAY,
      })
    );

    expect(result.points).toHaveLength(1);
    expect(result.points[0].startDate).toBe(
      TEST_TODAY
    );
    expect(result.points[0].endDate).toBe(
      TEST_TODAY
    );
  });
});

/* =========================================================
   Empty and unavailable data
========================================================= */

describe("Empty completion trends", () => {
  it("preserves the timeline without habits", () => {
    const result = calculateHabitCompletionTrend(
      createInput({
        habits: [],
        revisions: [],
        records: [],
      })
    );

    expect(result.points).toHaveLength(5);

    for (const point of result.points) {
      expect(point).toMatchObject({
        completedPeriods: 0,
        missedPeriods: 0,
        pendingPeriods: 0,
        excludedPeriods: 0,
        eligiblePeriods: 0,
        completionRate: null,
      });
    }
  });

  it("does not fabricate periods before habit creation", () => {
    const result = calculateHabitCompletionTrend(
      createInput({
        startDate: "2026-11-28",
      })
    );

    expect(result.points[0].completionRate).toBeNull();
    expect(result.points[1].completionRate).toBeNull();
    expect(result.points[0].eligiblePeriods).toBe(0);
    expect(result.points[1].eligiblePeriods).toBe(0);
  });

  it("excludes paused historical periods", () => {
    const revision = createTestHabitRevision({
      status: "paused",
    });

    const result = calculateHabitCompletionTrend(
      createInput({
        habits: [
          createTestHabit({
            status: "paused",
          }),
        ],
        revisions: [revision],
      })
    );

    for (const point of result.points) {
      expect(point.excludedPeriods).toBe(1);
      expect(point.eligiblePeriods).toBe(0);
      expect(point.completionRate).toBeNull();
    }
  });

  it("excludes archived historical periods", () => {
    const result = calculateHabitCompletionTrend(
      createInput({
        habits: [
          createTestHabit({
            status: "archived",
          }),
        ],
        revisions: [
          createTestHabitRevision({
            status: "archived",
          }),
        ],
      })
    );

    for (const point of result.points) {
      expect(point.eligiblePeriods).toBe(0);
      expect(point.completionRate).toBeNull();
    }
  });
});

/* =========================================================
   Multiple habits
========================================================= */

describe("Multiple-habit completion trends", () => {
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

  it("aggregates completed and missed periods", () => {
    const second = createSecondHabit();

    const result = calculateHabitCompletionTrend(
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

    expect(result.points[0]).toMatchObject({
      completedPeriods: 1,
      missedPeriods: 1,
      eligiblePeriods: 2,
      completionRate: 50,
    });
  });

  it("does not include paused habits in the denominator", () => {
    const second = createSecondHabit();

    const result = calculateHabitCompletionTrend(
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

    expect(result.points[0]).toMatchObject({
      completedPeriods: 1,
      excludedPeriods: 1,
      eligiblePeriods: 1,
      completionRate: 100,
    });
  });

  it("rejects duplicate habits", () => {
    expect(() =>
      calculateHabitCompletionTrend(
        createInput({
          habits: [
            createTestHabit(),
            createTestHabit(),
          ],
        })
      )
    ).toThrow(
      "Duplicate habit in completion trend dataset."
    );
  });
});

/* =========================================================
   Weekly chart intervals
========================================================= */

describe("Weekly completion trend intervals", () => {
  it("creates thirteen points for a 90-day report", () => {
    const result = calculateHabitCompletionTrend(
      createInput({
        startDate: "2026-09-06",
      })
    );

    expect(result.resolution).toBe("weekly");
    expect(result.points).toHaveLength(13);

    expect(result.points[0]).toMatchObject({
      startDate: "2026-09-06",
      endDate: "2026-09-12",
    });

    expect(result.points.at(-1)).toMatchObject({
      startDate: "2026-11-29",
      endDate: TEST_TODAY,
    });
  });

  it("clips the final weekly chart interval", () => {
    const result = calculateHabitCompletionTrend(
      createInput({
        startDate: "2026-11-03",
      })
    );

    expect(result.resolution).toBe("weekly");
    expect(result.points).toHaveLength(5);

    expect(result.points.at(-1)).toMatchObject({
      startDate: "2026-12-01",
      endDate: TEST_TODAY,
    });
  });

  it("aggregates daily results within a weekly interval", () => {
    const result = calculateHabitCompletionTrend(
      createInput({
        startDate: "2026-11-30",
        endDate: "2027-01-10",
        today: "2027-01-11",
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

    expect(result.resolution).toBe("weekly");

    expect(result.points[0]).toMatchObject({
      completedPeriods: 2,
      missedPeriods: 5,
      eligiblePeriods: 7,
    });

    expect(
      result.points[0].completionRate
    ).toBeCloseTo((2 / 7) * 100);
  });
});

/* =========================================================
   Monthly chart intervals
========================================================= */

describe("Monthly completion trend intervals", () => {
  it("supports a 365-day reporting period", () => {
    const result = calculateHabitCompletionTrend(
      createInput({
        startDate: "2025-12-05",
      })
    );

    expect(result.resolution).toBe("monthly");
    expect(result.points).toHaveLength(13);

    expect(result.points[0]).toMatchObject({
      startDate: "2025-12-05",
      endDate: "2025-12-31",
    });

    expect(result.points.at(-1)).toMatchObject({
      startDate: "2026-12-01",
      endDate: TEST_TODAY,
    });
  });

  it("handles leap-year February", () => {
    const result = calculateHabitCompletionTrend(
      createInput({
        habits: [],
        revisions: [],
        startDate: "2024-01-01",
        endDate: "2024-04-30",
      })
    );

    expect(result.resolution).toBe("monthly");

    expect(result.points[1]).toMatchObject({
      startDate: "2024-02-01",
      endDate: "2024-02-29",
    });
  });

  it("handles non-leap-year February", () => {
    const result = calculateHabitCompletionTrend(
      createInput({
        habits: [],
        revisions: [],
        startDate: "2025-01-01",
        endDate: "2025-04-30",
      })
    );

    expect(result.points[1]).toMatchObject({
      startDate: "2025-02-01",
      endDate: "2025-02-28",
    });
  });

  it("supports the maximum 366-day reporting period", () => {
    const result = calculateHabitCompletionTrend(
      createInput({
        habits: [],
        revisions: [],
        startDate: "2024-01-01",
        endDate: "2024-12-31",
      })
    );

    expect(result.resolution).toBe("monthly");
    expect(result.points).toHaveLength(12);
  });
});

/* =========================================================
   Weekly recurrence
========================================================= */

describe("Weekly habit completion trends", () => {
  const revision = createTestHabitRevision({
    recurrence: {
      type: "weekly-frequency",
      targetDays: 3,
      weekStartsOn: "monday",
    },
  });

  it("counts a successful week only once", () => {
    const result = calculateHabitCompletionTrend(
      createInput({
        revisions: [revision],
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

    const completedPeriods = result.points.reduce(
      (total, point) =>
        total + point.completedPeriods,
      0
    );

    expect(completedPeriods).toBe(1);

    expect(result.points.at(-1)).toMatchObject({
      completedPeriods: 1,
      eligiblePeriods: 1,
      completionRate: 100,
    });
  });

  it("does not count an unfinished weekly target as missed", () => {
    const result = calculateHabitCompletionTrend(
      createInput({
        revisions: [revision],
      })
    );

    expect(result.points.at(-1)).toMatchObject({
      pendingPeriods: 1,
      missedPeriods: 0,
      eligiblePeriods: 0,
      completionRate: null,
    });
  });

  it("counts an unsuccessful finalized week as missed", () => {
    const result = calculateHabitCompletionTrend(
      createInput({
        revisions: [revision],
        endDate: "2026-12-06",
        today: "2026-12-07",
      })
    );

    expect(result.points.at(-1)).toMatchObject({
      missedPeriods: 1,
      eligiblePeriods: 1,
      completionRate: 0,
    });
  });

  it("excludes an unsuccessful truncated starting week", () => {
    const result = calculateHabitCompletionTrend(
      createInput({
        revisions: [revision],
        startDate: "2026-12-03",
        endDate: "2026-12-06",
        today: "2026-12-07",
      })
    );

    expect(result.points.at(-1)).toMatchObject({
      excludedPeriods: 1,
      eligiblePeriods: 0,
      completionRate: null,
    });
  });
});

/* =========================================================
   Weekly limit regression — V-001
========================================================= */

describe("Weekly limit reporting boundaries", () => {
  const revision = createTestHabitRevision({
    tracking: {
      type: "limit",
      target: 0,
      unit: "items",
    },
    recurrence: {
      type: "weekly-total",
      weekStartsOn: "monday",
    },
  });

  const weekDates = [
    "2026-11-30",
    "2026-12-01",
    "2026-12-02",
    "2026-12-03",
    "2026-12-04",
    "2026-12-05",
    "2026-12-06",
  ];

  function createZeroRecords() {
    return weekDates.map((dateKey) =>
      createTestHabitRecord({
        dateKey,
        value: 0,
      })
    );
  }

  it("does not complete an unfinished weekly limit", () => {
    const result = calculateHabitCompletionTrend(
      createInput({
        revisions: [revision],
        records: createZeroRecords(),
        endDate: "2026-12-06",
        today: "2026-12-06",
      })
    );

    expect(result.points.at(-1)).toMatchObject({
      completedPeriods: 0,
      pendingPeriods: 1,
      eligiblePeriods: 0,
      completionRate: null,
    });
  });

  it("completes a finalized fully recorded weekly limit", () => {
    const result = calculateHabitCompletionTrend(
      createInput({
        revisions: [revision],
        records: createZeroRecords(),
        endDate: "2026-12-06",
        today: "2026-12-07",
      })
    );

    expect(result.points.at(-1)).toMatchObject({
      completedPeriods: 1,
      eligiblePeriods: 1,
      completionRate: 100,
    });
  });

  it("does not interpret missing records as abstinence", () => {
    const result = calculateHabitCompletionTrend(
      createInput({
        revisions: [revision],
        records: createZeroRecords().slice(0, 6),
        endDate: "2026-12-06",
        today: "2026-12-07",
      })
    );

    expect(result.points.at(-1)).toMatchObject({
      completedPeriods: 0,
      missedPeriods: 1,
      eligiblePeriods: 1,
      completionRate: 0,
    });
  });

  it("does not falsely complete a truncated starting week", () => {
    const result = calculateHabitCompletionTrend(
      createInput({
        revisions: [revision],
        records: createZeroRecords(),
        startDate: "2026-12-03",
        endDate: "2026-12-06",
        today: "2026-12-07",
      })
    );

    expect(result.points.at(-1)).toMatchObject({
      completedPeriods: 0,
      excludedPeriods: 1,
      eligiblePeriods: 0,
      completionRate: null,
    });
  });

  it("does not finalize a truncated ending week", () => {
    const result = calculateHabitCompletionTrend(
      createInput({
        revisions: [revision],
        records: createZeroRecords(),
        endDate: "2026-12-04",
        today: "2026-12-07",
      })
    );

    expect(result.points.at(-1)).toMatchObject({
      completedPeriods: 0,
      pendingPeriods: 1,
      eligiblePeriods: 0,
      completionRate: null,
    });
  });
});

/* =========================================================
   Reporting validation
========================================================= */

describe("Completion trend validation", () => {
  it("rejects reversed reporting dates", () => {
    expect(() =>
      calculateHabitCompletionTrend(
        createInput({
          startDate: TEST_TODAY,
          endDate: TEST_START_DATE,
        })
      )
    ).toThrow();
  });

  it("rejects future reporting dates", () => {
    expect(() =>
      calculateHabitCompletionTrend(
        createInput({
          endDate: "2026-12-05",
        })
      )
    ).toThrow();
  });

  it("rejects invalid calendar dates", () => {
    expect(() =>
      calculateHabitCompletionTrend(
        createInput({
          startDate: "2026-02-30",
        })
      )
    ).toThrow();
  });

  it("rejects reporting periods exceeding 366 days", () => {
    expect(() =>
      calculateHabitCompletionTrend(
        createInput({
          startDate: "2024-01-01",
        })
      )
    ).toThrow();
  });
});

/* =========================================================
   Immutability and calculation isolation
========================================================= */

describe("Completion trend calculation isolation", () => {
  it("does not mutate the input dataset", () => {
    const input = createInput({
      records: [
        createTestHabitRecord({
          dateKey: TEST_START_DATE,
          value: 1,
        }),
      ],
    });

    const original = structuredClone(input);

    calculateHabitCompletionTrend(input);

    expect(input).toEqual(original);
  });

  it("supports frozen input collections", () => {
    const input = createInput();

    expect(() =>
      calculateHabitCompletionTrend({
        ...input,
        habits: Object.freeze([...input.habits]),
        revisions: Object.freeze([...input.revisions]),
        records: Object.freeze([...input.records]),
      })
    ).not.toThrow();
  });

  it("returns independent results between calculations", () => {
    const input = createInput();

    const first = calculateHabitCompletionTrend(input);
    const second = calculateHabitCompletionTrend(input);

    first.points[0].completedPeriods = 999;

    expect(second.points[0].completedPeriods).toBe(0);
  });

  it("preserves denominator consistency", () => {
    const result = calculateHabitCompletionTrend(
      createInput({
        records: [
          createTestHabitRecord({
            dateKey: TEST_START_DATE,
            value: 1,
          }),
        ],
      })
    );

    for (const point of result.points) {
      expect(point.eligiblePeriods).toBe(
        point.completedPeriods +
          point.missedPeriods
      );

      if (point.eligiblePeriods === 0) {
        expect(point.completionRate).toBeNull();
      } else {
        expect(point.completionRate).toBeCloseTo(
          (point.completedPeriods /
            point.eligiblePeriods) *
            100
        );
      }
    }
  });
});