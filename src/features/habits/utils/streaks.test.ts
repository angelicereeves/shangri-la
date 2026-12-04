import { describe, expect, it } from "vitest";

import {
  createEmptyHabitStreaks,
  getHabitStreakUnit,
  resolveHabitStreakPeriods,
  calculateStreaksFromPeriods,
  calculateHabitStreaks,
} from "./streaks";

import type {
  HabitStreakPeriod,
} from "./streaks";

import type {
  HabitRevision,
  HabitRecord,
} from "@/types/habits";

import {
  TEST_HABIT_ID,
  TEST_START_DATE,
  TEST_TODAY,
  createTestHabitRevision,
  createTestHabitRecord,
  createQuantityHabitFixture,
  createLimitHabitFixture,
  createWeeklyFrequencyHabitFixture,
  createWeeklyTotalHabitFixture,
} from "../testing/fixtures";

/* =========================================================
   Shared helpers
========================================================= */

function createRecords(
  dates: string[],
  value = 1
): HabitRecord[] {
  return dates.map((dateKey) =>
    createTestHabitRecord({
      dateKey,
      value,
    })
  );
}

function calculateStreaks(
  revisions: HabitRevision[],
  records: HabitRecord[] = [],
  startDate = TEST_START_DATE,
  endDate = TEST_TODAY,
  today = TEST_TODAY
) {
  return calculateHabitStreaks({
    habitId: TEST_HABIT_ID,
    revisions,
    records,
    startDate,
    endDate,
    today,
  });
}

function createDailyPeriod(
  dateKey: string,
  status: HabitStreakPeriod["status"]
): HabitStreakPeriod {
  return {
    startDate: dateKey,
    endDate: dateKey,
    unit: "days",
    status,
  };
}

/* =========================================================
   Empty streaks
========================================================= */

describe("Empty habit streaks", () => {
  it("creates empty daily streaks", () => {
    expect(createEmptyHabitStreaks()).toEqual({
      unit: "days",
      current: 0,
      longest: 0,
      lastCompletedDate: null,
    });
  });

  it("creates empty weekly streaks", () => {
    expect(
      createEmptyHabitStreaks("weeks")
    ).toEqual({
      unit: "weeks",
      current: 0,
      longest: 0,
      lastCompletedDate: null,
    });
  });
});

/* =========================================================
   Streak units
========================================================= */

describe("Habit streak units", () => {
  it("uses days for daily habits", () => {
    expect(
      getHabitStreakUnit(
        createTestHabitRevision()
      )
    ).toBe("days");
  });

  it("uses days for selected weekday habits", () => {
    const revision = createTestHabitRevision({
      recurrence: {
        type: "selected-days",
        days: ["monday", "friday"],
      },
    });

    expect(
      getHabitStreakUnit(revision)
    ).toBe("days");
  });

  it("uses weeks for weekly frequency habits", () => {
    const { revision } =
      createWeeklyFrequencyHabitFixture();

    expect(
      getHabitStreakUnit(revision)
    ).toBe("weeks");
  });

  it("uses weeks for cumulative weekly habits", () => {
    const { revision } =
      createWeeklyTotalHabitFixture();

    expect(
      getHabitStreakUnit(revision)
    ).toBe("weeks");
  });
});

/* =========================================================
   Streak period calculations
========================================================= */

describe("Streak calculation from periods", () => {
  it("returns empty streaks for no periods", () => {
    expect(
      calculateStreaksFromPeriods([], "days")
    ).toEqual(
      createEmptyHabitStreaks("days")
    );
  });

  it("counts consecutive completed periods", () => {
    const periods = [
      createDailyPeriod(
        "2026-12-01",
        "completed"
      ),
      createDailyPeriod(
        "2026-12-02",
        "completed"
      ),
      createDailyPeriod(
        "2026-12-03",
        "completed"
      ),
    ];

    const streaks =
      calculateStreaksFromPeriods(
        periods,
        "days"
      );

    expect(streaks.current).toBe(3);
    expect(streaks.longest).toBe(3);

    expect(streaks.lastCompletedDate).toBe(
      "2026-12-03"
    );
  });

  it("resets the current streak after a missed period", () => {
    const periods = [
      createDailyPeriod(
        "2026-12-01",
        "completed"
      ),
      createDailyPeriod(
        "2026-12-02",
        "completed"
      ),
      createDailyPeriod(
        "2026-12-03",
        "missed"
      ),
    ];

    const streaks =
      calculateStreaksFromPeriods(
        periods,
        "days"
      );

    expect(streaks.current).toBe(0);
    expect(streaks.longest).toBe(2);

    expect(streaks.lastCompletedDate).toBe(
      "2026-12-02"
    );
  });

  it("starts a new streak after a missed period", () => {
    const periods = [
      createDailyPeriod(
        "2026-12-01",
        "completed"
      ),
      createDailyPeriod(
        "2026-12-02",
        "completed"
      ),
      createDailyPeriod(
        "2026-12-03",
        "missed"
      ),
      createDailyPeriod(
        "2026-12-04",
        "completed"
      ),
    ];

    const streaks =
      calculateStreaksFromPeriods(
        periods,
        "days"
      );

    expect(streaks.current).toBe(1);
    expect(streaks.longest).toBe(2);
  });

  it("does not break streaks for pending periods", () => {
    const periods = [
      createDailyPeriod(
        "2026-12-01",
        "completed"
      ),
      createDailyPeriod(
        "2026-12-02",
        "completed"
      ),
      createDailyPeriod(
        "2026-12-03",
        "pending"
      ),
    ];

    const streaks =
      calculateStreaksFromPeriods(
        periods,
        "days"
      );

    expect(streaks.current).toBe(2);
    expect(streaks.longest).toBe(2);
  });

  it("does not break streaks for excluded periods", () => {
    const periods = [
      createDailyPeriod(
        "2026-12-01",
        "completed"
      ),
      createDailyPeriod(
        "2026-12-02",
        "excluded"
      ),
      createDailyPeriod(
        "2026-12-03",
        "completed"
      ),
    ];

    const streaks =
      calculateStreaksFromPeriods(
        periods,
        "days"
      );

    expect(streaks.current).toBe(2);
    expect(streaks.longest).toBe(2);
  });

  it("handles unordered streak periods", () => {
    const periods = [
      createDailyPeriod(
        "2026-12-03",
        "completed"
      ),
      createDailyPeriod(
        "2026-12-01",
        "completed"
      ),
      createDailyPeriod(
        "2026-12-02",
        "missed"
      ),
    ];

    const streaks =
      calculateStreaksFromPeriods(
        periods,
        "days"
      );

    expect(streaks.current).toBe(1);
    expect(streaks.longest).toBe(1);
  });

  it("does not mutate the original period array", () => {
    const first = createDailyPeriod(
      "2026-12-03",
      "completed"
    );

    const second = createDailyPeriod(
      "2026-12-01",
      "completed"
    );

    const periods = [first, second];

    calculateStreaksFromPeriods(
      periods,
      "days"
    );

    expect(periods).toEqual([
      first,
      second,
    ]);
  });
});

/* =========================================================
   Daily habit streaks
========================================================= */

describe("Daily habit streaks", () => {
  const revision = createTestHabitRevision();

  it("returns zero when no habits have been completed", () => {
    const streaks = calculateStreaks([
      revision,
    ]);

    expect(streaks.current).toBe(0);
    expect(streaks.longest).toBe(0);
    expect(streaks.lastCompletedDate).toBeNull();
  });

  it("counts a single completed day", () => {
    const streaks = calculateStreaks(
      [revision],
      createRecords([TEST_TODAY])
    );

    expect(streaks.current).toBe(1);
    expect(streaks.longest).toBe(1);
  });

  it("counts consecutive successful days", () => {
    const streaks = calculateStreaks(
      [revision],
      createRecords([
        "2026-11-30",
        "2026-12-01",
        "2026-12-02",
        "2026-12-03",
        "2026-12-04",
      ])
    );

    expect(streaks.current).toBe(5);
    expect(streaks.longest).toBe(5);
  });

  it("preserves yesterday's streak while today remains pending", () => {
    const streaks = calculateStreaks(
      [revision],
      createRecords([
        "2026-11-30",
        "2026-12-01",
        "2026-12-02",
        "2026-12-03",
      ])
    );

    expect(streaks.current).toBe(4);
    expect(streaks.longest).toBe(4);

    expect(streaks.lastCompletedDate).toBe(
      "2026-12-03"
    );
  });

  it("breaks a streak after a missed historical day", () => {
    const streaks = calculateStreaks(
      [revision],
      createRecords([
        "2026-11-30",
        "2026-12-01",
        "2026-12-02",
      ])
    );

    expect(streaks.current).toBe(0);
    expect(streaks.longest).toBe(3);
  });

  it("preserves the longest streak after a new streak begins", () => {
    const streaks = calculateStreaks(
      [revision],
      createRecords([
        "2026-11-30",
        "2026-12-01",
        "2026-12-02",
        "2026-12-04",
      ])
    );

    expect(streaks.current).toBe(1);
    expect(streaks.longest).toBe(3);
  });

  it("does not count future records", () => {
    const streaks = calculateStreaks(
      [revision],
      createRecords([
        "2026-12-04",
        "2026-12-05",
        "2026-12-06",
      ]),
      TEST_START_DATE,
      "2026-12-06",
      TEST_TODAY
    );

    expect(streaks.current).toBe(1);
    expect(streaks.longest).toBe(1);
  });

  it("ignores records belonging to other habits", () => {
    const record = createTestHabitRecord({
      habitId: "another-habit",
      dateKey: TEST_TODAY,
    });

    const streaks = calculateStreaks(
      [revision],
      [record]
    );

    expect(streaks.current).toBe(0);
    expect(streaks.longest).toBe(0);
  });
});

/* =========================================================
   Selected weekday streaks
========================================================= */

describe("Selected weekday habit streaks", () => {
  const revision = createTestHabitRevision({
    recurrence: {
      type: "selected-days",
      days: [
        "monday",
        "wednesday",
        "friday",
      ],
    },
  });

  it("preserves streaks across unscheduled weekdays", () => {
    const streaks = calculateStreaks(
      [revision],
      createRecords([
        "2026-11-30",
        "2026-12-02",
        "2026-12-04",
      ])
    );

    expect(streaks.current).toBe(3);
    expect(streaks.longest).toBe(3);
  });

  it("breaks streaks when a scheduled day is missed", () => {
    const streaks = calculateStreaks(
      [revision],
      createRecords([
        "2026-11-30",
        "2026-12-04",
      ])
    );

    expect(streaks.current).toBe(1);
    expect(streaks.longest).toBe(1);
  });

  it("preserves streaks while the next scheduled day is pending", () => {
    const streaks = calculateStreaks(
      [revision],
      createRecords([
        "2026-11-30",
        "2026-12-02",
      ])
    );

    expect(streaks.current).toBe(2);
    expect(streaks.longest).toBe(2);
  });
});

/* =========================================================
   Quantity habit streaks
========================================================= */

describe("Quantity habit streaks", () => {
  const { revision } =
    createQuantityHabitFixture(10);

  it("counts days meeting or exceeding the target", () => {
    const records = [
      createTestHabitRecord({
        dateKey: "2026-12-02",
        value: 10,
      }),
      createTestHabitRecord({
        dateKey: "2026-12-03",
        value: 20,
      }),
      createTestHabitRecord({
        dateKey: "2026-12-04",
        value: 15,
      }),
    ];

    const streaks = calculateStreaks(
      [revision],
      records
    );

    expect(streaks.current).toBe(3);
    expect(streaks.longest).toBe(3);
  });

  it("breaks a streak after insufficient historical progress", () => {
    const records = [
      createTestHabitRecord({
        dateKey: "2026-12-01",
        value: 10,
      }),
      createTestHabitRecord({
        dateKey: "2026-12-02",
        value: 10,
      }),
      createTestHabitRecord({
        dateKey: "2026-12-03",
        value: 5,
      }),
    ];

    const streaks = calculateStreaks(
      [revision],
      records
    );

    expect(streaks.current).toBe(0);
    expect(streaks.longest).toBe(2);
  });

  it("preserves a streak while today's progress is incomplete", () => {
    const records = [
      createTestHabitRecord({
        dateKey: "2026-12-02",
        value: 10,
      }),
      createTestHabitRecord({
        dateKey: "2026-12-03",
        value: 10,
      }),
      createTestHabitRecord({
        dateKey: "2026-12-04",
        value: 5,
      }),
    ];

    const streaks = calculateStreaks(
      [revision],
      records
    );

    expect(streaks.current).toBe(2);
    expect(streaks.longest).toBe(2);
  });
});

/* =========================================================
   Limit habit streaks
========================================================= */

describe("Limit habit streaks", () => {
  const { revision } =
    createLimitHabitFixture();

  it("counts explicitly recorded zero values", () => {
    const streaks = calculateStreaks(
      [revision],
      createRecords(
        [
          "2026-12-02",
          "2026-12-03",
          "2026-12-04",
        ],
        0
      )
    );

    expect(streaks.current).toBe(3);
    expect(streaks.longest).toBe(3);
  });

  it("does not count missing records as abstinence", () => {
    const streaks = calculateStreaks([
      revision,
    ]);

    expect(streaks.current).toBe(0);
    expect(streaks.longest).toBe(0);
  });

  it("breaks a streak after exceeding a historical limit", () => {
    const records = [
      createTestHabitRecord({
        dateKey: "2026-12-01",
        value: 0,
      }),
      createTestHabitRecord({
        dateKey: "2026-12-02",
        value: 0,
      }),
      createTestHabitRecord({
        dateKey: "2026-12-03",
        value: 1,
      }),
    ];

    const streaks = calculateStreaks(
      [revision],
      records
    );

    expect(streaks.current).toBe(0);
    expect(streaks.longest).toBe(2);
  });
});

/* =========================================================
   Historical lifecycle streaks
========================================================= */

describe("Historical habit lifecycle streaks", () => {
  const original = createTestHabitRevision();

  const paused = createTestHabitRevision({
    id: "revision-paused",
    revisionNumber: 2,
    effectiveFrom: "2026-12-02",
    status: "paused",
  });

  const resumed = createTestHabitRevision({
    id: "revision-resumed",
    revisionNumber: 3,
    effectiveFrom: "2026-12-04",
    status: "active",
  });

  it("preserves a streak while a habit is paused", () => {
    const streaks = calculateStreaks(
      [original, paused],
      createRecords([
        "2026-11-30",
        "2026-12-01",
      ])
    );

    expect(streaks.current).toBe(2);
    expect(streaks.longest).toBe(2);
  });

  it("continues a streak when a paused habit resumes", () => {
    const records = [
      ...createRecords([
        "2026-11-30",
        "2026-12-01",
      ]),
      createTestHabitRecord({
        habitRevisionId: resumed.id,
        dateKey: "2026-12-04",
      }),
    ];

    const streaks = calculateStreaks(
      [
        original,
        paused,
        resumed,
      ],
      records
    );

    expect(streaks.current).toBe(3);
    expect(streaks.longest).toBe(3);
  });

  it("preserves historical streaks after archiving", () => {
    const archived = createTestHabitRevision({
      id: "revision-archived",
      revisionNumber: 2,
      effectiveFrom: "2026-12-02",
      status: "archived",
    });

    const streaks = calculateStreaks(
      [original, archived],
      createRecords([
        "2026-11-30",
        "2026-12-01",
      ])
    );

    expect(streaks.longest).toBe(2);
  });

  it("excludes dates before the habit begins", () => {
    const revision = createTestHabitRevision({
      startDate: "2026-12-03",
      effectiveFrom: "2026-12-03",
    });

    const streaks = calculateStreaks(
      [revision],
      createRecords([
        "2026-12-03",
        "2026-12-04",
      ])
    );

    expect(streaks.current).toBe(2);
    expect(streaks.longest).toBe(2);
  });
});

/* =========================================================
   Historical target changes
========================================================= */

describe("Streaks across historical target changes", () => {
  it("preserves successful days under earlier targets", () => {
    const { revision: original } =
      createQuantityHabitFixture(10);

    const updated = createTestHabitRevision({
      ...original,
      id: "revision-updated",
      revisionNumber: 2,
      effectiveFrom: "2026-12-03",
      tracking: {
        type: "quantity",
        target: 20,
        unit: "pages",
      },
    });

    const records = [
      ...createRecords(
        [
          "2026-11-30",
          "2026-12-01",
          "2026-12-02",
        ],
        10
      ),
      createTestHabitRecord({
        habitRevisionId: updated.id,
        dateKey: "2026-12-03",
        value: 20,
      }),
      createTestHabitRecord({
        habitRevisionId: updated.id,
        dateKey: "2026-12-04",
        value: 20,
      }),
    ];

    const streaks = calculateStreaks(
      [original, updated],
      records
    );

    expect(streaks.current).toBe(5);
    expect(streaks.longest).toBe(5);
  });
});

/* =========================================================
   Weekly frequency streaks
========================================================= */

describe("Weekly frequency habit streaks", () => {
  const { revision } =
    createWeeklyFrequencyHabitFixture(3);

  const firstWeekRecords = createRecords([
    "2026-11-30",
    "2026-12-01",
    "2026-12-02",
  ]);

  it("counts a successful current week", () => {
    const streaks = calculateStreaks(
      [revision],
      firstWeekRecords
    );

    expect(streaks.unit).toBe("weeks");
    expect(streaks.current).toBe(1);
    expect(streaks.longest).toBe(1);
  });

  it("counts consecutive successful weeks", () => {
    const records = [
      ...firstWeekRecords,
      ...createRecords([
        "2026-12-07",
        "2026-12-08",
        "2026-12-09",
      ]),
    ];

    const streaks = calculateStreaks(
      [revision],
      records,
      TEST_START_DATE,
      "2026-12-10",
      "2026-12-10"
    );

    expect(streaks.current).toBe(2);
    expect(streaks.longest).toBe(2);
  });

  it("preserves a streak during an unfinished week", () => {
    const streaks = calculateStreaks(
      [revision],
      firstWeekRecords,
      TEST_START_DATE,
      "2026-12-10",
      "2026-12-10"
    );

    expect(streaks.current).toBe(1);
    expect(streaks.longest).toBe(1);
  });

  it("breaks a streak after an unsuccessful finalized week", () => {
    const streaks = calculateStreaks(
      [revision],
      firstWeekRecords,
      TEST_START_DATE,
      "2026-12-14",
      "2026-12-14"
    );

    expect(streaks.current).toBe(0);
    expect(streaks.longest).toBe(1);
  });

  it("does not count individual completed days as weekly streaks", () => {
    const streaks = calculateStreaks(
      [revision],
      createRecords([
        "2026-11-30",
        "2026-12-01",
      ])
    );

    expect(streaks.current).toBe(0);
    expect(streaks.longest).toBe(0);
  });
});

/* =========================================================
   Weekly cumulative streaks
========================================================= */

describe("Weekly cumulative habit streaks", () => {
  const { revision } =
    createWeeklyTotalHabitFixture(150);

  it("counts weeks meeting the cumulative target", () => {
    const streaks = calculateStreaks(
      [revision],
      createRecords(
        [
          "2026-11-30",
          "2026-12-01",
          "2026-12-02",
        ],
        50
      )
    );

    expect(streaks.unit).toBe("weeks");
    expect(streaks.current).toBe(1);
    expect(streaks.longest).toBe(1);
  });

  it("does not count unfinished cumulative targets", () => {
    const streaks = calculateStreaks(
      [revision],
      createRecords(
        [
          "2026-11-30",
          "2026-12-01",
        ],
        50
      )
    );

    expect(streaks.current).toBe(0);
    expect(streaks.longest).toBe(0);
  });

  it("counts consecutive successful cumulative weeks", () => {
    const streaks = calculateStreaks(
      [revision],
      createRecords(
        [
          "2026-11-30",
          "2026-12-01",
          "2026-12-07",
          "2026-12-08",
        ],
        75
      ),
      TEST_START_DATE,
      "2026-12-10",
      "2026-12-10"
    );

    expect(streaks.current).toBe(2);
    expect(streaks.longest).toBe(2);
  });
});

/* =========================================================
   Partial weekly periods
========================================================= */

describe("Partial weekly streak periods", () => {
  const revision = createTestHabitRevision({
    startDate: "2026-12-03",
    effectiveFrom: "2026-12-03",
    recurrence: {
      type: "weekly-frequency",
      targetDays: 3,
      weekStartsOn: "monday",
    },
  });

  it("excludes an unsuccessful partial starting week", () => {
    const periods = resolveHabitStreakPeriods({
      habitId: TEST_HABIT_ID,
      revisions: [revision],
      records: [],
      startDate: "2026-12-03",
      endDate: "2026-12-06",
      today: "2026-12-07",
    });

    expect(periods).toHaveLength(1);

    expect(periods[0].status).toBe(
      "excluded"
    );
  });

  it("counts a successful partial starting week", () => {
    const streaks = calculateStreaks(
      [revision],
      createRecords([
        "2026-12-03",
        "2026-12-04",
        "2026-12-05",
      ]),
      "2026-12-03",
      "2026-12-06",
      "2026-12-07"
    );

    expect(streaks.current).toBe(1);
    expect(streaks.longest).toBe(1);
  });
});

/* =========================================================
   Streak period resolution
========================================================= */

describe("Habit streak period resolution", () => {
  it("resolves completed, missed and pending daily periods", () => {
    const revision = createTestHabitRevision();

    const periods = resolveHabitStreakPeriods({
      habitId: TEST_HABIT_ID,
      revisions: [revision],
      records: createRecords([
        "2026-12-01",
        "2026-12-03",
      ]),
      startDate: "2026-12-01",
      endDate: "2026-12-04",
      today: TEST_TODAY,
    });

    expect(
      periods.map((period) => period.status)
    ).toEqual([
      "completed",
      "missed",
      "completed",
      "pending",
    ]);
  });

  it("resolves only one period per tracking week", () => {
    const { revision } =
      createWeeklyFrequencyHabitFixture();

    const periods = resolveHabitStreakPeriods({
      habitId: TEST_HABIT_ID,
      revisions: [revision],
      records: [],
      startDate: "2026-11-30",
      endDate: "2026-12-06",
      today: "2026-12-06",
    });

    expect(periods).toHaveLength(1);

    expect(periods[0].unit).toBe("weeks");

    expect(periods[0].status).toBe(
      "pending"
    );
  });

  it("excludes future periods", () => {
    const revision = createTestHabitRevision();

    const periods = resolveHabitStreakPeriods({
      habitId: TEST_HABIT_ID,
      revisions: [revision],
      records: [],
      startDate: "2026-12-01",
      endDate: "2026-12-10",
      today: TEST_TODAY,
    });

    expect(periods).toHaveLength(4);
  });

  it("returns empty streaks when no revision exists", () => {
    const streaks = calculateStreaks([]);

    expect(streaks.current).toBe(0);
    expect(streaks.longest).toBe(0);
    expect(streaks.lastCompletedDate).toBeNull();
  });
});