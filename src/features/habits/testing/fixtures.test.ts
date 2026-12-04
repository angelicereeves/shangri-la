import {
  describe,
  expect,
  it,
} from "vitest";

import {
  TEST_USER_ID,
  TEST_HABIT_ID,
  TEST_REVISION_ID,
  TEST_START_DATE,
  TEST_TIMEZONE,
  createTestHabitConfiguration,
  createTestHabit,
  createTestHabitRevision,
  createTestHabitRecord,
  createBooleanHabitFixture,
  createQuantityHabitFixture,
  createDurationHabitFixture,
  createLimitHabitFixture,
  createWeeklyFrequencyHabitFixture,
  createWeeklyTotalHabitFixture,
} from "./fixtures";

describe("Habit test fixtures", () => {
  describe("Base configuration", () => {
    it("creates a valid default configuration", () => {
      const configuration =
        createTestHabitConfiguration();

      expect(configuration.tracking).toEqual({
        type: "boolean",
      });

      expect(configuration.recurrence).toEqual({
        type: "daily",
      });

      expect(configuration.startDate).toBe(
        TEST_START_DATE
      );

      expect(configuration.timezone).toBe(
        TEST_TIMEZONE
      );
    });

    it("supports configuration overrides", () => {
      const configuration =
        createTestHabitConfiguration({
          name: "Morning Walk",

          description: "Walk every morning.",

          color: "green",
        });

      expect(configuration.name).toBe(
        "Morning Walk"
      );

      expect(configuration.color).toBe(
        "green"
      );
    });

    it("rejects invalid configuration overrides", () => {
      expect(() =>
        createTestHabitConfiguration({
          name: "",
        })
      ).toThrow();
    });
  });

  describe("Habit entities", () => {
    it("creates a valid habit", () => {
      const habit = createTestHabit();

      expect(habit.id).toBe(TEST_HABIT_ID);

      expect(habit.userId).toBe(TEST_USER_ID);

      expect(habit.currentRevisionId).toBe(
        TEST_REVISION_ID
      );

      expect(habit.status).toBe("active");

      expect(habit.version).toBe(1);
    });

    it("supports lifecycle status overrides", () => {
      const habit = createTestHabit({
        status: "paused",
      });

      expect(habit.status).toBe("paused");
    });

    it("creates a valid historical revision", () => {
      const revision =
        createTestHabitRevision();

      expect(revision.id).toBe(
        TEST_REVISION_ID
      );

      expect(revision.habitId).toBe(
        TEST_HABIT_ID
      );

      expect(revision.revisionNumber).toBe(1);

      expect(revision.effectiveFrom).toBe(
        TEST_START_DATE
      );
    });
  });

  describe("Daily records", () => {
    it("creates a valid default record", () => {
      const record =
        createTestHabitRecord();

      expect(record.habitId).toBe(
        TEST_HABIT_ID
      );

      expect(record.habitRevisionId).toBe(
        TEST_REVISION_ID
      );

      expect(record.value).toBe(1);

      expect(record.source).toBe("manual");
    });

    it("generates a deterministic record identifier", () => {
      const record =
        createTestHabitRecord({
          dateKey: "2026-12-04",
        });

      expect(record.id).toBe(
        `${TEST_HABIT_ID}_2026-12-04`
      );
    });

    it("generates identifiers for custom habits", () => {
      const record =
        createTestHabitRecord({
          habitId: "custom-habit",

          dateKey: "2026-12-04",
        });

      expect(record.id).toBe(
        "custom-habit_2026-12-04"
      );
    });

    it("preserves explicit zero values", () => {
      const record =
        createTestHabitRecord({
          value: 0,
        });

      expect(record.value).toBe(0);
    });

    it("rejects negative recorded values", () => {
      expect(() =>
        createTestHabitRecord({
          value: -1,
        })
      ).toThrow();
    });
  });

  describe("Tracking fixtures", () => {
    it("creates a boolean habit", () => {
      const { habit, revision } =
        createBooleanHabitFixture();

      expect(habit.tracking).toEqual({
        type: "boolean",
      });

      expect(revision.tracking).toEqual(
        habit.tracking
      );
    });

    it("creates a quantity habit", () => {
      const { habit } =
        createQuantityHabitFixture(
          20,
          "pages"
        );

      expect(habit.tracking).toEqual({
        type: "quantity",

        target: 20,

        unit: "pages",
      });
    });

    it("creates a duration habit", () => {
      const { habit } =
        createDurationHabitFixture(45);

      expect(habit.tracking).toEqual({
        type: "duration",

        target: 45,
      });
    });

    it("creates a zero-target limit habit", () => {
      const { habit } =
        createLimitHabitFixture();

      expect(habit.tracking).toEqual({
        type: "limit",

        target: 0,

        unit: "cigarettes",
      });
    });

    it("creates a nonzero limit habit", () => {
      const { habit } =
        createLimitHabitFixture(
          60,
          "minutes"
        );

      expect(habit.tracking).toEqual({
        type: "limit",

        target: 60,

        unit: "minutes",
      });
    });
  });

  describe("Weekly fixtures", () => {
    it("creates a weekly frequency habit", () => {
      const { habit } =
        createWeeklyFrequencyHabitFixture(5);

      expect(habit.recurrence).toEqual({
        type: "weekly-frequency",

        targetDays: 5,

        weekStartsOn: "monday",
      });
    });

    it("creates a weekly cumulative habit", () => {
      const { habit } =
        createWeeklyTotalHabitFixture(150);

      expect(habit.tracking).toEqual({
        type: "duration",

        target: 150,
      });

      expect(habit.recurrence).toEqual({
        type: "weekly-total",

        weekStartsOn: "monday",
      });
    });

    it("maintains consistent habit and revision relationships", () => {
      const { habit, revision } =
        createWeeklyTotalHabitFixture();

      expect(revision.habitId).toBe(
        habit.id
      );

      expect(revision.userId).toBe(
        habit.userId
      );

      expect(revision.id).toBe(
        habit.currentRevisionId
      );

      expect(revision.tracking).toEqual(
        habit.tracking
      );

      expect(revision.recurrence).toEqual(
        habit.recurrence
      );
    });
  });

  describe("Fixture isolation", () => {
    it("creates independent objects", () => {
      const first = createTestHabit();

      const second = createTestHabit();

      first.name = "Modified Habit";

      expect(second.name).toBe(
        "Daily Exercise"
      );
    });

    it("creates independent nested configurations", () => {
      const first =
        createQuantityHabitFixture();

      const second =
        createQuantityHabitFixture();

      if (
        first.habit.tracking.type ===
        "quantity"
      ) {
        first.habit.tracking.target = 999;
      }

      expect(second.habit.tracking).toEqual({
        type: "quantity",

        target: 10,

        unit: "pages",
      });
    });
  });
});