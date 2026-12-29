import { describe, expect, it } from "vitest";

import {
  sharedHabitContentSchema,
} from "./habits";

import type {
  SharedHabitContent,
} from "./habits";

/* =========================================================
   Complete content fixtures
========================================================= */

function content(): SharedHabitContent {
  return {
    habit: {
      name: "Drink water",
      description: "Stay hydrated.",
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
      startDate: "2026-11-01",
      endDate: null,
      timezone: "Europe/Tirane",
    },

    concurrency: {
      version: 3,
    },

    currentDay: {
      dateKey: "2026-12-29",
      eligible: true,
      status: "in-progress",
      value: 4,
      target: 8,
      progressPercentage: 50,

      expectedRecord: {
        version: 2,
        createdAt: "2026-12-29T08:00:00.000Z",
      },

      recordEditable: true,
    },

    currentWeek: null,

    statistics: {
      eligiblePeriods: 1,
      completedPeriods: 1,
      missedPeriods: 0,
      completionRate: 100,

      totalRecords: 2,
      totalValue: 12,
      averageValue: 6,
      personalBest: 8,

      streaks: {
        unit: "days",
        current: 1,
        longest: 1,
        lastCompletedDate: "2026-12-28",
      },

      historyStart: "2026-11-30",
      historyEnd: "2026-12-29",
      complete: false,
    },

    recentHistory: [
      {
        dateKey: "2026-12-28",
        value: 8,

        expectedRecord: {
          version: 1,
          createdAt:
            "2026-12-28T08:00:00.000Z",
        },

        recordEditable: true,
      },
      {
        dateKey: "2026-12-29",
        value: 4,

        expectedRecord: {
          version: 2,
          createdAt:
            "2026-12-29T08:00:00.000Z",
        },

        recordEditable: true,
      },
    ],
  };
}

function unrecordedContent(): SharedHabitContent {
  const value = content();

  value.currentDay.status = "pending";
  value.currentDay.value = null;
  value.currentDay.progressPercentage = null;
  value.currentDay.expectedRecord = null;

  value.recentHistory.pop();

  value.statistics.totalRecords = 1;
  value.statistics.totalValue = 8;
  value.statistics.averageValue = 8;

  return value;
}

function weeklyContent(): SharedHabitContent {
  const value = content();

  value.habit.recurrence = {
    type: "weekly-frequency",
    targetDays: 4,
    weekStartsOn: "monday",
  };

  value.currentWeek = {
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
  };

  value.statistics.eligiblePeriods = 0;
  value.statistics.completedPeriods = 0;
  value.statistics.missedPeriods = 0;
  value.statistics.completionRate = null;

  value.statistics.streaks = {
    unit: "weeks",
    current: 0,
    longest: 0,
    lastCompletedDate: null,
  };

  return value;
}

/* =========================================================
   Valid complete projections
========================================================= */

describe("complete shared Habit content", () => {
  it("preserves all six projected sections", () => {
    const value = content();

    expect(
      sharedHabitContentSchema.parse(value),
    ).toEqual(value);
  });

  it("accepts an unrecorded current day", () => {
    const value = unrecordedContent();

    expect(
      sharedHabitContentSchema.parse(value),
    ).toEqual(value);
  });

  it("accepts a current weekly period", () => {
    const value = weeklyContent();

    expect(
      sharedHabitContentSchema.parse(value),
    ).toEqual(value);
  });

  it("accepts an empty history", () => {
    const value = unrecordedContent();

    value.recentHistory = [];

    value.statistics.eligiblePeriods = 0;
    value.statistics.completedPeriods = 0;
    value.statistics.missedPeriods = 0;
    value.statistics.completionRate = null;

    value.statistics.totalRecords = 0;
    value.statistics.totalValue = 0;
    value.statistics.averageValue = null;
    value.statistics.personalBest = null;

    value.statistics.streaks = {
      unit: "days",
      current: 0,
      longest: 0,
      lastCompletedDate: null,
    };

    expect(
      sharedHabitContentSchema.parse(value),
    ).toEqual(value);
  });

  it("accepts fewer statistical records than historical records", () => {
    const value = content();

    value.statistics.totalRecords = 1;
    value.statistics.totalValue = 8;
    value.statistics.averageValue = 8;

    expect(
      sharedHabitContentSchema.parse(value),
    ).toEqual(value);
  });

  it("preserves historical values after tracking changes", () => {
    const value = content();

    value.habit.tracking = {
      type: "boolean",
    };

    expect(
      sharedHabitContentSchema.parse(value),
    ).toEqual(value);
  });

  it("does not infer weekly progress from current recurrence", () => {
    const value = weeklyContent();

    value.habit.recurrence = {
      type: "daily",
    };

    expect(
      sharedHabitContentSchema.parse(value),
    ).toEqual(value);
  });
});

/* =========================================================
   Statistics and history consistency
========================================================= */

describe("complete Habit history consistency", () => {
  it("rejects a statistics window ending before today", () => {
    const value = content();

    value.statistics.historyStart = "2026-11-29";
    value.statistics.historyEnd = "2026-12-28";

    expect(
      sharedHabitContentSchema.safeParse(value)
        .success,
    ).toBe(false);
  });

  it("rejects a statistics window ending after today", () => {
    const value = content();

    value.statistics.historyStart = "2026-12-01";
    value.statistics.historyEnd = "2026-12-30";

    expect(
      sharedHabitContentSchema.safeParse(value)
        .success,
    ).toBe(false);
  });

  it("accepts the first date of the history window", () => {
    const value = content();

    value.recentHistory[0].dateKey =
      value.statistics.historyStart;

    expect(
      sharedHabitContentSchema.safeParse(value)
        .success,
    ).toBe(true);
  });

  it("rejects records before the history window", () => {
    const value = content();

    value.recentHistory[0].dateKey =
      "2026-11-29";

    expect(
      sharedHabitContentSchema.safeParse(value)
        .success,
    ).toBe(false);
  });

  it("rejects records after the history window", () => {
    const value = content();

    value.recentHistory.push({
      ...value.recentHistory[1],
      dateKey: "2026-12-30",
    });

    expect(
      sharedHabitContentSchema.safeParse(value)
        .success,
    ).toBe(false);
  });

  it("rejects statistical counts above history size", () => {
    const value = content();

    value.statistics.totalRecords = 3;

    expect(
      sharedHabitContentSchema.safeParse(value)
        .success,
    ).toBe(false);
  });
});

/* =========================================================
   Current-day record consistency
========================================================= */

describe("complete Habit current-day consistency", () => {
  it("rejects a missing current-day historical record", () => {
    const value = content();

    value.recentHistory.pop();
    value.statistics.totalRecords = 1;

    expect(
      sharedHabitContentSchema.safeParse(value)
        .success,
    ).toBe(false);
  });

  it("rejects a historical record absent from current-day progress", () => {
    const value = unrecordedContent();

    value.recentHistory.push(
      content().recentHistory[1],
    );

    expect(
      sharedHabitContentSchema.safeParse(value)
        .success,
    ).toBe(false);
  });

  it("rejects mismatched current-day values", () => {
    const value = content();

    value.recentHistory[1].value = 5;

    expect(
      sharedHabitContentSchema.safeParse(value)
        .success,
    ).toBe(false);
  });

  it("rejects mismatched current-day versions", () => {
    const value = content();

    value.recentHistory[1]
      .expectedRecord.version = 3;

    expect(
      sharedHabitContentSchema.safeParse(value)
        .success,
    ).toBe(false);
  });

  it("rejects mismatched creation timestamps", () => {
    const value = content();

    value.recentHistory[1]
      .expectedRecord.createdAt =
        "2026-12-29T09:00:00.000Z";

    expect(
      sharedHabitContentSchema.safeParse(value)
        .success,
    ).toBe(false);
  });

  it("accepts matching updated concurrency", () => {
    const value = content();

    const expectedRecord = {
      version: 5,
      createdAt: "2026-12-29T08:00:00.000Z",
    };

    value.currentDay.expectedRecord =
      expectedRecord;

    value.recentHistory[1].expectedRecord = {
      ...expectedRecord,
    };

    expect(
      sharedHabitContentSchema.parse(value),
    ).toEqual(value);
  });
});

/* =========================================================
   Record editability consistency
========================================================= */

describe("complete Habit record editability", () => {
  it("accepts matching noneditable records", () => {
    const value = content();

    value.currentDay.recordEditable = false;
    value.recentHistory[1].recordEditable = false;

    expect(
      sharedHabitContentSchema.safeParse(value)
        .success,
    ).toBe(true);
  });

  it("rejects editable daily progress for a noneditable record", () => {
    const value = content();

    value.recentHistory[1].recordEditable = false;

    expect(
      sharedHabitContentSchema.safeParse(value)
        .success,
    ).toBe(false);
  });

  it("rejects inconsistent eligible-day editability", () => {
    const value = content();

    value.currentDay.recordEditable = false;

    expect(
      sharedHabitContentSchema.safeParse(value)
        .success,
    ).toBe(false);
  });

  it("allows ineligible daily progress with editable history", () => {
    const value = content();

    value.currentDay.eligible = false;
    value.currentDay.status = "not-scheduled";
    value.currentDay.target = null;
    value.currentDay.progressPercentage = null;
    value.currentDay.recordEditable = false;

    expect(
      sharedHabitContentSchema.parse(value),
    ).toEqual(value);
  });

  it("allows paused daily progress with editable history", () => {
    const value = content();

    value.habit.status = "paused";

    value.currentDay.eligible = false;
    value.currentDay.status = "paused";
    value.currentDay.target = null;
    value.currentDay.progressPercentage = null;
    value.currentDay.recordEditable = false;

    expect(
      sharedHabitContentSchema.parse(value),
    ).toEqual(value);
  });

  it("rejects noneditable unrecorded eligible progress", () => {
    const value = unrecordedContent();

    value.currentDay.recordEditable = false;

    expect(
      sharedHabitContentSchema.safeParse(value)
        .success,
    ).toBe(false);
  });

  it("accepts an unrecorded ineligible day", () => {
    const value = unrecordedContent();

    value.currentDay.eligible = false;
    value.currentDay.status = "not-scheduled";
    value.currentDay.target = null;
    value.currentDay.recordEditable = false;

    expect(
      sharedHabitContentSchema.parse(value),
    ).toEqual(value);
  });
});

/* =========================================================
   Archived Habit restrictions
========================================================= */

describe("complete archived Habit content", () => {
  function archivedContent() {
    const value = content();

    value.habit.status = "archived";

    value.currentDay.eligible = false;
    value.currentDay.status = "archived";
    value.currentDay.target = null;
    value.currentDay.progressPercentage = null;
    value.currentDay.recordEditable = false;

    value.recentHistory.forEach((record) => {
      record.recordEditable = false;
    });

    return value;
  }

  it("accepts archived noneditable content", () => {
    const value = archivedContent();

    expect(
      sharedHabitContentSchema.parse(value),
    ).toEqual(value);
  });

  it("rejects editable archived historical records", () => {
    const value = archivedContent();

    value.recentHistory[0].recordEditable = true;

    expect(
      sharedHabitContentSchema.safeParse(value)
        .success,
    ).toBe(false);
  });

  it("rejects editable archived current-day progress", () => {
    const value = archivedContent();

    value.currentDay.recordEditable = true;

    expect(
      sharedHabitContentSchema.safeParse(value)
        .success,
    ).toBe(false);
  });

  it("rejects editable archived current-day history", () => {
    const value = archivedContent();

    value.recentHistory[1].recordEditable = true;

    expect(
      sharedHabitContentSchema.safeParse(value)
        .success,
    ).toBe(false);
  });
});

/* =========================================================
   Current-week consistency
========================================================= */

describe("complete Habit weekly consistency", () => {
  it("rejects a week entirely before today", () => {
    const value = weeklyContent();

    value.currentWeek!.weekStart = "2026-12-21";
    value.currentWeek!.weekEnd = "2026-12-27";

    expect(
      sharedHabitContentSchema.safeParse(value)
        .success,
    ).toBe(false);
  });

  it("rejects a week entirely after today", () => {
    const value = weeklyContent();

    value.currentWeek!.weekStart = "2027-01-04";
    value.currentWeek!.weekEnd = "2027-01-10";

    expect(
      sharedHabitContentSchema.safeParse(value)
        .success,
    ).toBe(false);
  });

  it("accepts today as the first day of the week", () => {
    const value = weeklyContent();

    value.currentWeek!.weekStart = "2026-12-29";
    value.currentWeek!.weekEnd = "2027-01-04";

    expect(
      sharedHabitContentSchema.safeParse(value)
        .success,
    ).toBe(true);
  });

  it("accepts today as the final day of the week", () => {
    const value = weeklyContent();

    value.currentWeek!.weekStart = "2026-12-23";
    value.currentWeek!.weekEnd = "2026-12-29";

    expect(
      sharedHabitContentSchema.safeParse(value)
        .success,
    ).toBe(true);
  });

  it("rejects finalized current-week progress", () => {
    const value = weeklyContent();

    value.currentWeek!.finalized = true;

    expect(
      sharedHabitContentSchema.safeParse(value)
        .success,
    ).toBe(false);
  });
});

/* =========================================================
   Complete content structure and privacy
========================================================= */

describe("complete Habit content privacy", () => {
  it("requires all six projected sections", () => {
    for (const field of Object.keys(content())) {
      const value = content();

      Reflect.deleteProperty(value, field);

      expect(
        sharedHabitContentSchema.safeParse(value)
          .success,
      ).toBe(false);
    }
  });

  it.each([
    "id",
    "habitId",
    "userId",
    "ownerUserId",
    "records",
    "revisions",
    "notes",
    "privateNotes",
    "journal",
    "journalEntries",
    "reminders",
    "permissions",
    "grantId",
    "createdAt",
    "updatedAt",
    "deletedAt",
  ])("rejects unexpected top-level field %s", (field) => {
    expect(
      sharedHabitContentSchema.safeParse({
        ...content(),
        [field]: "private",
      }).success,
    ).toBe(false);
  });

  it.each([
    null,
    [],
    {},
    "habit",
    1,
  ])("rejects malformed complete content %#", (input) => {
    expect(
      sharedHabitContentSchema.safeParse(input)
        .success,
    ).toBe(false);
  });

  it.each([
    "habit",
    "concurrency",
    "currentDay",
    "currentWeek",
    "statistics",
  ] as const)(
    "rejects private fields inside %s",
    (section) => {
      const value = weeklyContent();

      const malformed = {
        ...value,

        [section]: {
          ...value[section],
          privateNotes: "PRIVATE_OWNER_NOTE",
        },
      };

      expect(
        sharedHabitContentSchema.safeParse(
          malformed,
        ).success,
      ).toBe(false);
    },
  );

  it("rejects private fields inside historical records", () => {
    const value = content();

    expect(
      sharedHabitContentSchema.safeParse({
        ...value,

        recentHistory: [
          ...value.recentHistory.slice(0, 1),
          {
            ...value.recentHistory[1],
            notes: "PRIVATE_OWNER_NOTE",
          },
        ],
      }).success,
    ).toBe(false);
  });
});
