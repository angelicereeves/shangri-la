import {
  describe,
  expect,
  it,
} from "vitest";

import {
  composeHabitRecordId,
  matchesHabitRecordIdentity,
} from "./habitRecordIdentity";

import {
  createHabitRecordId,
} from "./habitIdentifiers";

import {
  habitRecordIdSchema,
} from "@/lib/validation/habits";

const DATE = "2026-12-05";

describe("habit record identity validation boundary", () => {
  const invalidComponents = [
    ["", DATE],
    [" ", DATE],
    [".", DATE],
    ["..", DATE],
    ["habit/one", DATE],
    ["__reserved__", DATE],
    ["habit\u0000", DATE],
    ["habit\u009f", DATE],
    ["habit\ud800", DATE],
    ["habit\udc00", DATE],
    ["a".repeat(151), DATE],
    ["🌿".repeat(76), DATE],
    ["habit", ""],
    ["habit", "2026-02-30"],
    ["habit", "2026-13-01"],
    ["habit", "2026-12-05 "],
    ["habit", "2026-12-05\n"],
    ["habit", "2026-1-05"],
  ] as const;

  it.each(invalidComponents)(
    "rejects matching but invalid identity components (case %#)",
    (habitId, dateKey) => {
      const recordId = composeHabitRecordId(
        habitId,
        dateKey
      );

      expect(
        matchesHabitRecordIdentity(
          recordId,
          habitId,
          dateKey
        )
      ).toBe(true);

      expect(
        habitRecordIdSchema.safeParse(
          recordId
        ).success
      ).toBe(false);

      expect(() =>
        createHabitRecordId(
          habitId,
          dateKey
        )
      ).toThrow();
    }
  );

  it.each([
    "habit",
    "habit_",
    "__",
    "___",
    " habit ",
    "caf\u00e9",
    "cafe\u0301",
    "习惯",
    "🌿",
    "a".repeat(150),
    "🌿".repeat(75),
  ])(
    "accepts matching and valid identity components (case %#)",
    (habitId) => {
      const recordId = composeHabitRecordId(
        habitId,
        DATE
      );

      expect(
        matchesHabitRecordIdentity(
          recordId,
          habitId,
          DATE
        )
      ).toBe(true);

      expect(
        habitRecordIdSchema.parse(recordId)
      ).toBe(recordId);

      expect(
        createHabitRecordId(habitId, DATE)
      ).toBe(recordId);
    }
  );
});