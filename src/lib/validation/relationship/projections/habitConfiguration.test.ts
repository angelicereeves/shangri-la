import { describe, expect, it } from "vitest";

import { HABIT_LIMITS } from "@/config/habits";

import {
  sharedHabitConfigurationSchema,
} from "./habits";

import type {
  SharedHabitConfiguration,
} from "./habits";

/* =========================================================
   Fixtures
========================================================= */

function habit(
  overrides: Partial<SharedHabitConfiguration> = {},
): SharedHabitConfiguration {
  return {
    name: "Drink water",
    description: "Stay hydrated throughout the day.",
    category: "custom",
    customCategory: "Hydration",
    color: "emerald",
    icon: "calendar",

    tracking: {
      type: "quantity",
      target: 8,
      unit: "glasses",
    },

    recurrence: {
      type: "daily",
    },

    status: "active",
    startDate: "2026-12-29",
    endDate: null,
    timezone: "Europe/Tirane",

    ...overrides,
  };
}

/* =========================================================
   Presentation validation
========================================================= */

describe("shared Habit presentation", () => {
  it("preserves the complete configuration", () => {
    const value = habit();

    expect(
      sharedHabitConfigurationSchema.parse(value),
    ).toEqual(value);
  });

  it("accepts an empty description", () => {
    expect(
      sharedHabitConfigurationSchema.safeParse(
        habit({ description: "" }),
      ).success,
    ).toBe(true);
  });

  it.each([
    "emerald",
    "purple",
    "#123456",
    "#ABCDEF",
  ])("accepts supported color %s", (color) => {
    expect(
      sharedHabitConfigurationSchema.safeParse({
        ...habit(),
        color,
      }).success,
    ).toBe(true);
  });

  it("accepts maximum presentation field lengths", () => {
    const value = habit({
      name: "a".repeat(HABIT_LIMITS.NAME_LENGTH),

      description: "b".repeat(
        HABIT_LIMITS.DESCRIPTION_LENGTH,
      ),

      customCategory: "c".repeat(
        HABIT_LIMITS.CUSTOM_CATEGORY_LENGTH,
      ),
    });

    expect(
      sharedHabitConfigurationSchema.parse(value),
    ).toEqual(value);
  });

  it.each([
    { name: "" },
    { name: " " },
    { name: " Drink water" },
    { name: "Drink water " },
    { name: null },
    { name: 123 },
    {
      name: "a".repeat(
        HABIT_LIMITS.NAME_LENGTH + 1,
      ),
    },
    { description: null },
    { description: 123 },
    { description: " Description" },
    { description: "Description " },
    {
      description: "a".repeat(
        HABIT_LIMITS.DESCRIPTION_LENGTH + 1,
      ),
    },
    { category: "unknown-category" },
    { category: null },
    { customCategory: "" },
    { customCategory: " " },
    { customCategory: " Hydration" },
    { customCategory: "Hydration " },
    {
      customCategory: "a".repeat(
        HABIT_LIMITS.CUSTOM_CATEGORY_LENGTH + 1,
      ),
    },
    { color: "invalid-color" },
    { color: "#12345" },
    { color: "#GGGGGG" },
    { color: null },
    { icon: "invalid-icon" },
    { icon: null },
  ])("rejects malformed presentation %#", (changes) => {
    expect(
      sharedHabitConfigurationSchema.safeParse({
        ...habit(),
        ...changes,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Lifecycle and calendar validation
========================================================= */

describe("shared Habit lifecycle configuration", () => {
  it("accepts an open-ended Habit", () => {
    expect(
      sharedHabitConfigurationSchema.safeParse(
        habit({ endDate: null }),
      ).success,
    ).toBe(true);
  });

  it("accepts a bounded Habit", () => {
    expect(
      sharedHabitConfigurationSchema.safeParse(
        habit({
          endDate: "2027-12-29",
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts a single-day Habit", () => {
    expect(
      sharedHabitConfigurationSchema.safeParse(
        habit({
          endDate: "2026-12-29",
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts valid leap-year dates", () => {
    expect(
      sharedHabitConfigurationSchema.safeParse(
        habit({
          startDate: "2028-02-29",
          endDate: "2028-03-01",
        }),
      ).success,
    ).toBe(true);
  });

  it.each([
    "UTC",
    "Europe/Tirane",
    "America/Los_Angeles",
    "Pacific/Auckland",
    "Asia/Tokyo",
  ])("accepts timezone %s", (timezone) => {
    expect(
      sharedHabitConfigurationSchema.safeParse(
        habit({ timezone }),
      ).success,
    ).toBe(true);
  });

  it.each([
    { status: "unknown" },
    { status: "" },
    { status: null },
    { startDate: "2026-02-29" },
    { startDate: "2026-04-31" },
    { startDate: "2026-13-01" },
    { startDate: "2026-12-32" },
    { startDate: "2026-1-1" },
    { startDate: null },
    { endDate: "2026-12-28" },
    { endDate: "2027-02-29" },
    { endDate: "" },
    { timezone: "Invalid/Timezone" },
    { timezone: "" },
    { timezone: null },
    {
      timezone: "a".repeat(
        HABIT_LIMITS.TIMEZONE_LENGTH + 1,
      ),
    },
  ])("rejects invalid lifecycle field %#", (changes) => {
    expect(
      sharedHabitConfigurationSchema.safeParse({
        ...habit(),
        ...changes,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Cross-field configuration consistency
========================================================= */

describe("shared Habit configuration consistency", () => {
  it("requires a custom category name", () => {
    expect(
      sharedHabitConfigurationSchema.safeParse(
        habit({
          category: "custom",
          customCategory: null,
        }),
      ).success,
    ).toBe(false);
  });

  it("supports boolean tracking with daily recurrence", () => {
    expect(
      sharedHabitConfigurationSchema.safeParse(
        habit({
          tracking: { type: "boolean" },
          recurrence: { type: "daily" },
        }),
      ).success,
    ).toBe(true);
  });

  it("supports boolean tracking with weekly frequency", () => {
    expect(
      sharedHabitConfigurationSchema.safeParse(
        habit({
          tracking: { type: "boolean" },
          recurrence: {
            type: "weekly-frequency",
            targetDays: 3,
            weekStartsOn: "monday",
          },
        }),
      ).success,
    ).toBe(true);
  });

  it("rejects boolean tracking with weekly totals", () => {
    expect(
      sharedHabitConfigurationSchema.safeParse(
        habit({
          tracking: { type: "boolean" },
          recurrence: {
            type: "weekly-total",
            weekStartsOn: "monday",
          },
        }),
      ).success,
    ).toBe(false);
  });

  it.each([
    { type: "quantity", target: 20, unit: "pages" },
    { type: "duration", target: 120 },
    { type: "limit", target: 0, unit: "cups" },
  ] as const)(
    "supports numerical weekly totals: %j",
    (tracking) => {
      expect(
        sharedHabitConfigurationSchema.safeParse(
          habit({
            tracking,
            recurrence: {
              type: "weekly-total",
              weekStartsOn: "monday",
            },
          }),
        ).success,
      ).toBe(true);
    },
  );

  it("preserves selected weekday ordering", () => {
    const value = habit({
      recurrence: {
        type: "selected-days",
        days: ["friday", "monday", "wednesday"],
      },
    });

    expect(
      sharedHabitConfigurationSchema.parse(value),
    ).toEqual(value);
  });

  it("rejects noncanonical nested tracking units", () => {
    expect(
      sharedHabitConfigurationSchema.safeParse(
        habit({
          tracking: {
            type: "quantity",
            target: 5,
            unit: " glasses ",
          },
        }),
      ).success,
    ).toBe(false);
  });

  it("requires every projected configuration field", () => {
    for (const field of Object.keys(habit())) {
      const value = habit();

      Reflect.deleteProperty(value, field);

      expect(
        sharedHabitConfigurationSchema.safeParse(value)
          .success,
      ).toBe(false);
    }
  });
});

/* =========================================================
   Privacy boundaries
========================================================= */

describe("shared Habit configuration privacy", () => {
  it.each([
    "id",
    "habitId",
    "userId",
    "ownerUserId",
    "createdAt",
    "updatedAt",
    "archivedAt",
    "version",
    "revision",
    "revisions",
    "notes",
    "privateNotes",
    "reminder",
    "reminders",
    "linkedScheduleId",
    "journalEntryId",
    "permissions",
    "grantId",
  ])("rejects nonprojected field %s", (field) => {
    expect(
      sharedHabitConfigurationSchema.safeParse({
        ...habit(),
        [field]: "private",
      }).success,
    ).toBe(false);
  });

  it.each([
    "userId",
    "notes",
    "privateNotes",
    "reminder",
    "revisionId",
  ])("rejects nested tracking field %s", (field) => {
    expect(
      sharedHabitConfigurationSchema.safeParse({
        ...habit(),
        tracking: {
          ...habit().tracking,
          [field]: "private",
        },
      }).success,
    ).toBe(false);
  });

  it.each([
    "userId",
    "notes",
    "privateNotes",
    "reminder",
    "revisionId",
  ])("rejects nested recurrence field %s", (field) => {
    expect(
      sharedHabitConfigurationSchema.safeParse({
        ...habit(),
        recurrence: {
          ...habit().recurrence,
          [field]: "private",
        },
      }).success,
    ).toBe(false);
  });
});
