import { describe, expect, it } from "vitest";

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
   Effective revision authenticity
========================================================= */

describe("Effective revision authenticity", () => {
  function createContext() {
    const originalRevision = createTestHabitRevision();

    return {
      habit: createTestHabit(),
      record: createTestHabitRecord(),
      revisions: [originalRevision],
      effectiveRevision: structuredClone(originalRevision),
    };
  }

  function assertCompatible(
    context: ReturnType<typeof createContext>
  ): void {
    assertExistingHabitRecordCompatibility(
      context.record,
      context.habit,
      context.revisions,
      context.effectiveRevision,
      TEST_START_DATE
    );
  }

  /* =======================================================
     Valid revision authenticity
  ======================================================= */

  describe("valid effective revisions", () => {
    it("accepts the actual revision from the history", () => {
      const context = createContext();

      context.effectiveRevision = context.revisions[0];

      expect(() =>
        assertCompatible(context)
      ).not.toThrow();
    });

    it("accepts an equivalent cloned revision", () => {
      const context = createContext();

      expect(context.effectiveRevision).not.toBe(
        context.revisions[0]
      );

      expect(context.effectiveRevision).toEqual(
        context.revisions[0]
      );

      expect(() =>
        assertCompatible(context)
      ).not.toThrow();
    });
  });

  /* =======================================================
     Missing effective revision
  ======================================================= */

  describe("missing effective revisions", () => {
    it("rejects a valid revision absent from the history", () => {
      const context = createContext();

      context.effectiveRevision = {
        ...context.effectiveRevision,
        id: "unlisted-revision",
      };

      expect(() =>
        assertCompatible(context)
      ).toThrow(HabitRecordIntegrityError);
    });

    it("rejects an unlisted revision with a higher revision number", () => {
      const context = createContext();

      context.effectiveRevision = {
        ...context.effectiveRevision,
        id: "unlisted-successor",
        revisionNumber: 2,
      };

      expect(() =>
        assertCompatible(context)
      ).toThrow(HabitRecordIntegrityError);
    });
  });

  /* =======================================================
     Altered revision snapshots
  ======================================================= */

  describe("altered effective revision snapshots", () => {
    const alterations: {
      label: string;
      alter: (revision: HabitRevision) => HabitRevision;
    }[] = [
      {
        label: "revision number",
        alter: (revision) => ({
          ...revision,
          revisionNumber: revision.revisionNumber + 1,
        }),
      },
      {
        label: "presentation name",
        alter: (revision) => ({
          ...revision,
          name: revision.name + " altered",
        }),
      },
    ];

    it.each(alterations)(
      "rejects an altered $label",
      ({ alter }) => {
        const context = createContext();

        context.effectiveRevision = alter(
          context.effectiveRevision
        );

        expect(() =>
          assertCompatible(context)
        ).toThrow(HabitRecordIntegrityError);
      }
    );
  });

  /* =======================================================
     Effective revision selection
  ======================================================= */

  describe("effective revision selection", () => {
    function createSuccessorContext() {
      const context = createContext();

      const successor: HabitRevision = {
        ...context.revisions[0],
        id: "presentation-successor",
        revisionNumber: 2,
        effectiveFrom: TEST_START_DATE,
        name: context.revisions[0].name + " updated",
      };

      context.revisions = [
        context.revisions[0],
        successor,
      ];

      context.habit = {
        ...context.habit,
        currentRevisionId: successor.id,
        name: successor.name,
      };

      return {
        context,
        successor,
      };
    }

    it("accepts a legitimate presentation-only successor", () => {
      const { context, successor } =
        createSuccessorContext();

      context.effectiveRevision = successor;

      expect(() =>
        assertCompatible(context)
      ).not.toThrow();
    });

    it("rejects an outdated revision when a successor applies", () => {
      const { context } = createSuccessorContext();

      context.effectiveRevision = context.revisions[0];

      expect(() =>
        assertCompatible(context)
      ).toThrow(HabitRecordIntegrityError);
    });

    it("accepts the applicable successor in an unsorted history", () => {
      const { context, successor } =
        createSuccessorContext();

      context.revisions = [
        ...context.revisions,
      ].reverse();

      context.effectiveRevision = successor;

      expect(() =>
        assertCompatible(context)
      ).not.toThrow();
    });

    it("rejects an outdated revision in an unsorted history", () => {
      const { context } = createSuccessorContext();

      const outdated = context.revisions[0];

      context.revisions = [
        ...context.revisions,
      ].reverse();

      context.effectiveRevision = outdated;

      expect(() =>
        assertCompatible(context)
      ).toThrow(HabitRecordIntegrityError);
    });
  });

  /* =======================================================
     Input preservation
  ======================================================= */

  describe("input preservation", () => {
    it("preserves valid revision history", () => {
      const context = createContext();
      const before = structuredClone(context);

      assertCompatible(context);

      expect(context).toEqual(before);
    });

    it("preserves inputs after rejecting an unlisted revision", () => {
      const context = createContext();

      context.effectiveRevision = {
        ...context.effectiveRevision,
        id: "unlisted-revision",
      };

      const before = structuredClone(context);

      expect(() =>
        assertCompatible(context)
      ).toThrow(HabitRecordIntegrityError);

      expect(context).toEqual(before);
    });
  });
});