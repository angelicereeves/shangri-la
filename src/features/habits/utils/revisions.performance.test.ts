import { describe, expect, it } from "vitest";

import {
  getHistoricalHabitEligibility,
  resolveHistoricalHabitDates,
} from "./revisions";

import {
  enumerateHabitDates,
  shiftHabitDate,
} from "./calendar";

import {
  createTestHabitRevision,
  TEST_START_DATE,
} from "../testing/fixtures";

import type { HabitRevision } from "@/types/habits";
import type { DateKey } from "@/types/common";

/* =========================================================
   Revision access instrumentation
========================================================= */

function instrumentRevisionHistory(
  revisions: readonly HabitRevision[]
) {
  let effectiveDateReads = 0;

  const instrumentedRevisions = revisions.map(
    (revision) =>
      new Proxy(revision, {
        get(target, property, receiver) {
          if (property === "effectiveFrom") {
            effectiveDateReads += 1;
          }

          return Reflect.get(
            target,
            property,
            receiver
          );
        },
      })
  );

  return {
    revisions: instrumentedRevisions,

    getReadCount() {
      return effectiveDateReads;
    },

    resetReadCount() {
      effectiveDateReads = 0;
    },
  };
}

/* =========================================================
   Reference implementation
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
   Performance fixtures
========================================================= */

function createRevisionCollection(
  count: number
): HabitRevision[] {
  return Array.from(
    { length: count },
    (_, index) =>
      createTestHabitRevision({
        id: `performance-revision-${index + 1}`,

        revisionNumber: index + 1,

        effectiveFrom: shiftHabitDate(
          TEST_START_DATE,
          Math.floor(index / 10)
        ),

        name: `Revision ${index + 1}`,
      })
  ).reverse();
}

/* =========================================================
   Performance verification
========================================================= */

describe("historical revision resolution performance", () => {
  it("reduces revision accesses across a full year", () => {
    const history = instrumentRevisionHistory(
      createRevisionCollection(1000)
    );

    const endDate = shiftHabitDate(
      TEST_START_DATE,
      364
    );

    const reference = resolveReferenceDates(
      history.revisions,
      TEST_START_DATE,
      endDate,
      endDate
    );

    const referenceReads =
      history.getReadCount();

    history.resetReadCount();

    const optimized =
      resolveHistoricalHabitDates(
        history.revisions,
        TEST_START_DATE,
        endDate,
        endDate
      );

    const optimizedReads =
      history.getReadCount();

    expect(optimized).toEqual(reference);

    expect(optimized).toHaveLength(365);

    expect(referenceReads).toBeGreaterThan(0);

    expect(optimizedReads).toBeGreaterThan(0);

    expect(optimizedReads).toBeLessThan(
      referenceReads / 10
    );
  });

  it("avoids repeatedly scanning the complete revision collection", () => {
    const history = instrumentRevisionHistory(
      createRevisionCollection(500)
    );

    const shortEndDate = shiftHabitDate(
      TEST_START_DATE,
      99
    );

    const longEndDate = shiftHabitDate(
      TEST_START_DATE,
      364
    );

    resolveHistoricalHabitDates(
      history.revisions,
      TEST_START_DATE,
      shortEndDate,
      longEndDate
    );

    const shortRangeReads =
      history.getReadCount();

    history.resetReadCount();

    resolveHistoricalHabitDates(
      history.revisions,
      TEST_START_DATE,
      longEndDate,
      longEndDate
    );

    const longRangeReads =
      history.getReadCount();

    expect(shortRangeReads).toBeGreaterThan(0);

    expect(longRangeReads).toBeLessThan(
      shortRangeReads * 2
    );
  });

  it("reduces revision accesses for unsorted histories", () => {
    const revisions =
      createRevisionCollection(1000);

    const unsorted = [
      ...revisions.filter(
        (_, index) => index % 2 === 0
      ),
      ...revisions.filter(
        (_, index) => index % 2 !== 0
      ),
    ];

    const history =
      instrumentRevisionHistory(unsorted);

    const endDate = shiftHabitDate(
      TEST_START_DATE,
      364
    );

    const reference = resolveReferenceDates(
      history.revisions,
      TEST_START_DATE,
      endDate,
      endDate
    );

    const referenceReads =
      history.getReadCount();

    history.resetReadCount();

    const optimized =
      resolveHistoricalHabitDates(
        history.revisions,
        TEST_START_DATE,
        endDate,
        endDate
      );

    const optimizedReads =
      history.getReadCount();

    expect(optimized).toEqual(reference);

    expect(optimizedReads).toBeLessThan(
      referenceReads / 10
    );
  });

  it("preserves results as the revision collection grows", () => {
    const endDate = shiftHabitDate(
      TEST_START_DATE,
      364
    );

    for (const count of [
      10,
      100,
      500,
      1000,
    ]) {
      const revisions =
        createRevisionCollection(count);

      expect(
        resolveHistoricalHabitDates(
          revisions,
          TEST_START_DATE,
          endDate,
          endDate
        )
      ).toEqual(
        resolveReferenceDates(
          revisions,
          TEST_START_DATE,
          endDate,
          endDate
        )
      );
    }
  });

  it("does not retain instrumentation or revision state between calls", () => {
    const first = instrumentRevisionHistory(
      createRevisionCollection(100)
    );

    const second = instrumentRevisionHistory(
      createRevisionCollection(500)
    );

    const endDate = shiftHabitDate(
      TEST_START_DATE,
      364
    );

    resolveHistoricalHabitDates(
      first.revisions,
      TEST_START_DATE,
      endDate,
      endDate
    );

    const firstReadCount =
      first.getReadCount();

    expect(firstReadCount).toBeGreaterThan(0);

    expect(second.getReadCount()).toBe(0);

    resolveHistoricalHabitDates(
      second.revisions,
      TEST_START_DATE,
      endDate,
      endDate
    );

    expect(second.getReadCount()).toBeGreaterThan(0);

    expect(first.getReadCount()).toBe(
      firstReadCount
    );
  });

  it("preserves historical eligibility across recurrence changes", () => {
    const revisions = [
      createTestHabitRevision({
        id: "recurrence-original",
        revisionNumber: 1,
        effectiveFrom: TEST_START_DATE,

        recurrence: {
          type: "daily",
        },
      }),

      createTestHabitRevision({
        id: "recurrence-updated",
        revisionNumber: 2,
        effectiveFrom: "2026-12-02",

        recurrence: {
  type: "selected-days",
  days: ["monday", "wednesday", "friday"],
},
      }),
    ];

    const endDate = shiftHabitDate(
      TEST_START_DATE,
      30
    );

    expect(
      resolveHistoricalHabitDates(
        revisions,
        TEST_START_DATE,
        endDate,
        endDate
      )
    ).toEqual(
      resolveReferenceDates(
        revisions,
        TEST_START_DATE,
        endDate,
        endDate
      )
    );
  });
});