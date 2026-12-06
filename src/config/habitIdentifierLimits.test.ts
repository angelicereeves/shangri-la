import { describe, expect, it } from "vitest";

import { HABIT_LIMITS } from "./habits";

describe("Habit identifier configuration", () => {
  describe("Identifier length limits", () => {
    it("defines the authentication user ID limit", () => {
      expect(HABIT_LIMITS.USER_ID_LENGTH).toBe(128);
    });

    it("preserves the existing entity ID limit", () => {
      expect(HABIT_LIMITS.ENTITY_ID_LENGTH).toBe(150);
    });

    it("defines the calendar date key length", () => {
      expect(HABIT_LIMITS.DATE_KEY_LENGTH).toBe(10);
    });

    it("defines the record ID separator length", () => {
      expect(
        HABIT_LIMITS.RECORD_ID_SEPARATOR_LENGTH
      ).toBe(1);
    });

    it("defines the composite record ID limit", () => {
      expect(HABIT_LIMITS.RECORD_ID_LENGTH).toBe(161);
    });
  });

  describe("Composite identifier relationships", () => {
    it("derives the record limit from its components", () => {
      expect(HABIT_LIMITS.RECORD_ID_LENGTH).toBe(
        HABIT_LIMITS.ENTITY_ID_LENGTH +
          HABIT_LIMITS.RECORD_ID_SEPARATOR_LENGTH +
          HABIT_LIMITS.DATE_KEY_LENGTH
      );
    });

    it("provides sufficient space for a maximum-length habit ID", () => {
      const habitId = "a".repeat(
        HABIT_LIMITS.ENTITY_ID_LENGTH
      );

      const recordId = `${habitId}_2026-12-05`;

      expect(recordId.length).toBe(
        HABIT_LIMITS.RECORD_ID_LENGTH
      );
    });

    it("matches the actual calendar date format length", () => {
      expect("2026-12-05".length).toBe(
        HABIT_LIMITS.DATE_KEY_LENGTH
      );
    });

    it("matches the actual separator length", () => {
      expect("_".length).toBe(
        HABIT_LIMITS.RECORD_ID_SEPARATOR_LENGTH
      );
    });

    it("preserves UTF-16 length semantics for composite identifiers", () => {
      const habitId = "😀".repeat(
        HABIT_LIMITS.ENTITY_ID_LENGTH / 2
      );

      expect(habitId.length).toBe(
        HABIT_LIMITS.ENTITY_ID_LENGTH
      );

      const recordId = `${habitId}_2026-12-05`;

      expect(recordId.length).toBe(
        HABIT_LIMITS.RECORD_ID_LENGTH
      );
    });
  });
});