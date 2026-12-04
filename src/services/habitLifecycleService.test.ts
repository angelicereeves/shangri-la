import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const mocks = vi.hoisted(() => ({
  getDocFromServer: vi.fn(),
  runTransaction: vi.fn(),
  getValidatedHabitRevisionHistory: vi.fn(),
  transactionGet: vi.fn(),
  transactionSet: vi.fn(),
  newHabitRevisionDocument: vi.fn(),
  assertHabitMutationAllowedFromServer: vi.fn(),
  assertHabitMutationAllowedInTransaction: vi.fn(),
}));

/* =========================================================
   Firebase mocks
========================================================= */

vi.mock("@/lib/firebase/client", () => ({
  db: {},
}));

vi.mock("@/lib/firebase/habitDeletionProtection", () => ({
  assertHabitMutationAllowedFromServer:
    mocks.assertHabitMutationAllowedFromServer,

  assertHabitMutationAllowedInTransaction:
    mocks.assertHabitMutationAllowedInTransaction,
}));

vi.mock("firebase/firestore", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("firebase/firestore")>();

  return {
    ...actual,
    getDocFromServer: mocks.getDocFromServer,
    runTransaction: mocks.runTransaction,
  };
});

vi.mock("@/lib/firebase/habitReferences", () => ({
  habitsCollection: vi.fn(),

  habitDocument: (uid: string, habitId: string) => ({
    id: habitId,
    path: `users/${uid}/habits/${habitId}`,
  }),

  newHabitDocument: vi.fn(),

  habitRevisionDocument: (
    uid: string,
    revisionId: string
  ) => ({
    id: revisionId,
    path: `users/${uid}/habitRevisions/${revisionId}`,
  }),

  newHabitRevisionDocument:
    mocks.newHabitRevisionDocument,

  getHabitRecordId: (
    habitId: string,
    dateKey: string
  ) => `${habitId}_${dateKey}`,
}));

vi.mock("./habitRevisionService", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("./habitRevisionService")
    >();

  return {
    ...actual,
    getValidatedHabitRevisionHistory:
      mocks.getValidatedHabitRevisionHistory,
  };
});

/* =========================================================
   Imports
========================================================= */

import { Timestamp } from "firebase/firestore";

import {
  HabitDeletionInProgressError,
  HabitDeletionIntegrityError,
} from "@/features/habits/utils/deletion";

import {
  transitionHabitLifecycle,
  pauseHabit,
  resumeHabit,
  archiveHabit,
  restoreHabit,
  HabitLifecycleVerificationError,
} from "./habitLifecycleService";

import {
  HabitConflictError,
  HabitNotFoundError,
} from "./habitService";

import {
  HabitInvalidLifecycleActionError,
  HabitInvalidLifecycleTransitionError,
  planHabitLifecycleTransition,
  type HabitLifecycleAction,
} from "@/features/habits/utils/lifecycle";

import {
  HabitPendingRevisionError,
  planHabitUpdate,
} from "@/features/habits/utils/updates";

import {
  extractHabitConfiguration,
  getHabitRevisionForDate,
} from "@/features/habits/utils/revisions";

import {
  createTestHabit,
  createTestHabitRevision,
  createQuantityHabitFixture,
  createWeeklyFrequencyHabitFixture,
  createWeeklyTotalHabitFixture,
  TEST_USER_ID,
  TEST_HABIT_ID,
  TEST_TIMESTAMP,
} from "@/features/habits/testing/fixtures";

import type {
  Habit,
  HabitRevision,
  HabitStatus,
} from "@/types/habits";

/* =========================================================
   Test constants
========================================================= */

const NOW = "2026-12-04T10:00:00.000Z";

const TODAY = "2026-12-04";

const SERVER_TIMESTAMP =
  "2026-12-04T10:00:01.000Z";

const NEW_REVISION_ID = "test-revision-002";

const HABIT_PATH =
  `users/${TEST_USER_ID}/habits/${TEST_HABIT_ID}`;

const REVISION_PATH =
  `users/${TEST_USER_ID}/habitRevisions/${NEW_REVISION_ID}`;

/* =========================================================
   Mock document snapshots
========================================================= */

function createHabitSnapshot(
  habit: Habit,
  createdAt = Timestamp.fromDate(
    new Date(habit.createdAt)
  )
) {
  return {
    id: habit.id,

    exists: () => true,

    data: () => ({
      ...habit,

      createdAt,

      updatedAt: Timestamp.fromDate(
        new Date(habit.updatedAt)
      ),
    }),
  };
}

function createRevisionSnapshot(
  revision: HabitRevision
) {
  return {
    id: revision.id,

    exists: () => true,

    data: () => ({
      ...revision,

      createdAt: Timestamp.fromDate(
        new Date(revision.createdAt)
      ),
    }),
  };
}

function createMissingSnapshot() {
  return {
    exists: () => false,
    data: () => undefined,
  };
}

/* =========================================================
   Configure existing habit
========================================================= */

function configureExistingHabit(
  habit: Habit = createTestHabit(),
  revisions: HabitRevision[] = [
    createTestHabitRevision(),
  ]
) {
  const snapshot = createHabitSnapshot(habit);

  mocks.getDocFromServer.mockResolvedValueOnce(
    snapshot
  );

  mocks.getValidatedHabitRevisionHistory
    .mockResolvedValue(revisions);

  mocks.transactionGet.mockImplementation(
    async (reference: { path: string }) => {
      if (reference.path === HABIT_PATH) {
        return snapshot;
      }

      if (reference.path === REVISION_PATH) {
        return createMissingSnapshot();
      }

      throw new Error(
        `Unexpected transaction read: ${reference.path}`
      );
    }
  );

  return {
    habit,
    revisions,
    snapshot,
  };
}

/* =========================================================
   Configure lifecycle status
========================================================= */

function configureHabitStatus(
  status: HabitStatus
) {
  return configureExistingHabit(
    createTestHabit({ status }),

    [
      createTestHabitRevision({ status }),
    ]
  );
}

/* =========================================================
   Configure successful verification
========================================================= */

function configureSuccessfulVerification(
  habit: Habit,
  revisions: HabitRevision[],
  action: HabitLifecycleAction = "pause",
  today = TODAY,
  timestamp = NOW
) {
  const plan = planHabitLifecycleTransition({
    habit,
    revisions,
    action,
    expectedVersion: habit.version,
    revisionId: NEW_REVISION_ID,
    today,
    timestamp,
  });

  const persistedHabit: Habit = {
    ...plan.habit,
    updatedAt: SERVER_TIMESTAMP,
  };

  const persistedRevision: HabitRevision = {
    ...plan.revision,
    createdAt: SERVER_TIMESTAMP,
  };

  mocks.getDocFromServer.mockImplementation(
    async (reference: { path: string }) => {
      if (reference.path === HABIT_PATH) {
        return createHabitSnapshot(
          persistedHabit
        );
      }

      if (reference.path === REVISION_PATH) {
        return createRevisionSnapshot(
          persistedRevision
        );
      }

      throw new Error(
        `Unexpected server read: ${reference.path}`
      );
    }
  );

  return {
    plan,
    persistedHabit,
    persistedRevision,
  };
}

/* =========================================================
   Perform lifecycle transition
========================================================= */

function performTransition(
  action: HabitLifecycleAction = "pause",
  expectedVersion = 1
) {
  return transitionHabitLifecycle(
    TEST_USER_ID,
    TEST_HABIT_ID,
    {
      action,
      expectedVersion,
    }
  );
}

/* =========================================================
   Setup and cleanup
========================================================= */

beforeEach(() => {
  vi.resetAllMocks();

  mocks.assertHabitMutationAllowedFromServer
    .mockResolvedValue(undefined);

  mocks.assertHabitMutationAllowedInTransaction
    .mockResolvedValue(undefined);

  vi.useFakeTimers({
    toFake: ["Date"],
  });

  vi.setSystemTime(new Date(NOW));

  mocks.newHabitRevisionDocument.mockReturnValue({
    id: NEW_REVISION_ID,
    path: REVISION_PATH,
  });

  mocks.runTransaction.mockImplementation(
    async (
      _database: unknown,
      callback: (transaction: {
        get: typeof mocks.transactionGet;
        set: typeof mocks.transactionSet;
      }) => Promise<unknown>
    ) => {
      return callback({
        get: mocks.transactionGet,
        set: mocks.transactionSet,
      });
    }
  );
});

afterEach(() => {
  vi.useRealTimers();
});

/* =========================================================
   Supported lifecycle transitions
========================================================= */

describe("Successful habit lifecycle transitions", () => {
  const transitions: Array<{
    status: HabitStatus;
    action: HabitLifecycleAction;
    nextStatus: HabitStatus;
  }> = [
    {
      status: "active",
      action: "pause",
      nextStatus: "paused",
    },
    {
      status: "paused",
      action: "resume",
      nextStatus: "active",
    },
    {
      status: "active",
      action: "archive",
      nextStatus: "archived",
    },
    {
      status: "paused",
      action: "archive",
      nextStatus: "archived",
    },
    {
      status: "archived",
      action: "restore",
      nextStatus: "active",
    },
  ];

  it.each(transitions)(
    "transitions $status to $nextStatus using $action",
    async ({
      status,
      action,
      nextStatus,
    }) => {
      const { habit, revisions } =
        configureHabitStatus(status);

      const expected =
        configureSuccessfulVerification(
          habit,
          revisions,
          action
        );

      const result =
        await performTransition(action);

      expect(result.changed).toBe(true);

      expect(result.action).toBe(action);

      expect(result.previousStatus).toBe(status);

      expect(result.nextStatus).toBe(nextStatus);

      expect(result.habit.status).toBe(nextStatus);

      expect(result.revision.status).toBe(nextStatus);

      expect(result.habit).toEqual(
        expected.persistedHabit
      );

      expect(result.revision).toEqual(
        expected.persistedRevision
      );
    }
  );

  it("increments the habit version", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    configureSuccessfulVerification(
      habit,
      revisions
    );

    const result = await performTransition();

    expect(result.habit.version).toBe(2);
  });

  it("increments the revision number", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    configureSuccessfulVerification(
      habit,
      revisions
    );

    const result = await performTransition();

    expect(result.revision.revisionNumber).toBe(2);
  });

  it("updates the current revision pointer", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    configureSuccessfulVerification(
      habit,
      revisions
    );

    const result = await performTransition();

    expect(result.habit.currentRevisionId).toBe(
      NEW_REVISION_ID
    );

    expect(result.revision.id).toBe(
      NEW_REVISION_ID
    );
  });

  it("returns server-generated timestamps", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    configureSuccessfulVerification(
      habit,
      revisions
    );

    const result = await performTransition();

    expect(result.habit.updatedAt).toBe(
      SERVER_TIMESTAMP
    );

    expect(result.revision.createdAt).toBe(
      SERVER_TIMESTAMP
    );
  });
});

/* =========================================================
   Public lifecycle wrappers
========================================================= */

describe("Habit lifecycle convenience functions", () => {
  const wrappers = [
    {
      action: "pause" as const,
      status: "active" as const,
      operation: pauseHabit,
      nextStatus: "paused",
    },
    {
      action: "resume" as const,
      status: "paused" as const,
      operation: resumeHabit,
      nextStatus: "active",
    },
    {
      action: "archive" as const,
      status: "active" as const,
      operation: archiveHabit,
      nextStatus: "archived",
    },
    {
      action: "restore" as const,
      status: "archived" as const,
      operation: restoreHabit,
      nextStatus: "active",
    },
  ];

  it.each(wrappers)(
    "executes the $action wrapper",
    async ({
      action,
      status,
      operation,
      nextStatus,
    }) => {
      const { habit, revisions } =
        configureHabitStatus(status);

      configureSuccessfulVerification(
        habit,
        revisions,
        action
      );

      const result = await operation(
        TEST_USER_ID,
        TEST_HABIT_ID,
        {
          expectedVersion: 1,
        }
      );

      expect(result.action).toBe(action);

      expect(result.nextStatus).toBe(nextStatus);

      expect(mocks.runTransaction)
        .toHaveBeenCalledTimes(1);
    }
  );
});

/* =========================================================
   Atomic transaction behavior
========================================================= */

describe("Habit lifecycle transaction behavior", () => {
  it("writes exactly two documents", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    configureSuccessfulVerification(
      habit,
      revisions
    );

    await performTransition();

    expect(mocks.runTransaction)
      .toHaveBeenCalledTimes(1);

    expect(mocks.transactionSet)
      .toHaveBeenCalledTimes(2);
  });

  it("writes the updated habit and immutable revision", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    configureSuccessfulVerification(
      habit,
      revisions
    );

    await performTransition();

    expect(mocks.transactionSet)
      .toHaveBeenNthCalledWith(
        1,

        expect.objectContaining({
          path: HABIT_PATH,
        }),

        expect.objectContaining({
          id: TEST_HABIT_ID,
          userId: TEST_USER_ID,
          status: "paused",
          version: 2,
          currentRevisionId: NEW_REVISION_ID,
        })
      );

    expect(mocks.transactionSet)
      .toHaveBeenNthCalledWith(
        2,

        expect.objectContaining({
          path: REVISION_PATH,
        }),

        expect.objectContaining({
          id: NEW_REVISION_ID,
          habitId: TEST_HABIT_ID,
          status: "paused",
          revisionNumber: 2,
          effectiveFrom: "2026-12-05",
        })
      );
  });

  it("completes all reads before writing", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    configureSuccessfulVerification(
      habit,
      revisions
    );

    await performTransition();

    const readOrder =
      mocks.transactionGet.mock.invocationCallOrder;

    const writeOrder =
      mocks.transactionSet.mock.invocationCallOrder;

    expect(Math.max(...readOrder)).toBeLessThan(
      Math.min(...writeOrder)
    );
  });

  it("retrieves revision history before the transaction", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    configureSuccessfulVerification(
      habit,
      revisions
    );

    await performTransition();

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).toHaveBeenCalledWith(
      TEST_USER_ID,
      TEST_HABIT_ID
    );

    expect(
      mocks.getValidatedHabitRevisionHistory
        .mock.invocationCallOrder[0]
    ).toBeLessThan(
      mocks.runTransaction
        .mock.invocationCallOrder[0]
    );
  });

  it("preserves original Firestore timestamp precision", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    const originalTimestamp = new Timestamp(
      Timestamp.fromDate(
        new Date(TEST_TIMESTAMP)
      ).seconds,

      123456
    );

    mocks.transactionGet.mockResolvedValueOnce(
      createHabitSnapshot(
        habit,
        originalTimestamp
      )
    );

    configureSuccessfulVerification(
      habit,
      revisions
    );

    await performTransition();

    expect(
      mocks.transactionSet.mock.calls[0][1]
        .createdAt
    ).toBe(originalTimestamp);
  });

  it("performs verification after the transaction resolves", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    configureSuccessfulVerification(
      habit,
      revisions
    );

    let transactionCompleted = false;

    mocks.runTransaction.mockImplementation(
      async (
        _database: unknown,
        callback: (transaction: {
          get: typeof mocks.transactionGet;
          set: typeof mocks.transactionSet;
        }) => Promise<unknown>
      ) => {
        const result = await callback({
          get: mocks.transactionGet,
          set: mocks.transactionSet,
        });

        transactionCompleted = true;

        return result;
      }
    );

    const verificationPlan = planHabitLifecycleTransition({
      habit,
      revisions,
      action: "pause",
      expectedVersion: habit.version,
      revisionId: NEW_REVISION_ID,
      today: TODAY,
      timestamp: NOW,
    });

    mocks.getDocFromServer.mockImplementation(
      async (reference: { path: string }) => {
        expect(transactionCompleted).toBe(true);

        if (reference.path === HABIT_PATH) {
          return createHabitSnapshot({
            ...verificationPlan.habit,
            updatedAt: SERVER_TIMESTAMP,
          });
        }

        if (reference.path === REVISION_PATH) {
          return createRevisionSnapshot({
            ...verificationPlan.revision,
            createdAt: SERVER_TIMESTAMP,
          });
        }

        throw new Error(
          `Unexpected verification read: ${reference.path}`
        );
      }
    );

    await performTransition();

    expect(transactionCompleted).toBe(true);

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(3);
  });
});

/* =========================================================
   Configuration and history preservation
========================================================= */

describe("Lifecycle configuration preservation", () => {
  it("preserves every configuration field", async () => {
    const fixture = createQuantityHabitFixture(
      25,
      "pages",
      {
        name: "Evening Reading",
        description: "Read before going to sleep.",
        color: "purple",
        endDate: "2027-01-31",
      }
    );

    const { habit, revisions } =
      configureExistingHabit(
        fixture.habit,
        [fixture.revision]
      );

    configureSuccessfulVerification(
      habit,
      revisions
    );

    const result = await performTransition();

    const originalConfiguration =
      extractHabitConfiguration(habit);

    expect(
      extractHabitConfiguration(result.habit)
    ).toEqual(originalConfiguration);

    expect(
      extractHabitConfiguration(result.revision)
    ).toEqual(originalConfiguration);
  });

  it("does not mutate existing habit objects", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    const originalHabit =
      structuredClone(habit);

    configureSuccessfulVerification(
      habit,
      revisions
    );

    await performTransition();

    expect(habit).toEqual(originalHabit);
  });

  it("does not mutate historical revision objects", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    const originalRevisions =
      structuredClone(revisions);

    configureSuccessfulVerification(
      habit,
      revisions
    );

    await performTransition();

    expect(revisions).toEqual(
      originalRevisions
    );
  });

  it("never writes existing revisions or habit records", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    configureSuccessfulVerification(
      habit,
      revisions
    );

    await performTransition();

    const writtenPaths =
      mocks.transactionSet.mock.calls.map(
        ([reference]) => reference.path
      );

    expect(writtenPaths).toEqual([
      HABIT_PATH,
      REVISION_PATH,
    ]);

    expect(
      writtenPaths.some(
        (path) => path.includes("/habitRecords/")
      )
    ).toBe(false);
  });

  it("preserves the original habit creation date", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    configureSuccessfulVerification(
      habit,
      revisions
    );

    const result = await performTransition();

    expect(result.habit.createdAt).toBe(
      habit.createdAt
    );
  });

  it("preserves today's effective active revision", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    configureSuccessfulVerification(
      habit,
      revisions
    );

    const result = await performTransition();

    const completeHistory = [
      ...revisions,
      result.revision,
    ];

    expect(
      getHabitRevisionForDate(
        completeHistory,
        TODAY
      )?.status
    ).toBe("active");

    expect(
      getHabitRevisionForDate(
        completeHistory,
        "2026-12-05"
      )?.status
    ).toBe("paused");
  });

  it("preserves an expired habit's original lifespan", async () => {
    const habit = createTestHabit({
      startDate: "2026-01-01",
      endDate: "2026-02-01",
      status: "archived",
    });

    const revision = createTestHabitRevision({
      startDate: habit.startDate,
      endDate: habit.endDate,
      effectiveFrom: habit.startDate,
      status: "archived",
    });

    configureExistingHabit(
      habit,
      [revision]
    );

    configureSuccessfulVerification(
      habit,
      [revision],
      "restore"
    );

    const result =
      await performTransition("restore");

    expect(result.habit.status).toBe("active");

    expect(result.habit.startDate).toBe(
      "2026-01-01"
    );

    expect(result.habit.endDate).toBe(
      "2026-02-01"
    );
  });
});

/* =========================================================
   Effective dates
========================================================= */

describe("Lifecycle effective dates", () => {
  it("schedules daily transitions for tomorrow", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    configureSuccessfulVerification(
      habit,
      revisions
    );

    const result = await performTransition();

    expect(result.effectiveFrom).toBe(
      "2026-12-05"
    );
  });

  it("schedules selected-day transitions for tomorrow", async () => {
    const recurrence = {
      type: "selected-days" as const,
      days: [
        "monday",
        "wednesday",
        "friday",
      ] as const,
    };

    const habit = createTestHabit({
      recurrence: {
        ...recurrence,
        days: [...recurrence.days],
      },
    });

    const revision = createTestHabitRevision({
      recurrence: habit.recurrence,
    });

    configureExistingHabit(
      habit,
      [revision]
    );

    configureSuccessfulVerification(
      habit,
      [revision]
    );

    const result = await performTransition();

    expect(result.effectiveFrom).toBe(
      "2026-12-05"
    );
  });

  it("schedules weekly-frequency transitions for next week", async () => {
    const { habit, revision } =
      createWeeklyFrequencyHabitFixture(3);

    configureExistingHabit(
      habit,
      [revision]
    );

    configureSuccessfulVerification(
      habit,
      [revision]
    );

    const result = await performTransition();

    expect(result.effectiveFrom).toBe(
      "2026-12-07"
    );
  });

  it("schedules weekly-total transitions for next week", async () => {
    const { habit, revision } =
      createWeeklyTotalHabitFixture(150);

    configureExistingHabit(
      habit,
      [revision]
    );

    configureSuccessfulVerification(
      habit,
      [revision]
    );

    const result = await performTransition();

    expect(result.effectiveFrom).toBe(
      "2026-12-07"
    );
  });

  it("respects a Sunday week start", async () => {
    const { habit, revision } =
      createWeeklyFrequencyHabitFixture(
        3,
        {
          recurrence: {
            type: "weekly-frequency",
            targetDays: 3,
            weekStartsOn: "sunday",
          },
        }
      );

    configureExistingHabit(
      habit,
      [revision]
    );

    configureSuccessfulVerification(
      habit,
      [revision]
    );

    const result = await performTransition();

    expect(result.effectiveFrom).toBe(
      "2026-12-06"
    );
  });

  it("uses the original start date for future habits", async () => {
    const habit = createTestHabit({
      startDate: "2026-12-15",
    });

    const revision = createTestHabitRevision({
      startDate: habit.startDate,
      effectiveFrom: habit.startDate,
    });

    configureExistingHabit(
      habit,
      [revision]
    );

    configureSuccessfulVerification(
      habit,
      [revision]
    );

    const result = await performTransition();

    expect(result.effectiveFrom).toBe(
      "2026-12-15"
    );
  });

  it("preserves the current weekly revision until the next week", async () => {
    const { habit, revision } =
      createWeeklyFrequencyHabitFixture(3);

    configureExistingHabit(
      habit,
      [revision]
    );

    configureSuccessfulVerification(
      habit,
      [revision]
    );

    const result = await performTransition();

    const history = [
      revision,
      result.revision,
    ];

    expect(
      getHabitRevisionForDate(
        history,
        "2026-12-06"
      )?.status
    ).toBe("active");

    expect(
      getHabitRevisionForDate(
        history,
        "2026-12-07"
      )?.status
    ).toBe("paused");
  });
});

/* =========================================================
   Timezone-aware lifecycle transitions
========================================================= */

describe("Lifecycle timezone handling", () => {
  it.each([
    {
      timezone: "Europe/Tirane",
      timestamp: "2026-12-04T23:30:00.000Z",
      localDate: "2026-12-05",
      effectiveDate: "2026-12-06",
    },
    {
      timezone: "America/Chicago",
      timestamp: "2026-12-04T01:00:00.000Z",
      localDate: "2026-12-03",
      effectiveDate: "2026-12-04",
    },
    {
      timezone: "America/Los_Angeles",
      timestamp: "2026-12-04T02:00:00.000Z",
      localDate: "2026-12-03",
      effectiveDate: "2026-12-04",
    },
    {
      timezone: "Asia/Tokyo",
      timestamp: "2026-12-04T18:00:00.000Z",
      localDate: "2026-12-05",
      effectiveDate: "2026-12-06",
    },
    {
      timezone: "UTC",
      timestamp: "2026-12-04T23:59:00.000Z",
      localDate: "2026-12-04",
      effectiveDate: "2026-12-05",
    },
  ])(
    "uses the local date in $timezone",
    async ({
      timezone,
      timestamp,
      localDate,
      effectiveDate,
    }) => {
      vi.setSystemTime(
        new Date(timestamp)
      );

      const habit = createTestHabit({
        timezone,
      });

      const revision = createTestHabitRevision({
        timezone,
      });

      configureExistingHabit(
        habit,
        [revision]
      );

      configureSuccessfulVerification(
        habit,
        [revision],
        "pause",
        localDate,
        timestamp
      );

      const result =
        await performTransition();

      expect(result.effectiveFrom).toBe(
        effectiveDate
      );

      expect(result.habit.timezone).toBe(
        timezone
      );
    }
  );
});

/* =========================================================
   Invalid lifecycle transitions
========================================================= */

describe("Invalid habit lifecycle transitions", () => {
  const invalidTransitions: Array<{
    status: HabitStatus;
    action: HabitLifecycleAction;
  }> = [
    {
      status: "active",
      action: "resume",
    },
    {
      status: "active",
      action: "restore",
    },
    {
      status: "paused",
      action: "pause",
    },
    {
      status: "paused",
      action: "restore",
    },
    {
      status: "archived",
      action: "pause",
    },
    {
      status: "archived",
      action: "resume",
    },
    {
      status: "archived",
      action: "archive",
    },
  ];

  it.each(invalidTransitions)(
    "rejects $action for a $status habit",
    async ({ status, action }) => {
      configureHabitStatus(status);

      await expect(
        performTransition(action)
      ).rejects.toBeInstanceOf(
        HabitInvalidLifecycleTransitionError
      );

      expect(mocks.transactionSet)
        .not.toHaveBeenCalled();
    }
  );

  it("preserves invalid transition details", async () => {
    configureHabitStatus("archived");

    await expect(
      performTransition("pause")
    ).rejects.toMatchObject({
      name: "HabitInvalidLifecycleTransitionError",
      status: "archived",
      action: "pause",
    });
  });
});

/* =========================================================
   Optimistic concurrency
========================================================= */

describe("Lifecycle concurrency protection", () => {
  it("rejects stale expected versions", async () => {
    configureExistingHabit();

    await expect(
      performTransition("pause", 2)
    ).rejects.toBeInstanceOf(
      HabitConflictError
    );

    expect(mocks.runTransaction)
      .not.toHaveBeenCalled();
  });

  const concurrentChanges: Array<Partial<Habit>> = [
    {
      version: 2,
    },
    {
      name: "Concurrent Name",
    },
    {
      status: "paused",
    },
    {
      currentRevisionId: "concurrent-revision",
    },
    {
      updatedAt: NOW,
    },
    {
      timezone: "America/Chicago",
    },
    {
      color: "purple",
    },
    {
      tracking: {
        type: "duration",
        target: 45,
      },
    },
  ];

  it.each(concurrentChanges)(
    "rejects concurrent changes: %j",
    async (changes) => {
      configureExistingHabit();

      mocks.transactionGet.mockResolvedValueOnce(
        createHabitSnapshot(
          createTestHabit(changes)
        )
      );

      await expect(
        performTransition()
      ).rejects.toBeInstanceOf(
        HabitConflictError
      );

      expect(mocks.transactionSet)
        .not.toHaveBeenCalled();
    }
  );

  it("rejects a revision identifier collision", async () => {
    const { snapshot } =
      configureExistingHabit();

    mocks.transactionGet
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(
        createRevisionSnapshot(
          createTestHabitRevision({
            id: NEW_REVISION_ID,
            revisionNumber: 2,
          })
        )
      );

    await expect(
      performTransition()
    ).rejects.toBeInstanceOf(
      HabitConflictError
    );

    expect(mocks.transactionSet)
      .not.toHaveBeenCalled();
  });
});

/* =========================================================
   Missing documents and revision integrity
========================================================= */

describe("Lifecycle revision integrity", () => {
  it("rejects a missing habit before the transaction", async () => {
    mocks.getDocFromServer.mockResolvedValueOnce(
      createMissingSnapshot()
    );

    await expect(
      performTransition()
    ).rejects.toBeInstanceOf(
      HabitNotFoundError
    );

    expect(mocks.runTransaction)
      .not.toHaveBeenCalled();
  });

  it("rejects a habit deleted before the transaction read", async () => {
    configureExistingHabit();

    mocks.transactionGet.mockResolvedValueOnce(
      createMissingSnapshot()
    );

    await expect(
      performTransition()
    ).rejects.toBeInstanceOf(
      HabitNotFoundError
    );

    expect(mocks.transactionSet)
      .not.toHaveBeenCalled();
  });

  it("rejects missing revision history", async () => {
    configureExistingHabit(
      createTestHabit(),
      []
    );

    await expect(
      performTransition()
    ).rejects.toThrow();

    expect(mocks.transactionSet)
      .not.toHaveBeenCalled();
  });

  const invalidRevisions: Array<
    Partial<HabitRevision>
  > = [
    {
      userId: "different-user",
    },
    {
      habitId: "different-habit",
    },
    {
      name: "Inconsistent Name",
    },
    {
      status: "paused",
    },
    {
      revisionNumber: 2,
    },
    {
      id: "unexpected-revision",
    },
  ];

  it.each(invalidRevisions)(
    "rejects invalid revision history: %j",
    async (changes) => {
      configureExistingHabit(
        createTestHabit(),

        [
          createTestHabitRevision(changes),
        ]
      );

      await expect(
        performTransition()
      ).rejects.toThrow();

      expect(mocks.transactionSet)
        .not.toHaveBeenCalled();
    }
  );

  it("propagates revision retrieval failures", async () => {
    configureExistingHabit();

    const error = new Error(
      "Revision history unavailable."
    );

    mocks.getValidatedHabitRevisionHistory
      .mockRejectedValue(error);

    await expect(
      performTransition()
    ).rejects.toBe(error);

    expect(mocks.runTransaction)
      .not.toHaveBeenCalled();
  });
});

/* =========================================================
   Pending revision protection
========================================================= */

describe("Lifecycle pending revision protection", () => {
  function configurePendingUpdate() {
    const { habit, revision } =
      createQuantityHabitFixture(10);

    const pending = planHabitUpdate({
      habit,

      revisions: [revision],

      updates: {
        tracking: {
          type: "quantity",
          target: 20,
          unit: "pages",
        },
      },

      expectedVersion: 1,

      revisionId: "pending-revision",

      today: TODAY,

      timestamp: NOW,
    });

    if (!pending.changed) {
      throw new Error(
        "Expected a pending update."
      );
    }

    configureExistingHabit(
      pending.habit,
      [
        revision,
        pending.revision,
      ]
    );
  }

  it("rejects pausing while a structural update is pending", async () => {
    configurePendingUpdate();

    await expect(
      performTransition("pause", 2)
    ).rejects.toBeInstanceOf(
      HabitPendingRevisionError
    );

    expect(mocks.transactionSet)
      .not.toHaveBeenCalled();
  });

  it("rejects archiving while a structural update is pending", async () => {
    configurePendingUpdate();

    await expect(
      performTransition("archive", 2)
    ).rejects.toBeInstanceOf(
      HabitPendingRevisionError
    );

    expect(mocks.transactionSet)
      .not.toHaveBeenCalled();
  });

  it("rejects resuming while a pause is pending", async () => {
    const habit = createTestHabit();

    const revision =
      createTestHabitRevision();

    const pending =
      planHabitLifecycleTransition({
        habit,

        revisions: [revision],

        action: "pause",

        expectedVersion: 1,

        revisionId: "pending-pause",

        today: TODAY,

        timestamp: NOW,
      });

    configureExistingHabit(
      pending.habit,

      [
        revision,
        pending.revision,
      ]
    );

    await expect(
      performTransition("resume", 2)
    ).rejects.toBeInstanceOf(
      HabitPendingRevisionError
    );

    expect(mocks.transactionSet)
      .not.toHaveBeenCalled();
  });

  it("allows resuming after a pause becomes effective", async () => {
    const habit = createTestHabit();

    const revision =
      createTestHabitRevision();

    const pending =
      planHabitLifecycleTransition({
        habit,

        revisions: [revision],

        action: "pause",

        expectedVersion: 1,

        revisionId: "previous-pause",

        today: TODAY,

        timestamp: NOW,
      });

    const timestamp =
      "2026-12-05T10:00:00.000Z";

    vi.setSystemTime(
      new Date(timestamp)
    );

    const history = [
      revision,
      pending.revision,
    ];

    configureExistingHabit(
      pending.habit,
      history
    );

    configureSuccessfulVerification(
      pending.habit,
      history,
      "resume",
      "2026-12-05",
      timestamp
    );

    const result =
      await performTransition(
        "resume",
        2
      );

    expect(result.habit.version).toBe(3);

    expect(result.revision.revisionNumber).toBe(3);

    expect(result.nextStatus).toBe("active");

    expect(result.effectiveFrom).toBe(
      "2026-12-06"
    );
  });
});

/* =========================================================
   Transaction retries
========================================================= */

describe("Lifecycle transaction retries", () => {
  it("reuses the same revision ID across retries", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    configureSuccessfulVerification(
      habit,
      revisions
    );

    mocks.runTransaction.mockImplementation(
      async (
        _database: unknown,
        callback: (transaction: {
          get: typeof mocks.transactionGet;
          set: typeof mocks.transactionSet;
        }) => Promise<unknown>
      ) => {
        const transaction = {
          get: mocks.transactionGet,
          set: mocks.transactionSet,
        };

        await callback(transaction);

        return callback(transaction);
      }
    );

    const result =
      await performTransition();

    expect(result.habit.version).toBe(2);

    expect(mocks.newHabitRevisionDocument)
      .toHaveBeenCalledTimes(1);

    expect(mocks.transactionSet)
      .toHaveBeenCalledTimes(4);

    const firstRevision =
      mocks.transactionSet.mock.calls[1][1];

    const secondRevision =
      mocks.transactionSet.mock.calls[3][1];

    expect(firstRevision.id).toBe(
      NEW_REVISION_ID
    );

    expect(secondRevision.id).toBe(
      NEW_REVISION_ID
    );

    expect(firstRevision.revisionNumber).toBe(2);

    expect(secondRevision.revisionNumber).toBe(2);
  });

  it("propagates transaction failures without verification", async () => {
    configureExistingHabit();

    const error = new Error(
      "Transaction failed."
    );

    mocks.runTransaction.mockRejectedValue(
      error
    );

    await expect(
      performTransition()
    ).rejects.toBe(error);

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(1);
  });
});

/* =========================================================
   Post-commit verification
========================================================= */

describe("Lifecycle post-commit verification", () => {
  it("reports a missing persisted habit", async () => {
    configureExistingHabit();

    mocks.getDocFromServer.mockResolvedValue(
      createMissingSnapshot()
    );

    await expect(
      performTransition()
    ).rejects.toBeInstanceOf(
      HabitLifecycleVerificationError
    );

    expect(mocks.transactionSet)
      .toHaveBeenCalledTimes(2);
  });

  it("reports a missing persisted revision", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    const { persistedHabit } =
      configureSuccessfulVerification(
        habit,
        revisions
      );

    mocks.getDocFromServer.mockImplementation(
      async (reference: { path: string }) => {
        if (reference.path === HABIT_PATH) {
          return createHabitSnapshot(
            persistedHabit
          );
        }

        return createMissingSnapshot();
      }
    );

    await expect(
      performTransition()
    ).rejects.toBeInstanceOf(
      HabitLifecycleVerificationError
    );
  });

  it("reports a failed verification read", async () => {
    configureExistingHabit();

    mocks.getDocFromServer.mockRejectedValue(
      new Error("Server unavailable.")
    );

    await expect(
      performTransition()
    ).rejects.toBeInstanceOf(
      HabitLifecycleVerificationError
    );
  });

  const invalidHabitChanges: Array<
    Partial<Habit>
  > = [
    {
      version: 3,
    },
    {
      status: "active",
    },
    {
      currentRevisionId: "incorrect-revision",
    },
    {
      name: "Incorrect Name",
    },
    {
      color: "purple",
    },
    {
      createdAt: NOW,
    },
    {
      startDate: "2026-12-01",
    },
  ];

  it.each(invalidHabitChanges)(
    "rejects inconsistent persisted habit fields: %j",
    async (changes) => {
      const { habit, revisions } =
        configureExistingHabit();

      const {
        persistedHabit,
        persistedRevision,
      } = configureSuccessfulVerification(
        habit,
        revisions
      );

      mocks.getDocFromServer.mockImplementation(
        async (reference: { path: string }) => {
          if (reference.path === HABIT_PATH) {
            return createHabitSnapshot({
              ...persistedHabit,
              ...changes,
            });
          }

          return createRevisionSnapshot(
            persistedRevision
          );
        }
      );

      await expect(
        performTransition()
      ).rejects.toBeInstanceOf(
        HabitLifecycleVerificationError
      );
    }
  );

  const invalidRevisionChanges: Array<
    Partial<HabitRevision>
  > = [
    {
      revisionNumber: 3,
    },
    {
      status: "active",
    },
    {
      habitId: "incorrect-habit",
    },
    {
      effectiveFrom: "2026-12-06",
    },
    {
      name: "Incorrect Revision Name",
    },
    {
      color: "purple",
    },
    {
      userId: "different-user",
    },
  ];

  it.each(invalidRevisionChanges)(
    "rejects inconsistent persisted revision fields: %j",
    async (changes) => {
      const { habit, revisions } =
        configureExistingHabit();

      const {
        persistedHabit,
        persistedRevision,
      } = configureSuccessfulVerification(
        habit,
        revisions
      );

      mocks.getDocFromServer.mockImplementation(
        async (reference: { path: string }) => {
          if (reference.path === HABIT_PATH) {
            return createHabitSnapshot(
              persistedHabit
            );
          }

          return createRevisionSnapshot({
            ...persistedRevision,
            ...changes,
          });
        }
      );

      await expect(
        performTransition()
      ).rejects.toBeInstanceOf(
        HabitLifecycleVerificationError
      );
    }
  );

  it("preserves the affected identifiers and action", async () => {
    configureExistingHabit();

    mocks.getDocFromServer.mockResolvedValue(
      createMissingSnapshot()
    );

    await expect(
      performTransition("archive")
    ).rejects.toMatchObject({
      name: "HabitLifecycleVerificationError",
      habitId: TEST_HABIT_ID,
      revisionId: NEW_REVISION_ID,
      action: "archive",
    });
  });
});

/* =========================================================
   Input validation
========================================================= */

describe("Lifecycle service input validation", () => {
  it.each([
    "",
    ".",
    "..",
    "invalid/user",
  ])(
    "rejects invalid user identifier %j",
    async (uid) => {
      await expect(
        transitionHabitLifecycle(
          uid,
          TEST_HABIT_ID,
          {
            action: "pause",
            expectedVersion: 1,
          }
        )
      ).rejects.toThrow();

      expect(mocks.getDocFromServer)
        .not.toHaveBeenCalled();
    }
  );

  it.each([
    "",
    ".",
    "..",
    "invalid/habit",
  ])(
    "rejects invalid habit identifier %j",
    async (habitId) => {
      await expect(
        transitionHabitLifecycle(
          TEST_USER_ID,
          habitId,
          {
            action: "pause",
            expectedVersion: 1,
          }
        )
      ).rejects.toThrow();

      expect(mocks.getDocFromServer)
        .not.toHaveBeenCalled();
    }
  );

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
  ])(
    "rejects invalid expected version %s",
    async (expectedVersion) => {
      await expect(
        performTransition(
          "pause",
          expectedVersion
        )
      ).rejects.toThrow();

      expect(mocks.getDocFromServer)
        .not.toHaveBeenCalled();
    }
  );

  it.each([
    "",
    "delete",
    "activate",
    "complete",
    "PAUSE",
    null,
    undefined,
    123,
  ])(
    "rejects unsupported lifecycle action %j",
    async (action) => {
      await expect(
        transitionHabitLifecycle(
          TEST_USER_ID,
          TEST_HABIT_ID,
          {
            action: action as HabitLifecycleAction,
            expectedVersion: 1,
          }
        )
      ).rejects.toBeInstanceOf(
        HabitInvalidLifecycleActionError
      );

      expect(mocks.getDocFromServer)
        .not.toHaveBeenCalled();

      expect(mocks.runTransaction)
        .not.toHaveBeenCalled();
    }
  );
});

/* =========================================================
   Verification error contract
========================================================= */

describe("Lifecycle verification error contract", () => {
  it("provides a recognizable error type", () => {
    const error =
      new HabitLifecycleVerificationError(
        TEST_HABIT_ID,
        NEW_REVISION_ID,
        "pause"
      );

    expect(error).toBeInstanceOf(Error);

    expect(error.name).toBe(
      "HabitLifecycleVerificationError"
    );
  });

  it("preserves the affected habit and revision", () => {
    const error =
      new HabitLifecycleVerificationError(
        TEST_HABIT_ID,
        NEW_REVISION_ID,
        "archive"
      );

    expect(error.habitId).toBe(
      TEST_HABIT_ID
    );

    expect(error.revisionId).toBe(
      NEW_REVISION_ID
    );

    expect(error.action).toBe("archive");
  });

  it("warns that the transaction already completed", () => {
    const error =
      new HabitLifecycleVerificationError(
        TEST_HABIT_ID,
        NEW_REVISION_ID,
        "restore"
      );

    expect(error.message).toContain(
      "transaction completed"
    );

    expect(error.message).toContain(
      "Refresh the habit"
    );

    expect(error.message).toContain(
      "restore"
    );
  });

  it("distinguishes verification failures from concurrency conflicts", () => {
    const error =
      new HabitLifecycleVerificationError(
        TEST_HABIT_ID,
        NEW_REVISION_ID,
        "resume"
      );

    expect(error).not.toBeInstanceOf(
      HabitConflictError
    );
  });
});

/* =========================================================
   Permanent deletion protection
========================================================= */

describe("Lifecycle deletion protection", () => {
  const protectedTransitions: Array<{
    status: HabitStatus;
    action: HabitLifecycleAction;
  }> = [
    {
      status: "active",
      action: "pause",
    },
    {
      status: "paused",
      action: "resume",
    },
    {
      status: "active",
      action: "archive",
    },
    {
      status: "paused",
      action: "archive",
    },
    {
      status: "archived",
      action: "restore",
    },
  ];

  it.each(protectedTransitions)(
    "blocks $action for a deleting $status habit before loading history",
    async ({ status, action }) => {
      configureHabitStatus(status);

      mocks.assertHabitMutationAllowedFromServer
        .mockRejectedValue(
          new HabitDeletionInProgressError(TEST_HABIT_ID)
        );

      await expect(
        performTransition(action)
      ).rejects.toBeInstanceOf(
        HabitDeletionInProgressError
      );

      expect(
        mocks.getValidatedHabitRevisionHistory
      ).not.toHaveBeenCalled();

      expect(mocks.runTransaction)
        .not.toHaveBeenCalled();

      expect(mocks.transactionSet)
        .not.toHaveBeenCalled();
    }
  );

  it.each(protectedTransitions)(
    "blocks $action when deletion begins before the transaction",
    async ({ status, action }) => {
      configureHabitStatus(status);

      mocks.assertHabitMutationAllowedInTransaction
        .mockRejectedValue(
          new HabitDeletionInProgressError(TEST_HABIT_ID)
        );

      await expect(
        performTransition(action)
      ).rejects.toBeInstanceOf(
        HabitDeletionInProgressError
      );

      expect(
        mocks.assertHabitMutationAllowedFromServer
      ).toHaveBeenCalledTimes(1);

      expect(
        mocks.assertHabitMutationAllowedInTransaction
      ).toHaveBeenCalledTimes(1);

      expect(mocks.transactionSet)
        .not.toHaveBeenCalled();

      expect(mocks.getDocFromServer)
        .toHaveBeenCalledTimes(1);
    }
  );

  it("checks deletion protection before retrieving revision history", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    configureSuccessfulVerification(
      habit,
      revisions
    );

    await performTransition();

    expect(
      mocks.assertHabitMutationAllowedFromServer
    ).toHaveBeenCalledWith(habit);

    expect(
      mocks.assertHabitMutationAllowedFromServer
        .mock.invocationCallOrder[0]
    ).toBeLessThan(
      mocks.getValidatedHabitRevisionHistory
        .mock.invocationCallOrder[0]
    );
  });

  it("checks the transactional habit before writing", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    configureSuccessfulVerification(
      habit,
      revisions
    );

    await performTransition();

    expect(
      mocks.assertHabitMutationAllowedInTransaction
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        get: mocks.transactionGet,
        set: mocks.transactionSet,
      }),
      habit
    );

    expect(
      mocks.assertHabitMutationAllowedInTransaction
        .mock.invocationCallOrder[0]
    ).toBeLessThan(
      mocks.transactionSet
        .mock.invocationCallOrder[0]
    );
  });

  it("fails closed when the preliminary deletion check fails", async () => {
    configureExistingHabit();

    const error = new Error(
      "Deletion lock could not be retrieved."
    );

    mocks.assertHabitMutationAllowedFromServer
      .mockRejectedValue(error);

    await expect(
      performTransition()
    ).rejects.toBe(error);

    expect(mocks.runTransaction)
      .not.toHaveBeenCalled();

    expect(mocks.transactionSet)
      .not.toHaveBeenCalled();
  });

  it("fails closed when the transactional deletion check fails", async () => {
    configureExistingHabit();

    const error = new Error(
      "Transactional deletion lock read failed."
    );

    mocks.assertHabitMutationAllowedInTransaction
      .mockRejectedValue(error);

    await expect(
      performTransition()
    ).rejects.toBe(error);

    expect(mocks.transactionSet)
      .not.toHaveBeenCalled();
  });

  it("rejects inconsistent deletion lock metadata before the transaction", async () => {
    configureExistingHabit();

    const error = new HabitDeletionIntegrityError(
      "Inconsistent deletion lock metadata."
    );

    mocks.assertHabitMutationAllowedFromServer
      .mockRejectedValue(error);

    await expect(
      performTransition()
    ).rejects.toBe(error);

    expect(mocks.runTransaction)
      .not.toHaveBeenCalled();
  });

  it("rejects inconsistent transactional deletion lock metadata", async () => {
    configureExistingHabit();

    const error = new HabitDeletionIntegrityError(
      "Inconsistent transactional deletion lock metadata."
    );

    mocks.assertHabitMutationAllowedInTransaction
      .mockRejectedValue(error);

    await expect(
      performTransition()
    ).rejects.toBe(error);

    expect(mocks.transactionSet)
      .not.toHaveBeenCalled();
  });

  it("rechecks deletion protection on every transaction retry", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    configureSuccessfulVerification(
      habit,
      revisions
    );

    mocks.runTransaction.mockImplementation(
      async (
        _database: unknown,
        callback: (transaction: {
          get: typeof mocks.transactionGet;
          set: typeof mocks.transactionSet;
        }) => Promise<unknown>
      ) => {
        const transaction = {
          get: mocks.transactionGet,
          set: mocks.transactionSet,
        };

        await callback(transaction);

        return callback(transaction);
      }
    );

    await performTransition();

    expect(
      mocks.assertHabitMutationAllowedFromServer
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.assertHabitMutationAllowedInTransaction
    ).toHaveBeenCalledTimes(2);

    expect(mocks.newHabitRevisionDocument)
      .toHaveBeenCalledTimes(1);
  });

  it("rejects a retried transition when deletion begins between attempts", async () => {
    configureExistingHabit();

    mocks.assertHabitMutationAllowedInTransaction
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(
        new HabitDeletionInProgressError(TEST_HABIT_ID)
      );

    mocks.runTransaction.mockImplementation(
      async (
        _database: unknown,
        callback: (transaction: {
          get: typeof mocks.transactionGet;
          set: typeof mocks.transactionSet;
        }) => Promise<unknown>
      ) => {
        const transaction = {
          get: mocks.transactionGet,
          set: mocks.transactionSet,
        };

        await callback(transaction);

        // Simulate Firestore discarding the first attempt.
        mocks.transactionSet.mockClear();

        return callback(transaction);
      }
    );

    await expect(
      performTransition()
    ).rejects.toBeInstanceOf(
      HabitDeletionInProgressError
    );

    expect(
      mocks.assertHabitMutationAllowedInTransaction
    ).toHaveBeenCalledTimes(2);

    expect(mocks.transactionSet)
      .not.toHaveBeenCalled();

    expect(mocks.getDocFromServer)
      .toHaveBeenCalledTimes(1);
  });

  it("preserves stale version protection before checking deletion", async () => {
    configureExistingHabit();

    await expect(
      performTransition("pause", 2)
    ).rejects.toBeInstanceOf(
      HabitConflictError
    );

    expect(
      mocks.assertHabitMutationAllowedFromServer
    ).not.toHaveBeenCalled();

    expect(mocks.runTransaction)
      .not.toHaveBeenCalled();
  });

  it("preserves successful lifecycle transitions when no lock exists", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    configureSuccessfulVerification(
      habit,
      revisions
    );

    const result = await performTransition();

    expect(result.nextStatus).toBe("paused");

    expect(result.habit.version).toBe(2);

    expect(result.revision.revisionNumber).toBe(2);

    expect(mocks.transactionSet)
      .toHaveBeenCalledTimes(2);
  });
});
