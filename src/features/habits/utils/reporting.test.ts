import {
  describe,
  expect,
  it,
} from "vitest";

import {
  calculateHabitStreaks,
  resolveHabitStreakPeriods,
} from "./streaks";

import {
  calculateHabitStatistics,
} from "./statistics";

import {
  TEST_HABIT_ID,
  createTestHabitRecord,
  createTestHabitRevision,
  createWeeklyFrequencyHabitFixture,
  createWeeklyTotalHabitFixture,
} from "../testing/fixtures";

import type {
  HabitRecord,
  HabitRevision,
} from "@/types/habits";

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

function createReportingInput(
  revision: HabitRevision,
  records: HabitRecord[],
  startDate: string,
  endDate: string,
  today = "2026-12-14"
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
   Historical reporting boundaries
========================================================= */

describe("Historical weekly reporting boundaries", () => {
  const { revision } =
    createWeeklyFrequencyHabitFixture(3);

  it("excludes records after the reporting end date", () => {
    const input = createReportingInput(
      revision,
      createRecords([
        "2026-11-30",
        "2026-12-01",
        "2026-12-04",
      ]),
      "2026-11-30",
      "2026-12-02"
    );

    const streaks =
      calculateHabitStreaks(input);

    const statistics =
      calculateHabitStatistics(input);

    expect(streaks.current).toBe(0);

    expect(statistics.completedPeriods)
      .toBe(0);

    expect(statistics.totalRecords)
      .toBe(2);
  });

  it("excludes records before the reporting start date", () => {
    const input = createReportingInput(
      revision,
      createRecords([
        "2026-11-30",
        "2026-12-01",
        "2026-12-04",
      ]),
      "2026-12-03",
      "2026-12-06"
    );

    const streaks =
      calculateHabitStreaks(input);

    const statistics =
      calculateHabitStatistics(input);

    expect(streaks.current).toBe(0);

    expect(statistics.completedPeriods)
      .toBe(0);

    expect(statistics.totalRecords)
      .toBe(1);
  });

  it("counts a weekly target completed within a partial range", () => {
    const input = createReportingInput(
      revision,
      createRecords([
        "2026-12-02",
        "2026-12-03",
        "2026-12-04",
      ]),
      "2026-12-02",
      "2026-12-04"
    );

    const statistics =
      calculateHabitStatistics(input);

    expect(statistics.completedPeriods)
      .toBe(1);

    expect(statistics.completionRate)
      .toBe(100);

    expect(statistics.streaks.current)
      .toBe(1);
  });

  it("does not mark a truncated historical week as missed", () => {
    const input = createReportingInput(
      revision,
      [],
      "2026-11-30",
      "2026-12-02"
    );

    const periods =
      resolveHabitStreakPeriods(input);

    expect(periods).toHaveLength(1);

    expect(periods[0].status)
      .toBe("pending");
  });

  it("excludes an unsuccessful week truncated at its beginning", () => {
    const input = createReportingInput(
      revision,
      [],
      "2026-12-03",
      "2026-12-07"
    );

    const periods =
      resolveHabitStreakPeriods(input);

    expect(periods[0].status)
      .toBe("excluded");
  });

  it("marks a full unsuccessful historical week as missed", () => {
    const input = createReportingInput(
      revision,
      [],
      "2026-11-30",
      "2026-12-07"
    );

    const periods =
      resolveHabitStreakPeriods(input);

    expect(periods[0].status)
      .toBe("missed");
  });

  it("restricts resolved period boundaries to the reporting range", () => {
    const input = createReportingInput(
      revision,
      [],
      "2026-12-02",
      "2026-12-04"
    );

    const periods =
      resolveHabitStreakPeriods(input);

    expect(periods).toHaveLength(1);

    expect(periods[0].startDate)
      .toBe("2026-12-02");

    expect(periods[0].endDate)
      .toBe("2026-12-04");
  });

  it("never reports completion dates beyond the selected range", () => {
    const input = createReportingInput(
      revision,
      createRecords([
        "2026-11-30",
        "2026-12-01",
        "2026-12-02",
      ]),
      "2026-11-30",
      "2026-12-02"
    );

    const streaks =
      calculateHabitStreaks(input);

    expect(streaks.current).toBe(1);

    expect(streaks.lastCompletedDate)
      .toBe("2026-12-02");
  });

  it("returns no periods for entirely future ranges", () => {
    const input = createReportingInput(
      revision,
      [],
      "2026-12-20",
      "2026-12-25"
    );

    expect(
      resolveHabitStreakPeriods(input)
    ).toEqual([]);

    expect(
      calculateHabitStreaks(input).current
    ).toBe(0);
  });
});

/* =========================================================
   Weekly cumulative reporting
========================================================= */

describe("Weekly cumulative reporting boundaries", () => {
  const { revision } =
    createWeeklyTotalHabitFixture(150);

  it("does not use later contributions to complete earlier reports", () => {
    const input = createReportingInput(
      revision,
      createRecords([
        "2026-11-30",
        "2026-12-01",
        "2026-12-04",
      ], 50),
      "2026-11-30",
      "2026-12-02"
    );

    const statistics =
      calculateHabitStatistics(input);

    expect(statistics.totalValue)
      .toBe(100);

    expect(statistics.completedPeriods)
      .toBe(0);

    expect(statistics.streaks.current)
      .toBe(0);
  });

  it("does not use earlier contributions outside the reporting range", () => {
    const input = createReportingInput(
      revision,
      createRecords([
        "2026-11-30",
        "2026-12-01",
        "2026-12-04",
      ], 50),
      "2026-12-03",
      "2026-12-06"
    );

    const statistics =
      calculateHabitStatistics(input);

    expect(statistics.totalValue)
      .toBe(50);

    expect(statistics.completedPeriods)
      .toBe(0);
  });

  it("counts cumulative targets achieved entirely within the range", () => {
    const input = createReportingInput(
      revision,
      createRecords([
        "2026-12-02",
        "2026-12-03",
      ], 75),
      "2026-12-02",
      "2026-12-04"
    );

    const statistics =
      calculateHabitStatistics(input);

    expect(statistics.totalValue)
      .toBe(150);

    expect(statistics.completedPeriods)
      .toBe(1);

    expect(statistics.streaks.current)
      .toBe(1);
  });
});

/* =========================================================
   Weekly limit reporting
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

  const records = createRecords([
    "2026-11-30",
    "2026-12-01",
    "2026-12-02",
    "2026-12-03",
    "2026-12-04",
    "2026-12-05",
    "2026-12-06",
  ], 0);

  it("does not declare weekly abstinence from a truncated report", () => {
    const input = createReportingInput(
      revision,
      records,
      "2026-11-30",
      "2026-12-03"
    );

    const statistics =
      calculateHabitStatistics(input);

    expect(statistics.totalRecords)
      .toBe(4);

    expect(statistics.completedPeriods)
      .toBe(0);
  });

  it("does not use earlier check-ins outside the reporting range", () => {
    const input = createReportingInput(
      revision,
      records,
      "2026-12-03",
      "2026-12-07"
    );

    const statistics =
      calculateHabitStatistics(input);

    expect(statistics.completedPeriods)
      .toBe(0);
  });

  it("recognizes a fully recorded finalized weekly limit", () => {
    const input = createReportingInput(
      revision,
      records,
      "2026-11-30",
      "2026-12-07"
    );

    const statistics =
      calculateHabitStatistics(input);

    expect(statistics.completedPeriods)
      .toBe(1);

    expect(statistics.streaks.current)
      .toBe(1);
  });
});

/* =========================================================
   Daily reporting boundaries
========================================================= */

describe("Daily reporting boundaries", () => {
  const revision = createTestHabitRevision();

  it("does not count daily completions outside the selected range", () => {
    const input = createReportingInput(
      revision,
      createRecords([
        "2026-11-30",
        "2026-12-01",
        "2026-12-02",
        "2026-12-03",
        "2026-12-04",
      ]),
      "2026-12-02",
      "2026-12-03"
    );

    const statistics =
      calculateHabitStatistics(input);

    expect(statistics.totalRecords)
      .toBe(2);

    expect(statistics.completedPeriods)
      .toBe(2);

    expect(statistics.streaks.current)
      .toBe(2);
  });

  it("excludes future daily records", () => {
    const input = createReportingInput(
      revision,
      createRecords([
        "2026-12-04",
        "2026-12-05",
      ]),
      "2026-12-04",
      "2026-12-06",
      "2026-12-04"
    );

    const statistics =
      calculateHabitStatistics(input);

    expect(statistics.totalRecords)
      .toBe(1);

    expect(statistics.completedPeriods)
      .toBe(1);
  });
});