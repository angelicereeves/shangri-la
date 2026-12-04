import { describe, expect, it } from "vitest";

import {
  getHistoricalHabitEligibility,
  resolveHistoricalHabitDates,
  getHistoricalEligibleHabitDates,
} from "./revisions";

import {
  enumerateHabitDates,
  shiftHabitDate,
} from "./calendar";

import {
  createTestHabitRevision,
  TEST_START_DATE,
  TEST_TODAY,
} from "../testing/fixtures";

import type { HabitRevision } from "@/types/habits";
import type { DateKey } from "@/types/common";

/* =========================================================
   Reference implementation

   Resolve every date independently using the existing
   single-date historical eligibility resolver.
========================================================= */

function resolveReferenceDates(
  revisions: readonly HabitRevision[],
  startDate: DateKey,
  endDate: DateKey,
  today?: DateKey
) {
  return enumerateHabitDates(
    startDate,
    endDate
  ).map((dateKey) => ({
    dateKey,
    ...getHistoricalHabitEligibility(
      revisions,
      dateKey,
      today
    ),
  }));
}

/* =========================================================
   Fixtures
========================================================= */

function createRevision(
  revisionNumber: number,
  effectiveFrom: DateKey,
  overrides: Partial<HabitRevision> = {}
): HabitRevision {
  return createTestHabitRevision({
    id: `revision-${revisionNumber}`,
    revisionNumber,
    effectiveFrom,
    name: `Habit revision ${revisionNumber}`,
    ...overrides,
  });
}

function createRevisionHistory(): HabitRevision[] {
  return [
    createRevision(1, TEST_START_DATE),
    createRevision(2, "2026-12-01"),
    createRevision(3, "2026-12-02"),
    createRevision(4, "2026-12-03"),
    createRevision(5, TEST_TODAY),
  ];
}

/* =========================================================
   Reference equivalence
========================================================= */

describe("optimized historical date resolution", () => {
  describe("reference equivalence", () => {
    it("matches the reference for a single revision", () => {
      const revisions = [
        createRevision(1, TEST_START_DATE),
      ];

      expect(
        resolveHistoricalHabitDates(
          revisions,
          TEST_START_DATE,
          TEST_TODAY,
          TEST_TODAY
        )
      ).toEqual(
        resolveReferenceDates(
          revisions,
          TEST_START_DATE,
          TEST_TODAY,
          TEST_TODAY
        )
      );
    });

    it("matches the reference for multiple revisions", () => {
      const revisions = createRevisionHistory();

      expect(
        resolveHistoricalHabitDates(
          revisions,
          TEST_START_DATE,
          TEST_TODAY,
          TEST_TODAY
        )
      ).toEqual(
        resolveReferenceDates(
          revisions,
          TEST_START_DATE,
          TEST_TODAY,
          TEST_TODAY
        )
      );
    });

    it("matches the reference without an explicit today", () => {
      const revisions = createRevisionHistory();

      expect(
        resolveHistoricalHabitDates(
          revisions,
          TEST_START_DATE,
          TEST_TODAY
        )
      ).toEqual(
        resolveReferenceDates(
          revisions,
          TEST_START_DATE,
          TEST_TODAY
        )
      );
    });

    it("supports reversed revision collections", () => {
      const revisions =
        createRevisionHistory().reverse();

      expect(
        resolveHistoricalHabitDates(
          revisions,
          TEST_START_DATE,
          TEST_TODAY,
          TEST_TODAY
        )
      ).toEqual(
        resolveReferenceDates(
          revisions,
          TEST_START_DATE,
          TEST_TODAY,
          TEST_TODAY
        )
      );
    });

    it("supports arbitrarily ordered revisions", () => {
      const history = createRevisionHistory();

      const revisions = [
        history[3],
        history[0],
        history[4],
        history[1],
        history[2],
      ];

      expect(
        resolveHistoricalHabitDates(
          revisions,
          TEST_START_DATE,
          TEST_TODAY,
          TEST_TODAY
        )
      ).toEqual(
        resolveReferenceDates(
          revisions,
          TEST_START_DATE,
          TEST_TODAY,
          TEST_TODAY
        )
      );
    });
  });

  /* =======================================================
     Revision precedence
  ======================================================= */

  describe("revision precedence", () => {
    it("selects the highest revision number on the same date", () => {
      const first = createRevision(
        1,
        TEST_START_DATE
      );

      const second = createRevision(
        2,
        "2026-12-02"
      );

      const third = createRevision(
        3,
        "2026-12-02"
      );

      const revisions = [
        third,
        first,
        second,
      ];

      const result = resolveHistoricalHabitDates(
        revisions,
        "2026-12-02",
        TEST_TODAY,
        TEST_TODAY
      );

      expect(
        result.every(
          (date) => date.revision === third
        )
      ).toBe(true);

      expect(result).toEqual(
        resolveReferenceDates(
          revisions,
          "2026-12-02",
          TEST_TODAY,
          TEST_TODAY
        )
      );
    });

    it("preserves first-match behavior for identical ordering", () => {
      const first = createRevision(
        1,
        TEST_START_DATE,
        {
          id: "first-identical-revision",
          name: "First revision",
        }
      );

      const second = createRevision(
        1,
        TEST_START_DATE,
        {
          id: "second-identical-revision",
          name: "Second revision",
        }
      );

      const result = resolveHistoricalHabitDates(
        [first, second],
        TEST_START_DATE,
        TEST_TODAY,
        TEST_TODAY
      );

      expect(
        result.every(
          (date) => date.revision === first
        )
      ).toBe(true);
    });

    it("preserves first-match behavior when identical revisions are reversed", () => {
      const first = createRevision(
        1,
        TEST_START_DATE,
        {
          id: "first-identical-revision",
        }
      );

      const second = createRevision(
        1,
        TEST_START_DATE,
        {
          id: "second-identical-revision",
        }
      );

      const result = resolveHistoricalHabitDates(
        [second, first],
        TEST_START_DATE,
        TEST_TODAY,
        TEST_TODAY
      );

      expect(
        result.every(
          (date) => date.revision === second
        )
      ).toBe(true);
    });

    it("switches revisions on their exact effective dates", () => {
      const revisions = createRevisionHistory();

      const result = resolveHistoricalHabitDates(
        revisions,
        TEST_START_DATE,
        TEST_TODAY,
        TEST_TODAY
      );

      expect(
        result.map(
          (date) => date.revision?.revisionNumber
        )
      ).toEqual([1, 2, 3, 4, 5]);
    });

    it("prioritizes effective dates before revision numbers", () => {
      const earlier = createRevision(
        10,
        TEST_START_DATE
      );

      const later = createRevision(
        2,
        "2026-12-02"
      );

      const result = resolveHistoricalHabitDates(
        [later, earlier],
        TEST_START_DATE,
        TEST_TODAY,
        TEST_TODAY
      );

      expect(
        result.find(
          (date) => date.dateKey === "2026-12-02"
        )?.revision
      ).toBe(later);
    });
  });

  /* =======================================================
     Historical boundaries
  ======================================================= */

  describe("historical boundaries", () => {
    it("handles empty revision collections", () => {
      const result = resolveHistoricalHabitDates(
        [],
        TEST_START_DATE,
        TEST_TODAY,
        TEST_TODAY
      );

      expect(result).toHaveLength(5);

      expect(
        result.every(
          (date) =>
            !date.eligible &&
            date.reason === "before-revision" &&
            date.revision === null
        )
      ).toBe(true);
    });

    it("handles dates before the first effective revision", () => {
      const revision = createRevision(
        1,
        "2026-12-02"
      );

      const result = resolveHistoricalHabitDates(
        [revision],
        TEST_START_DATE,
        TEST_TODAY,
        TEST_TODAY
      );

      expect(result[0].revision).toBeNull();
      expect(result[1].revision).toBeNull();

      expect(result[0].reason).toBe(
        "before-revision"
      );

      expect(result[2].revision).toBe(revision);
    });

    it("handles ranges entirely before the first revision", () => {
      const revisions = [
        createRevision(1, TEST_TODAY),
      ];

      const result = resolveHistoricalHabitDates(
        revisions,
        TEST_START_DATE,
        "2026-12-03",
        TEST_TODAY
      );

      expect(
        result.every(
          (date) => date.revision === null
        )
      ).toBe(true);
    });

    it("ignores revisions effective after the requested range", () => {
      const current = createRevision(
        1,
        TEST_START_DATE
      );

      const future = createRevision(
        2,
        "2026-12-10"
      );

      const result = resolveHistoricalHabitDates(
        [future, current],
        TEST_START_DATE,
        TEST_TODAY,
        TEST_TODAY
      );

      expect(
        result.every(
          (date) => date.revision === current
        )
      ).toBe(true);
    });

    it("handles single-day ranges", () => {
      const revisions = createRevisionHistory();

      const result = resolveHistoricalHabitDates(
        revisions,
        TEST_TODAY,
        TEST_TODAY,
        TEST_TODAY
      );

      expect(result).toHaveLength(1);
      expect(result[0].revision).toBe(revisions[4]);
    });

    it("preserves validation behavior for invalid dates", () => {
      const revisions = createRevisionHistory();

      expect(() =>
        resolveHistoricalHabitDates(
          revisions,
          "invalid-date",
          TEST_TODAY,
          TEST_TODAY
        )
      ).toThrow();

      expect(() =>
        resolveHistoricalHabitDates(
          revisions,
          TEST_START_DATE,
          "invalid-date",
          TEST_TODAY
        )
      ).toThrow();
    });
  });

  /* =======================================================
     Historical configuration
  ======================================================= */

  describe("historical configuration", () => {
    it("preserves historical tracking configurations", () => {
      const revisions = [
        createRevision(
          1,
          TEST_START_DATE,
          {
            tracking: {
              type: "boolean",
            },
          }
        ),

        createRevision(
          2,
          "2026-12-02",
          {
            tracking: {
              type: "duration",
              target: 45,
            },
          }
        ),
      ];

      const result = resolveHistoricalHabitDates(
        revisions,
        TEST_START_DATE,
        TEST_TODAY,
        TEST_TODAY
      );

      expect(result[0].revision?.tracking).toEqual({
        type: "boolean",
      });

      expect(result[2].revision?.tracking).toEqual({
        type: "duration",
        target: 45,
      });

      expect(result).toEqual(
        resolveReferenceDates(
          revisions,
          TEST_START_DATE,
          TEST_TODAY,
          TEST_TODAY
        )
      );
    });

    it("preserves historical status changes", () => {
      const revisions = [
        createRevision(
          1,
          TEST_START_DATE,
          {
            status: "active",
          }
        ),

        createRevision(
          2,
          "2026-12-02",
          {
            status: "archived",
          }
        ),
      ];

      expect(
        resolveHistoricalHabitDates(
          revisions,
          TEST_START_DATE,
          TEST_TODAY,
          TEST_TODAY
        )
      ).toEqual(
        resolveReferenceDates(
          revisions,
          TEST_START_DATE,
          TEST_TODAY,
          TEST_TODAY
        )
      );
    });

    it("preserves historical end-date eligibility", () => {
      const revisions = [
        createRevision(
          1,
          TEST_START_DATE,
          {
            endDate: "2026-12-02",
          }
        ),
      ];

      expect(
        resolveHistoricalHabitDates(
          revisions,
          TEST_START_DATE,
          TEST_TODAY,
          TEST_TODAY
        )
      ).toEqual(
        resolveReferenceDates(
          revisions,
          TEST_START_DATE,
          TEST_TODAY,
          TEST_TODAY
        )
      );
    });

    it("preserves eligible-date filtering", () => {
      const revisions = createRevisionHistory();

      expect(
        getHistoricalEligibleHabitDates(
          revisions,
          TEST_START_DATE,
          TEST_TODAY,
          TEST_TODAY
        )
      ).toEqual(
        resolveReferenceDates(
          revisions,
          TEST_START_DATE,
          TEST_TODAY,
          TEST_TODAY
        ).filter((date) => date.eligible)
      );
    });
  });

  /* =======================================================
     Immutability and request isolation
  ======================================================= */

  describe("immutability and request isolation", () => {
    it("does not mutate revision collection ordering", () => {
      const revisions =
        createRevisionHistory().reverse();

      const originalOrder = [...revisions];

      resolveHistoricalHabitDates(
        revisions,
        TEST_START_DATE,
        TEST_TODAY,
        TEST_TODAY
      );

      expect(revisions).toEqual(originalOrder);

      revisions.forEach((revision, index) => {
        expect(revision).toBe(originalOrder[index]);
      });
    });

    it("supports frozen revision collections", () => {
      const revisions = Object.freeze(
        createRevisionHistory().reverse()
      );

      expect(() =>
        resolveHistoricalHabitDates(
          revisions,
          TEST_START_DATE,
          TEST_TODAY,
          TEST_TODAY
        )
      ).not.toThrow();
    });

    it("preserves original revision object references", () => {
      const revisions = createRevisionHistory();

      const result = resolveHistoricalHabitDates(
        revisions,
        TEST_START_DATE,
        TEST_TODAY,
        TEST_TODAY
      );

      result.forEach((date, index) => {
        expect(date.revision).toBe(revisions[index]);
      });
    });

    it("does not retain cursor state between calls", () => {
      const revisions = createRevisionHistory();

      resolveHistoricalHabitDates(
        revisions,
        TEST_START_DATE,
        TEST_TODAY,
        TEST_TODAY
      );

      const second = resolveHistoricalHabitDates(
        revisions,
        TEST_START_DATE,
        TEST_START_DATE,
        TEST_TODAY
      );

      expect(second[0].revision).toBe(revisions[0]);
    });

    it("does not retain stale revision collections", () => {
      const original = createRevision(
        1,
        TEST_START_DATE
      );

      const updated = createRevision(
        2,
        TEST_START_DATE
      );

      const revisions = [original];

      const first = resolveHistoricalHabitDates(
        revisions,
        TEST_START_DATE,
        TEST_TODAY,
        TEST_TODAY
      );

      revisions.push(updated);

      const second = resolveHistoricalHabitDates(
        revisions,
        TEST_START_DATE,
        TEST_TODAY,
        TEST_TODAY
      );

      expect(first[0].revision).toBe(original);
      expect(second[0].revision).toBe(updated);
    });
  });

  /* =======================================================
     Large historical collections
  ======================================================= */

  describe("large historical collections", () => {
    it("matches the reference across a full year", () => {
      const endDate = shiftHabitDate(
        TEST_START_DATE,
        364
      );

      const revisions = Array.from(
        { length: 52 },
        (_, index) =>
          createRevision(
            index + 1,
            shiftHabitDate(
              TEST_START_DATE,
              index * 7
            )
          )
      ).reverse();

      const result = resolveHistoricalHabitDates(
        revisions,
        TEST_START_DATE,
        endDate,
        endDate
      );

      expect(result).toHaveLength(365);

      expect(result).toEqual(
        resolveReferenceDates(
          revisions,
          TEST_START_DATE,
          endDate,
          endDate
        )
      );
    });

    it("matches the reference with one thousand revisions", () => {
      const revisions = Array.from(
        { length: 1000 },
        (_, index) =>
          createRevision(
            index + 1,
            shiftHabitDate(
              TEST_START_DATE,
              Math.floor(index / 10)
            )
          )
      ).reverse();

      const endDate = shiftHabitDate(
        TEST_START_DATE,
        99
      );

      const result = resolveHistoricalHabitDates(
        revisions,
        TEST_START_DATE,
        endDate,
        endDate
      );

      expect(result).toHaveLength(100);

      expect(result).toEqual(
        resolveReferenceDates(
          revisions,
          TEST_START_DATE,
          endDate,
          endDate
        )
      );

      expect(
        result[99].revision?.revisionNumber
      ).toBe(1000);
    });
  });
});