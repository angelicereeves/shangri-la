import { describe, expect, it } from "vitest";
import { ZodError } from "zod";

import {
  assertExistingHabitRecordCompatibility,
  HabitRecordIntegrityError,
} from "./records";

import {
  createTestHabit,
  createTestHabitRecord,
  createTestHabitRevision,
  TEST_START_DATE,
} from "../testing/fixtures";

import type { HabitRevision } from "@/types/habits";

/* =========================================================
   Historical revision runtime validation
========================================================= */

describe("Historical revision runtime validation", () => {
  function createContext() {
    return {
      habit: createTestHabit(),
      record: createTestHabitRecord(),
      originalRevision: createTestHabitRevision(),
      effectiveRevision: createTestHabitRevision(),
    };
  }

  function assertCompatible(
    context: ReturnType<typeof createContext>
  ): void {
    assertExistingHabitRecordCompatibility(
      context.record,
      context.habit,
      [context.originalRevision],
      context.effectiveRevision,
      TEST_START_DATE
    );
  }

  const malformedFields = [
    {
      label: "zero revision number",
      overrides: { revisionNumber: 0 },
    },
    {
      label: "negative revision number",
      overrides: { revisionNumber: -1 },
    },
    {
      label: "fractional revision number",
      overrides: { revisionNumber: 1.5 },
    },
    {
      label: "unsafe revision number",
      overrides: {
        revisionNumber: Number.MAX_SAFE_INTEGER + 1,
      },
    },
    {
      label: "NaN revision number",
      overrides: { revisionNumber: NaN },
    },
    {
      label: "infinite revision number",
      overrides: { revisionNumber: Infinity },
    },
    {
      label: "missing revision number",
      overrides: { revisionNumber: undefined },
    },
    {
      label: "string revision number",
      overrides: { revisionNumber: "1" },
    },
    {
      label: "empty name",
      overrides: { name: "" },
    },
    {
      label: "missing name",
      overrides: { name: undefined },
    },
    {
      label: "numeric name",
      overrides: { name: 123 },
    },
    {
      label: "invalid status",
      overrides: { status: "invalid-status" },
    },
    {
      label: "missing status",
      overrides: { status: undefined },
    },
    {
      label: "null status",
      overrides: { status: null },
    },
    {
      label: "invalid calendar date",
      overrides: { effectiveFrom: "2026-02-30" },
    },
    {
      label: "empty effective date",
      overrides: { effectiveFrom: "" },
    },
    {
      label: "missing effective date",
      overrides: { effectiveFrom: undefined },
    },
    {
      label: "invalid date format",
      overrides: { effectiveFrom: "2026-2-01" },
    },
    {
      label: "invalid timezone",
      overrides: { timezone: "Invalid/Timezone" },
    },
    {
      label: "missing timezone",
      overrides: { timezone: undefined },
    },
    {
      label: "empty timezone",
      overrides: { timezone: "" },
    },
    {
      label: "missing tracking configuration",
      overrides: { tracking: undefined },
    },
    {
      label: "null tracking configuration",
      overrides: { tracking: null },
    },
    {
      label: "empty tracking configuration",
      overrides: { tracking: {} },
    },
    {
      label: "missing recurrence configuration",
      overrides: { recurrence: undefined },
    },
    {
      label: "null recurrence configuration",
      overrides: { recurrence: null },
    },
    {
      label: "empty recurrence configuration",
      overrides: { recurrence: {} },
    },
    {
      label: "empty habit identifier",
      overrides: { habitId: "" },
    },
    {
      label: "invalid habit identifier",
      overrides: { habitId: "habit/001" },
    },
    {
      label: "oversized habit identifier",
      overrides: { habitId: "a".repeat(151) },
    },
    {
      label: "empty user identifier",
      overrides: { userId: "" },
    },
    {
      label: "invalid user identifier",
      overrides: { userId: "user/001" },
    },
  ];

  /* =======================================================
     Valid baseline
  ======================================================= */

  it("accepts valid original and effective revisions", () => {
    expect(() =>
      assertCompatible(createContext())
    ).not.toThrow();
  });

  /* =======================================================
     Equivalent runtime validation
  ======================================================= */

  describe.each([
    "originalRevision",
    "effectiveRevision",
  ] as const)("%s validation", (role) => {
    it.each(malformedFields)(
      "rejects $label with a schema error",
      ({ overrides }) => {
        const context = createContext();

        context[role] = {
          ...context[role],
          ...overrides,
        } as HabitRevision;

        expect(() =>
          assertCompatible(context)
        ).toThrow(ZodError);
      }
    );
  });

  /* =======================================================
     Relational integrity
  ======================================================= */

  describe.each([
    "originalRevision",
    "effectiveRevision",
  ] as const)("%s ownership", (role) => {
    it("rejects a revision belonging to another user", () => {
      const context = createContext();

      context[role] = {
        ...context[role],
        userId: "another-user",
      };

      expect(() =>
        assertCompatible(context)
      ).toThrow(HabitRecordIntegrityError);
    });

    it("rejects a revision belonging to another habit", () => {
      const context = createContext();

      context[role] = {
        ...context[role],
        habitId: "another-habit",
      };

      expect(() =>
        assertCompatible(context)
      ).toThrow(HabitRecordIntegrityError);
    });
  });

  /* =======================================================
     Revision identifier boundaries
  ======================================================= */

  describe("maximum-length revision identifiers", () => {
    const validIds = [
      "a".repeat(139),
      "a".repeat(140),
      "a".repeat(149),
      "a".repeat(150),
      "é".repeat(150),
      "漢".repeat(150),
      "😀".repeat(75),
    ];

    it.each(validIds)(
      "accepts a valid revision identifier %#",
      (revisionId) => {
        const context = createContext();

        context.habit = {
          ...context.habit,
          currentRevisionId: revisionId,
        };

        context.record = {
          ...context.record,
          habitRevisionId: revisionId,
        };

        context.originalRevision = {
          ...context.originalRevision,
          id: revisionId,
        };

        context.effectiveRevision = {
          ...context.effectiveRevision,
          id: revisionId,
        };

        expect(() =>
          assertCompatible(context)
        ).not.toThrow();
      }
    );
  });

  /* =======================================================
     Input preservation
  ======================================================= */

  describe("input preservation", () => {
    it("preserves valid inputs after successful validation", () => {
      const context = createContext();
      const before = structuredClone(context);

      assertCompatible(context);

      expect(context).toEqual(before);
    });

    it("preserves malformed original revision data", () => {
      const context = createContext();

      context.originalRevision = {
        ...context.originalRevision,
        revisionNumber: 0,
      };

      const before = structuredClone(context);

      expect(() =>
        assertCompatible(context)
      ).toThrow(ZodError);

      expect(context).toEqual(before);
    });

    it("preserves malformed effective revision data", () => {
      const context = createContext();

      context.effectiveRevision = {
        ...context.effectiveRevision,
        revisionNumber: 0,
      };

      const before = structuredClone(context);

      expect(() =>
        assertCompatible(context)
      ).toThrow(ZodError);

      expect(context).toEqual(before);
    });

    it("preserves inputs after an ownership failure", () => {
      const context = createContext();

      context.originalRevision = {
        ...context.originalRevision,
        userId: "another-user",
      };

      const before = structuredClone(context);

      expect(() =>
        assertCompatible(context)
      ).toThrow(HabitRecordIntegrityError);

      expect(context).toEqual(before);
    });
  });

  /* =======================================================
     Validation recovery
  ======================================================= */

  describe("validation recovery", () => {
    it("recovers after malformed original revision data", () => {
      const context = createContext();

      const validRevision = structuredClone(
        context.originalRevision
      );

      context.originalRevision = {
        ...context.originalRevision,
        revisionNumber: 0,
      };

      expect(() =>
        assertCompatible(context)
      ).toThrow(ZodError);

      context.originalRevision = validRevision;

      expect(() =>
        assertCompatible(context)
      ).not.toThrow();
    });

    it("recovers after malformed effective revision data", () => {
      const context = createContext();

      const validRevision = structuredClone(
        context.effectiveRevision
      );

      context.effectiveRevision = {
        ...context.effectiveRevision,
        revisionNumber: 0,
      };

      expect(() =>
        assertCompatible(context)
      ).toThrow(ZodError);

      context.effectiveRevision = validRevision;

      expect(() =>
        assertCompatible(context)
      ).not.toThrow();
    });
  });
});