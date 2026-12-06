import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  Habit,
  HabitRevision,
} from "@/types/habits";

import type {
  HabitHistoryFilters,
} from "../utils/historyCore";

/* =========================================================
   Service and indexing mocks
========================================================= */

const mocks = vi.hoisted(() => ({
  listHabits: vi.fn(),
  listHabitDeletionLocks: vi.fn(),
  listHabitRecordsForDateRange: vi.fn(),
  listHabitRecordsForHabitDateRange: vi.fn(),
  getValidatedHabitRevisionHistory: vi.fn(),
  assertCompleteHabitRevisionHistory: vi.fn(),
  createHabitHistoryRevisionIndex: vi.fn(),
  resolveIndexedHabitHistoryItem: vi.fn(),
  resolveHabitHistoryItem: vi.fn(),
}));

vi.mock("@/services/habitConsistencyService", () => ({
  getHabitDeletionGeneration: async () => 0,
}));

vi.mock("@/services/habitService", () => ({
  listHabits: mocks.listHabits,
}));

vi.mock("@/services/habitDeletionService", () => ({
  listHabitDeletionLocks:
    mocks.listHabitDeletionLocks,
}));

vi.mock("@/services/habitRecordService", () => ({
  listHabitRecordsForDateRange:
    mocks.listHabitRecordsForDateRange,

  listHabitRecordsForHabitDateRange:
    mocks.listHabitRecordsForHabitDateRange,
}));

vi.mock("@/services/habitRevisionService", () => ({
  getValidatedHabitRevisionHistory:
    mocks.getValidatedHabitRevisionHistory,

  assertCompleteHabitRevisionHistory:
    mocks.assertCompleteHabitRevisionHistory,
}));

vi.mock("../utils/historyCore", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../utils/historyCore")
    >();

  return {
    ...actual,

    createHabitHistoryRevisionIndex:
      mocks.createHabitHistoryRevisionIndex,

    resolveIndexedHabitHistoryItem:
      mocks.resolveIndexedHabitHistoryItem,

    resolveHabitHistoryItem:
      mocks.resolveHabitHistoryItem,
  };
});

/* =========================================================
   Production functions and fixtures
========================================================= */

import {
  loadHabitHistory,
} from "./habitHistoryLoader";

import {
  RequestCancelledError,
} from "@/lib/utils/requestCancellation";

import {
  createTestHabit,
  createTestHabitRevision,
  createTestHabitRecord,
  TEST_USER_ID,
  TEST_HABIT_ID,
  TEST_START_DATE,
  TEST_TODAY,
} from "../testing/fixtures";

/* =========================================================
   Shared helpers
========================================================= */

function createFilters(
  habitId: string | null = null
): HabitHistoryFilters {
  return {
    startDate: TEST_START_DATE,
    endDate: TEST_TODAY,
    habitId,
  };
}

function createMultipleRevisionFixtures() {
  const originalRevision =
    createTestHabitRevision({
      id: "revision-1",
      name: "Original Habit",
      revisionNumber: 1,
      effectiveFrom: TEST_START_DATE,
    });

  const currentRevision =
    createTestHabitRevision({
      id: "revision-2",
      name: "Updated Habit",
      revisionNumber: 2,
      effectiveFrom: "2026-12-02",
    });

  const habit = createTestHabit({
    name: currentRevision.name,
    currentRevisionId: currentRevision.id,
    version: 2,
  });

  const revisions = [
    originalRevision,
    currentRevision,
  ];

  const records = [
    createTestHabitRecord({
      dateKey: TEST_START_DATE,
      habitRevisionId: originalRevision.id,
    }),

    createTestHabitRecord({
      dateKey: "2026-12-01",
      habitRevisionId: originalRevision.id,
    }),

    createTestHabitRecord({
      dateKey: "2026-12-02",
      habitRevisionId: currentRevision.id,
    }),

    createTestHabitRecord({
      dateKey: TEST_TODAY,
      habitRevisionId: currentRevision.id,
    }),
  ];

  return {
    habit,
    revisions,
    records,
    originalRevision,
    currentRevision,
  };
}

function configureMultipleRevisionFixtures() {
  const fixtures =
    createMultipleRevisionFixtures();

  mocks.listHabits.mockResolvedValue([
    fixtures.habit,
  ]);

  mocks.listHabitRecordsForDateRange
    .mockResolvedValue(fixtures.records);

  mocks.listHabitRecordsForHabitDateRange
    .mockResolvedValue(fixtures.records);

  mocks.getValidatedHabitRevisionHistory
    .mockResolvedValue(fixtures.revisions);

  return fixtures;
}

/* =========================================================
   Default service responses

   Indexing mocks delegate to the real implementations.
   This allows us to verify invocation counts without
   replacing actual historical resolution behavior.
========================================================= */

beforeEach(async () => {
  vi.resetAllMocks();

  const actual = await vi.importActual<
    typeof import("../utils/historyCore")
  >("../utils/historyCore");

  mocks.createHabitHistoryRevisionIndex
    .mockImplementation(
      actual.createHabitHistoryRevisionIndex
    );

  mocks.resolveIndexedHabitHistoryItem
    .mockImplementation(
      actual.resolveIndexedHabitHistoryItem
    );

  mocks.resolveHabitHistoryItem
    .mockImplementation(
      actual.resolveHabitHistoryItem
    );

  mocks.listHabits.mockResolvedValue([
    createTestHabit(),
  ]);

  mocks.listHabitDeletionLocks
    .mockResolvedValue([]);

  mocks.listHabitRecordsForDateRange
    .mockResolvedValue([
      createTestHabitRecord(),
    ]);

  mocks.listHabitRecordsForHabitDateRange
    .mockResolvedValue([
      createTestHabitRecord(),
    ]);

  mocks.getValidatedHabitRevisionHistory
    .mockResolvedValue([
      createTestHabitRevision(),
    ]);

  mocks.assertCompleteHabitRevisionHistory
    .mockImplementation(
      (
        _habit: Habit,
        revisions: readonly HabitRevision[]
      ) => [...revisions]
    );
});

/* =========================================================
   Indexed resolver integration
========================================================= */

describe("History loader indexed resolution", () => {
  it("constructs one revision index for a recorded habit", async () => {
    const controller = new AbortController();

    await loadHabitHistory(
      TEST_USER_ID,
      createFilters(),
      controller.signal
    );

    expect(
      mocks.createHabitHistoryRevisionIndex
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.resolveIndexedHabitHistoryItem
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.resolveHabitHistoryItem
    ).not.toHaveBeenCalled();
  });

  it("reuses the same revision index across multiple records", async () => {
    const controller = new AbortController();

    const fixtures =
      configureMultipleRevisionFixtures();

    const result = await loadHabitHistory(
      TEST_USER_ID,
      createFilters(),
      controller.signal
    );

    expect(result.items).toHaveLength(
      fixtures.records.length
    );

    expect(
      mocks.createHabitHistoryRevisionIndex
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.resolveIndexedHabitHistoryItem
    ).toHaveBeenCalledTimes(
      fixtures.records.length
    );

    const revisionIndex =
      mocks.createHabitHistoryRevisionIndex
        .mock.results[0].value;

    for (
      const call of mocks
        .resolveIndexedHabitHistoryItem
        .mock.calls
    ) {
      expect(call[1]).toBe(revisionIndex);
    }

    expect(
      mocks.resolveHabitHistoryItem
    ).not.toHaveBeenCalled();
  });

  it("preserves the original revision for every historical record", async () => {
    const controller = new AbortController();

    const fixtures =
      configureMultipleRevisionFixtures();

    const result = await loadHabitHistory(
      TEST_USER_ID,
      createFilters(),
      controller.signal
    );

    expect(
      result.items.map(({ revision }) =>
        revision.id
      )
    ).toEqual([
      fixtures.currentRevision.id,
      fixtures.currentRevision.id,
      fixtures.originalRevision.id,
      fixtures.originalRevision.id,
    ]);

    expect(
      result.items.map(({ revision }) =>
        revision.name
      )
    ).toEqual([
      "Updated Habit",
      "Updated Habit",
      "Original Habit",
      "Original Habit",
    ]);

    expect(
      result.items.map(({ record }) =>
        record.dateKey
      )
    ).toEqual([
      TEST_TODAY,
      "2026-12-02",
      "2026-12-01",
      TEST_START_DATE,
    ]);
  });

  it("uses indexed resolution for habit-specific history", async () => {
    const controller = new AbortController();

    const fixtures =
      configureMultipleRevisionFixtures();

    const result = await loadHabitHistory(
      TEST_USER_ID,
      createFilters(fixtures.habit.id),
      controller.signal
    );

    expect(result.items).toHaveLength(4);

    expect(
      mocks.listHabitRecordsForDateRange
    ).not.toHaveBeenCalled();

    expect(
      mocks.listHabitRecordsForHabitDateRange
    ).toHaveBeenCalledExactlyOnceWith(
      TEST_USER_ID,
      fixtures.habit.id,
      TEST_START_DATE,
      TEST_TODAY,
      { signal: controller.signal }
    );

    expect(
      mocks.createHabitHistoryRevisionIndex
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.resolveIndexedHabitHistoryItem
    ).toHaveBeenCalledTimes(4);

    expect(
      mocks.resolveHabitHistoryItem
    ).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Validation before indexing
========================================================= */

describe("History loader revision index validation", () => {
  it("validates the complete revision history before constructing its index", async () => {
    const controller = new AbortController();

    const fixtures =
      configureMultipleRevisionFixtures();

    await loadHabitHistory(
      TEST_USER_ID,
      createFilters(),
      controller.signal
    );

    expect(
      mocks.assertCompleteHabitRevisionHistory
    ).toHaveBeenCalledExactlyOnceWith(
      fixtures.habit,
      fixtures.revisions
    );

    const validationOrder =
      mocks.assertCompleteHabitRevisionHistory
        .mock.invocationCallOrder[0];

    const indexingOrder =
      mocks.createHabitHistoryRevisionIndex
        .mock.invocationCallOrder[0];

    const resolutionOrder =
      mocks.resolveIndexedHabitHistoryItem
        .mock.invocationCallOrder[0];

    expect(validationOrder).toBeLessThan(
      indexingOrder
    );

    expect(indexingOrder).toBeLessThan(
      resolutionOrder
    );
  });

  it("constructs its index from the validated revision array", async () => {
    const controller = new AbortController();

    const fixtures =
      configureMultipleRevisionFixtures();

    const validatedRevisions = [
      ...fixtures.revisions,
    ];

    mocks.assertCompleteHabitRevisionHistory
      .mockReturnValueOnce(validatedRevisions);

    await loadHabitHistory(
      TEST_USER_ID,
      createFilters(),
      controller.signal
    );

    const suppliedRevisions =
      mocks.createHabitHistoryRevisionIndex
        .mock.calls[0][0];

    expect(suppliedRevisions).toBe(
      validatedRevisions
    );

    expect(suppliedRevisions).not.toBe(
      fixtures.revisions
    );
  });

  it("does not construct an index when revision validation fails", async () => {
    const controller = new AbortController();

    const error = new Error(
      "The historical revision chain is incomplete."
    );

    mocks.assertCompleteHabitRevisionHistory
      .mockImplementationOnce(() => {
        throw error;
      });

    await expect(
      loadHabitHistory(
        TEST_USER_ID,
        createFilters(),
        controller.signal
      )
    ).rejects.toBe(error);

    expect(
      mocks.createHabitHistoryRevisionIndex
    ).not.toHaveBeenCalled();

    expect(
      mocks.resolveIndexedHabitHistoryItem
    ).not.toHaveBeenCalled();
  });

  it("preserves integrity errors from indexed resolution", async () => {
    const controller = new AbortController();

    mocks.listHabitRecordsForDateRange
      .mockResolvedValue([
        createTestHabitRecord({
          habitRevisionId: "missing-revision",
        }),
      ]);

    await expect(
      loadHabitHistory(
        TEST_USER_ID,
        createFilters(),
        controller.signal
      )
    ).rejects.toThrow(
      "The original revision for a historical check-in could not be found."
    );

    expect(
      mocks.createHabitHistoryRevisionIndex
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.resolveIndexedHabitHistoryItem
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.resolveHabitHistoryItem
    ).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Index construction boundaries
========================================================= */

describe("History loader index construction boundaries", () => {
  it("does not construct indexes for habits without records", async () => {
    const controller = new AbortController();

    mocks.listHabitRecordsForDateRange
      .mockResolvedValue([]);

    const result = await loadHabitHistory(
      TEST_USER_ID,
      createFilters(),
      controller.signal
    );

    expect(result.habits).toHaveLength(1);

    expect(result.items).toEqual([]);

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).not.toHaveBeenCalled();

    expect(
      mocks.createHabitHistoryRevisionIndex
    ).not.toHaveBeenCalled();

    expect(
      mocks.resolveIndexedHabitHistoryItem
    ).not.toHaveBeenCalled();
  });

  it("does not construct indexes for locked habits", async () => {
    const controller = new AbortController();

    mocks.listHabitDeletionLocks
      .mockResolvedValue([
        { habitId: TEST_HABIT_ID },
      ]);

    const result = await loadHabitHistory(
      TEST_USER_ID,
      createFilters(),
      controller.signal
    );

    expect(result.habits).toEqual([]);

    expect(result.items).toEqual([]);

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).not.toHaveBeenCalled();

    expect(
      mocks.createHabitHistoryRevisionIndex
    ).not.toHaveBeenCalled();
  });

  it("constructs independent indexes for different habits", async () => {
    const controller = new AbortController();

    const fixtures = Array.from(
      { length: 12 },
      (_, index) => {
        const habitId = `habit-${index + 1}`;

        const revisionId =
          "shared-revision-id";

        const name =
          `Habit ${String(index + 1).padStart(2, "0")}`;

        const habit = createTestHabit({
          id: habitId,
          name,
          currentRevisionId: revisionId,
        });

        const revision =
          createTestHabitRevision({
            id: revisionId,
            habitId,
            name,
          });

        const records = [
          createTestHabitRecord({
            habitId,
            habitRevisionId: revisionId,
            dateKey: TEST_START_DATE,
          }),

          createTestHabitRecord({
            habitId,
            habitRevisionId: revisionId,
            dateKey: TEST_TODAY,
          }),
        ];

        return {
          habit,
          revision,
          records,
        };
      }
    );

    mocks.listHabits.mockResolvedValue(
      fixtures.map(({ habit }) => habit)
    );

    mocks.listHabitRecordsForDateRange
      .mockResolvedValue(
        fixtures.flatMap(({ records }) =>
          records
        )
      );

    mocks.getValidatedHabitRevisionHistory
      .mockImplementation(
        async (
          _userId: string,
          habitId: string
        ) => {
          const fixture = fixtures.find(
            ({ habit }) =>
              habit.id === habitId
          );

          if (!fixture) {
            throw new Error(
              "Unexpected habit requested."
            );
          }

          return [fixture.revision];
        }
      );

    const result = await loadHabitHistory(
      TEST_USER_ID,
      createFilters(),
      controller.signal
    );

    expect(result.habits).toHaveLength(12);

    expect(result.items).toHaveLength(24);

    expect(
      mocks.createHabitHistoryRevisionIndex
    ).toHaveBeenCalledTimes(12);

    expect(
      mocks.resolveIndexedHabitHistoryItem
    ).toHaveBeenCalledTimes(24);

    const indexes =
      mocks.createHabitHistoryRevisionIndex
        .mock.results.map(
          ({ value }) => value
        );

    expect(new Set(indexes).size).toBe(12);

    for (const item of result.items) {
      expect(item.revision.habitId).toBe(
        item.habit.id
      );

      expect(item.revision.name).toBe(
        item.habit.name
      );
    }

    for (const fixture of fixtures) {
      const calls =
        mocks.resolveIndexedHabitHistoryItem
          .mock.calls.filter(
            ([habit]) =>
              habit.id === fixture.habit.id
          );

      expect(calls).toHaveLength(2);

      expect(calls[0][1]).toBe(calls[1][1]);
    }

    expect(
      mocks.resolveHabitHistoryItem
    ).not.toHaveBeenCalled();
  });

  it("constructs fresh indexes for separate history requests", async () => {
    const firstController =
      new AbortController();

    const secondController =
      new AbortController();

    await loadHabitHistory(
      TEST_USER_ID,
      createFilters(),
      firstController.signal
    );

    await loadHabitHistory(
      TEST_USER_ID,
      createFilters(),
      secondController.signal
    );

    expect(
      mocks.createHabitHistoryRevisionIndex
    ).toHaveBeenCalledTimes(2);

    const firstIndex =
      mocks.createHabitHistoryRevisionIndex
        .mock.results[0].value;

    const secondIndex =
      mocks.createHabitHistoryRevisionIndex
        .mock.results[1].value;

    expect(firstIndex).not.toBe(secondIndex);
  });
});

/* =========================================================
   Cancellation during indexed resolution
========================================================= */

describe("History loader indexed cancellation", () => {
  it("does not construct an index after cancellation during revision validation", async () => {
    const controller = new AbortController();

    mocks.assertCompleteHabitRevisionHistory
      .mockImplementationOnce(
        (
          _habit: Habit,
          revisions: readonly HabitRevision[]
        ) => {
          controller.abort();

          return [...revisions];
        }
      );

    await expect(
      loadHabitHistory(
        TEST_USER_ID,
        createFilters(),
        controller.signal
      )
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    expect(
      mocks.createHabitHistoryRevisionIndex
    ).not.toHaveBeenCalled();

    expect(
      mocks.resolveIndexedHabitHistoryItem
    ).not.toHaveBeenCalled();
  });

  it("does not resolve records after cancellation during index construction", async () => {
    const controller = new AbortController();

    const actual = await vi.importActual<
      typeof import("../utils/historyCore")
    >("../utils/historyCore");

    mocks.createHabitHistoryRevisionIndex
      .mockImplementationOnce(
        (
          revisions: readonly HabitRevision[]
        ) => {
          const index =
            actual.createHabitHistoryRevisionIndex(
              revisions
            );

          controller.abort();

          return index;
        }
      );

    await expect(
      loadHabitHistory(
        TEST_USER_ID,
        createFilters(),
        controller.signal
      )
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    expect(
      mocks.createHabitHistoryRevisionIndex
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.resolveIndexedHabitHistoryItem
    ).not.toHaveBeenCalled();
  });
});