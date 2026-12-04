import { describe, expect, it } from "vitest";

import {
  habitEntityIdSchema,
  habitDateKeySchema,
  habitTimezoneSchema,
  habitVersionSchema,
  habitNameSchema,
  habitDescriptionSchema,
  habitUnitSchema,
  habitNotesSchema,
  habitPositiveTargetSchema,
  habitLimitTargetSchema,
  habitRecordValueSchema,
  habitTrackingSchema,
  habitRecurrenceSchema,
  createHabitSchema,
  updateHabitSchema,
  habitSchema,
  habitRevisionSchema,
  habitRecordSchema,
  saveHabitRecordSchema,
  validateHabitRecordValue,
  habitDateRangeSchema,
} from "./habits";

import {
  createTestHabitConfiguration,
  createTestHabit,
  createTestHabitRevision,
  createTestHabitRecord,
  TEST_HABIT_ID,
  TEST_TODAY,
} from "@/features/habits/testing/fixtures";

/* =========================================================
   Primitive validation
========================================================= */

describe("Habit primitive validation", () => {
  describe("Entity identifiers", () => {
    it.each([
      "habit-001",
      "habit_001",
      "abc123",
    ])("accepts identifier %s", (value) => {
      expect(
        habitEntityIdSchema.safeParse(value).success
      ).toBe(true);
    });

    it.each([
      "",
      ".",
      "..",
      "habits/example",
      "a".repeat(151),
    ])("rejects invalid identifier %s", (value) => {
      expect(
        habitEntityIdSchema.safeParse(value).success
      ).toBe(false);
    });
  });

  describe("Date keys", () => {
    it.each([
      "2026-12-04",
      "2028-02-29",
      "2027-01-01",
    ])("accepts date %s", (value) => {
      expect(
        habitDateKeySchema.safeParse(value).success
      ).toBe(true);
    });

    it.each([
      "",
      "2026-2-04",
      "04-12-2026",
      "2026-02-29",
      "2026-02-30",
      "2026-13-01",
      "2026-00-01",
      "2026-12-32",
      "2026-12-04T12:00:00Z",
    ])("rejects invalid date %s", (value) => {
      expect(
        habitDateKeySchema.safeParse(value).success
      ).toBe(false);
    });
  });

  describe("Timezones", () => {
    it.each([
      "UTC",
      "Europe/Tirane",
      "America/Chicago",
      "America/Los_Angeles",
      "Asia/Tokyo",
    ])("accepts timezone %s", (value) => {
      expect(
        habitTimezoneSchema.safeParse(value).success
      ).toBe(true);
    });

    it.each([
      "",
      "Invalid/Timezone",
      "Not-A-Timezone",
      "a".repeat(101),
    ])("rejects invalid timezone %s", (value) => {
      expect(
        habitTimezoneSchema.safeParse(value).success
      ).toBe(false);
    });
  });

  describe("Entity versions", () => {
    it.each([
      1,
      2,
      100,
      Number.MAX_SAFE_INTEGER,
    ])("accepts version %s", (value) => {
      expect(
        habitVersionSchema.safeParse(value).success
      ).toBe(true);
    });

    it.each([
      0,
      -1,
      1.5,
      Infinity,
      NaN,
      Number.MAX_SAFE_INTEGER + 1,
    ])("rejects invalid version %s", (value) => {
      expect(
        habitVersionSchema.safeParse(value).success
      ).toBe(false);
    });
  });

  describe("Text fields", () => {
    it("trims habit names", () => {
      expect(
        habitNameSchema.parse("  Morning Walk  ")
      ).toBe("Morning Walk");
    });

    it("rejects empty names", () => {
      expect(
        habitNameSchema.safeParse("").success
      ).toBe(false);
    });

    it("rejects whitespace-only names", () => {
      expect(
        habitNameSchema.safeParse("   ").success
      ).toBe(false);
    });

    it("accepts the maximum name length", () => {
      expect(
        habitNameSchema.safeParse(
          "a".repeat(100)
        ).success
      ).toBe(true);
    });

    it("rejects excessively long names", () => {
      expect(
        habitNameSchema.safeParse(
          "a".repeat(101)
        ).success
      ).toBe(false);
    });

    it("allows empty descriptions", () => {
      expect(
        habitDescriptionSchema.safeParse("").success
      ).toBe(true);
    });

    it("rejects excessively long descriptions", () => {
      expect(
        habitDescriptionSchema.safeParse(
          "a".repeat(1001)
        ).success
      ).toBe(false);
    });

    it("trims measurement units", () => {
      expect(
        habitUnitSchema.parse("  pages  ")
      ).toBe("pages");
    });

    it("rejects empty measurement units", () => {
      expect(
        habitUnitSchema.safeParse("").success
      ).toBe(false);
    });

    it("rejects excessively long measurement units", () => {
      expect(
        habitUnitSchema.safeParse(
          "a".repeat(31)
        ).success
      ).toBe(false);
    });

    it("allows empty record notes", () => {
      expect(
        habitNotesSchema.safeParse("").success
      ).toBe(true);
    });

    it("rejects excessively long record notes", () => {
      expect(
        habitNotesSchema.safeParse(
          "a".repeat(2001)
        ).success
      ).toBe(false);
    });
  });

  describe("Numerical targets", () => {
    it.each([
      0.5,
      1,
      30,
      1000000,
    ])("accepts positive target %s", (value) => {
      expect(
        habitPositiveTargetSchema.safeParse(value).success
      ).toBe(true);
    });

    it.each([
      0,
      -1,
      Infinity,
      NaN,
      1000001,
    ])("rejects invalid positive target %s", (value) => {
      expect(
        habitPositiveTargetSchema.safeParse(value).success
      ).toBe(false);
    });

    it("allows zero as a limit target", () => {
      expect(
        habitLimitTargetSchema.safeParse(0).success
      ).toBe(true);
    });

    it("rejects negative limit targets", () => {
      expect(
        habitLimitTargetSchema.safeParse(-1).success
      ).toBe(false);
    });

    it("rejects excessive limit targets", () => {
      expect(
        habitLimitTargetSchema.safeParse(1000001).success
      ).toBe(false);
    });
  });

  describe("Recorded values", () => {
    it.each([
      0,
      0.5,
      1,
      1000000,
    ])("accepts recorded value %s", (value) => {
      expect(
        habitRecordValueSchema.safeParse(value).success
      ).toBe(true);
    });

    it.each([
      -1,
      Infinity,
      -Infinity,
      NaN,
      1000001,
      "10",
    ])("rejects invalid recorded value %s", (value) => {
      expect(
        habitRecordValueSchema.safeParse(value).success
      ).toBe(false);
    });
  });
});

/* =========================================================
   Tracking configuration validation
========================================================= */

describe("Habit tracking validation", () => {
  it("accepts boolean tracking", () => {
    expect(
      habitTrackingSchema.safeParse({
        type: "boolean",
      }).success
    ).toBe(true);
  });

  it("rejects unexpected boolean tracking fields", () => {
    expect(
      habitTrackingSchema.safeParse({
        type: "boolean",
        target: 1,
      }).success
    ).toBe(false);
  });

  it("accepts quantity tracking", () => {
    expect(
      habitTrackingSchema.safeParse({
        type: "quantity",
        target: 20,
        unit: "pages",
      }).success
    ).toBe(true);
  });

  it("rejects quantity tracking without a unit", () => {
    expect(
      habitTrackingSchema.safeParse({
        type: "quantity",
        target: 20,
      }).success
    ).toBe(false);
  });

  it("rejects a zero quantity target", () => {
    expect(
      habitTrackingSchema.safeParse({
        type: "quantity",
        target: 0,
        unit: "pages",
      }).success
    ).toBe(false);
  });

  it("accepts duration tracking", () => {
    expect(
      habitTrackingSchema.safeParse({
        type: "duration",
        target: 30,
      }).success
    ).toBe(true);
  });

  it("rejects unexpected duration measurement units", () => {
    expect(
      habitTrackingSchema.safeParse({
        type: "duration",
        target: 30,
        unit: "hours",
      }).success
    ).toBe(false);
  });

  it("rejects a zero duration target", () => {
    expect(
      habitTrackingSchema.safeParse({
        type: "duration",
        target: 0,
      }).success
    ).toBe(false);
  });

  it("accepts a zero-target limit", () => {
    expect(
      habitTrackingSchema.safeParse({
        type: "limit",
        target: 0,
        unit: "items",
      }).success
    ).toBe(true);
  });

  it("accepts a positive limit", () => {
    expect(
      habitTrackingSchema.safeParse({
        type: "limit",
        target: 60,
        unit: "minutes",
      }).success
    ).toBe(true);
  });

  it("rejects a negative limit", () => {
    expect(
      habitTrackingSchema.safeParse({
        type: "limit",
        target: -1,
        unit: "items",
      }).success
    ).toBe(false);
  });

  it("rejects unknown tracking methods", () => {
    expect(
      habitTrackingSchema.safeParse({
        type: "unknown",
      }).success
    ).toBe(false);
  });
});

/* =========================================================
   Recurrence configuration validation
========================================================= */

describe("Habit recurrence validation", () => {
  it("accepts daily recurrence", () => {
    expect(
      habitRecurrenceSchema.safeParse({
        type: "daily",
      }).success
    ).toBe(true);
  });

  it("rejects unexpected daily recurrence fields", () => {
    expect(
      habitRecurrenceSchema.safeParse({
        type: "daily",
        days: ["monday"],
      }).success
    ).toBe(false);
  });

  it("accepts selected weekdays", () => {
    expect(
      habitRecurrenceSchema.safeParse({
        type: "selected-days",
        days: [
          "monday",
          "wednesday",
          "friday",
        ],
      }).success
    ).toBe(true);
  });

  it("rejects an empty weekday selection", () => {
    expect(
      habitRecurrenceSchema.safeParse({
        type: "selected-days",
        days: [],
      }).success
    ).toBe(false);
  });

  it("rejects duplicate weekdays", () => {
    expect(
      habitRecurrenceSchema.safeParse({
        type: "selected-days",
        days: ["monday", "monday"],
      }).success
    ).toBe(false);
  });

  it("rejects unknown weekdays", () => {
    expect(
      habitRecurrenceSchema.safeParse({
        type: "selected-days",
        days: ["funday"],
      }).success
    ).toBe(false);
  });

  it.each([1, 3, 7])(
    "accepts weekly frequency target %s",
    (targetDays) => {
      expect(
        habitRecurrenceSchema.safeParse({
          type: "weekly-frequency",
          targetDays,
          weekStartsOn: "monday",
        }).success
      ).toBe(true);
    }
  );

  it.each([0, -1, 8, 2.5])(
    "rejects invalid weekly frequency target %s",
    (targetDays) => {
      expect(
        habitRecurrenceSchema.safeParse({
          type: "weekly-frequency",
          targetDays,
          weekStartsOn: "monday",
        }).success
      ).toBe(false);
    }
  );

  it("accepts a Sunday week start", () => {
    expect(
      habitRecurrenceSchema.safeParse({
        type: "weekly-total",
        weekStartsOn: "sunday",
      }).success
    ).toBe(true);
  });

  it("rejects an invalid week start", () => {
    expect(
      habitRecurrenceSchema.safeParse({
        type: "weekly-total",
        weekStartsOn: "unknown",
      }).success
    ).toBe(false);
  });

  it("rejects unknown recurrence methods", () => {
    expect(
      habitRecurrenceSchema.safeParse({
        type: "monthly",
      }).success
    ).toBe(false);
  });
});

/* =========================================================
   Habit configuration validation
========================================================= */

describe("Habit configuration validation", () => {
  it("accepts a complete valid configuration", () => {
    expect(
      createHabitSchema.safeParse(
        createTestHabitConfiguration()
      ).success
    ).toBe(true);
  });

  it("rejects unknown configuration properties", () => {
    expect(
      createHabitSchema.safeParse({
        ...createTestHabitConfiguration(),
        unexpectedField: true,
      }).success
    ).toBe(false);
  });

  it("accepts an open-ended habit", () => {
    expect(
      createHabitSchema.safeParse({
        ...createTestHabitConfiguration(),
        endDate: null,
      }).success
    ).toBe(true);
  });

  it("accepts identical start and end dates", () => {
    expect(
      createHabitSchema.safeParse({
        ...createTestHabitConfiguration(),
        startDate: "2026-12-04",
        endDate: "2026-12-04",
      }).success
    ).toBe(true);
  });

  it("rejects an end date before the start date", () => {
    expect(
      createHabitSchema.safeParse({
        ...createTestHabitConfiguration(),
        startDate: "2026-12-04",
        endDate: "2026-12-03",
      }).success
    ).toBe(false);
  });

  it("accepts a named custom category", () => {
    expect(
      createHabitSchema.safeParse({
        ...createTestHabitConfiguration(),
        category: "custom",
        customCategory: "Creative Projects",
      }).success
    ).toBe(true);
  });

  it("rejects custom categories without a name", () => {
    expect(
      createHabitSchema.safeParse({
        ...createTestHabitConfiguration(),
        category: "custom",
        customCategory: null,
      }).success
    ).toBe(false);
  });

  it("rejects empty custom category names", () => {
    expect(
      createHabitSchema.safeParse({
        ...createTestHabitConfiguration(),
        category: "custom",
        customCategory: "",
      }).success
    ).toBe(false);
  });

  it("rejects custom names for predefined categories", () => {
    expect(
      createHabitSchema.safeParse({
        ...createTestHabitConfiguration(),
        category: "physical-wellness",
        customCategory: "Exercise",
      }).success
    ).toBe(false);
  });

  it("rejects unknown categories", () => {
    expect(
      createHabitSchema.safeParse({
        ...createTestHabitConfiguration(),
        category: "unknown",
      }).success
    ).toBe(false);
  });

  it("rejects unknown colors", () => {
    expect(
      createHabitSchema.safeParse({
        ...createTestHabitConfiguration(),
        color: "unknown",
      }).success
    ).toBe(false);
  });

  it("rejects unknown icons", () => {
    expect(
      createHabitSchema.safeParse({
        ...createTestHabitConfiguration(),
        icon: "unknown",
      }).success
    ).toBe(false);
  });

  it("rejects boolean weekly-total habits", () => {
    expect(
      createHabitSchema.safeParse({
        ...createTestHabitConfiguration(),
        tracking: {
          type: "boolean",
        },
        recurrence: {
          type: "weekly-total",
          weekStartsOn: "monday",
        },
      }).success
    ).toBe(false);
  });

  it("accepts quantity weekly-total habits", () => {
    expect(
      createHabitSchema.safeParse({
        ...createTestHabitConfiguration(),
        tracking: {
          type: "quantity",
          target: 100,
          unit: "pages",
        },
        recurrence: {
          type: "weekly-total",
          weekStartsOn: "monday",
        },
      }).success
    ).toBe(true);
  });

  it("accepts duration weekly-total habits", () => {
    expect(
      createHabitSchema.safeParse({
        ...createTestHabitConfiguration(),
        tracking: {
          type: "duration",
          target: 150,
        },
        recurrence: {
          type: "weekly-total",
          weekStartsOn: "monday",
        },
      }).success
    ).toBe(true);
  });

  it("accepts weekly cumulative limits", () => {
    expect(
      createHabitSchema.safeParse({
        ...createTestHabitConfiguration(),
        tracking: {
          type: "limit",
          target: 0,
          unit: "items",
        },
        recurrence: {
          type: "weekly-total",
          weekStartsOn: "monday",
        },
      }).success
    ).toBe(true);
  });
});

/* =========================================================
   Habit update validation
========================================================= */

describe("Habit update validation", () => {
  it("accepts a partial name update", () => {
    expect(
      updateHabitSchema.safeParse({
        name: "Updated Habit",
      }).success
    ).toBe(true);
  });

  it("accepts an empty update object", () => {
    expect(
      updateHabitSchema.safeParse({}).success
    ).toBe(true);
  });

  it("rejects changes to the original start date", () => {
    expect(
      updateHabitSchema.safeParse({
        startDate: "2027-01-01",
      }).success
    ).toBe(false);
  });

  it("rejects changes to entity ownership", () => {
    expect(
      updateHabitSchema.safeParse({
        userId: "another-user",
      }).success
    ).toBe(false);
  });

  it("rejects direct version changes", () => {
    expect(
      updateHabitSchema.safeParse({
        version: 100,
      }).success
    ).toBe(false);
  });

  it("rejects direct lifecycle status changes", () => {
    expect(
      updateHabitSchema.safeParse({
        status: "archived",
      }).success
    ).toBe(false);
  });

  it("rejects invalid tracking updates", () => {
    expect(
      updateHabitSchema.safeParse({
        tracking: {
          type: "quantity",
          target: -10,
          unit: "pages",
        },
      }).success
    ).toBe(false);
  });
});

/* =========================================================
   Habit entity validation
========================================================= */

describe("Habit entity validation", () => {
  it("accepts a valid habit entity", () => {
    expect(
      habitSchema.safeParse(
        createTestHabit()
      ).success
    ).toBe(true);
  });

  it.each([
    "active",
    "paused",
    "archived",
  ])("accepts lifecycle status %s", (status) => {
    expect(
      habitSchema.safeParse({
        ...createTestHabit(),
        status,
      }).success
    ).toBe(true);
  });

  it("rejects unknown lifecycle statuses", () => {
    expect(
      habitSchema.safeParse({
        ...createTestHabit(),
        status: "deleted",
      }).success
    ).toBe(false);
  });

  it("rejects invalid creation timestamps", () => {
    expect(
      habitSchema.safeParse({
        ...createTestHabit(),
        createdAt: "not-a-timestamp",
      }).success
    ).toBe(false);
  });

  it("rejects invalid update timestamps", () => {
    expect(
      habitSchema.safeParse({
        ...createTestHabit(),
        updatedAt: "2026-12-04",
      }).success
    ).toBe(false);
  });

  it("rejects invalid revision identifiers", () => {
    expect(
      habitSchema.safeParse({
        ...createTestHabit(),
        currentRevisionId: "",
      }).success
    ).toBe(false);
  });
});

/* =========================================================
   Historical revision validation
========================================================= */

describe("Habit revision validation", () => {
  it("accepts a valid historical revision", () => {
    expect(
      habitRevisionSchema.safeParse(
        createTestHabitRevision()
      ).success
    ).toBe(true);
  });

  it("rejects invalid effective dates", () => {
    expect(
      habitRevisionSchema.safeParse({
        ...createTestHabitRevision(),
        effectiveFrom: "2026-02-30",
      }).success
    ).toBe(false);
  });

  it("rejects invalid revision numbers", () => {
    expect(
      habitRevisionSchema.safeParse({
        ...createTestHabitRevision(),
        revisionNumber: 0,
      }).success
    ).toBe(false);
  });

  it("rejects invalid habit identifiers", () => {
    expect(
      habitRevisionSchema.safeParse({
        ...createTestHabitRevision(),
        habitId: "",
      }).success
    ).toBe(false);
  });

  it("rejects unexpected revision properties", () => {
    expect(
      habitRevisionSchema.safeParse({
        ...createTestHabitRevision(),
        unexpectedField: true,
      }).success
    ).toBe(false);
  });
});

/* =========================================================
   Daily record validation
========================================================= */

describe("Habit record validation", () => {
  it("accepts a valid daily record", () => {
    expect(
      habitRecordSchema.safeParse(
        createTestHabitRecord()
      ).success
    ).toBe(true);
  });

  it("accepts explicitly recorded zero values", () => {
    expect(
      habitRecordSchema.safeParse({
        ...createTestHabitRecord(),
        value: 0,
      }).success
    ).toBe(true);
  });

  it("accepts manual record sources", () => {
    expect(
      habitRecordSchema.safeParse({
        ...createTestHabitRecord(),
        source: "manual",
      }).success
    ).toBe(true);
  });

  it("accepts schedule record sources", () => {
    expect(
      habitRecordSchema.safeParse({
        ...createTestHabitRecord(),
        source: "schedule",
      }).success
    ).toBe(true);
  });

  it("rejects unknown record sources", () => {
    expect(
      habitRecordSchema.safeParse({
        ...createTestHabitRecord(),
        source: "unknown",
      }).success
    ).toBe(false);
  });

  it("rejects missing historical revision identifiers", () => {
    expect(
      habitRecordSchema.safeParse({
        ...createTestHabitRecord(),
        habitRevisionId: "",
      }).success
    ).toBe(false);
  });

  it("rejects negative record values", () => {
    expect(
      habitRecordSchema.safeParse({
        ...createTestHabitRecord(),
        value: -1,
      }).success
    ).toBe(false);
  });

  it("rejects invalid record dates", () => {
    expect(
      habitRecordSchema.safeParse({
        ...createTestHabitRecord(),
        dateKey: "2026-12-99",
      }).success
    ).toBe(false);
  });
});

/* =========================================================
   Save record input validation
========================================================= */

describe("Save habit record validation", () => {
  const validInput = {
    habitId: TEST_HABIT_ID,
    dateKey: TEST_TODAY,
    value: 1,
    notes: "",
    source: "manual",
  };

  it("accepts a valid save request", () => {
    expect(
      saveHabitRecordSchema.safeParse(
        validInput
      ).success
    ).toBe(true);
  });

  it("accepts explicit zero values", () => {
    expect(
      saveHabitRecordSchema.safeParse({
        ...validInput,
        value: 0,
      }).success
    ).toBe(true);
  });

  it("rejects negative values", () => {
    expect(
      saveHabitRecordSchema.safeParse({
        ...validInput,
        value: -1,
      }).success
    ).toBe(false);
  });

  it("rejects client-supplied ownership fields", () => {
    expect(
      saveHabitRecordSchema.safeParse({
        ...validInput,
        userId: "another-user",
      }).success
    ).toBe(false);
  });

  it("rejects client-supplied revision identifiers", () => {
    expect(
      saveHabitRecordSchema.safeParse({
        ...validInput,
        habitRevisionId: "arbitrary-revision",
      }).success
    ).toBe(false);
  });

  it("rejects client-supplied version fields", () => {
    expect(
      saveHabitRecordSchema.safeParse({
        ...validInput,
        version: 99,
      }).success
    ).toBe(false);
  });
});

/* =========================================================
   Tracking-specific record validation
========================================================= */

describe("Tracking-specific record values", () => {
  const booleanTracking = {
    type: "boolean",
  } as const;

  const quantityTracking = {
    type: "quantity",
    target: 10,
    unit: "pages",
  } as const;

  const durationTracking = {
    type: "duration",
    target: 30,
  } as const;

  const limitTracking = {
    type: "limit",
    target: 0,
    unit: "items",
  } as const;

  it.each([0, 1])(
    "accepts boolean value %s",
    (value) => {
      expect(
        validateHabitRecordValue(
          value,
          booleanTracking
        )
      ).toBe(value);
    }
  );

  it.each([-1, 0.5, 2, 10])(
    "rejects invalid boolean value %s",
    (value) => {
      expect(() =>
        validateHabitRecordValue(
          value,
          booleanTracking
        )
      ).toThrow();
    }
  );

  it("accepts partial quantity progress", () => {
    expect(
      validateHabitRecordValue(
        5,
        quantityTracking
      )
    ).toBe(5);
  });

  it("accepts quantities exceeding the target", () => {
    expect(
      validateHabitRecordValue(
        20,
        quantityTracking
      )
    ).toBe(20);
  });

  it("accepts fractional quantities", () => {
    expect(
      validateHabitRecordValue(
        2.5,
        quantityTracking
      )
    ).toBe(2.5);
  });

  it("accepts duration values in minutes", () => {
    expect(
      validateHabitRecordValue(
        45,
        durationTracking
      )
    ).toBe(45);
  });

  it("accepts explicit zero-limit check-ins", () => {
    expect(
      validateHabitRecordValue(
        0,
        limitTracking
      )
    ).toBe(0);
  });

  it("accepts values exceeding a limit for honest tracking", () => {
    expect(
      validateHabitRecordValue(
        3,
        limitTracking
      )
    ).toBe(3);
  });

  it("rejects negative duration values", () => {
    expect(() =>
      validateHabitRecordValue(
        -5,
        durationTracking
      )
    ).toThrow();
  });

  it("rejects nonfinite quantity values", () => {
    expect(() =>
      validateHabitRecordValue(
        Infinity,
        quantityTracking
      )
    ).toThrow();
  });
});

/* =========================================================
   Date range validation
========================================================= */

describe("Habit date range validation", () => {
  it("accepts an ordered date range", () => {
    expect(
      habitDateRangeSchema.safeParse({
        startDate: "2026-12-01",
        endDate: "2026-12-31",
      }).success
    ).toBe(true);
  });

  it("accepts a single-day range", () => {
    expect(
      habitDateRangeSchema.safeParse({
        startDate: "2026-12-04",
        endDate: "2026-12-04",
      }).success
    ).toBe(true);
  });

  it("rejects reversed date ranges", () => {
    expect(
      habitDateRangeSchema.safeParse({
        startDate: "2026-12-31",
        endDate: "2026-12-01",
      }).success
    ).toBe(false);
  });

  it("rejects invalid calendar boundaries", () => {
    expect(
      habitDateRangeSchema.safeParse({
        startDate: "2026-02-30",
        endDate: "2026-03-01",
      }).success
    ).toBe(false);
  });
});