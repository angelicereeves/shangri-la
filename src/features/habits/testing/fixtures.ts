import type {
  Habit,
  HabitConfiguration,
  HabitRecord,
  HabitRevision,
} from "@/types/habits";

import {
  createHabitSchema,
  habitSchema,
  habitRevisionSchema,
  habitRecordSchema,
} from "@/lib/validation/habits";

/* =========================================================
   Shared test constants
========================================================= */

export const TEST_USER_ID = "test-user-001";

export const TEST_HABIT_ID = "test-habit-001";

export const TEST_REVISION_ID = "test-revision-001";

export const TEST_TIMEZONE = "Europe/Tirane";

export const TEST_START_DATE = "2026-11-30";

export const TEST_TODAY = "2026-12-04";

export const TEST_TIMESTAMP =
  "2026-11-30T08:00:00.000Z";

/* =========================================================
   Habit configuration factory
========================================================= */

export function createTestHabitConfiguration(
  overrides: Partial<HabitConfiguration> = {}
): HabitConfiguration {
  return createHabitSchema.parse({
    name: "Daily Exercise",

    description: "Complete daily physical activity.",

    category: "physical-wellness",

    customCategory: null,

    color: "emerald",

    icon: "dumbbell",

    tracking: {
      type: "boolean",
    },

    recurrence: {
      type: "daily",
    },

    startDate: TEST_START_DATE,

    endDate: null,

    timezone: TEST_TIMEZONE,

    ...overrides,
  });
}

/* =========================================================
   Habit entity factory
========================================================= */

export function createTestHabit(
  overrides: Partial<Habit> = {}
): Habit {
  return habitSchema.parse({
    ...createTestHabitConfiguration(),

    id: TEST_HABIT_ID,

    userId: TEST_USER_ID,

    status: "active",

    currentRevisionId: TEST_REVISION_ID,

    version: 1,

    createdAt: TEST_TIMESTAMP,

    updatedAt: TEST_TIMESTAMP,

    ...overrides,
  });
}

/* =========================================================
   Historical revision factory
========================================================= */

export function createTestHabitRevision(
  overrides: Partial<HabitRevision> = {}
): HabitRevision {
  return habitRevisionSchema.parse({
    ...createTestHabitConfiguration(),

    id: TEST_REVISION_ID,

    userId: TEST_USER_ID,

    habitId: TEST_HABIT_ID,

    status: "active",

    effectiveFrom: TEST_START_DATE,

    revisionNumber: 1,

    createdAt: TEST_TIMESTAMP,

    ...overrides,
  });
}

/* =========================================================
   Daily record factory
========================================================= */

export function createTestHabitRecord(
  overrides: Partial<HabitRecord> = {}
): HabitRecord {
  const habitId =
    overrides.habitId ?? TEST_HABIT_ID;

  const dateKey =
    overrides.dateKey ?? TEST_START_DATE;

  return habitRecordSchema.parse({
    id: `${habitId}_${dateKey}`,

    userId: TEST_USER_ID,

    habitId,

    habitRevisionId: TEST_REVISION_ID,

    dateKey,

    timezone: TEST_TIMEZONE,

    value: 1,

    notes: "",

    source: "manual",

    version: 1,

    createdAt: TEST_TIMESTAMP,

    updatedAt: TEST_TIMESTAMP,

    ...overrides,
  });
}

/* =========================================================
   Boolean habit fixture
========================================================= */

export function createBooleanHabitFixture(
  overrides: Partial<HabitConfiguration> = {}
) {
  const configuration =
    createTestHabitConfiguration({
      name: "Daily Reading",

      category: "personal-growth",

      icon: "book",

      tracking: {
        type: "boolean",
      },

      ...overrides,
    });

  return {
    habit: createTestHabit(configuration),

    revision:
      createTestHabitRevision(configuration),
  };
}

/* =========================================================
   Quantity habit fixture
========================================================= */

export function createQuantityHabitFixture(
  target = 10,
  unit = "pages",
  overrides: Partial<HabitConfiguration> = {}
) {
  const configuration =
    createTestHabitConfiguration({
      name: "Read Pages",

      category: "personal-growth",

      icon: "book",

      tracking: {
        type: "quantity",

        target,

        unit,
      },

      ...overrides,
    });

  return {
    habit: createTestHabit(configuration),

    revision:
      createTestHabitRevision(configuration),
  };
}

/* =========================================================
   Duration habit fixture
========================================================= */

export function createDurationHabitFixture(
  target = 30,
  overrides: Partial<HabitConfiguration> = {}
) {
  const configuration =
    createTestHabitConfiguration({
      name: "Practice Guitar",

      category: "personal-growth",

      icon: "guitar",

      tracking: {
        type: "duration",

        target,
      },

      ...overrides,
    });

  return {
    habit: createTestHabit(configuration),

    revision:
      createTestHabitRevision(configuration),
  };
}

/* =========================================================
   Limit habit fixture
========================================================= */

export function createLimitHabitFixture(
  target = 0,
  unit = "cigarettes",
  overrides: Partial<HabitConfiguration> = {}
) {
  const configuration =
    createTestHabitConfiguration({
      name: "Limit Cigarettes",

      category: "physical-wellness",

      icon: "target",

      tracking: {
        type: "limit",

        target,

        unit,
      },

      ...overrides,
    });

  return {
    habit: createTestHabit(configuration),

    revision:
      createTestHabitRevision(configuration),
  };
}

/* =========================================================
   Weekly frequency habit fixture
========================================================= */

export function createWeeklyFrequencyHabitFixture(
  targetDays = 3,
  overrides: Partial<HabitConfiguration> = {}
) {
  const configuration =
    createTestHabitConfiguration({
      name: "Weekly Exercise",

      category: "physical-wellness",

      icon: "dumbbell",

      tracking: {
        type: "boolean",
      },

      recurrence: {
        type: "weekly-frequency",

        targetDays,

        weekStartsOn: "monday",
      },

      ...overrides,
    });

  return {
    habit: createTestHabit(configuration),

    revision:
      createTestHabitRevision(configuration),
  };
}

/* =========================================================
   Weekly cumulative habit fixture
========================================================= */

export function createWeeklyTotalHabitFixture(
  target = 150,
  overrides: Partial<HabitConfiguration> = {}
) {
  const configuration =
    createTestHabitConfiguration({
      name: "Weekly Exercise Minutes",

      category: "physical-wellness",

      icon: "timer",

      tracking: {
        type: "duration",

        target,
      },

      recurrence: {
        type: "weekly-total",

        weekStartsOn: "monday",
      },

      ...overrides,
    });

  return {
    habit: createTestHabit(configuration),

    revision:
      createTestHabitRevision(configuration),
  };
}