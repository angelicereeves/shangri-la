import { describe, expect, it } from "vitest";

import { HABIT_LIMITS } from "@/config/habits";

import {
  sharedHabitRecordConcurrencySchema,
  sharedHabitCurrentDaySchema,
  sharedHabitCurrentWeekSchema,
} from "./habits";

import type {
  SharedHabitCurrentDay,
  SharedHabitCurrentWeek,
} from "./habits";

/* =========================================================
   Fixtures
========================================================= */

function recordConcurrency() {
  return {
    version: 1,
    createdAt: "2026-12-29T08:00:00.000Z",
  };
}

function day(
  overrides: Partial<SharedHabitCurrentDay> = {},
): SharedHabitCurrentDay {
  return {
    dateKey: "2026-12-29",
    eligible: true,
    status: "pending",
    value: null,
    target: 8,
    progressPercentage: null,
    expectedRecord: null,
    recordEditable: true,
    ...overrides,
  };
}

function recordedDay(
  overrides: Partial<SharedHabitCurrentDay> = {},
): SharedHabitCurrentDay {
  return day({
    status: "in-progress",
    value: 4,
    progressPercentage: 50,
    expectedRecord: recordConcurrency(),
    ...overrides,
  });
}

function week(
  overrides: Partial<SharedHabitCurrentWeek> = {},
): SharedHabitCurrentWeek {
  return {
    weekStart: "2026-12-28",
    weekEnd: "2027-01-03",
    eligibleDays: 7,
    recordedDays: 2,
    completedDays: 1,
    totalValue: 12,
    target: 4,
    progressPercentage: 25,
    completed: false,
    finalized: false,
    ...overrides,
  };
}

/* =========================================================
   Record concurrency
========================================================= */

describe("shared Habit record concurrency", () => {
  it("preserves record concurrency", () => {
    expect(
      sharedHabitRecordConcurrencySchema.parse(
        recordConcurrency(),
      ),
    ).toEqual(recordConcurrency());
  });

  it("accepts the maximum safe version", () => {
    expect(
      sharedHabitRecordConcurrencySchema.safeParse({
        ...recordConcurrency(),
        version: Number.MAX_SAFE_INTEGER,
      }).success,
    ).toBe(true);
  });

  it.each([
    { version: 0 },
    { version: -1 },
    { version: 1.5 },
    { version: Number.MAX_SAFE_INTEGER + 1 },
    { version: "1" },
    { version: null },
    { version: undefined },
    { createdAt: "2026-12-29" },
    { createdAt: "invalid" },
    { createdAt: null },
    { createdAt: undefined },
    { updatedAt: "private" },
    { userId: "private" },
    { recordId: "private" },
    { revisionId: "private" },
  ])("rejects malformed concurrency %#", (changes) => {
    expect(
      sharedHabitRecordConcurrencySchema.safeParse({
        ...recordConcurrency(),
        ...changes,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Valid daily progress
========================================================= */

describe("shared Habit current-day progress", () => {
  it("accepts pending progress", () => {
    expect(
      sharedHabitCurrentDaySchema.parse(day()),
    ).toEqual(day());
  });

  it("accepts recorded partial progress", () => {
    expect(
      sharedHabitCurrentDaySchema.parse(recordedDay()),
    ).toEqual(recordedDay());
  });

  it("accepts completed progress", () => {
    const value = recordedDay({
      status: "completed",
      value: 8,
      progressPercentage: 100,
    });

    expect(
      sharedHabitCurrentDaySchema.parse(value),
    ).toEqual(value);
  });

  it("accepts zero-limit completion", () => {
    expect(
      sharedHabitCurrentDaySchema.safeParse(
        recordedDay({
          status: "completed",
          value: 0,
          target: 0,
          progressPercentage: 100,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts a weekly-total contribution", () => {
    expect(
      sharedHabitCurrentDaySchema.safeParse(
        recordedDay({
          target: null,
          progressPercentage: null,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts pending weekly-total progress", () => {
    expect(
      sharedHabitCurrentDaySchema.safeParse(
        day({
          target: null,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts noneditable recorded progress", () => {
    expect(
      sharedHabitCurrentDaySchema.safeParse(
        recordedDay({
          recordEditable: false,
        }),
      ).success,
    ).toBe(true);
  });

  it.each([
    "not-scheduled",
    "paused",
    "archived",
  ] as const)(
    "accepts ineligible status %s without a record",
    (status) => {
      expect(
        sharedHabitCurrentDaySchema.safeParse(
          day({
            eligible: false,
            status,
            target: null,
            recordEditable: false,
          }),
        ).success,
      ).toBe(true);
    },
  );

  it.each([
    "not-scheduled",
    "paused",
    "archived",
  ] as const)(
    "preserves existing records for ineligible status %s",
    (status) => {
      expect(
        sharedHabitCurrentDaySchema.safeParse(
          recordedDay({
            eligible: false,
            status,
            target: null,
            progressPercentage: null,
            recordEditable: false,
          }),
        ).success,
      ).toBe(true);
    },
  );

  it("accepts maximum individual record values", () => {
    expect(
      sharedHabitCurrentDaySchema.safeParse(
        recordedDay({
          status: "completed",
          value: HABIT_LIMITS.MAX_RECORD_VALUE,
          target: HABIT_LIMITS.MAX_TARGET,
          progressPercentage: 100,
        }),
      ).success,
    ).toBe(true);
  });
});

/* =========================================================
   Daily progress rejection
========================================================= */

describe("shared Habit current-day integrity", () => {
  it.each([
    { dateKey: "2026-02-29" },
    { dateKey: "2026-12-32" },
    { dateKey: null },
    { eligible: "true" },
    { eligible: null },
    { status: "unknown" },
    { status: "missed" },
    { status: "paused" },
    { status: "archived" },
    { status: "not-scheduled" },
    { value: -1 },
    { value: Infinity },
    { value: NaN },
    { value: "4" },
    { value: HABIT_LIMITS.MAX_RECORD_VALUE + 1 },
    { target: -1 },
    { target: Infinity },
    { target: HABIT_LIMITS.MAX_TARGET + 1 },
    { progressPercentage: -1 },
    { progressPercentage: 101 },
    { progressPercentage: Infinity },
    { progressPercentage: NaN },
    { progressPercentage: "50" },
    { recordEditable: "true" },
    { recordEditable: null },
    { expectedRecord: null },
    { expectedRecord: { version: 0 } },
    { status: "pending" },
    { target: null },
    { value: null },
    { eligible: false },
  ])("rejects invalid daily progress %#", (changes) => {
    expect(
      sharedHabitCurrentDaySchema.safeParse({
        ...recordedDay(),
        ...changes,
      }).success,
    ).toBe(false);
  });

  it("rejects concurrency without a recorded value", () => {
    expect(
      sharedHabitCurrentDaySchema.safeParse(
        day({
          expectedRecord: recordConcurrency(),
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects percentage without a recorded value", () => {
    expect(
      sharedHabitCurrentDaySchema.safeParse(
        day({
          progressPercentage: 0,
        }),
      ).success,
    ).toBe(false);
  });

  it.each([
    "completed",
    "in-progress",
  ] as const)(
    "rejects unrecorded status %s",
    (status) => {
      expect(
        sharedHabitCurrentDaySchema.safeParse(
          day({ status }),
        ).success,
      ).toBe(false);
    },
  );

  it("rejects an editable ineligible day", () => {
    expect(
      sharedHabitCurrentDaySchema.safeParse(
        day({
          eligible: false,
          status: "paused",
          target: null,
          recordEditable: true,
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects a target on an ineligible day", () => {
    expect(
      sharedHabitCurrentDaySchema.safeParse(
        day({
          eligible: false,
          status: "paused",
          recordEditable: false,
        }),
      ).success,
    ).toBe(false);
  });

  it("requires every projected daily field", () => {
    for (const field of Object.keys(day())) {
      const value = day();

      Reflect.deleteProperty(value, field);

      expect(
        sharedHabitCurrentDaySchema.safeParse(value)
          .success,
      ).toBe(false);
    }
  });
});

/* =========================================================
   Valid weekly progress
========================================================= */

describe("shared Habit current-week progress", () => {
  it("preserves weekly-frequency progress", () => {
    expect(
      sharedHabitCurrentWeekSchema.parse(week()),
    ).toEqual(week());
  });

  it("accepts a week crossing a year boundary", () => {
    expect(
      sharedHabitCurrentWeekSchema.safeParse(
        week({
          weekStart: "2026-12-28",
          weekEnd: "2027-01-03",
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts a week crossing leap day", () => {
    expect(
      sharedHabitCurrentWeekSchema.safeParse(
        week({
          weekStart: "2028-02-27",
          weekEnd: "2028-03-04",
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts a week with no eligible days", () => {
    expect(
      sharedHabitCurrentWeekSchema.safeParse(
        week({
          eligibleDays: 0,
          recordedDays: 0,
          completedDays: 0,
          totalValue: 0,
          progressPercentage: null,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts a week with no recorded days", () => {
    expect(
      sharedHabitCurrentWeekSchema.safeParse(
        week({
          recordedDays: 0,
          completedDays: 0,
          totalValue: 0,
          progressPercentage: 0,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts an unfinished weekly limit", () => {
    expect(
      sharedHabitCurrentWeekSchema.safeParse(
        week({
          target: 0,
          totalValue: 0,
          completedDays: 0,
          progressPercentage: null,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts weekly totals without completed-day counts", () => {
    expect(
      sharedHabitCurrentWeekSchema.safeParse(
        week({
          target: 10,
          totalValue: 12,
          completedDays: 0,
          progressPercentage: 100,
          completed: true,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts completed weekly frequency before finalization", () => {
    expect(
      sharedHabitCurrentWeekSchema.safeParse(
        week({
          recordedDays: 4,
          completedDays: 4,
          progressPercentage: 100,
          completed: true,
          finalized: false,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts aggregate values above the individual record limit", () => {
    expect(
      sharedHabitCurrentWeekSchema.safeParse(
        week({
          recordedDays: 7,
          totalValue:
            7 * HABIT_LIMITS.MAX_RECORD_VALUE,
        }),
      ).success,
    ).toBe(true);
  });
});

/* =========================================================
   Weekly progress rejection
========================================================= */

describe("shared Habit current-week integrity", () => {
  it.each([
    { weekStart: "invalid" },
    { weekEnd: "invalid" },
    { weekEnd: "2027-01-02" },
    { weekEnd: "2027-01-04" },
    { weekEnd: "2026-12-27" },
    { eligibleDays: -1 },
    { eligibleDays: 8 },
    { eligibleDays: 1.5 },
    { recordedDays: -1 },
    { recordedDays: 8 },
    { recordedDays: 1.5 },
    { completedDays: -1 },
    { completedDays: 8 },
    { completedDays: 1.5 },
    { eligibleDays: 1 },
    { completedDays: 3 },
    { totalValue: -1 },
    { totalValue: NaN },
    { totalValue: Infinity },
    { totalValue: "12" },
    {
      totalValue:
        7 * HABIT_LIMITS.MAX_RECORD_VALUE + 1,
    },
    {
      totalValue:
        2 * HABIT_LIMITS.MAX_RECORD_VALUE + 1,
    },
    { target: -1 },
    { target: null },
    { target: HABIT_LIMITS.MAX_TARGET + 1 },
    { progressPercentage: -1 },
    { progressPercentage: 101 },
    { completed: "true" },
    { finalized: "false" },
    { completed: true },
  ])("rejects malformed weekly progress %#", (changes) => {
    expect(
      sharedHabitCurrentWeekSchema.safeParse({
        ...week(),
        ...changes,
      }).success,
    ).toBe(false);
  });

  it("rejects nonzero totals without recorded days", () => {
    expect(
      sharedHabitCurrentWeekSchema.safeParse(
        week({
          recordedDays: 0,
          completedDays: 0,
          totalValue: 1,
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects completion without eligible days", () => {
    expect(
      sharedHabitCurrentWeekSchema.safeParse(
        week({
          eligibleDays: 0,
          recordedDays: 0,
          completedDays: 0,
          totalValue: 0,
          completed: true,
          progressPercentage: 100,
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects percentages without eligible days", () => {
    expect(
      sharedHabitCurrentWeekSchema.safeParse(
        week({
          eligibleDays: 0,
          recordedDays: 0,
          completedDays: 0,
          totalValue: 0,
          progressPercentage: 0,
        }),
      ).success,
    ).toBe(false);
  });

  it("requires every projected weekly field", () => {
    for (const field of Object.keys(week())) {
      const value = week();

      Reflect.deleteProperty(value, field);

      expect(
        sharedHabitCurrentWeekSchema.safeParse(value)
          .success,
      ).toBe(false);
    }
  });
});

/* =========================================================
   Progress privacy boundaries
========================================================= */

describe("shared Habit progress privacy", () => {
  it.each([
    "habitId",
    "habitRevisionId",
    "userId",
    "ownerUserId",
    "record",
    "notes",
    "privateNotes",
    "source",
    "timezone",
    "createdAt",
    "updatedAt",
    "journalEntryId",
  ])("rejects private daily field %s", (field) => {
    expect(
      sharedHabitCurrentDaySchema.safeParse({
        ...recordedDay(),
        [field]: "private",
      }).success,
    ).toBe(false);
  });

  it.each([
    "habitId",
    "habitRevisionId",
    "userId",
    "ownerUserId",
    "records",
    "revisions",
    "notes",
    "privateNotes",
    "tracking",
    "recurrence",
  ])("rejects private weekly field %s", (field) => {
    expect(
      sharedHabitCurrentWeekSchema.safeParse({
        ...week(),
        [field]: "private",
      }).success,
    ).toBe(false);
  });

  it("rejects private fields inside record concurrency", () => {
    expect(
      sharedHabitCurrentDaySchema.safeParse({
        ...recordedDay(),
        expectedRecord: {
          ...recordConcurrency(),
          notes: "private",
        },
      }).success,
    ).toBe(false);
  });
});
