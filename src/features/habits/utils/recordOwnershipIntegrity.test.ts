import { describe, expect, it } from "vitest";
import { ZodError } from "zod";

import {
  assertHabitRecordOwnership,
  HabitRecordIntegrityError,
} from "./records";

import {
  createTestHabit,
  createTestHabitRecord,
  TEST_START_DATE,
  TEST_TODAY,
} from "@/features/habits/testing/fixtures";

import type { HabitRecord } from "@/types/habits";

/* =========================================================
   Test helpers
========================================================= */

function assertOwnership(
  overrides: Partial<HabitRecord> = {}
): void {
  assertHabitRecordOwnership(
    {
      ...createTestHabitRecord(),
      ...overrides,
    },
    createTestHabit(),
    TEST_START_DATE
  );
}

/* =========================================================
   Valid ownership
========================================================= */

describe("Record ownership integrity", () => {
  describe("valid records", () => {
    it("accepts a correctly owned record", () => {
      expect(() =>
        assertOwnership()
      ).not.toThrow();
    });

    it("does not mutate the supplied record or habit", () => {
      const record = createTestHabitRecord();
      const habit = createTestHabit();

      const originalRecord = structuredClone(record);
      const originalHabit = structuredClone(habit);

      assertHabitRecordOwnership(
        record,
        habit,
        TEST_START_DATE
      );

      expect(record).toEqual(originalRecord);
      expect(habit).toEqual(originalHabit);
    });
  });

  /* =======================================================
     Malformed record data
  ======================================================= */

  describe("malformed record validation", () => {
    const malformedRecords: Partial<HabitRecord>[] = [
      { id: "" },
      { id: "incorrect-record-id" },
      { id: "habit/001_2026-11-30" },
      { id: "habit_2026-02-30" },
      { habitId: "" },
      { habitId: "habit/001" },
      { habitId: "a".repeat(151) },
      { userId: "" },
      { userId: "invalid/user" },
      { habitRevisionId: "" },
      { dateKey: "invalid-date" },
      { dateKey: "2026-02-30" },
      { version: 0 },
      { version: -1 },
      { version: 1.5 },
      { value: -1 },
      { value: Number.NaN },
      { value: Number.POSITIVE_INFINITY },
      { timezone: "invalid-timezone" },
      { createdAt: "invalid-timestamp" },
      { updatedAt: "invalid-timestamp" },
    ];

    it.each(malformedRecords)(
      "preserves malformed record validation error %#",
      (overrides) => {
        expect(() =>
          assertOwnership(overrides)
        ).toThrow(ZodError);
      }
    );

    const invalidRecords: unknown[] = [
      undefined,
      null,
      false,
      true,
      0,
      1,
      "",
      "record",
      [],
      ["record"],
      {},
      Symbol("record"),
      () => createTestHabitRecord(),
    ];

    it.each(
      invalidRecords.map((value) => ({ value }))
    )(
      "rejects malformed runtime record %#",
      ({ value }) => {
        expect(() =>
          assertHabitRecordOwnership(
            value as HabitRecord,
            createTestHabit(),
            TEST_START_DATE
          )
        ).toThrow(ZodError);
      }
    );
  });

  /* =======================================================
     Deterministic identity inconsistencies
  ======================================================= */

  describe("deterministic identity inconsistencies", () => {
    const mismatches: Partial<HabitRecord>[] = [
      {
        id: `another-habit_${TEST_START_DATE}`,
      },
      {
        habitId: "another-habit",
      },
      {
        dateKey: TEST_TODAY,
      },
      {
        habitId: "another-habit",
        dateKey: TEST_TODAY,
      },
    ];

    it.each(mismatches)(
      "classifies isolated identity mismatch %#",
      (overrides) => {
        expect(() =>
          assertOwnership(overrides)
        ).toThrow(HabitRecordIntegrityError);
      }
    );
  });

  /* =======================================================
     Contextual ownership
  ======================================================= */

  describe("contextual ownership violations", () => {
    it("rejects a valid record belonging to another user", () => {
      expect(() =>
        assertOwnership({
          userId: "another-user",
        })
      ).toThrow(HabitRecordIntegrityError);
    });

    it("rejects a valid record belonging to another habit", () => {
      expect(() =>
        assertOwnership({
          habitId: "another-habit",
          id: `another-habit_${TEST_START_DATE}`,
        })
      ).toThrow(HabitRecordIntegrityError);
    });

    it("rejects a valid record belonging to another date", () => {
      const record = createTestHabitRecord();

      expect(() =>
        assertOwnership({
          dateKey: TEST_TODAY,
          id: `${record.habitId}_${TEST_TODAY}`,
        })
      ).toThrow(HabitRecordIntegrityError);
    });

    it("preserves case-sensitive account ownership", () => {
      const habit = createTestHabit({
        userId: "case-sensitive-user",
      });

      const record = createTestHabitRecord({
        userId: "Case-sensitive-user",
      });

      expect(() =>
        assertHabitRecordOwnership(
          record,
          habit,
          TEST_START_DATE
        )
      ).toThrow(HabitRecordIntegrityError);
    });

    it("does not normalize account identifiers", () => {
      const habit = createTestHabit({
        userId: "user",
      });

      const record = createTestHabitRecord({
        userId: "user ",
      });

      expect(() =>
        assertHabitRecordOwnership(
          record,
          habit,
          TEST_START_DATE
        )
      ).toThrow(HabitRecordIntegrityError);
    });

    it("does not normalize habit identifiers", () => {
      const record = createTestHabitRecord();
      const habitId = `${record.habitId} `;

      expect(() =>
        assertOwnership({
          habitId,
          id: `${habitId}_${TEST_START_DATE}`,
        })
      ).toThrow(HabitRecordIntegrityError);
    });
  });

  /* =======================================================
     Combined validation failures
  ======================================================= */

  describe("mixed validation failures", () => {
    const malformedOverrides: Partial<HabitRecord>[] = [
      { version: 0 },
      { value: -1 },
      { timezone: "invalid-timezone" },
      { userId: "" },
      { habitRevisionId: "" },
      { createdAt: "invalid-timestamp" },
      { updatedAt: "invalid-timestamp" },
    ];

    it.each(malformedOverrides)(
      "preserves mixed validation error %#",
      (overrides) => {
        expect(() =>
          assertOwnership({
            habitId: "another-habit",
            ...overrides,
          })
        ).toThrow(ZodError);
      }
    );

    it("preserves malformed identifier diagnostics", () => {
      expect(() =>
        assertOwnership({
          id: "malformed-identifier",
          habitId: "another-habit",
        })
      ).toThrow(ZodError);
    });
  });

  /* =======================================================
     Requested context validation
  ======================================================= */

  describe("requested context validation", () => {
    it.each([
      "",
      "invalid-date",
      "2026-02-30",
      "2026-13-01",
      "2026-12-5",
    ])(
      "rejects invalid requested date %s",
      (dateKey) => {
        expect(() =>
          assertHabitRecordOwnership(
            createTestHabitRecord(),
            createTestHabit(),
            dateKey
          )
        ).toThrow(ZodError);
      }
    );

    it("rejects a malformed parent habit identifier", () => {
      const habit = {
        ...createTestHabit(),
        id: "invalid/habit",
      };

      expect(() =>
        assertHabitRecordOwnership(
          createTestHabitRecord(),
          habit,
          TEST_START_DATE
        )
      ).toThrow(ZodError);
    });

    it("rejects a malformed parent account identifier", () => {
      const habit = {
        ...createTestHabit(),
        userId: "",
      };

      expect(() =>
        assertHabitRecordOwnership(
          createTestHabitRecord(),
          habit,
          TEST_START_DATE
        )
      ).toThrow(ZodError);
    });

    it("rejects a malformed parent version", () => {
      const habit = {
        ...createTestHabit(),
        version: 0,
      };

      expect(() =>
        assertHabitRecordOwnership(
          createTestHabitRecord(),
          habit,
          TEST_START_DATE
        )
      ).toThrow(ZodError);
    });
  });
});