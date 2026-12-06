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
   Service mocks
========================================================= */

const mocks = vi.hoisted(() => ({
  listHabits: vi.fn(),
  getHabitDeletionLock: vi.fn(),
  listHabitDeletionLocks: vi.fn(),
  listHabitRecordsForDateRange: vi.fn(),
  listHabitRecordsForHabitDateRange: vi.fn(),
  getValidatedHabitRevisionHistory: vi.fn(),
  assertCompleteHabitRevisionHistory: vi.fn(),
}));

vi.mock("@/services/habitConsistencyService", () => ({
  getHabitDeletionGeneration: async () => 0,
}));

vi.mock("@/services/habitService", () => ({
  listHabits: mocks.listHabits,
}));

vi.mock("@/services/habitDeletionService", () => ({
  getHabitDeletionLock:
    mocks.getHabitDeletionLock,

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
   Shared test helpers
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

function createDeferred<T>() {
  let resolve!: (
    value: T | PromiseLike<T>
  ) => void;

  const promise = new Promise<T>(
    (resolvePromise) => {
      resolve = resolvePromise;
    }
  );

  return {
    promise,
    resolve,
  };
}

function createHistoryFixtures(
  count: number
) {
  return Array.from(
    { length: count },
    (_, index) => {
      const habitId = `habit-${index + 1}`;

      const revisionId =
        `revision-${index + 1}`;

      const name =
        `Habit ${String(index + 1).padStart(3, "0")}`;

      const habit = createTestHabit({
        id: habitId,
        currentRevisionId: revisionId,
        name,
      });

      const revision =
        createTestHabitRevision({
          id: revisionId,
          habitId,
          name,
        });

      const record =
        createTestHabitRecord({
          habitId,
          habitRevisionId: revisionId,
          dateKey: TEST_TODAY,
        });

      return {
        habit,
        revision,
        record,
      };
    }
  );
}

function configureHistoryFixtures(
  count: number
) {
  const fixtures =
    createHistoryFixtures(count);

  mocks.listHabits.mockResolvedValue(
    fixtures.map(({ habit }) => habit)
  );

  mocks.listHabitRecordsForDateRange
    .mockResolvedValue(
      fixtures.map(({ record }) => record)
    );

  mocks.getValidatedHabitRevisionHistory
    .mockImplementation(
      async (
        _userId: string,
        habitId: string
      ) => {
        const fixture = fixtures.find(
          ({ habit }) => habit.id === habitId
        );

        if (!fixture) {
          throw new Error(
            "Unexpected habit requested."
          );
        }

        return [fixture.revision];
      }
    );

  return fixtures;
}

/* =========================================================
   Default service responses
========================================================= */

beforeEach(() => {
  vi.resetAllMocks();

  mocks.listHabits.mockResolvedValue([
    createTestHabit(),
  ]);

  mocks.getHabitDeletionLock
    .mockResolvedValue(null);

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
   Cancellation before retrieval
========================================================= */

describe("History loader initial cancellation", () => {
  it("does not start any service requests when already cancelled", async () => {
    const controller = new AbortController();

    controller.abort();

    await expect(
      loadHabitHistory(
        TEST_USER_ID,
        createFilters(),
        controller.signal
      )
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    for (const mock of Object.values(mocks)) {
      expect(mock).not.toHaveBeenCalled();
    }
  });

  it("does not retrieve deletion locks after cancellation during habit retrieval", async () => {
    const controller = new AbortController();

    mocks.listHabits.mockImplementationOnce(
      async () => {
        controller.abort();

        return [createTestHabit()];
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
      mocks.listHabits
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.getHabitDeletionLock
    ).not.toHaveBeenCalled();

    expect(
      mocks.listHabitDeletionLocks
    ).not.toHaveBeenCalled();

    expect(
      mocks.listHabitRecordsForDateRange
    ).not.toHaveBeenCalled();

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Deletion-lock cancellation
========================================================= */

describe("History loader deletion-lock cancellation", () => {
  it("does not retrieve records after cancellation during bulk lock retrieval", async () => {
    const controller = new AbortController();

    configureHistoryFixtures(130);

    const pending =
      createDeferred<{ habitId: string }[]>();

    const requestStarted =
      createDeferred<void>();

    mocks.listHabitDeletionLocks
      .mockImplementationOnce(() => {
        requestStarted.resolve(undefined);

        return pending.promise;
      });

    const request = loadHabitHistory(
      TEST_USER_ID,
      createFilters(),
      controller.signal
    );

    const assertion = expect(
      request
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    await requestStarted.promise;

    expect(
      mocks.listHabitDeletionLocks
    ).toHaveBeenCalledExactlyOnceWith(
      TEST_USER_ID,
      { signal: controller.signal }
    );

    controller.abort();

    pending.resolve([]);

    await assertion;

    expect(
      mocks.listHabitDeletionLocks
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.getHabitDeletionLock
    ).not.toHaveBeenCalled();

    expect(
      mocks.listHabitRecordsForDateRange
    ).not.toHaveBeenCalled();

    expect(
      mocks.listHabitRecordsForHabitDateRange
    ).not.toHaveBeenCalled();

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).not.toHaveBeenCalled();
  });

  it("does not retrieve selected habit records after bulk lock cancellation", async () => {
    const controller = new AbortController();

    mocks.listHabitDeletionLocks
      .mockImplementationOnce(async () => {
        controller.abort();

        return [];
      });

    await expect(
      loadHabitHistory(
        TEST_USER_ID,
        createFilters(TEST_HABIT_ID),
        controller.signal
      )
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    expect(
      mocks.listHabitDeletionLocks
    ).toHaveBeenCalledExactlyOnceWith(
      TEST_USER_ID,
      { signal: controller.signal }
    );

    expect(
      mocks.getHabitDeletionLock
    ).not.toHaveBeenCalled();

    expect(
      mocks.listHabitRecordsForDateRange
    ).not.toHaveBeenCalled();

    expect(
      mocks.listHabitRecordsForHabitDateRange
    ).not.toHaveBeenCalled();

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Record retrieval cancellation
========================================================= */

describe("History loader record cancellation", () => {
  it("forwards cancellation to module-wide record retrieval and prevents revision requests", async () => {
    const controller = new AbortController();

    mocks.listHabitRecordsForDateRange
      .mockImplementationOnce(async () => {
        controller.abort();

        return [createTestHabitRecord()];
      });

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
      mocks.listHabitRecordsForDateRange
    ).toHaveBeenCalledWith(
      TEST_USER_ID,
      TEST_START_DATE,
      TEST_TODAY,
      {
        signal: controller.signal,
      }
    );

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).not.toHaveBeenCalled();
  });

  it("forwards cancellation to habit-specific record retrieval and prevents revision requests", async () => {
    const controller = new AbortController();

    mocks.listHabitRecordsForHabitDateRange
      .mockImplementationOnce(async () => {
        controller.abort();

        return [createTestHabitRecord()];
      });

    await expect(
      loadHabitHistory(
        TEST_USER_ID,
        createFilters(TEST_HABIT_ID),
        controller.signal
      )
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    expect(
      mocks.listHabitRecordsForHabitDateRange
    ).toHaveBeenCalledWith(
      TEST_USER_ID,
      TEST_HABIT_ID,
      TEST_START_DATE,
      TEST_TODAY,
      {
        signal: controller.signal,
      }
    );

    expect(
      mocks.listHabitRecordsForDateRange
    ).not.toHaveBeenCalled();

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Revision retrieval cancellation
========================================================= */

describe("History loader revision cancellation", () => {
  it("does not start another revision batch after cancellation", async () => {
    const controller = new AbortController();

    const fixtures =
      configureHistoryFixtures(12);

    const pending =
      createDeferred<void>();

    const batchStarted =
      createDeferred<void>();

    let startedRequests = 0;

    mocks.getValidatedHabitRevisionHistory
      .mockImplementation(
        async (
          _userId: string,
          habitId: string
        ) => {
          startedRequests += 1;

          if (startedRequests === 5) {
            batchStarted.resolve(undefined);
          }

          await pending.promise;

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

    const request = loadHabitHistory(
      TEST_USER_ID,
      createFilters(),
      controller.signal
    );

    const assertion = expect(
      request
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    await batchStarted.promise;

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).toHaveBeenCalledTimes(5);

    controller.abort();

    pending.resolve(undefined);

    await assertion;

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).toHaveBeenCalledTimes(5);

    expect(
      mocks.assertCompleteHabitRevisionHistory
    ).not.toHaveBeenCalled();

    for (const fixture of fixtures.slice(0, 5)) {
      expect(
        mocks.getValidatedHabitRevisionHistory
      ).toHaveBeenCalledWith(
        TEST_USER_ID,
        fixture.habit.id,
        {
          signal: controller.signal,
        }
      );
    }
  });

  it("does not return partial history when cancellation occurs during a later revision batch", async () => {
    const controller = new AbortController();

    const fixtures =
      configureHistoryFixtures(12);

    const pending =
      createDeferred<void>();

    const secondBatchStarted =
      createDeferred<void>();

    let startedRequests = 0;

    mocks.getValidatedHabitRevisionHistory
      .mockImplementation(
        async (
          _userId: string,
          habitId: string
        ) => {
          startedRequests += 1;

          if (startedRequests > 5) {
            if (startedRequests === 10) {
              secondBatchStarted.resolve(
                undefined
              );
            }

            await pending.promise;
          }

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

    const request = loadHabitHistory(
      TEST_USER_ID,
      createFilters(),
      controller.signal
    );

    const assertion = expect(
      request
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    await secondBatchStarted.promise;

    expect(
      mocks.assertCompleteHabitRevisionHistory
    ).toHaveBeenCalledTimes(5);

    controller.abort();

    pending.resolve(undefined);

    await assertion;

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).toHaveBeenCalledTimes(10);

    expect(
      mocks.assertCompleteHabitRevisionHistory
    ).toHaveBeenCalledTimes(5);
  });

  it("rejects cancellation immediately before returning completed results", async () => {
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
      mocks.getValidatedHabitRevisionHistory
    ).toHaveBeenCalledTimes(1);
  });
});

/* =========================================================
   Independent requests
========================================================= */

describe("History loader request isolation", () => {
  it("cancels one request without affecting another active request", async () => {
    const firstController =
      new AbortController();

    const secondController =
      new AbortController();

    const pending =
      createDeferred<Habit[]>();

    mocks.listHabits
      .mockReturnValueOnce(
        pending.promise
      )
      .mockResolvedValueOnce([
        createTestHabit(),
      ]);

    const firstRequest =
      loadHabitHistory(
        TEST_USER_ID,
        createFilters(),
        firstController.signal
      );

    const firstAssertion = expect(
      firstRequest
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    const secondRequest =
      loadHabitHistory(
        TEST_USER_ID,
        createFilters(),
        secondController.signal
      );

    firstController.abort();

    pending.resolve([
      createTestHabit(),
    ]);

    await Promise.all([
      firstAssertion,

      expect(secondRequest).resolves
        .toEqual({
          habits: [
            createTestHabit(),
          ],

          items: [
            {
              habit: createTestHabit(),
              revision:
                createTestHabitRevision(),
              record:
                createTestHabitRecord(),
            },
          ],
        }),
    ]);

    expect(
      secondController.signal.aborted
    ).toBe(false);

    expect(
      mocks.listHabitDeletionLocks
    ).toHaveBeenCalledExactlyOnceWith(
      TEST_USER_ID,
      { signal: secondController.signal }
    );

    expect(
      mocks.getHabitDeletionLock
    ).not.toHaveBeenCalled();

    expect(
      mocks.listHabitRecordsForDateRange
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).toHaveBeenCalledTimes(1);
  });
});

/* =========================================================
   Retrieval and filtering behavior
========================================================= */

describe("History loader retrieval behavior", () => {
  it("retrieves complete history across multiple batches", async () => {
    const controller = new AbortController();

    const fixtures =
      configureHistoryFixtures(12);

    const result = await loadHabitHistory(
      TEST_USER_ID,
      createFilters(),
      controller.signal
    );

    expect(result.habits).toEqual(
      fixtures.map(({ habit }) => habit)
    );

    expect(result.items).toEqual(
      fixtures.map(
        ({ habit, revision, record }) => ({
          habit,
          revision,
          record,
        })
      )
    );

    expect(
      mocks.listHabitDeletionLocks
    ).toHaveBeenCalledExactlyOnceWith(
      TEST_USER_ID,
      { signal: controller.signal }
    );

    expect(
      mocks.getHabitDeletionLock
    ).not.toHaveBeenCalled();

    expect(
      mocks.listHabitRecordsForDateRange
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).toHaveBeenCalledTimes(12);

    expect(
      mocks.assertCompleteHabitRevisionHistory
    ).toHaveBeenCalledTimes(12);
  });

  it("uses habit-specific retrieval while preserving the available habit list", async () => {
    const controller = new AbortController();

    const fixtures =
      configureHistoryFixtures(3);

    const selected = fixtures[1];

    mocks.listHabitRecordsForHabitDateRange
      .mockResolvedValue([
        selected.record,
      ]);

    const result = await loadHabitHistory(
      TEST_USER_ID,
      createFilters(selected.habit.id),
      controller.signal
    );

    expect(result.habits).toHaveLength(3);

    expect(result.items).toEqual([
      selected,
    ]);

    expect(
      mocks.listHabitRecordsForDateRange
    ).not.toHaveBeenCalled();

    expect(
      mocks.listHabitRecordsForHabitDateRange
    ).toHaveBeenCalledWith(
      TEST_USER_ID,
      selected.habit.id,
      TEST_START_DATE,
      TEST_TODAY,
      {
        signal: controller.signal,
      }
    );

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).toHaveBeenCalledTimes(1);
  });

  it("excludes habits undergoing permanent deletion and their records", async () => {
    const controller = new AbortController();

    const fixtures =
      configureHistoryFixtures(3);

    const lockedHabitId =
      fixtures[1].habit.id;

    mocks.listHabitDeletionLocks
      .mockResolvedValue([
        { habitId: lockedHabitId },
      ]);

    const result = await loadHabitHistory(
      TEST_USER_ID,
      createFilters(),
      controller.signal
    );

    expect(result.habits).toEqual([
      fixtures[0].habit,
      fixtures[2].habit,
    ]);

    expect(result.items).toEqual([
      fixtures[0],
      fixtures[2],
    ]);

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).not.toHaveBeenCalledWith(
      TEST_USER_ID,
      lockedHabitId,
      expect.anything()
    );
  });

  it("does not retrieve records for an unavailable selected habit", async () => {
    const controller = new AbortController();

    const result = await loadHabitHistory(
      TEST_USER_ID,
      createFilters("missing-habit"),
      controller.signal
    );

    expect(result.habits).toEqual([
      createTestHabit(),
    ]);

    expect(result.items).toEqual([]);

    expect(
      mocks.listHabitRecordsForDateRange
    ).not.toHaveBeenCalled();

    expect(
      mocks.listHabitRecordsForHabitDateRange
    ).not.toHaveBeenCalled();

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).not.toHaveBeenCalled();
  });

  it("does not retrieve revisions for habits without historical records", async () => {
    const controller = new AbortController();

    configureHistoryFixtures(12);

    mocks.listHabitRecordsForDateRange
      .mockResolvedValue([]);

    const result = await loadHabitHistory(
      TEST_USER_ID,
      createFilters(),
      controller.signal
    );

    expect(result.habits).toHaveLength(12);

    expect(result.items).toEqual([]);

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).not.toHaveBeenCalled();
  });

  it("returns habits alphabetically and historical records newest first", async () => {
    const controller = new AbortController();

    const fixtures =
      configureHistoryFixtures(3);

    const olderRecord =
      createTestHabitRecord({
        habitId: fixtures[0].habit.id,
        habitRevisionId:
          fixtures[0].revision.id,
        dateKey: TEST_START_DATE,
      });

    mocks.listHabits.mockResolvedValue(
      fixtures
        .map(({ habit }) => habit)
        .reverse()
    );

    mocks.listHabitRecordsForDateRange
      .mockResolvedValue([
        olderRecord,
        fixtures[2].record,
        fixtures[1].record,
        fixtures[0].record,
      ]);

    const result = await loadHabitHistory(
      TEST_USER_ID,
      createFilters(),
      controller.signal
    );

    expect(
      result.habits.map(({ id }) => id)
    ).toEqual(
      fixtures.map(({ habit }) => habit.id)
    );

    expect(
      result.items.map(({ record }) => record.id)
    ).toEqual([
      fixtures[0].record.id,
      fixtures[1].record.id,
      fixtures[2].record.id,
      olderRecord.id,
    ]);
  });
});

/* =========================================================
   Error preservation
========================================================= */

describe("History loader error preservation", () => {
  it("preserves genuine service errors", async () => {
    const controller = new AbortController();

    const error = new Error(
      "Firestore temporarily unavailable."
    );

    mocks.listHabitRecordsForDateRange
      .mockRejectedValueOnce(error);

    await expect(
      loadHabitHistory(
        TEST_USER_ID,
        createFilters(),
        controller.signal
      )
    ).rejects.toBe(error);

    expect(
      controller.signal.aborted
    ).toBe(false);

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).not.toHaveBeenCalled();
  });

  it("preserves historical integrity validation errors", async () => {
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
      controller.signal.aborted
    ).toBe(false);
  });

  it("rejects records referencing a missing original revision", async () => {
    const controller = new AbortController();

    mocks.listHabitRecordsForDateRange
      .mockResolvedValue([
        createTestHabitRecord({
          habitRevisionId:
            "missing-revision",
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
      controller.signal.aborted
    ).toBe(false);
  });
});

/* =========================================================
   Bulk deletion-lock integration
========================================================= */

describe("History loader bulk deletion locks", () => {
  it("retrieves history for 130 habits with one lock collection request", async () => {
    const controller = new AbortController();

    const fixtures =
      configureHistoryFixtures(130);

    const result = await loadHabitHistory(
      TEST_USER_ID,
      createFilters(),
      controller.signal
    );

    expect(result.habits).toHaveLength(130);

    expect(result.items).toEqual(fixtures);

    expect(
      mocks.listHabitDeletionLocks
    ).toHaveBeenCalledExactlyOnceWith(
      TEST_USER_ID,
      { signal: controller.signal }
    );

    expect(
      mocks.getHabitDeletionLock
    ).not.toHaveBeenCalled();

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).toHaveBeenCalledTimes(130);

    expect(
      mocks.assertCompleteHabitRevisionHistory
    ).toHaveBeenCalledTimes(130);
  });

  it("excludes multiple locked habits from history and revision retrieval", async () => {
    const controller = new AbortController();

    const fixtures =
      configureHistoryFixtures(6);

    const lockedFixtures = [
      fixtures[1],
      fixtures[3],
      fixtures[5],
    ];

    mocks.listHabitDeletionLocks
      .mockResolvedValue(
        lockedFixtures.map(({ habit }) => ({
          habitId: habit.id,
        }))
      );

    const result = await loadHabitHistory(
      TEST_USER_ID,
      createFilters(),
      controller.signal
    );

    const expectedFixtures = [
      fixtures[0],
      fixtures[2],
      fixtures[4],
    ];

    expect(result.habits).toEqual(
      expectedFixtures.map(({ habit }) => habit)
    );

    expect(result.items).toEqual(
      expectedFixtures
    );

    expect(
      mocks.listHabitDeletionLocks
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).toHaveBeenCalledTimes(3);

    for (const { habit } of lockedFixtures) {
      expect(
        mocks.getValidatedHabitRevisionHistory
      ).not.toHaveBeenCalledWith(
        TEST_USER_ID,
        habit.id,
        expect.anything()
      );
    }
  });

  it("does not retrieve records for a locked selected habit", async () => {
    const controller = new AbortController();

    const fixtures =
      configureHistoryFixtures(3);

    const selected = fixtures[1];

    mocks.listHabitDeletionLocks
      .mockResolvedValue([
        { habitId: selected.habit.id },
      ]);

    const result = await loadHabitHistory(
      TEST_USER_ID,
      createFilters(selected.habit.id),
      controller.signal
    );

    expect(result.habits).toEqual([
      fixtures[0].habit,
      fixtures[2].habit,
    ]);

    expect(result.items).toEqual([]);

    expect(
      mocks.listHabitRecordsForDateRange
    ).not.toHaveBeenCalled();

    expect(
      mocks.listHabitRecordsForHabitDateRange
    ).not.toHaveBeenCalled();

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).not.toHaveBeenCalled();
  });

  it("preserves available history when a lock references an unlisted habit", async () => {
    const controller = new AbortController();

    const fixtures =
      configureHistoryFixtures(3);

    mocks.listHabitDeletionLocks
      .mockResolvedValue([
        { habitId: "unlisted-habit" },
      ]);

    const result = await loadHabitHistory(
      TEST_USER_ID,
      createFilters(),
      controller.signal
    );

    expect(result.habits).toEqual(
      fixtures.map(({ habit }) => habit)
    );

    expect(result.items).toEqual(fixtures);
  });

  it("returns empty history when all habits are locked", async () => {
    const controller = new AbortController();

    const fixtures =
      configureHistoryFixtures(3);

    mocks.listHabitDeletionLocks
      .mockResolvedValue(
        fixtures.map(({ habit }) => ({
          habitId: habit.id,
        }))
      );

    const result = await loadHabitHistory(
      TEST_USER_ID,
      createFilters(),
      controller.signal
    );

    expect(result).toEqual({
      habits: [],
      items: [],
    });

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).not.toHaveBeenCalled();

    expect(
      mocks.getHabitDeletionLock
    ).not.toHaveBeenCalled();
  });

  it("returns empty history when the account has no habits", async () => {
    const controller = new AbortController();

    mocks.listHabits.mockResolvedValue([]);

    mocks.listHabitRecordsForDateRange
      .mockResolvedValue([]);

    const result = await loadHabitHistory(
      TEST_USER_ID,
      createFilters(),
      controller.signal
    );

    expect(result).toEqual({
      habits: [],
      items: [],
    });

    expect(
      mocks.listHabitDeletionLocks
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).not.toHaveBeenCalled();
  });

  it("preserves bulk lock retrieval errors without retrieving records", async () => {
    const controller = new AbortController();

    const error = new Error(
      "Deletion lock collection could not be retrieved."
    );

    mocks.listHabitDeletionLocks
      .mockRejectedValueOnce(error);

    await expect(
      loadHabitHistory(
        TEST_USER_ID,
        createFilters(),
        controller.signal
      )
    ).rejects.toBe(error);

    expect(
      mocks.listHabitRecordsForDateRange
    ).not.toHaveBeenCalled();

    expect(
      mocks.listHabitRecordsForHabitDateRange
    ).not.toHaveBeenCalled();

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).not.toHaveBeenCalled();

    expect(
      controller.signal.aborted
    ).toBe(false);
  });

  it("preserves bulk lock integrity errors without returning partial history", async () => {
    const controller = new AbortController();

    configureHistoryFixtures(12);

    const error = new Error(
      "Invalid deletion lock document."
    );

    mocks.listHabitDeletionLocks
      .mockRejectedValueOnce(error);

    await expect(
      loadHabitHistory(
        TEST_USER_ID,
        createFilters(),
        controller.signal
      )
    ).rejects.toBe(error);

    expect(
      mocks.listHabitRecordsForDateRange
    ).not.toHaveBeenCalled();

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).not.toHaveBeenCalled();

    expect(
      mocks.assertCompleteHabitRevisionHistory
    ).not.toHaveBeenCalled();
  });
});

