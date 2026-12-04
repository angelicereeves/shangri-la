import { describe, expect, it } from "vitest";

import {
  resolveHabitStreakPeriods,
  calculateHabitStreaks,
} from "./streaks";

import {
  calculateHabitStatistics,
} from "./statistics";

import {
  TEST_HABIT_ID,
  createTestHabitRevision,
  createTestHabitRecord,
  createWeeklyFrequencyHabitFixture,
  createWeeklyTotalHabitFixture,
} from "../testing/fixtures";

import type {
  HabitRecord,
  HabitRevision,
} from "@/types/habits";

/* =========================================================
   Shared fixtures
========================================================= */

const WEEK_START = "2026-11-30";
const WEEK_END = "2026-12-06";
const NEXT_WEEK = "2026-12-07";

const WEEK_DATES = [
  "2026-11-30",
  "2026-12-01",
  "2026-12-02",
  "2026-12-03",
  "2026-12-04",
  "2026-12-05",
  "2026-12-06",
];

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

function createInput(
  revision: HabitRevision,
  records: HabitRecord[] = [],
  startDate = WEEK_START,
  endDate = WEEK_END,
  today = NEXT_WEEK
) {
  return {
    habitId: TEST_HABIT_ID,
    revisions: [revision],
    records,
    startDate,
    endDate,
    today,
  };
}

/* =========================================================
   Weekly frequency finalization
========================================================= */

describe("Weekly frequency finalization", () => {
  const { revision } =
    createWeeklyFrequencyHabitFixture(3);

  it("finalizes a historical report ending on Sunday", () => {
    const periods =
      resolveHabitStreakPeriods(
        createInput(revision)
      );

    expect(periods).toHaveLength(1);
    expect(periods[0].status).toBe("missed");
  });

  it("does not finalize a week while Sunday is still current", () => {
    const periods =
      resolveHabitStreakPeriods(
        createInput(
          revision,
          [],
          WEEK_START,
          WEEK_END,
          WEEK_END
        )
      );

    expect(periods[0].status).toBe("pending");
  });

  it("does not finalize a historical report ending midweek", () => {
    const periods =
      resolveHabitStreakPeriods(
        createInput(
          revision,
          [],
          WEEK_START,
          "2026-12-03"
        )
      );

    expect(periods[0].status).toBe("pending");
  });

  it("recognizes completed targets before finalization", () => {
    const periods =
      resolveHabitStreakPeriods(
        createInput(
          revision,
          createRecords(WEEK_DATES.slice(0, 3)),
          WEEK_START,
          "2026-12-02",
          "2026-12-02"
        )
      );

    expect(periods[0].status).toBe("completed");
  });

  it("excludes an unsuccessful report starting midweek", () => {
    const periods =
      resolveHabitStreakPeriods(
        createInput(
          revision,
          [],
          "2026-12-03"
        )
      );

    expect(periods[0].status).toBe("excluded");
  });

  it("does not count records after the reporting cutoff", () => {
    const periods =
      resolveHabitStreakPeriods(
        createInput(
          revision,
          createRecords([
            "2026-11-30",
            "2026-12-01",
            "2026-12-05",
          ]),
          WEEK_START,
          "2026-12-03"
        )
      );

    expect(periods[0].status).toBe("pending");
  });

  it("includes a finalized missed week in statistics", () => {
    const statistics =
      calculateHabitStatistics(
        createInput(revision)
      );

    expect(statistics.eligiblePeriods).toBe(1);
    expect(statistics.missedPeriods).toBe(1);
    expect(statistics.completedPeriods).toBe(0);
    expect(statistics.completionRate).toBe(0);
  });

  it("excludes an unfinished week from completion rates", () => {
    const statistics =
      calculateHabitStatistics(
        createInput(
          revision,
          [],
          WEEK_START,
          WEEK_END,
          WEEK_END
        )
      );

    expect(statistics.eligiblePeriods).toBe(0);
    expect(statistics.completionRate).toBeNull();
  });
});

/* =========================================================
   Partial habit lifespans
========================================================= */

describe("Partial weekly lifespan finalization", () => {
  const revision = createTestHabitRevision({
    startDate: "2026-12-03",
    effectiveFrom: "2026-12-03",
    recurrence: {
      type: "weekly-frequency",
      targetDays: 3,
      weekStartsOn: "monday",
    },
  });

  it("excludes an unsuccessful finalized starting week", () => {
    const periods =
      resolveHabitStreakPeriods(
        createInput(
          revision,
          [],
          "2026-12-03"
        )
      );

    expect(periods[0].status).toBe("excluded");
  });

  it("preserves pending status before the starting week ends", () => {
    const periods =
      resolveHabitStreakPeriods(
        createInput(
          revision,
          [],
          "2026-12-03",
          WEEK_END,
          WEEK_END
        )
      );

    expect(periods[0].status).toBe("pending");
  });

  it("counts a successful partial starting week", () => {
    const streaks =
      calculateHabitStreaks(
        createInput(
          revision,
          createRecords([
            "2026-12-03",
            "2026-12-04",
            "2026-12-05",
          ]),
          "2026-12-03"
        )
      );

    expect(streaks.current).toBe(1);
    expect(streaks.longest).toBe(1);
  });

  it("excludes a finalized unsuccessful partial ending week", () => {
    const endingRevision =
      createTestHabitRevision({
        endDate: "2026-12-03",
        recurrence: {
          type: "weekly-frequency",
          targetDays: 3,
          weekStartsOn: "monday",
        },
      });

    const periods =
      resolveHabitStreakPeriods(
        createInput(endingRevision)
      );

    expect(periods[0].status).toBe("excluded");
  });
});

/* =========================================================
   Weekly cumulative finalization
========================================================= */

describe("Weekly cumulative finalization", () => {
  const { revision } =
    createWeeklyTotalHabitFixture(150);

  it("finalizes an unsuccessful cumulative week", () => {
    const periods =
      resolveHabitStreakPeriods(
        createInput(
          revision,
          createRecords(
            WEEK_DATES.slice(0, 2),
            50
          )
        )
      );

    expect(periods[0].status).toBe("missed");
  });

  it("recognizes cumulative success before the week ends", () => {
    const periods =
      resolveHabitStreakPeriods(
        createInput(
          revision,
          createRecords(
            WEEK_DATES.slice(0, 3),
            50
          ),
          WEEK_START,
          "2026-12-02",
          "2026-12-02"
        )
      );

    expect(periods[0].status).toBe("completed");
  });
});

/* =========================================================
   Weekly limit finalization
========================================================= */

describe("Weekly limit finalization", () => {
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

  const records =
    createRecords(WEEK_DATES, 0);

  it("recognizes a finalized limit week when the report ends on Sunday", () => {
    const periods =
      resolveHabitStreakPeriods(
        createInput(revision, records)
      );

    expect(periods[0].status).toBe("completed");
  });

  it("does not finalize a limit week on Sunday itself", () => {
    const periods =
      resolveHabitStreakPeriods(
        createInput(
          revision,
          records,
          WEEK_START,
          WEEK_END,
          WEEK_END
        )
      );

    expect(periods[0].status).toBe("pending");
  });

  it("does not finalize a limit week from a truncated report", () => {
    const periods =
      resolveHabitStreakPeriods(
        createInput(
          revision,
          records,
          WEEK_START,
          "2026-12-03"
        )
      );

    expect(periods[0].status).toBe("pending");
  });

  it("requires explicit check-ins for every eligible day", () => {
    const periods =
      resolveHabitStreakPeriods(
        createInput(
          revision,
          records.slice(0, 6)
        )
      );

    expect(periods[0].status).toBe("missed");
  });

  it("marks a finalized exceeded limit as missed", () => {
    const exceededRecords = [
      ...records.slice(0, 6),
      createTestHabitRecord({
        dateKey: WEEK_END,
        value: 1,
      }),
    ];

    const periods =
      resolveHabitStreakPeriods(
        createInput(
          revision,
          exceededRecords
        )
      );

    expect(periods[0].status).toBe("missed");
  });

  it("includes finalized limit success in statistics", () => {
    const statistics =
      calculateHabitStatistics(
        createInput(revision, records)
      );

    expect(statistics.completedPeriods).toBe(1);
    expect(statistics.eligiblePeriods).toBe(1);
    expect(statistics.completionRate).toBe(100);
    expect(statistics.streaks.current).toBe(1);
  });

  it("does not use check-ins before the reporting start", () => {
    const periods =
      resolveHabitStreakPeriods(
        createInput(
          revision,
          records,
          "2026-12-03"
        )
      );

    expect(periods[0].status).toBe("excluded");
  });

  it("requires the reporting week to end even if the habit ends early", () => {
    const endingRevision =
      createTestHabitRevision({
        ...revision,
        endDate: "2026-12-03",
      });

    const periods =
      resolveHabitStreakPeriods(
        createInput(
          endingRevision,
          records,
          WEEK_START,
          "2026-12-03"
        )
      );

    expect(periods[0].status).toBe("pending");
  });
});

/* =========================================================
   Alternative regional week boundaries
========================================================= */

describe("Regional weekly finalization", () => {
  const revision = createTestHabitRevision({
    startDate: "2026-11-29",
    effectiveFrom: "2026-11-29",
    recurrence: {
      type: "weekly-frequency",
      targetDays: 3,
      weekStartsOn: "sunday",
    },
  });

  it("finalizes a Sunday-start week after Saturday", () => {
    const periods =
      resolveHabitStreakPeriods(
        createInput(
          revision,
          [],
          "2026-11-29",
          "2026-12-05",
          "2026-12-06"
        )
      );

    expect(periods[0].status).toBe("missed");
  });

  it("does not finalize a Sunday-start week on Saturday", () => {
    const periods =
      resolveHabitStreakPeriods(
        createInput(
          revision,
          [],
          "2026-11-29",
          "2026-12-05",
          "2026-12-05"
        )
      );

    expect(periods[0].status).toBe("pending");
  });
});