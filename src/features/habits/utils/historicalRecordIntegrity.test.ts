import { describe, expect, it } from "vitest";
import { ZodError } from "zod";

import {
  assertExistingHabitRecordCompatibility,
} from "./records";

import {
  createTestHabit,
  createTestHabitRecord,
  createTestHabitRevision,
  TEST_START_DATE,
} from "../testing/fixtures";

describe("Historical record integrity", () => {
  function assertWithOriginalRevision(
    overrides: Record<string, unknown> = {}
  ): void {
    const habit = createTestHabit();
    const record = createTestHabitRecord();
    const effectiveRevision = createTestHabitRevision();

    const originalRevision = {
      ...createTestHabitRevision(),
      ...overrides,
    };

    assertExistingHabitRecordCompatibility(
      record,
      habit,
      [originalRevision],
      effectiveRevision,
      TEST_START_DATE
    );
  }

  describe("Valid original revision", () => {
    it("accepts a valid original revision", () => {
      expect(() =>
        assertWithOriginalRevision()
      ).not.toThrow();
    });
  });

  describe("Malformed original revision", () => {
    it.each([
      {
        label: "zero revision number",
        overrides: {
          revisionNumber: 0,
        },
      },
      {
        label: "negative revision number",
        overrides: {
          revisionNumber: -1,
        },
      },
      {
        label: "fractional revision number",
        overrides: {
          revisionNumber: 1.5,
        },
      },
      {
        label: "unsafe revision number",
        overrides: {
          revisionNumber: Number.MAX_SAFE_INTEGER + 1,
        },
      },
      {
        label: "non-finite revision number",
        overrides: {
          revisionNumber: Infinity,
        },
      },
      {
        label: "string revision number",
        overrides: {
          revisionNumber: "1",
        },
      },
      {
        label: "missing revision number",
        overrides: {
          revisionNumber: undefined,
        },
      },
      {
        label: "empty name",
        overrides: {
          name: "",
        },
      },
      {
        label: "missing name",
        overrides: {
          name: undefined,
        },
      },
      {
        label: "invalid status",
        overrides: {
          status: "invalid-status",
        },
      },
      {
        label: "missing status",
        overrides: {
          status: undefined,
        },
      },
      {
        label: "invalid effective date",
        overrides: {
          effectiveFrom: "2026-02-30",
        },
      },
      {
        label: "missing effective date",
        overrides: {
          effectiveFrom: undefined,
        },
      },
      {
        label: "empty effective date",
        overrides: {
          effectiveFrom: "",
        },
      },
    ])("rejects $label", ({ overrides }) => {
      expect(() =>
        assertWithOriginalRevision(overrides)
      ).toThrow(ZodError);
    });
  });

  describe("Validation recovery", () => {
    it("accepts valid data after rejecting malformed data", () => {
      expect(() =>
        assertWithOriginalRevision({
          revisionNumber: 0,
        })
      ).toThrow(ZodError);

      expect(() =>
        assertWithOriginalRevision()
      ).not.toThrow();
    });
  });
});