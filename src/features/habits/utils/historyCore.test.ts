import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  Habit,
  HabitRecord,
  HabitRevision,
} from "@/types/habits";

import {
  createTestHabit,
  createTestHabitRevision,
  createTestHabitRecord,
  TEST_START_DATE,
  TEST_TODAY,
} from "../testing/fixtures";

import {
  createHabitHistoryRevisionIndex,
  resolveIndexedHabitHistoryItem,
  resolveHabitHistoryItem,
} from "./historyCore";

/* =========================================================
   Shared test helpers
========================================================= */

function expectResolutionError(
  habit: Habit,
  revisions: readonly HabitRevision[],
  record: HabitRecord,
  message: string
): void {
  const index =
    createHabitHistoryRevisionIndex(revisions);

  expect(() =>
    resolveIndexedHabitHistoryItem(
      habit,
      index,
      record
    )
  ).toThrow(message);

  expect(() =>
    resolveHabitHistoryItem(
      habit,
      revisions,
      record
    )
  ).toThrow(message);
}

/* =========================================================
   Revision index construction
========================================================= */

describe("Habit history revision index", () => {
  it("creates an empty index for an empty revision history", () => {
    const index =
      createHabitHistoryRevisionIndex([]);

    expect(index.size).toBe(0);
  });

  it("indexes a single revision by its identifier", () => {
    const revision =
      createTestHabitRevision();

    const index =
      createHabitHistoryRevisionIndex([
        revision,
      ]);

    expect(index.size).toBe(1);

    expect(index.get(revision.id)).toBe(
      revision
    );
  });

  it("indexes multiple revisions independently", () => {
    const first =
      createTestHabitRevision({
        id: "revision-1",
      });

    const second =
      createTestHabitRevision({
        id: "revision-2",
        revisionNumber: 2,
      });

    const third =
      createTestHabitRevision({
        id: "revision-3",
        revisionNumber: 3,
      });

    const index =
      createHabitHistoryRevisionIndex([
        first,
        second,
        third,
      ]);

    expect(index.size).toBe(3);

    expect(index.get(first.id)).toBe(first);

    expect(index.get(second.id)).toBe(second);

    expect(index.get(third.id)).toBe(third);
  });

  it("returns undefined for an unknown revision identifier", () => {
    const index =
      createHabitHistoryRevisionIndex([
        createTestHabitRevision(),
      ]);

    expect(
      index.get("unknown-revision")
    ).toBeUndefined();
  });

  it("preserves the first matching revision when identifiers are duplicated", () => {
    const first =
      createTestHabitRevision({
        id: "duplicate-revision",
        name: "Original Habit",
      });

    const duplicate =
      createTestHabitRevision({
        id: "duplicate-revision",
        name: "Duplicate Habit",
      });

    const index =
      createHabitHistoryRevisionIndex([
        first,
        duplicate,
      ]);

    expect(index.size).toBe(1);

    expect(
      index.get("duplicate-revision")
    ).toBe(first);
  });

  it("does not modify the supplied revision array", () => {
    const first =
      createTestHabitRevision({
        id: "revision-1",
      });

    const second =
      createTestHabitRevision({
        id: "revision-2",
      });

    const revisions = Object.freeze([
      second,
      first,
    ]);

    createHabitHistoryRevisionIndex(
      revisions
    );

    expect(revisions).toEqual([
      second,
      first,
    ]);

    expect(revisions[0]).toBe(second);

    expect(revisions[1]).toBe(first);
  });
});

/* =========================================================
   Successful historical resolution
========================================================= */

describe("Indexed historical revision resolution", () => {
  it("resolves a historical record to its original revision", () => {
    const habit = createTestHabit();

    const revision =
      createTestHabitRevision();

    const record =
      createTestHabitRecord();

    const index =
      createHabitHistoryRevisionIndex([
        revision,
      ]);

    const result =
      resolveIndexedHabitHistoryItem(
        habit,
        index,
        record
      );

    expect(result).toEqual({
      habit,
      revision,
      record,
    });

    expect(result.habit).toBe(habit);

    expect(result.revision).toBe(revision);

    expect(result.record).toBe(record);
  });

  it("preserves historical configuration after the current habit changes", () => {
    const originalRevision =
      createTestHabitRevision({
        id: "revision-1",
        name: "Original Exercise",
        effectiveFrom: TEST_START_DATE,
        revisionNumber: 1,
      });

    const currentRevision =
      createTestHabitRevision({
        id: "revision-2",
        name: "Updated Exercise",
        effectiveFrom: TEST_TODAY,
        revisionNumber: 2,
        tracking: {
          type: "duration",
          target: 45,
        },
      });

    const habit = createTestHabit({
      name: currentRevision.name,
      tracking: currentRevision.tracking,
      currentRevisionId:
        currentRevision.id,
      version: 2,
    });

    const record =
      createTestHabitRecord({
        habitRevisionId:
          originalRevision.id,
        dateKey: TEST_START_DATE,
      });

    const index =
      createHabitHistoryRevisionIndex([
        originalRevision,
        currentRevision,
      ]);

    const result =
      resolveIndexedHabitHistoryItem(
        habit,
        index,
        record
      );

    expect(result.revision).toBe(
      originalRevision
    );

    expect(result.revision.name).toBe(
      "Original Exercise"
    );

    expect(result.revision.tracking).toEqual({
      type: "boolean",
    });

    expect(result.habit.name).toBe(
      "Updated Exercise"
    );
  });

  it("resolves the correct revision regardless of array order", () => {
    const habit = createTestHabit();

    const original =
      createTestHabitRevision({
        id: "original-revision",
      });

    const other =
      createTestHabitRevision({
        id: "other-revision",
      });

    const record =
      createTestHabitRecord({
        habitRevisionId: original.id,
      });

    const firstIndex =
      createHabitHistoryRevisionIndex([
        original,
        other,
      ]);

    const secondIndex =
      createHabitHistoryRevisionIndex([
        other,
        original,
      ]);

    expect(
      resolveIndexedHabitHistoryItem(
        habit,
        firstIndex,
        record
      ).revision
    ).toBe(original);

    expect(
      resolveIndexedHabitHistoryItem(
        habit,
        secondIndex,
        record
      ).revision
    ).toBe(original);
  });

  it("accepts a revision effective on the record date", () => {
    const habit = createTestHabit();

    const revision =
      createTestHabitRevision({
        effectiveFrom: TEST_TODAY,
      });

    const record =
      createTestHabitRecord({
        dateKey: TEST_TODAY,
      });

    const index =
      createHabitHistoryRevisionIndex([
        revision,
      ]);

    expect(
      resolveIndexedHabitHistoryItem(
        habit,
        index,
        record
      ).revision
    ).toBe(revision);
  });

  it("uses the historical timezone instead of the current habit timezone", () => {
    const habit = createTestHabit({
      timezone: "America/Chicago",
    });

    const revision =
      createTestHabitRevision({
        timezone: "Europe/Tirane",
      });

    const record =
      createTestHabitRecord({
        timezone: "Europe/Tirane",
      });

    const index =
      createHabitHistoryRevisionIndex([
        revision,
      ]);

    expect(
      resolveIndexedHabitHistoryItem(
        habit,
        index,
        record
      ).revision
    ).toBe(revision);
  });
});

/* =========================================================
   Historical integrity validation

   Both resolution methods must reject the same invalid
   records with the same integrity errors.
========================================================= */

describe("Indexed historical integrity validation", () => {
  it("rejects records when the revision history is empty", () => {
    expectResolutionError(
      createTestHabit(),
      [],
      createTestHabitRecord(),
      "The original revision for a historical check-in could not be found."
    );
  });

  it("rejects records referencing a missing revision", () => {
    const record =
      createTestHabitRecord({
        habitRevisionId:
          "missing-revision",
      });

    expectResolutionError(
      createTestHabit(),
      [createTestHabitRevision()],
      record,
      "The original revision for a historical check-in could not be found."
    );
  });

  it("rejects records belonging to another user", () => {
    const record =
      createTestHabitRecord({
        userId: "different-user",
      });

    expectResolutionError(
      createTestHabit(),
      [createTestHabitRevision()],
      record,
      "The historical check-in does not belong to this habit."
    );
  });

  it("rejects records belonging to another habit", () => {
    const record =
      createTestHabitRecord({
        habitId: "different-habit",
      });

    expectResolutionError(
      createTestHabit(),
      [createTestHabitRevision()],
      record,
      "The historical check-in does not belong to this habit."
    );
  });

  it("rejects revisions belonging to another user", () => {
    const revision =
      createTestHabitRevision({
        userId: "different-user",
      });

    expectResolutionError(
      createTestHabit(),
      [revision],
      createTestHabitRecord(),
      "The historical revision does not belong to this habit."
    );
  });

  it("rejects revisions belonging to another habit", () => {
    const revision =
      createTestHabitRevision({
        habitId: "different-habit",
      });

    expectResolutionError(
      createTestHabit(),
      [revision],
      createTestHabitRecord(),
      "The historical revision does not belong to this habit."
    );
  });

  it("rejects revisions that were not yet effective", () => {
    const revision =
      createTestHabitRevision({
        effectiveFrom: TEST_TODAY,
      });

    const record =
      createTestHabitRecord({
        dateKey: TEST_START_DATE,
      });

    expectResolutionError(
      createTestHabit(),
      [revision],
      record,
      "The historical check-in references a revision that was not yet effective."
    );
  });

  it("rejects historical timezone mismatches", () => {
    const revision =
      createTestHabitRevision({
        timezone: "Europe/Tirane",
      });

    const record =
      createTestHabitRecord({
        timezone: "America/Chicago",
      });

    expectResolutionError(
      createTestHabit(),
      [revision],
      record,
      "The historical check-in timezone does not match its original revision."
    );
  });

  it("validates record ownership before attempting revision lookup", () => {
    const record =
      createTestHabitRecord({
        userId: "different-user",
        habitRevisionId:
          "missing-revision",
      });

    expectResolutionError(
      createTestHabit(),
      [],
      record,
      "The historical check-in does not belong to this habit."
    );
  });

  it("validates revision ownership before effective dates and timezones", () => {
    const revision =
      createTestHabitRevision({
        userId: "different-user",
        effectiveFrom: TEST_TODAY,
        timezone: "America/Chicago",
      });

    expectResolutionError(
      createTestHabit(),
      [revision],
      createTestHabitRecord({
        dateKey: TEST_START_DATE,
      }),
      "The historical revision does not belong to this habit."
    );
  });

  it("validates effective dates before timezone consistency", () => {
    const revision =
      createTestHabitRevision({
        effectiveFrom: TEST_TODAY,
        timezone: "America/Chicago",
      });

    expectResolutionError(
      createTestHabit(),
      [revision],
      createTestHabitRecord({
        dateKey: TEST_START_DATE,
      }),
      "The historical check-in references a revision that was not yet effective."
    );
  });

  it("does not bypass an invalid first duplicate revision", () => {
    const invalidRevision =
      createTestHabitRevision({
        id: "duplicate-revision",
        userId: "different-user",
      });

    const validRevision =
      createTestHabitRevision({
        id: "duplicate-revision",
      });

    const record =
      createTestHabitRecord({
        habitRevisionId:
          "duplicate-revision",
      });

    expectResolutionError(
      createTestHabit(),
      [
        invalidRevision,
        validRevision,
      ],
      record,
      "The historical revision does not belong to this habit."
    );
  });
});

/* =========================================================
   Backward compatibility
========================================================= */

describe("Historical resolver compatibility", () => {
  it("returns identical results through both resolution methods", () => {
    const habit = createTestHabit();

    const revision =
      createTestHabitRevision();

    const record =
      createTestHabitRecord();

    const revisions = [revision];

    const index =
      createHabitHistoryRevisionIndex(
        revisions
      );

    const indexedResult =
      resolveIndexedHabitHistoryItem(
        habit,
        index,
        record
      );

    const originalResult =
      resolveHabitHistoryItem(
        habit,
        revisions,
        record
      );

    expect(indexedResult).toEqual(
      originalResult
    );

    expect(indexedResult.revision).toBe(
      originalResult.revision
    );
  });

  it("preserves first-match resolution for duplicate identifiers", () => {
    const habit = createTestHabit();

    const first =
      createTestHabitRevision({
        id: "duplicate-revision",
        name: "First Revision",
      });

    const second =
      createTestHabitRevision({
        id: "duplicate-revision",
        name: "Second Revision",
      });

    const record =
      createTestHabitRecord({
        habitRevisionId:
          "duplicate-revision",
      });

    const revisions = [first, second];

    const index =
      createHabitHistoryRevisionIndex(
        revisions
      );

    const indexedResult =
      resolveIndexedHabitHistoryItem(
        habit,
        index,
        record
      );

    const originalResult =
      resolveHabitHistoryItem(
        habit,
        revisions,
        record
      );

    expect(indexedResult).toEqual(
      originalResult
    );

    expect(indexedResult.revision).toBe(
      first
    );
  });
});

/* =========================================================
   Index reuse and isolation
========================================================= */

describe("Historical revision index reuse", () => {
  it("reuses one index across multiple historical records", () => {
    const habit = createTestHabit();

    const first =
      createTestHabitRevision({
        id: "revision-1",
        effectiveFrom: TEST_START_DATE,
      });

    const second =
      createTestHabitRevision({
        id: "revision-2",
        revisionNumber: 2,
        effectiveFrom: "2026-12-02",
      });

    const revisions = [first, second];

    const records = [
      createTestHabitRecord({
        dateKey: TEST_START_DATE,
        habitRevisionId: first.id,
      }),

      createTestHabitRecord({
        dateKey: "2026-12-01",
        habitRevisionId: first.id,
      }),

      createTestHabitRecord({
        dateKey: "2026-12-02",
        habitRevisionId: second.id,
      }),

      createTestHabitRecord({
        dateKey: TEST_TODAY,
        habitRevisionId: second.id,
      }),
    ];

    const index =
      createHabitHistoryRevisionIndex(
        revisions
      );

    const results = records.map(
      (record) =>
        resolveIndexedHabitHistoryItem(
          habit,
          index,
          record
        )
    );

    expect(
      results.map(({ revision }) =>
        revision.id
      )
    ).toEqual([
      first.id,
      first.id,
      second.id,
      second.id,
    ]);

    expect(index.size).toBe(2);

    expect(results).toEqual(
      records.map((record) =>
        resolveHabitHistoryItem(
          habit,
          revisions,
          record
        )
      )
    );
  });

  it("keeps independently constructed indexes isolated", () => {
    const first =
      createTestHabitRevision({
        id: "shared-revision",
        name: "First History",
      });

    const second =
      createTestHabitRevision({
        id: "shared-revision",
        name: "Second History",
      });

    const firstIndex =
      createHabitHistoryRevisionIndex([
        first,
      ]);

    const secondIndex =
      createHabitHistoryRevisionIndex([
        second,
      ]);

    expect(firstIndex).not.toBe(
      secondIndex
    );

    expect(
      firstIndex.get("shared-revision")
    ).toBe(first);

    expect(
      secondIndex.get("shared-revision")
    ).toBe(second);
  });

  it("keeps revision identifiers isolated between different users", () => {
    const firstHabit =
      createTestHabit({
        userId: "user-1",
        currentRevisionId:
          "shared-revision",
      });

    const secondHabit =
      createTestHabit({
        userId: "user-2",
        currentRevisionId:
          "shared-revision",
      });

    const firstRevision =
      createTestHabitRevision({
        id: "shared-revision",
        userId: firstHabit.userId,
      });

    const secondRevision =
      createTestHabitRevision({
        id: "shared-revision",
        userId: secondHabit.userId,
      });

    const firstRecord =
      createTestHabitRecord({
        userId: firstHabit.userId,
        habitRevisionId:
          "shared-revision",
      });

    const secondRecord =
      createTestHabitRecord({
        userId: secondHabit.userId,
        habitRevisionId:
          "shared-revision",
      });

    const firstIndex =
      createHabitHistoryRevisionIndex([
        firstRevision,
      ]);

    const secondIndex =
      createHabitHistoryRevisionIndex([
        secondRevision,
      ]);

    expect(
      resolveIndexedHabitHistoryItem(
        firstHabit,
        firstIndex,
        firstRecord
      ).revision
    ).toBe(firstRevision);

    expect(
      resolveIndexedHabitHistoryItem(
        secondHabit,
        secondIndex,
        secondRecord
      ).revision
    ).toBe(secondRevision);

    expect(() =>
      resolveIndexedHabitHistoryItem(
        firstHabit,
        secondIndex,
        firstRecord
      )
    ).toThrow(
      "The historical revision does not belong to this habit."
    );
  });

  it("does not retain revisions from previously constructed indexes", () => {
    const revision =
      createTestHabitRevision();

    const populatedIndex =
      createHabitHistoryRevisionIndex([
        revision,
      ]);

    const emptyIndex =
      createHabitHistoryRevisionIndex([]);

    expect(populatedIndex.size).toBe(1);

    expect(emptyIndex.size).toBe(0);

    expect(
      emptyIndex.get(revision.id)
    ).toBeUndefined();
  });
});

/* =========================================================
   Indexed lookup scalability
========================================================= */

describe("Historical revision index scalability", () => {
  it("resolves records against a large revision collection", () => {
    const habit = createTestHabit();

    const revisions = Array.from(
      { length: 1000 },
      (_, index) =>
        createTestHabitRevision({
          id: `revision-${index + 1}`,
        })
    );

    const index =
      createHabitHistoryRevisionIndex(
        revisions
      );

    expect(index.size).toBe(1000);

    const selectedRevisions = [
      revisions[0],
      revisions[249],
      revisions[499],
      revisions[749],
      revisions[999],
    ];

    for (const revision of selectedRevisions) {
      const record =
        createTestHabitRecord({
          habitRevisionId: revision.id,
        });

      expect(
        resolveIndexedHabitHistoryItem(
          habit,
          index,
          record
        ).revision
      ).toBe(revision);
    }
  });

  it("performs one indexed lookup per historical record", () => {
    const habit = createTestHabit();

    const revision =
      createTestHabitRevision();

    const index =
      createHabitHistoryRevisionIndex([
        revision,
      ]);

    const getSpy = vi.spyOn(
      index,
      "get"
    );

    try {
      const records = Array.from(
        { length: 100 },
        () => createTestHabitRecord()
      );

      for (const record of records) {
        resolveIndexedHabitHistoryItem(
          habit,
          index,
          record
        );
      }

      expect(getSpy).toHaveBeenCalledTimes(
        records.length
      );

      for (const record of records) {
        expect(getSpy).toHaveBeenCalledWith(
          record.habitRevisionId
        );
      }
    } finally {
      getSpy.mockRestore();
    }
  });
});