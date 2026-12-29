import { describe, expect, it } from "vitest";

import { HABIT_LIMITS } from "@/config/habits";

import {
  HABIT_SHARED_HISTORY_DAYS,
} from "@/features/relationship/shared/collaboration/habitHistoryPolicy";

import {
  sharedHabitConcurrencySchema,
  sharedHabitHistoryRecordSchema,
  sharedHabitRecentHistorySchema,
} from "./habits";

import type {
  SharedHabitHistoryRecord,
} from "./habits";

/* =========================================================
   Fixtures
========================================================= */

function record(
  overrides: Partial<SharedHabitHistoryRecord> = {},
): SharedHabitHistoryRecord {
  return {
    dateKey: "2026-12-29",

    value: 4,

    expectedRecord: {
      version: 1,
      createdAt: "2026-12-29T08:00:00.000Z",
    },

    recordEditable: true,

    ...overrides,
  };
}

function history(count: number) {
  return Array.from(
    { length: count },
    (_, index) => {
      const date = new Date(
        Date.UTC(2026, 10, 30 + index),
      );

      const dateKey = date
        .toISOString()
        .slice(0, 10);

      return record({
        dateKey,

        expectedRecord: {
          version: 1,
          createdAt:
            `${dateKey}T08:00:00.000Z`,
        },
      });
    },
  );
}

/* =========================================================
   Habit configuration concurrency
========================================================= */

describe("shared Habit configuration concurrency", () => {
  it("preserves the Habit version", () => {
    expect(
      sharedHabitConcurrencySchema.parse({
        version: 1,
      }),
    ).toEqual({
      version: 1,
    });
  });

  it("accepts the maximum safe version", () => {
    expect(
      sharedHabitConcurrencySchema.safeParse({
        version: Number.MAX_SAFE_INTEGER,
      }).success,
    ).toBe(true);
  });

  it.each([
    null,
    [],
    {},
    { version: 0 },
    { version: -1 },
    { version: 1.5 },
    { version: Infinity },
    { version: NaN },
    { version: "1" },
    { version: null },
    { version: undefined },
    {
      version: Number.MAX_SAFE_INTEGER + 1,
    },
    {
      version: 1,
      revisionId: "private",
    },
    {
      version: 1,
      createdAt: "private",
    },
    {
      version: 1,
      updatedAt: "private",
    },
    {
      version: 1,
      userId: "private",
    },
  ])("rejects invalid Habit concurrency %#", (input) => {
    expect(
      sharedHabitConcurrencySchema.safeParse(input)
        .success,
    ).toBe(false);
  });
});

/* =========================================================
   Historical record validation
========================================================= */

describe("shared Habit historical records", () => {
  it("preserves a historical record", () => {
    expect(
      sharedHabitHistoryRecordSchema.parse(record()),
    ).toEqual(record());
  });

  it.each([
    0,
    1,
    0.5,
    42.75,
    HABIT_LIMITS.MAX_RECORD_VALUE,
  ])("accepts recorded value %s", (value) => {
    expect(
      sharedHabitHistoryRecordSchema.safeParse(
        record({ value }),
      ).success,
    ).toBe(true);
  });

  it("accepts a noneditable historical record", () => {
    expect(
      sharedHabitHistoryRecordSchema.safeParse(
        record({
          recordEditable: false,
        }),
      ).success,
    ).toBe(true);
  });

  it("preserves an updated record version", () => {
    const value = record({
      expectedRecord: {
        version: 12,
        createdAt: "2026-12-29T08:00:00.000Z",
      },
    });

    expect(
      sharedHabitHistoryRecordSchema.parse(value),
    ).toEqual(value);
  });

  it("accepts historical records created on another date", () => {
    expect(
      sharedHabitHistoryRecordSchema.safeParse(
        record({
          dateKey: "2026-12-20",

          expectedRecord: {
            version: 1,
            createdAt:
              "2026-12-29T08:00:00.000Z",
          },
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts valid leap-year dates", () => {
    expect(
      sharedHabitHistoryRecordSchema.safeParse(
        record({
          dateKey: "2028-02-29",
        }),
      ).success,
    ).toBe(true);
  });

  it.each([
    { dateKey: "invalid" },
    { dateKey: "2026-02-29" },
    { dateKey: "2026-12-32" },
    { dateKey: "2026-1-1" },
    { dateKey: null },
    { value: -1 },
    { value: Infinity },
    { value: NaN },
    { value: "4" },
    { value: null },
    {
      value: HABIT_LIMITS.MAX_RECORD_VALUE + 1,
    },
    { expectedRecord: null },
    { expectedRecord: {} },
    {
      expectedRecord: {
        version: 0,
        createdAt:
          "2026-12-29T08:00:00.000Z",
      },
    },
    {
      expectedRecord: {
        version: 1,
        createdAt: "invalid",
      },
    },
    {
      expectedRecord: {
        version: 1,
      },
    },
    {
      expectedRecord: {
        createdAt:
          "2026-12-29T08:00:00.000Z",
      },
    },
    { recordEditable: null },
    { recordEditable: "true" },
    { recordEditable: 1 },
  ])("rejects invalid historical records %#", (changes) => {
    expect(
      sharedHabitHistoryRecordSchema.safeParse({
        ...record(),
        ...changes,
      }).success,
    ).toBe(false);
  });

  it("requires every projected record field", () => {
    for (const field of Object.keys(record())) {
      const value = record();

      Reflect.deleteProperty(value, field);

      expect(
        sharedHabitHistoryRecordSchema.safeParse(value)
          .success,
      ).toBe(false);
    }
  });
});

/* =========================================================
   Recent history integrity
========================================================= */

describe("shared Habit recent history", () => {
  it("accepts empty history", () => {
    expect(
      sharedHabitRecentHistorySchema.parse([]),
    ).toEqual([]);
  });

  it("accepts a single historical record", () => {
    expect(
      sharedHabitRecentHistorySchema.parse([
        record(),
      ]),
    ).toEqual([
      record(),
    ]);
  });

  it("preserves ascending historical records", () => {
    const records = history(5);

    expect(
      sharedHabitRecentHistorySchema.parse(records),
    ).toEqual(records);
  });

  it("accepts the maximum shared history size", () => {
    const records = history(
      HABIT_SHARED_HISTORY_DAYS,
    );

    expect(
      sharedHabitRecentHistorySchema.parse(records),
    ).toEqual(records);
  });

  it("accepts gaps between recorded dates", () => {
    const records = [
      record({
        dateKey: "2026-12-01",
      }),
      record({
        dateKey: "2026-12-15",
      }),
      record({
        dateKey: "2026-12-29",
      }),
    ];

    expect(
      sharedHabitRecentHistorySchema.parse(records),
    ).toEqual(records);
  });

  it("accepts mixed editability", () => {
    const records = [
      record({
        dateKey: "2026-12-28",
        recordEditable: false,
      }),
      record({
        dateKey: "2026-12-29",
        recordEditable: true,
      }),
    ];

    expect(
      sharedHabitRecentHistorySchema.parse(records),
    ).toEqual(records);
  });

  it("accepts mixed historical numerical values", () => {
    const records = [
      record({
        dateKey: "2026-12-27",
        value: 0,
      }),
      record({
        dateKey: "2026-12-28",
        value: 1,
      }),
      record({
        dateKey: "2026-12-29",
        value: 45.5,
      }),
    ];

    expect(
      sharedHabitRecentHistorySchema.parse(records),
    ).toEqual(records);
  });

  it("rejects history above the shared limit", () => {
    expect(
      sharedHabitRecentHistorySchema.safeParse(
        history(HABIT_SHARED_HISTORY_DAYS + 1),
      ).success,
    ).toBe(false);
  });

  it("rejects duplicate record dates", () => {
    expect(
      sharedHabitRecentHistorySchema.safeParse([
        record(),
        record(),
      ]).success,
    ).toBe(false);
  });

  it("rejects duplicate dates with different values", () => {
    expect(
      sharedHabitRecentHistorySchema.safeParse([
        record({ value: 1 }),
        record({ value: 2 }),
      ]).success,
    ).toBe(false);
  });

  it("rejects duplicate dates with different versions", () => {
    expect(
      sharedHabitRecentHistorySchema.safeParse([
        record(),
        record({
          expectedRecord: {
            version: 2,
            createdAt:
              "2026-12-29T08:00:00.000Z",
          },
        }),
      ]).success,
    ).toBe(false);
  });

  it("rejects descending history", () => {
    expect(
      sharedHabitRecentHistorySchema.safeParse(
        history(5).reverse(),
      ).success,
    ).toBe(false);
  });

  it("rejects partially unordered history", () => {
    const records = history(3);

    expect(
      sharedHabitRecentHistorySchema.safeParse([
        records[0],
        records[2],
        records[1],
      ]).success,
    ).toBe(false);
  });

  it.each([
    null,
    {},
    "history",
    [null],
    [1],
    [{}],
  ])("rejects malformed history %#", (input) => {
    expect(
      sharedHabitRecentHistorySchema.safeParse(input)
        .success,
    ).toBe(false);
  });
});

/* =========================================================
   Historical record privacy
========================================================= */

describe("shared Habit history privacy", () => {
  it.each([
    "id",
    "recordId",
    "habitId",
    "habitRevisionId",
    "userId",
    "ownerUserId",
    "timezone",
    "source",
    "notes",
    "privateNotes",
    "createdAt",
    "updatedAt",
    "version",
    "linkedScheduleId",
    "journalEntryId",
    "tracking",
    "recurrence",
  ])("rejects nonprojected record field %s", (field) => {
    expect(
      sharedHabitHistoryRecordSchema.safeParse({
        ...record(),
        [field]: "private",
      }).success,
    ).toBe(false);
  });

  it.each([
    "id",
    "userId",
    "habitId",
    "revisionId",
    "updatedAt",
    "notes",
  ])("rejects private concurrency field %s", (field) => {
    expect(
      sharedHabitHistoryRecordSchema.safeParse({
        ...record(),

        expectedRecord: {
          ...record().expectedRecord,
          [field]: "private",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects private fields anywhere in history", () => {
    expect(
      sharedHabitRecentHistorySchema.safeParse([
        record({
          dateKey: "2026-12-28",
        }),
        {
          ...record(),
          notes: "private",
        },
      ]).success,
    ).toBe(false);
  });
});
