import { describe, expect, it } from "vitest";
import { ZodError } from "zod";

import {
  assertHabitRecordOwnership,
  buildHabitRecordId,
  HabitRecordIntegrityError,
} from "./records";

import {
  createHabitRecordId,
} from "@/lib/utils/habitIdentifiers";

import {
  habitRecordIdSchema,
} from "@/lib/validation/habits";

import { HABIT_LIMITS } from "@/config/habits";

import {
  createTestHabit,
  createTestHabitRecord,
  TEST_START_DATE,
  TEST_TODAY,
} from "@/features/habits/testing/fixtures";

/* =========================================================
   Domain record identifier integration
========================================================= */

describe("Domain record identifier integration", () => {
  const validHabitIds = [
    "a",
    "habit-001",
    "a".repeat(128),
    "a".repeat(138),
    "a".repeat(139),
    "a".repeat(140),
    "a".repeat(141),
    "a".repeat(149),
    "a".repeat(150),
    "é".repeat(150),
    "漢".repeat(150),
    "😀".repeat(75),
    "habit_with_underscores",
    "habit_2026-12-05",
    " habit",
    "habit ",
    " habit ",
    "café",
    "cafe\u0301",
    "__habit",
    "habit__",
  ];

  /* =======================================================
     Centralized construction
  ======================================================= */

  describe("centralized construction", () => {
    it.each(validHabitIds)(
      "matches the centralized constructor %#",
      (habitId) => {
        const actual = buildHabitRecordId(
          habitId,
          TEST_START_DATE
        );

        const expected = createHabitRecordId(
          habitId,
          TEST_START_DATE
        );

        expect(actual).toBe(expected);

        expect(actual).toBe(
          `${habitId}_${TEST_START_DATE}`
        );
      }
    );

    it.each(validHabitIds)(
      "produces a structurally valid identifier %#",
      (habitId) => {
        const recordId = buildHabitRecordId(
          habitId,
          TEST_START_DATE
        );

        expect(
          habitRecordIdSchema.parse(recordId)
        ).toBe(recordId);
      }
    );

    it("supports the maximum composite length", () => {
      const habitId = "a".repeat(
        HABIT_LIMITS.ENTITY_ID_LENGTH
      );

      const recordId = buildHabitRecordId(
        habitId,
        TEST_START_DATE
      );

      expect(recordId).toHaveLength(
        HABIT_LIMITS.RECORD_ID_LENGTH
      );

      expect(recordId).toHaveLength(161);
    });
  });

  /* =======================================================
     Ownership integration
  ======================================================= */

  describe("ownership with valid identifiers", () => {
    it.each(validHabitIds)(
      "accepts a correctly owned record %#",
      (habitId) => {
        const habit = createTestHabit({
          id: habitId,
        });

        const record = {
          ...createTestHabitRecord(),
          habitId,
          id: createHabitRecordId(
            habitId,
            TEST_START_DATE
          ),
        };

        expect(() =>
          assertHabitRecordOwnership(
            record,
            habit,
            TEST_START_DATE
          )
        ).not.toThrow();
      }
    );
  });

  /* =======================================================
     Invalid habit identifiers
  ======================================================= */

  describe("invalid habit identifiers", () => {
    const invalidHabitIds = [
      "",
      " ",
      "\t",
      "\n",
      ".",
      "..",
      "habit/001",
      "__reserved__",
      "____",
      "habit\u0000",
      "habit\u007f",
      "habit\u0085",
      "\uD800",
      "\uDC00",
      "a".repeat(151),
      "a".repeat(161),
      "é".repeat(151),
      "漢".repeat(151),
      "😀".repeat(76),
    ];

    it.each(invalidHabitIds)(
      "rejects invalid habit identifier %#",
      (habitId) => {
        expect(() =>
          buildHabitRecordId(
            habitId,
            TEST_START_DATE
          )
        ).toThrow(ZodError);
      }
    );
  });

  /* =======================================================
     Invalid calendar dates
  ======================================================= */

  describe("invalid calendar dates", () => {
    const invalidDates = [
      "",
      "invalid-date",
      "2026-2-01",
      "2026-02-30",
      "2026-13-01",
      "2026-00-01",
      "2026-12-00",
      "2026-12-32",
      "2026-12-05 ",
      " 2026-12-05",
      "2026-12-05T00:00:00Z",
    ];

    it.each(invalidDates)(
      "rejects invalid calendar date %#",
      (dateKey) => {
        expect(() =>
          buildHabitRecordId(
            "a".repeat(150),
            dateKey
          )
        ).toThrow(ZodError);
      }
    );
  });

  /* =======================================================
     Maximum-length contextual integrity
  ======================================================= */

  describe("maximum-length ownership protection", () => {
    const habitId = "a".repeat(150);

    function createContext() {
      return {
        habit: createTestHabit({
          id: habitId,
        }),

        record: {
          ...createTestHabitRecord(),
          habitId,
          id: createHabitRecordId(
            habitId,
            TEST_START_DATE
          ),
        },
      };
    }

    it("rejects a maximum-length record from another account", () => {
      const { habit, record } = createContext();

      expect(() =>
        assertHabitRecordOwnership(
          {
            ...record,
            userId: "another-user",
          },
          habit,
          TEST_START_DATE
        )
      ).toThrow(HabitRecordIntegrityError);
    });

    it("rejects a maximum-length record from another habit", () => {
      const { habit, record } = createContext();

      const otherHabitId = "b".repeat(150);

      expect(() =>
        assertHabitRecordOwnership(
          {
            ...record,
            habitId: otherHabitId,
            id: createHabitRecordId(
              otherHabitId,
              TEST_START_DATE
            ),
          },
          habit,
          TEST_START_DATE
        )
      ).toThrow(HabitRecordIntegrityError);
    });

    it("rejects a maximum-length record from another date", () => {
      const { habit, record } = createContext();

      expect(() =>
        assertHabitRecordOwnership(
          {
            ...record,
            dateKey: TEST_TODAY,
            id: createHabitRecordId(
              habitId,
              TEST_TODAY
            ),
          },
          habit,
          TEST_START_DATE
        )
      ).toThrow(HabitRecordIntegrityError);
    });

    it("rejects an internally inconsistent maximum-length identifier", () => {
      const { habit, record } = createContext();

      expect(() =>
        assertHabitRecordOwnership(
          {
            ...record,
            id: createHabitRecordId(
              "b".repeat(150),
              TEST_START_DATE
            ),
          },
          habit,
          TEST_START_DATE
        )
      ).toThrow(HabitRecordIntegrityError);
    });

    it("rejects an oversized composite identifier", () => {
      const { habit, record } = createContext();

      expect(() =>
        assertHabitRecordOwnership(
          {
            ...record,
            id: `${"a".repeat(151)}_${TEST_START_DATE}`,
          },
          habit,
          TEST_START_DATE
        )
      ).toThrow(ZodError);
    });

    it("preserves record and habit data exactly", () => {
      const { habit, record } = createContext();

      const originalHabit = structuredClone(habit);
      const originalRecord = structuredClone(record);

      assertHabitRecordOwnership(
        record,
        habit,
        TEST_START_DATE
      );

      expect(habit).toEqual(originalHabit);
      expect(record).toEqual(originalRecord);
    });
  });
});