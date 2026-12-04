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

import {
  createTestHabit,
  createTestHabitRecord,
  createTestHabitRevision,
  TEST_USER_ID,
  TEST_HABIT_ID,
  TEST_START_DATE,
  TEST_TODAY,
} from "../testing/fixtures";

import {
  RequestCancelledError,
} from "@/lib/utils/requestCancellation";

/* =========================================================
   Service mocks
========================================================= */

const mocks = vi.hoisted(() => ({
  listHabits: vi.fn(),
  listHabitDeletionLocks: vi.fn(),
  listHabitRecordsForDateRange: vi.fn(),
  getValidatedHabitRevisionHistory: vi.fn(),
  assertCompleteHabitRevisionHistory: vi.fn(),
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
}));

vi.mock("@/services/habitRevisionService", () => ({
  getValidatedHabitRevisionHistory:
    mocks.getValidatedHabitRevisionHistory,

  assertCompleteHabitRevisionHistory:
    mocks.assertCompleteHabitRevisionHistory,
}));

import {
  loadHabitStatistics,
  type HabitStatisticsFilters,
} from "./habitStatisticsLoader";

/* =========================================================
   Shared helpers
========================================================= */

function createFilters(
  overrides: Partial<HabitStatisticsFilters> = {}
): HabitStatisticsFilters {
  return {
    startDate: TEST_START_DATE,
    endDate: TEST_TODAY,
    today: TEST_TODAY,
    ...overrides,
  };
}

function createSignal(): AbortSignal {
  return new AbortController().signal;
}

function createHabitFixture(
  habitId: string,
  overrides: Partial<Habit> = {}
) {
  const revision = createTestHabitRevision({
    id: `${habitId}-revision-1`,
    habitId,
    name: overrides.name ?? "Test Habit",
    status: overrides.status ?? "active",
  });

  const habit = createTestHabit({
    id: habitId,
    name: revision.name,
    status: revision.status,
    currentRevisionId: revision.id,
    ...overrides,
  });

  return {
    habit,
    revision,
  };
}

/* =========================================================
   Default service behavior
========================================================= */

beforeEach(() => {
  vi.resetAllMocks();

  mocks.listHabits.mockResolvedValue([
    createTestHabit(),
  ]);

  mocks.listHabitDeletionLocks.mockResolvedValue(
    []
  );

  mocks.listHabitRecordsForDateRange.mockResolvedValue([
    createTestHabitRecord(),
  ]);

  mocks.getValidatedHabitRevisionHistory.mockResolvedValue([
    createTestHabitRevision(),
  ]);

  mocks.assertCompleteHabitRevisionHistory.mockImplementation(
    (
      _habit: Habit,
      revisions: readonly HabitRevision[]
    ) => [...revisions]
  );
});

/* =========================================================
   Successful retrieval
========================================================= */

describe("Habit statistics dataset retrieval", () => {
  it("returns habits, revisions and records", async () => {
    const result = await loadHabitStatistics(
      TEST_USER_ID,
      createFilters(),
      createSignal()
    );

    expect(result.habits).toEqual([
      createTestHabit(),
    ]);

    expect(result.revisions).toEqual([
      createTestHabitRevision(),
    ]);

    expect(result.records).toEqual([
      createTestHabitRecord(),
    ]);
  });

  it("requests records for the selected reporting period", async () => {
    const signal = createSignal();

    await loadHabitStatistics(
      TEST_USER_ID,
      createFilters(),
      signal
    );

    expect(
      mocks.listHabitRecordsForDateRange
    ).toHaveBeenCalledWith(
      TEST_USER_ID,
      TEST_START_DATE,
      TEST_TODAY,
      { signal }
    );
  });

  it("passes cancellation to revision retrieval", async () => {
    const signal = createSignal();

    await loadHabitStatistics(
      TEST_USER_ID,
      createFilters(),
      signal
    );

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).toHaveBeenCalledWith(
      TEST_USER_ID,
      TEST_HABIT_ID,
      { signal }
    );
  });

  it("validates revision histories against their habits", async () => {
    await loadHabitStatistics(
      TEST_USER_ID,
      createFilters(),
      createSignal()
    );

    expect(
      mocks.assertCompleteHabitRevisionHistory
    ).toHaveBeenCalledWith(
      createTestHabit(),
      [createTestHabitRevision()]
    );
  });

  it("sorts habits alphabetically", async () => {
    const first = createHabitFixture(
      "habit-z",
      { name: "Zebra Habit" }
    );

    const second = createHabitFixture(
      "habit-a",
      { name: "Alpha Habit" }
    );

    mocks.listHabits.mockResolvedValue([
      first.habit,
      second.habit,
    ]);

    mocks.listHabitRecordsForDateRange.mockResolvedValue(
      []
    );

    mocks.getValidatedHabitRevisionHistory.mockImplementation(
      async (_userId: string, habitId: string) =>
        habitId === first.habit.id
          ? [first.revision]
          : [second.revision]
    );

    const result = await loadHabitStatistics(
      TEST_USER_ID,
      createFilters(),
      createSignal()
    );

    expect(
      result.habits.map((habit) => habit.name)
    ).toEqual([
      "Alpha Habit",
      "Zebra Habit",
    ]);
  });

  it("sorts records chronologically", async () => {
    mocks.listHabitRecordsForDateRange.mockResolvedValue([
      createTestHabitRecord({
        id: "record-3",
        dateKey: TEST_TODAY,
      }),
      createTestHabitRecord({
        id: "record-1",
        dateKey: TEST_START_DATE,
      }),
      createTestHabitRecord({
        id: "record-2",
        dateKey: "2026-12-02",
      }),
    ]);

    const result = await loadHabitStatistics(
      TEST_USER_ID,
      createFilters(),
      createSignal()
    );

    expect(
      result.records.map((record) => record.id)
    ).toEqual([
      "record-1",
      "record-2",
      "record-3",
    ]);
  });
});

/* =========================================================
   Habits without check-ins
========================================================= */

describe("Statistics for habits without records", () => {
  it("retrieves revision history without check-ins", async () => {
    mocks.listHabitRecordsForDateRange.mockResolvedValue(
      []
    );

    const result = await loadHabitStatistics(
      TEST_USER_ID,
      createFilters(),
      createSignal()
    );

    expect(result.habits).toHaveLength(1);
    expect(result.revisions).toHaveLength(1);
    expect(result.records).toEqual([]);

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).toHaveBeenCalledTimes(1);
  });

  it("retrieves every habit even when only one has records", async () => {
    const second = createHabitFixture(
      "habit-without-records"
    );

    mocks.listHabits.mockResolvedValue([
      createTestHabit(),
      second.habit,
    ]);

    mocks.getValidatedHabitRevisionHistory.mockImplementation(
      async (_userId: string, habitId: string) =>
        habitId === TEST_HABIT_ID
          ? [createTestHabitRevision()]
          : [second.revision]
    );

    const result = await loadHabitStatistics(
      TEST_USER_ID,
      createFilters(),
      createSignal()
    );

    expect(result.habits).toHaveLength(2);
    expect(result.revisions).toHaveLength(2);
    expect(result.records).toHaveLength(1);

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).toHaveBeenCalledTimes(2);
  });
});

/* =========================================================
   Empty datasets
========================================================= */

describe("Empty statistics datasets", () => {
  it("returns an empty dataset for an empty account", async () => {
    mocks.listHabits.mockResolvedValue([]);

    const result = await loadHabitStatistics(
      TEST_USER_ID,
      createFilters(),
      createSignal()
    );

    expect(result).toEqual({
      habits: [],
      revisions: [],
      records: [],
    });
  });

  it("avoids record and revision requests for empty accounts", async () => {
    mocks.listHabits.mockResolvedValue([]);

    await loadHabitStatistics(
      TEST_USER_ID,
      createFilters(),
      createSignal()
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
   Habit lifecycle
========================================================= */

describe("Statistics lifecycle support", () => {
  it.each([
    "paused",
    "archived",
  ] as const)(
    "preserves %s habits for historical reporting",
    async (status) => {
      const fixture = createHabitFixture(
        `habit-${status}`,
        { status }
      );

      mocks.listHabits.mockResolvedValue([
        fixture.habit,
      ]);

      mocks.listHabitRecordsForDateRange.mockResolvedValue(
        []
      );

      mocks.getValidatedHabitRevisionHistory.mockResolvedValue([
        fixture.revision,
      ]);

      const result = await loadHabitStatistics(
        TEST_USER_ID,
        createFilters(),
        createSignal()
      );

      expect(result.habits).toEqual([
        fixture.habit,
      ]);

      expect(result.revisions).toEqual([
        fixture.revision,
      ]);
    }
  );
});

/* =========================================================
   Permanent deletion protection
========================================================= */

describe("Statistics deletion protection", () => {
  it("uses one bulk deletion lock request", async () => {
    const signal = createSignal();

    await loadHabitStatistics(
      TEST_USER_ID,
      createFilters(),
      signal
    );

    expect(
      mocks.listHabitDeletionLocks
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.listHabitDeletionLocks
    ).toHaveBeenCalledWith(
      TEST_USER_ID,
      { signal }
    );
  });

  it("excludes habits undergoing permanent deletion", async () => {
    mocks.listHabitDeletionLocks.mockResolvedValue([
      {
        habitId: TEST_HABIT_ID,
      },
    ]);

    const result = await loadHabitStatistics(
      TEST_USER_ID,
      createFilters(),
      createSignal()
    );

    expect(result).toEqual({
      habits: [],
      revisions: [],
      records: [],
    });

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).not.toHaveBeenCalled();
  });

  it("excludes records belonging to locked habits", async () => {
    const locked = createHabitFixture(
      "locked-habit"
    );

    mocks.listHabits.mockResolvedValue([
      createTestHabit(),
      locked.habit,
    ]);

    mocks.listHabitDeletionLocks.mockResolvedValue([
      {
        habitId: locked.habit.id,
      },
    ]);

    mocks.listHabitRecordsForDateRange.mockResolvedValue([
      createTestHabitRecord(),
      createTestHabitRecord({
        id: "locked-record",
        habitId: locked.habit.id,
        habitRevisionId: locked.revision.id,
      }),
    ]);

    const result = await loadHabitStatistics(
      TEST_USER_ID,
      createFilters(),
      createSignal()
    );

    expect(result.habits).toHaveLength(1);
    expect(result.revisions).toHaveLength(1);
    expect(result.records).toHaveLength(1);

    expect(
      result.records[0].habitId
    ).toBe(TEST_HABIT_ID);
  });
});

/* =========================================================
   Account isolation
========================================================= */

describe("Statistics account isolation", () => {
  it("rejects habits belonging to another user", async () => {
    mocks.listHabits.mockResolvedValue([
      createTestHabit({
        userId: "another-user",
      }),
    ]);

    await expect(
      loadHabitStatistics(
        TEST_USER_ID,
        createFilters(),
        createSignal()
      )
    ).rejects.toThrow(
      "A habit does not belong to the requested user."
    );
  });

  it("rejects records belonging to another user", async () => {
    mocks.listHabitRecordsForDateRange.mockResolvedValue([
      createTestHabitRecord({
        userId: "another-user",
      }),
    ]);

    await expect(
      loadHabitStatistics(
        TEST_USER_ID,
        createFilters(),
        createSignal()
      )
    ).rejects.toThrow(
      "A habit record does not belong to the requested user."
    );
  });

  it("excludes records for unavailable habits", async () => {
    mocks.listHabitRecordsForDateRange.mockResolvedValue([
      createTestHabitRecord({
        habitId: "unavailable-habit",
      }),
    ]);

    const result = await loadHabitStatistics(
      TEST_USER_ID,
      createFilters(),
      createSignal()
    );

    expect(result.records).toEqual([]);
    expect(result.habits).toHaveLength(1);
    expect(result.revisions).toHaveLength(1);
  });
});

/* =========================================================
   Historical record integrity
========================================================= */

describe("Statistics historical integrity", () => {
  it("rejects duplicate records for the same habit and date", async () => {
    mocks.listHabitRecordsForDateRange.mockResolvedValue([
      createTestHabitRecord({
        id: "duplicate-1",
      }),
      createTestHabitRecord({
        id: "duplicate-2",
      }),
    ]);

    await expect(
      loadHabitStatistics(
        TEST_USER_ID,
        createFilters(),
        createSignal()
      )
    ).rejects.toThrow(
      "Multiple habit records exist for the same date."
    );
  });

  it("rejects missing historical revision references", async () => {
    mocks.listHabitRecordsForDateRange.mockResolvedValue([
      createTestHabitRecord({
        habitRevisionId: "missing-revision",
      }),
    ]);

    await expect(
      loadHabitStatistics(
        TEST_USER_ID,
        createFilters(),
        createSignal()
      )
    ).rejects.toThrow(
      "The original revision for a historical check-in could not be found."
    );
  });

  it("rejects records outside the reporting period", async () => {
    mocks.listHabitRecordsForDateRange.mockResolvedValue([
      createTestHabitRecord({
        dateKey: "2026-12-05",
      }),
    ]);

    await expect(
      loadHabitStatistics(
        TEST_USER_ID,
        createFilters(),
        createSignal()
      )
    ).rejects.toThrow(
      "A habit record falls outside the requested statistics period."
    );
  });

  it("propagates revision history validation failures", async () => {
    mocks.assertCompleteHabitRevisionHistory.mockImplementation(
      () => {
        throw new Error(
          "Invalid revision history."
        );
      }
    );

    await expect(
      loadHabitStatistics(
        TEST_USER_ID,
        createFilters(),
        createSignal()
      )
    ).rejects.toThrow(
      "Invalid revision history."
    );
  });
});

/* =========================================================
   Reporting parameter validation
========================================================= */

describe("Statistics reporting parameters", () => {
  it("rejects empty user IDs", async () => {
    await expect(
      loadHabitStatistics(
        "",
        createFilters(),
        createSignal()
      )
    ).rejects.toThrow(
      "A valid user ID is required."
    );

    expect(
      mocks.listHabits
    ).not.toHaveBeenCalled();
  });

  it("rejects whitespace-only user IDs", async () => {
    await expect(
      loadHabitStatistics(
        "   ",
        createFilters(),
        createSignal()
      )
    ).rejects.toThrow(
      "A valid user ID is required."
    );
  });

  it("rejects reversed reporting periods", async () => {
    await expect(
      loadHabitStatistics(
        TEST_USER_ID,
        createFilters({
          startDate: TEST_TODAY,
          endDate: TEST_START_DATE,
        }),
        createSignal()
      )
    ).rejects.toThrow();

    expect(
      mocks.listHabits
    ).not.toHaveBeenCalled();
  });

  it("rejects invalid calendar dates", async () => {
    await expect(
      loadHabitStatistics(
        TEST_USER_ID,
        createFilters({
          startDate: "2026-02-30",
        }),
        createSignal()
      )
    ).rejects.toThrow();
  });

  it("rejects invalid current dates", async () => {
    await expect(
      loadHabitStatistics(
        TEST_USER_ID,
        createFilters({
          today: "invalid-date",
        }),
        createSignal()
      )
    ).rejects.toThrow();
  });

  it("rejects reporting periods extending into the future", async () => {
    await expect(
      loadHabitStatistics(
        TEST_USER_ID,
        createFilters({
          endDate: "2026-12-05",
        }),
        createSignal()
      )
    ).rejects.toThrow(
      "The statistics reporting period cannot extend into the future."
    );
  });
});

/* =========================================================
   Request cancellation
========================================================= */

describe("Statistics request cancellation", () => {
  it("rejects an already cancelled request", async () => {
    const controller = new AbortController();

    controller.abort();

    await expect(
      loadHabitStatistics(
        TEST_USER_ID,
        createFilters(),
        controller.signal
      )
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    expect(
      mocks.listHabits
    ).not.toHaveBeenCalled();
  });

  it("stops after cancellation during habit retrieval", async () => {
    const controller = new AbortController();

    mocks.listHabits.mockImplementation(
      async () => {
        controller.abort();

        return [createTestHabit()];
      }
    );

    await expect(
      loadHabitStatistics(
        TEST_USER_ID,
        createFilters(),
        controller.signal
      )
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    expect(
      mocks.listHabitDeletionLocks
    ).not.toHaveBeenCalled();
  });

  it("stops after cancellation during deletion lock retrieval", async () => {
    const controller = new AbortController();

    mocks.listHabitDeletionLocks.mockImplementation(
      async () => {
        controller.abort();

        return [];
      }
    );

    await expect(
      loadHabitStatistics(
        TEST_USER_ID,
        createFilters(),
        controller.signal
      )
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    expect(
      mocks.listHabitRecordsForDateRange
    ).not.toHaveBeenCalled();
  });

  it("stops after cancellation during record retrieval", async () => {
    const controller = new AbortController();

    mocks.listHabitRecordsForDateRange.mockImplementation(
      async () => {
        controller.abort();

        return [createTestHabitRecord()];
      }
    );

    await expect(
      loadHabitStatistics(
        TEST_USER_ID,
        createFilters(),
        controller.signal
      )
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).not.toHaveBeenCalled();
  });

  it("stops after cancellation during revision retrieval", async () => {
    const controller = new AbortController();

    mocks.getValidatedHabitRevisionHistory.mockImplementation(
      async () => {
        controller.abort();

        return [createTestHabitRevision()];
      }
    );

    await expect(
      loadHabitStatistics(
        TEST_USER_ID,
        createFilters(),
        controller.signal
      )
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    expect(
      mocks.assertCompleteHabitRevisionHistory
    ).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Service failure handling
========================================================= */

describe("Statistics service failures", () => {
  it("preserves habit retrieval failures", async () => {
    const error = new Error(
      "Habit retrieval failed."
    );

    mocks.listHabits.mockRejectedValue(error);

    await expect(
      loadHabitStatistics(
        TEST_USER_ID,
        createFilters(),
        createSignal()
      )
    ).rejects.toBe(error);
  });

  it("preserves deletion lock retrieval failures", async () => {
    const error = new Error(
      "Deletion lock retrieval failed."
    );

    mocks.listHabitDeletionLocks.mockRejectedValue(
      error
    );

    await expect(
      loadHabitStatistics(
        TEST_USER_ID,
        createFilters(),
        createSignal()
      )
    ).rejects.toBe(error);
  });

  it("preserves record retrieval failures", async () => {
    const error = new Error(
      "Record retrieval failed."
    );

    mocks.listHabitRecordsForDateRange.mockRejectedValue(
      error
    );

    await expect(
      loadHabitStatistics(
        TEST_USER_ID,
        createFilters(),
        createSignal()
      )
    ).rejects.toBe(error);
  });

  it("preserves revision retrieval failures", async () => {
    const error = new Error(
      "Revision retrieval failed."
    );

    mocks.getValidatedHabitRevisionHistory.mockRejectedValue(
      error
    );

    await expect(
      loadHabitStatistics(
        TEST_USER_ID,
        createFilters(),
        createSignal()
      )
    ).rejects.toBe(error);
  });
});

/* =========================================================
   Concurrent revision retrieval
========================================================= */

describe("Statistics revision batching", () => {
  it("retrieves all habits across multiple batches", async () => {
    const fixtures = Array.from(
      { length: 13 },
      (_, index) =>
        createHabitFixture(
          `batch-habit-${index + 1}`
        )
    );

    mocks.listHabits.mockResolvedValue(
      fixtures.map(({ habit }) => habit)
    );

    mocks.listHabitRecordsForDateRange.mockResolvedValue(
      []
    );

    mocks.getValidatedHabitRevisionHistory.mockImplementation(
      async (_userId: string, habitId: string) => {
        const fixture = fixtures.find(
          ({ habit }) => habit.id === habitId
        );

        if (!fixture) {
          throw new Error(
            "Unexpected habit request."
          );
        }

        return [fixture.revision];
      }
    );

    const result = await loadHabitStatistics(
      TEST_USER_ID,
      createFilters(),
      createSignal()
    );

    expect(result.habits).toHaveLength(13);
    expect(result.revisions).toHaveLength(13);
    expect(result.records).toEqual([]);

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).toHaveBeenCalledTimes(13);

    expect(
      mocks.listHabitDeletionLocks
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.listHabitRecordsForDateRange
    ).toHaveBeenCalledTimes(1);
  });

  it("limits concurrent revision retrieval to five requests", async () => {
    const fixtures = Array.from(
      { length: 12 },
      (_, index) =>
        createHabitFixture(
          `concurrent-habit-${index + 1}`
        )
    );

    mocks.listHabits.mockResolvedValue(
      fixtures.map(({ habit }) => habit)
    );

    mocks.listHabitRecordsForDateRange.mockResolvedValue(
      []
    );

    let activeRequests = 0;
    let maximumConcurrentRequests = 0;

    mocks.getValidatedHabitRevisionHistory.mockImplementation(
      async (_userId: string, habitId: string) => {
        activeRequests += 1;

        maximumConcurrentRequests = Math.max(
          maximumConcurrentRequests,
          activeRequests
        );

        await Promise.resolve();

        activeRequests -= 1;

        const fixture = fixtures.find(
          ({ habit }) => habit.id === habitId
        );

        if (!fixture) {
          throw new Error(
            "Unexpected habit request."
          );
        }

        return [fixture.revision];
      }
    );

    await loadHabitStatistics(
      TEST_USER_ID,
      createFilters(),
      createSignal()
    );

    expect(
      maximumConcurrentRequests
    ).toBe(5);

    expect(activeRequests).toBe(0);
  });
});