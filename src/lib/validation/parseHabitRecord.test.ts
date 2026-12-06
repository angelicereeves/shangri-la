import { describe, expect, it } from "vitest";
import { ZodError } from "zod";

import { parseHabitRecord } from "./parseHabitRecord";

import {
  HABIT_RECORD_IDENTITY_MISMATCH,
  habitRecordSchema,
} from "./habits";

import {
  HabitRecordIntegrityError,
} from "@/lib/errors/habitRecordErrors";

import {
  HabitRecordIntegrityError as LegacyIntegrityError,
} from "@/features/habits/utils/records";

const validRecord = {
  id: "habit-001_2026-12-05",
  userId: "user-001",
  habitId: "habit-001",
  habitRevisionId: "revision-001",
  dateKey: "2026-12-05",
  timezone: "Europe/Tirane",
  value: 1,
  notes: "",
  source: "manual",
  version: 1,
  createdAt: "2026-12-05T08:00:00.000Z",
  updatedAt: "2026-12-05T08:00:00.000Z",
};

describe("parseHabitRecord", () => {
  describe("valid records", () => {
    it("returns a validated record", () => {
      expect(
        parseHabitRecord(validRecord)
      ).toEqual(validRecord);
    });

    it("preserves the supplied record", () => {
      const input = { ...validRecord };

      parseHabitRecord(input);

      expect(input).toEqual(validRecord);
    });

    it("accepts the maximum composite identifier length", () => {
      const habitId = "a".repeat(150);

      const record = {
        ...validRecord,
        habitId,
        id: `${habitId}_${validRecord.dateKey}`,
      };

      expect(
        parseHabitRecord(record).id
      ).toHaveLength(161);
    });

    it("preserves meaningful identifier whitespace", () => {
      const habitId = " habit ";

      const record = {
        ...validRecord,
        habitId,
        id: `${habitId}_${validRecord.dateKey}`,
      };

      expect(
        parseHabitRecord(record)
      ).toEqual(record);
    });
  });

  describe("isolated identity mismatches", () => {
    it.each([
      {
        id: "another-habit_2026-12-05",
      },
      {
        id: "habit-001_2026-12-04",
      },
      {
        habitId: "another-habit",
      },
      {
        dateKey: "2026-12-04",
      },
      {
        habitId: "Habit-001",
      },
      {
        habitId: "habit-001 ",
      },
    ])("classifies mismatch %#", (overrides) => {
      expect(() =>
        parseHabitRecord({
          ...validRecord,
          ...overrides,
        })
      ).toThrow(HabitRecordIntegrityError);
    });

    it("preserves backward-compatible class identity", () => {
      expect(LegacyIntegrityError).toBe(
        HabitRecordIntegrityError
      );
    });

    it("supports existing error consumers", () => {
      expect(() =>
        parseHabitRecord({
          ...validRecord,
          habitId: "another-habit",
        })
      ).toThrow(LegacyIntegrityError);
    });

    it("preserves the identity mismatch message", () => {
      expect(() =>
        parseHabitRecord({
          ...validRecord,
          habitId: "another-habit",
        })
      ).toThrow(
        "The habit record identifier does not match " +
          "its habit and calendar date."
      );
    });
  });

  describe("malformed records", () => {
    it.each([
      { id: "" },
      { id: "invalid-record-id" },
      { id: "habit/001_2026-12-05" },
      { habitId: "" },
      { habitId: "habit/001" },
      { habitId: "a".repeat(151) },
      { dateKey: "2026-02-30" },
      { dateKey: "invalid-date" },
      { userId: "" },
      { habitRevisionId: "" },
      { version: 0 },
      { version: -1 },
      { value: -1 },
      { value: Number.NaN },
      { timezone: "invalid-timezone" },
      { source: "invalid-source" },
      { createdAt: "invalid-timestamp" },
      { updatedAt: "invalid-timestamp" },
      { unexpectedField: true },
    ])("preserves validation failure %#", (overrides) => {
      expect(() =>
        parseHabitRecord({
          ...validRecord,
          ...overrides,
        })
      ).toThrow(ZodError);
    });

    const invalidInputs: unknown[] = [
      undefined,
      null,
      true,
      false,
      0,
      1,
      "",
      "record",
      [],
      ["record"],
      {},
      Symbol("record"),
      () => validRecord,
    ];

    it.each(
      invalidInputs.map((value) => ({ value }))
    )("rejects invalid runtime input %#", ({ value }) => {
      expect(() =>
        parseHabitRecord(value)
      ).toThrow(ZodError);
    });
  });

  describe("combined validation failures", () => {
    it.each([
      { version: 0 },
      { value: -1 },
      { timezone: "invalid-timezone" },
      { userId: "" },
      { habitRevisionId: "" },
      { unexpectedField: true },
    ])("preserves mixed validation failure %#", (overrides) => {
      expect(() =>
        parseHabitRecord({
          ...validRecord,
          habitId: "another-habit",
          ...overrides,
        })
      ).toThrow(ZodError);
    });

    it("preserves multiple validation issues", () => {
      try {
        parseHabitRecord({
          ...validRecord,
          habitId: "another-habit",
          version: 0,
        });

        throw new Error("Expected validation to fail.");
      } catch (error) {
        expect(error).toBeInstanceOf(ZodError);

        if (!(error instanceof ZodError)) {
          throw error;
        }

        expect(error.issues.length).toBeGreaterThan(1);

        expect(
          error.issues.some(
            (issue) => issue.path[0] === "version"
          )
        ).toBe(true);

        expect(
          error.issues.some(
            (issue) =>
              issue.code === "custom" &&
              issue.params?.reason ===
                HABIT_RECORD_IDENTITY_MISMATCH
          )
        ).toBe(true);
      }
    });
  });

  describe("schema compatibility", () => {
    it("keeps direct schema validation independent", () => {
      expect(() =>
        habitRecordSchema.parse({
          ...validRecord,
          habitId: "another-habit",
        })
      ).toThrow(ZodError);
    });

    it("exposes a machine-readable mismatch marker", () => {
      const result = habitRecordSchema.safeParse({
        ...validRecord,
        habitId: "another-habit",
      });

      expect(result.success).toBe(false);

      if (result.success) {
        throw new Error("Expected validation to fail.");
      }

      expect(result.error.issues).toEqual([
        expect.objectContaining({
          code: "custom",
          path: ["id"],
          params: {
            reason: HABIT_RECORD_IDENTITY_MISMATCH,
          },
        }),
      ]);
    });
  });
});