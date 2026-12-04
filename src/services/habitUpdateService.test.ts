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
}));

vi.mock("@/lib/firebase/client", () => ({
  db: {},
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

vi.mock("@/lib/firebase/habitDeletionReferences", () => ({
  habitDeletionLockDocument: (
    uid: string,
    habitId: string
  ) => ({
    id: habitId,
    path: `users/${uid}/habitDeletionLocks/${habitId}`,
  }),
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

import { Timestamp } from "firebase/firestore";

import {
  createHabitDeletionLock,
  getHabitDeletionExpectation,
  HabitDeletionInProgressError,
} from "@/features/habits/utils/deletion";

import type {
  HabitDeletionLock,
} from "@/types/habitDeletion";

import {
  updateHabit,
  assertHabitUnchanged,
  HabitConflictError,
  HabitNotFoundError,
  HabitUpdateVerificationError,
} from "./habitService";

import {
  HabitPendingRevisionError,
  planHabitUpdate,
} from "@/features/habits/utils/updates";

import {
  createTestHabit,
  createTestHabitRevision,
  createQuantityHabitFixture,
  createWeeklyFrequencyHabitFixture,
  TEST_USER_ID,
  TEST_HABIT_ID,
  TEST_TIMESTAMP,
} from "@/features/habits/testing/fixtures";

import type {
  Habit,
  HabitRevision,
  UpdateHabitInput,
} from "@/types/habits";

/* =========================================================
   Shared test constants
========================================================= */

const NOW = "2026-12-04T10:00:00.000Z";

const SERVER_TIMESTAMP =
  "2026-12-04T10:00:01.000Z";

const NEW_REVISION_ID = "test-revision-002";

const DELETION_LOCK_PATH =
  `users/${TEST_USER_ID}/habitDeletionLocks/${TEST_HABIT_ID}`;

const HABIT_PATH =
  `users/${TEST_USER_ID}/habits/${TEST_HABIT_ID}`;

const REVISION_PATH =
  `users/${TEST_USER_ID}/habitRevisions/${NEW_REVISION_ID}`;

/* =========================================================
   Mock Firestore document snapshots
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

function createDeletionLockSnapshot(
  lock: HabitDeletionLock
) {
  return {
    id: lock.id,

    exists: () => true,

    data: () => ({
      ...lock,

      habitCreatedAt: Timestamp.fromDate(
        new Date(lock.habitCreatedAt)
      ),

      createdAt: Timestamp.fromDate(
        new Date(lock.createdAt)
      ),

      updatedAt: Timestamp.fromDate(
        new Date(lock.updatedAt)
      ),
    }),
  };
}

function createTestDeletionLock(
  habit: Habit = createTestHabit()
): HabitDeletionLock {
  return createHabitDeletionLock({
    habit,

    expectation: getHabitDeletionExpectation(habit),

    operationId: "test-deletion-operation",

    timestamp: NOW,
  });
}

function createMissingSnapshot() {
  return {
    exists: () => false,

    data: () => undefined,
  };
}

/* =========================================================
   Transaction test environment
========================================================= */

function configureExistingHabit(
  habit: Habit = createTestHabit(),
  revisions: HabitRevision[] = [
    createTestHabitRevision(),
  ]
) {
  const snapshot = createHabitSnapshot(habit);

  mocks.getDocFromServer
    .mockResolvedValueOnce(snapshot)
    .mockResolvedValueOnce(createMissingSnapshot());

  mocks.getValidatedHabitRevisionHistory
    .mockResolvedValue(revisions);

  mocks.transactionGet.mockImplementation(
    async (reference: { path: string }) => {
      if (reference.path === HABIT_PATH) {
        return snapshot;
      }

      if (reference.path === DELETION_LOCK_PATH) {
        return createMissingSnapshot();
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

function configureSuccessfulVerification(
  habit: Habit,
  revisions: HabitRevision[],
  updates: UpdateHabitInput,
  today = "2026-12-04",
  timestamp = NOW
) {
  const plan = planHabitUpdate({
    habit,
    revisions,
    updates,
    expectedVersion: habit.version,
    revisionId: NEW_REVISION_ID,
    today,
    timestamp,
  });

  if (!plan.changed) {
    throw new Error(
      "Expected a changed habit update."
    );
  }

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

function performUpdate(
  updates: UpdateHabitInput = {
    name: "Updated Habit",
  },
  expectedVersion = 1
) {
  return updateHabit(
    TEST_USER_ID,
    TEST_HABIT_ID,
    {
      updates,
      expectedVersion,
    }
  );
}

/* =========================================================
   Test setup and cleanup
========================================================= */

beforeEach(() => {
  vi.resetAllMocks();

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
   Successful transactional updates
========================================================= */

describe("Successful transactional habit updates", () => {
  it("returns the verified updated habit", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    const expected =
      configureSuccessfulVerification(
        habit,
        revisions,
        { name: "Updated Habit" }
      );

    const result = await performUpdate();

    expect(result.changed).toBe(true);

    expect(result.habit).toEqual(
      expected.persistedHabit
    );

    expect(result.revision).toEqual(
      expected.persistedRevision
    );
  });

  it("increments the persisted habit version", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    configureSuccessfulVerification(
      habit,
      revisions,
      { name: "Updated Habit" }
    );

    const result = await performUpdate();

    expect(result.habit.version).toBe(2);
  });

  it("writes the habit and revision in one transaction", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    configureSuccessfulVerification(
      habit,
      revisions,
      { name: "Updated Habit" }
    );

    await performUpdate();

    expect(
      mocks.runTransaction
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.transactionSet
    ).toHaveBeenCalledTimes(2);

    expect(
      mocks.transactionSet
    ).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        path: HABIT_PATH,
      }),
      expect.objectContaining({
        id: TEST_HABIT_ID,
        userId: TEST_USER_ID,
        name: "Updated Habit",
        version: 2,
        currentRevisionId: NEW_REVISION_ID,
      })
    );

    expect(
      mocks.transactionSet
    ).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        path: REVISION_PATH,
      }),
      expect.objectContaining({
        id: NEW_REVISION_ID,
        habitId: TEST_HABIT_ID,
        revisionNumber: 2,
        name: "Updated Habit",
      })
    );
  });

  it("completes all transaction reads before writing", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    configureSuccessfulVerification(
      habit,
      revisions,
      { name: "Updated Habit" }
    );

    await performUpdate();

    const readOrder =
      mocks.transactionGet.mock.invocationCallOrder;

    const writeOrder =
      mocks.transactionSet.mock.invocationCallOrder;

    expect(Math.max(...readOrder)).toBeLessThan(
      Math.min(...writeOrder)
    );
  });

  it("preserves the original creation timestamp", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    const originalTimestamp =
      new Timestamp(
        Timestamp.fromDate(
          new Date(TEST_TIMESTAMP)
        ).seconds,
        123456
      );

    const snapshot = createHabitSnapshot(
      habit,
      originalTimestamp
    );

    mocks.transactionGet.mockResolvedValueOnce(
      snapshot
    );

    configureSuccessfulVerification(
      habit,
      revisions,
      { name: "Updated Habit" }
    );

    await performUpdate();

    const writtenHabit =
      mocks.transactionSet.mock.calls[0][1];

    expect(writtenHabit.createdAt).toBe(
      originalTimestamp
    );
  });

  it("returns server-generated timestamps", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    configureSuccessfulVerification(
      habit,
      revisions,
      { name: "Updated Habit" }
    );

    const result = await performUpdate();

    expect(result.habit.updatedAt).toBe(
      SERVER_TIMESTAMP
    );

    expect(result.revision?.createdAt).toBe(
      SERVER_TIMESTAMP
    );
  });

  it("loads the revision history before starting the transaction", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    configureSuccessfulVerification(
      habit,
      revisions,
      { name: "Updated Habit" }
    );

    await performUpdate();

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
});

/* =========================================================
   No-op updates
========================================================= */

describe("Transactional no-op updates", () => {
  it("does not write documents for an empty update", async () => {
    configureExistingHabit();

    const result = await performUpdate({});

    expect(result.changed).toBe(false);

    expect(result.revision).toBeNull();

    expect(result.habit.version).toBe(1);

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });

  it("does not write documents for an unchanged name", async () => {
    const { habit } = configureExistingHabit();

    const result = await performUpdate({
      name: habit.name,
    });

    expect(result.changed).toBe(false);

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });

  it("does not read the unused revision document", async () => {
    configureExistingHabit();

    await performUpdate({});

    expect(
      mocks.transactionGet
    ).toHaveBeenCalledTimes(2);

    expect(
      mocks.transactionGet
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        path: DELETION_LOCK_PATH,
      })
    );

    expect(
      mocks.transactionGet
    ).not.toHaveBeenCalledWith(
      expect.objectContaining({
        path: REVISION_PATH,
      })
    );
  });

  it("does not perform post-commit verification", async () => {
    configureExistingHabit();

    await performUpdate({});

    expect(
      mocks.getDocFromServer
    ).toHaveBeenCalledTimes(2);
  });
});

/* =========================================================
   Optimistic concurrency protection
========================================================= */

describe("Habit update concurrency protection", () => {
  it("rejects an outdated expected version", async () => {
    configureExistingHabit();

    await expect(
      performUpdate(
        { name: "Updated Habit" },
        2
      )
    ).rejects.toBeInstanceOf(
      HabitConflictError
    );

    expect(
      mocks.runTransaction
    ).not.toHaveBeenCalled();
  });

  it("rejects a habit modified before the transaction", async () => {
    configureExistingHabit();

    mocks.transactionGet.mockResolvedValueOnce(
      createHabitSnapshot(
        createTestHabit({
          version: 2,
        })
      )
    );

    await expect(
      performUpdate()
    ).rejects.toBeInstanceOf(
      HabitConflictError
    );

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });

  it("rejects configuration changes without a version increment", async () => {
    configureExistingHabit();

    mocks.transactionGet.mockResolvedValueOnce(
      createHabitSnapshot(
        createTestHabit({
          name: "Concurrent Name",
        })
      )
    );

    await expect(
      performUpdate()
    ).rejects.toBeInstanceOf(
      HabitConflictError
    );

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });

  it("rejects a changed revision pointer", async () => {
    configureExistingHabit();

    mocks.transactionGet.mockResolvedValueOnce(
      createHabitSnapshot(
        createTestHabit({
          currentRevisionId:
            "concurrent-revision",
        })
      )
    );

    await expect(
      performUpdate()
    ).rejects.toBeInstanceOf(
      HabitConflictError
    );
  });

  it("rejects a changed modification timestamp", async () => {
    configureExistingHabit();

    mocks.transactionGet.mockResolvedValueOnce(
      createHabitSnapshot(
        createTestHabit({
          updatedAt: NOW,
        })
      )
    );

    await expect(
      performUpdate()
    ).rejects.toBeInstanceOf(
      HabitConflictError
    );
  });

  it("rejects a changed lifecycle status", async () => {
    configureExistingHabit();

    mocks.transactionGet.mockResolvedValueOnce(
      createHabitSnapshot(
        createTestHabit({
          status: "paused",
        })
      )
    );

    await expect(
      performUpdate()
    ).rejects.toBeInstanceOf(
      HabitConflictError
    );
  });

  it("rejects a revision document identifier collision", async () => {
    const { snapshot } =
      configureExistingHabit();

    mocks.transactionGet
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(createMissingSnapshot())
      .mockResolvedValueOnce(
        createRevisionSnapshot(
          createTestHabitRevision({
            id: NEW_REVISION_ID,
            revisionNumber: 2,
          })
        )
      );

    await expect(
      performUpdate()
    ).rejects.toBeInstanceOf(
      HabitConflictError
    );

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Missing documents and invalid histories
========================================================= */

describe("Missing habit update documents", () => {
  it("rejects a habit missing before the transaction", async () => {
    mocks.getDocFromServer.mockResolvedValueOnce(
      createMissingSnapshot()
    );

    await expect(
      performUpdate()
    ).rejects.toBeInstanceOf(
      HabitNotFoundError
    );

    expect(
      mocks.runTransaction
    ).not.toHaveBeenCalled();
  });

  it("rejects a habit deleted before the transaction read", async () => {
    configureExistingHabit();

    mocks.transactionGet.mockResolvedValueOnce(
      createMissingSnapshot()
    );

    await expect(
      performUpdate()
    ).rejects.toBeInstanceOf(
      HabitNotFoundError
    );

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });

  it("rejects missing revision history", async () => {
    configureExistingHabit(
      createTestHabit(),
      []
    );

    await expect(
      performUpdate()
    ).rejects.toThrow();

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });

  it("rejects a revision owned by another user", async () => {
    configureExistingHabit(
      createTestHabit(),
      [
        createTestHabitRevision({
          userId: "another-user",
        }),
      ]
    );

    await expect(
      performUpdate()
    ).rejects.toThrow();

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });

  it("propagates revision history retrieval failures", async () => {
    configureExistingHabit();

    const error = new Error(
      "Revision retrieval failed."
    );

    mocks.getValidatedHabitRevisionHistory
      .mockRejectedValue(error);

    await expect(
      performUpdate()
    ).rejects.toBe(error);

    expect(
      mocks.runTransaction
    ).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Effective dates and regional timezones
========================================================= */

describe("Transactional habit effective dates", () => {
  it("applies presentation changes on the current local date", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    configureSuccessfulVerification(
      habit,
      revisions,
      { name: "Updated Habit" }
    );

    const result = await performUpdate();

    expect(result.effectiveFrom).toBe(
      "2026-12-04"
    );
  });

  it("schedules daily target changes for tomorrow", async () => {
    const { habit, revision } =
      createQuantityHabitFixture(10);

    configureExistingHabit(
      habit,
      [revision]
    );

    const updates: UpdateHabitInput = {
      tracking: {
        type: "quantity",
        target: 20,
        unit: "pages",
      },
    };

    configureSuccessfulVerification(
      habit,
      [revision],
      updates
    );

    const result = await performUpdate(updates);

    expect(result.effectiveFrom).toBe(
      "2026-12-05"
    );
  });

  it("schedules weekly target changes for the next week", async () => {
    const { habit, revision } =
      createWeeklyFrequencyHabitFixture(3);

    configureExistingHabit(
      habit,
      [revision]
    );

    const updates: UpdateHabitInput = {
      recurrence: {
        type: "weekly-frequency",
        targetDays: 5,
        weekStartsOn: "monday",
      },
    };

    configureSuccessfulVerification(
      habit,
      [revision],
      updates
    );

    const result = await performUpdate(updates);

    expect(result.effectiveFrom).toBe(
      "2026-12-07"
    );
  });

  it("uses the habit timezone instead of the UTC date", async () => {
    const timestamp =
      "2026-12-04T01:00:00.000Z";

    vi.setSystemTime(new Date(timestamp));

    const habit = createTestHabit({
      timezone: "America/Chicago",
    });

    const revision = createTestHabitRevision({
      timezone: "America/Chicago",
    });

    configureExistingHabit(
      habit,
      [revision]
    );

    configureSuccessfulVerification(
      habit,
      [revision],
      { name: "Updated Habit" },
      "2026-12-03",
      timestamp
    );

    const result = await performUpdate();

    expect(result.effectiveFrom).toBe(
      "2026-12-03"
    );
  });
});

/* =========================================================
   Pending revision protection
========================================================= */

describe("Transactional pending revision protection", () => {
  function configurePendingRevision() {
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

      today: "2026-12-04",

      timestamp: NOW,
    });

    if (!pending.changed) {
      throw new Error(
        "Expected a pending revision."
      );
    }

    configureExistingHabit(
      pending.habit,
      [revision, pending.revision]
    );

    return pending;
  }

  it("rejects presentation edits while a revision is pending", async () => {
    configurePendingRevision();

    await expect(
      performUpdate(
        { name: "Another Name" },
        2
      )
    ).rejects.toBeInstanceOf(
      HabitPendingRevisionError
    );

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });

  it("rejects structural edits while a revision is pending", async () => {
    configurePendingRevision();

    await expect(
      performUpdate(
        {
          tracking: {
            type: "quantity",
            target: 30,
            unit: "pages",
          },
        },
        2
      )
    ).rejects.toBeInstanceOf(
      HabitPendingRevisionError
    );

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });

  it("allows a no-op while a revision is pending", async () => {
    configurePendingRevision();

    const result = await performUpdate(
      {},
      2
    );

    expect(result.changed).toBe(false);

    expect(result.habit.version).toBe(2);

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Lifecycle restrictions
========================================================= */

describe("Transactional update lifecycle restrictions", () => {
  it("allows editing a paused habit", async () => {
    const habit = createTestHabit({
      status: "paused",
    });

    const revision = createTestHabitRevision({
      status: "paused",
    });

    configureExistingHabit(
      habit,
      [revision]
    );

    configureSuccessfulVerification(
      habit,
      [revision],
      { name: "Updated Habit" }
    );

    const result = await performUpdate();

    expect(result.changed).toBe(true);

    expect(result.habit.status).toBe(
      "paused"
    );

    expect(result.revision?.status).toBe(
      "paused"
    );
  });

  it("rejects editing an archived habit", async () => {
    configureExistingHabit(
      createTestHabit({
        status: "archived",
      }),
      [
        createTestHabitRevision({
          status: "archived",
        }),
      ]
    );

    await expect(
      performUpdate()
    ).rejects.toThrow(/restore/i);

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Transaction retries
========================================================= */

describe("Habit update transaction retries", () => {
  it("reuses the same revision identifier across attempts", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    configureSuccessfulVerification(
      habit,
      revisions,
      { name: "Updated Habit" }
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

    const result = await performUpdate();

    expect(result.changed).toBe(true);

    expect(result.habit.version).toBe(2);

    expect(
      mocks.newHabitRevisionDocument
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.transactionSet
    ).toHaveBeenCalledTimes(4);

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
      performUpdate()
    ).rejects.toBe(error);

    expect(
      mocks.getDocFromServer
    ).toHaveBeenCalledTimes(2);
  });
});

/* =========================================================
   Post-commit verification failures
========================================================= */

describe("Habit update post-commit verification", () => {
  it("reports a missing updated habit as a verification failure", async () => {
    configureExistingHabit();

    mocks.getDocFromServer.mockResolvedValue(
      createMissingSnapshot()
    );

    await expect(
      performUpdate()
    ).rejects.toBeInstanceOf(
      HabitUpdateVerificationError
    );

    expect(
      mocks.transactionSet
    ).toHaveBeenCalledTimes(2);
  });

  it("reports a failed server read as a verification failure", async () => {
    configureExistingHabit();

    mocks.getDocFromServer.mockRejectedValue(
      new Error("Server unavailable.")
    );

    await expect(
      performUpdate()
    ).rejects.toBeInstanceOf(
      HabitUpdateVerificationError
    );
  });

  it("rejects an unexpected persisted habit version", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    const { persistedHabit, persistedRevision } =
      configureSuccessfulVerification(
        habit,
        revisions,
        { name: "Updated Habit" }
      );

    mocks.getDocFromServer.mockImplementation(
      async (reference: { path: string }) => {
        if (reference.path === HABIT_PATH) {
          return createHabitSnapshot({
            ...persistedHabit,
            version: 3,
          });
        }

        return createRevisionSnapshot(
          persistedRevision
        );
      }
    );

    await expect(
      performUpdate()
    ).rejects.toBeInstanceOf(
      HabitUpdateVerificationError
    );
  });

  it("rejects unexpected persisted revision configuration", async () => {
    const { habit, revisions } =
      configureExistingHabit();

    const { persistedHabit, persistedRevision } =
      configureSuccessfulVerification(
        habit,
        revisions,
        { name: "Updated Habit" }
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
          name: "Incorrect Name",
        });
      }
    );

    await expect(
      performUpdate()
    ).rejects.toBeInstanceOf(
      HabitUpdateVerificationError
    );
  });

  it("preserves the affected document identifiers", async () => {
    configureExistingHabit();

    mocks.getDocFromServer.mockResolvedValue(
      createMissingSnapshot()
    );

    await expect(
      performUpdate()
    ).rejects.toMatchObject({
      name: "HabitUpdateVerificationError",
      habitId: TEST_HABIT_ID,
      revisionId: NEW_REVISION_ID,
    });
  });
});

/* =========================================================
   Invalid update inputs
========================================================= */

describe("Invalid transactional update inputs", () => {
  it.each([
    "",
    ".",
    "..",
    "invalid/user",
  ])("rejects invalid user identifier %s", async (uid) => {
    await expect(
      updateHabit(
        uid,
        TEST_HABIT_ID,
        {
          updates: {},
          expectedVersion: 1,
        }
      )
    ).rejects.toThrow();

    expect(
      mocks.getDocFromServer
    ).not.toHaveBeenCalled();
  });

  it.each([
    "",
    ".",
    "..",
    "invalid/habit",
  ])("rejects invalid habit identifier %s", async (habitId) => {
    await expect(
      updateHabit(
        TEST_USER_ID,
        habitId,
        {
          updates: {},
          expectedVersion: 1,
        }
      )
    ).rejects.toThrow();

    expect(
      mocks.getDocFromServer
    ).not.toHaveBeenCalled();
  });

  it.each([
    0,
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
  ])("rejects invalid expected version %s", async (version) => {
    await expect(
      performUpdate({}, version)
    ).rejects.toThrow();

    expect(
      mocks.getDocFromServer
    ).not.toHaveBeenCalled();
  });

  it("rejects an empty habit name", async () => {
    await expect(
      performUpdate({
        name: "   ",
      })
    ).rejects.toThrow();

    expect(
      mocks.getDocFromServer
    ).not.toHaveBeenCalled();
  });

  it("rejects an invalid tracking target", async () => {
    await expect(
      performUpdate({
        tracking: {
          type: "duration",
          target: -30,
        },
      })
    ).rejects.toThrow();

    expect(
      mocks.getDocFromServer
    ).not.toHaveBeenCalled();
  });

  it("rejects invalid merged configuration", async () => {
    configureExistingHabit();

    await expect(
      performUpdate({
        category: "custom",
      })
    ).rejects.toThrow();

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Habit identity and concurrency assertions
========================================================= */

describe("Habit unchanged assertions", () => {
  it("accepts identical habit definitions", () => {
    expect(() =>
      assertHabitUnchanged(
        createTestHabit(),
        createTestHabit()
      )
    ).not.toThrow();
  });

  const changes: Array<Partial<Habit>> = [
    { id: "different-habit" },
    { userId: "different-user" },
    { version: 2 },
    { currentRevisionId: "different-revision" },
    { createdAt: NOW },
    { updatedAt: NOW },
    { startDate: "2026-12-01" },
    { name: "Different Name" },
    { description: "Different description." },
    { color: "purple" },
    { icon: "book" },
    { status: "paused" },
    { endDate: "2026-12-31" },
    { timezone: "America/Chicago" },
    {
      tracking: {
        type: "duration",
        target: 30,
      },
    },
    {
      recurrence: {
        type: "selected-days",
        days: ["monday", "friday"],
      },
    },
  ];

  it.each(changes)(
    "rejects changed habit fields: %j",
    (change) => {
      expect(() =>
        assertHabitUnchanged(
          createTestHabit(),
          createTestHabit(change)
        )
      ).toThrow(HabitConflictError);
    }
  );

  it("accepts equivalent weekday selections in different orders", () => {
    const first = createTestHabit({
      recurrence: {
        type: "selected-days",
        days: ["monday", "friday"],
      },
    });

    const second = createTestHabit({
      recurrence: {
        type: "selected-days",
        days: ["friday", "monday"],
      },
    });

    expect(() =>
      assertHabitUnchanged(first, second)
    ).not.toThrow();
  });
});

/* =========================================================
   Update verification error contract
========================================================= */

describe("Habit update verification errors", () => {
  it("provides a recognizable error type", () => {
    const error = new HabitUpdateVerificationError(
      TEST_HABIT_ID,
      NEW_REVISION_ID
    );

    expect(error).toBeInstanceOf(Error);

    expect(error.name).toBe(
      "HabitUpdateVerificationError"
    );
  });

  it("preserves the habit and revision identifiers", () => {
    const error = new HabitUpdateVerificationError(
      TEST_HABIT_ID,
      NEW_REVISION_ID
    );

    expect(error.habitId).toBe(
      TEST_HABIT_ID
    );

    expect(error.revisionId).toBe(
      NEW_REVISION_ID
    );
  });

  it("warns that the transaction already completed", () => {
    const error = new HabitUpdateVerificationError(
      TEST_HABIT_ID,
      NEW_REVISION_ID
    );

    expect(error.message).toContain(
      "transaction completed"
    );

    expect(error.message).toContain(
      "Refresh the habit"
    );
  });

  it("distinguishes verification failures from conflicts", () => {
    const error = new HabitUpdateVerificationError(
      TEST_HABIT_ID,
      NEW_REVISION_ID
    );

    expect(error).not.toBeInstanceOf(
      HabitConflictError
    );
  });
});

/* =========================================================
   Habit editing deletion protection
========================================================= */

describe("Habit editing deletion protection", () => {
  it("checks the deletion lock before loading revisions", async () => {
    const { habit, revisions } = configureExistingHabit();

    configureSuccessfulVerification(
      habit,
      revisions,
      { name: "Updated Habit" }
    );

    await performUpdate();

    expect(
      mocks.getDocFromServer
    ).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        path: DELETION_LOCK_PATH,
      })
    );

    expect(
      mocks.getDocFromServer.mock.invocationCallOrder[1]
    ).toBeLessThan(
      mocks.getValidatedHabitRevisionHistory
        .mock.invocationCallOrder[0]
    );
  });

  it.each([
    "records",
    "revisions",
    "finalizing",
  ] as const)(
    "rejects editing during the %s deletion phase",
    async (phase) => {
      const habit = createTestHabit();

      const lock: HabitDeletionLock = {
        ...createTestDeletionLock(habit),
        phase,
        version: phase === "records" ? 1 : 2,
      };

      mocks.getDocFromServer
        .mockResolvedValueOnce(
          createHabitSnapshot(habit)
        )
        .mockResolvedValueOnce(
          createDeletionLockSnapshot(lock)
        );

      await expect(
        performUpdate()
      ).rejects.toBeInstanceOf(
        HabitDeletionInProgressError
      );

      expect(
        mocks.getValidatedHabitRevisionHistory
      ).not.toHaveBeenCalled();

      expect(
        mocks.runTransaction
      ).not.toHaveBeenCalled();

      expect(
        mocks.transactionSet
      ).not.toHaveBeenCalled();
    }
  );

  it("rejects a deletion lock acquired before the transaction", async () => {
    const { habit, snapshot } =
      configureExistingHabit();

    mocks.transactionGet
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(
        createDeletionLockSnapshot(
          createTestDeletionLock(habit)
        )
      );

    await expect(
      performUpdate()
    ).rejects.toBeInstanceOf(
      HabitDeletionInProgressError
    );

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });

  it("rejects no-op edits while deletion is underway", async () => {
    const habit = createTestHabit();

    mocks.getDocFromServer
      .mockResolvedValueOnce(
        createHabitSnapshot(habit)
      )
      .mockResolvedValueOnce(
        createDeletionLockSnapshot(
          createTestDeletionLock(habit)
        )
      );

    await expect(
      performUpdate({})
    ).rejects.toBeInstanceOf(
      HabitDeletionInProgressError
    );

    expect(
      mocks.runTransaction
    ).not.toHaveBeenCalled();
  });

  it("fails closed when the server lock read fails", async () => {
    const habit = createTestHabit();

    const error = new Error(
      "Deletion lock read failed."
    );

    mocks.getDocFromServer
      .mockResolvedValueOnce(
        createHabitSnapshot(habit)
      )
      .mockRejectedValueOnce(error);

    await expect(
      performUpdate()
    ).rejects.toBe(error);

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).not.toHaveBeenCalled();

    expect(
      mocks.runTransaction
    ).not.toHaveBeenCalled();
  });

  it("fails closed when the transactional lock read fails", async () => {
    const { snapshot } = configureExistingHabit();

    const error = new Error(
      "Transactional deletion lock read failed."
    );

    mocks.transactionGet
      .mockResolvedValueOnce(snapshot)
      .mockRejectedValueOnce(error);

    await expect(
      performUpdate()
    ).rejects.toBe(error);

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });

  it("rejects malformed deletion locks", async () => {
    const habit = createTestHabit();

    mocks.getDocFromServer
      .mockResolvedValueOnce(
        createHabitSnapshot(habit)
      )
      .mockResolvedValueOnce({
        id: habit.id,

        exists: () => true,

        data: () => ({
          invalid: true,
        }),
      });

    await expect(
      performUpdate()
    ).rejects.toThrow();

    expect(
      mocks.runTransaction
    ).not.toHaveBeenCalled();
  });

  it("rejects deletion locks owned by another user", async () => {
    const habit = createTestHabit();

    const lock = {
      ...createTestDeletionLock(habit),
      userId: "another-user",
    };

    mocks.getDocFromServer
      .mockResolvedValueOnce(
        createHabitSnapshot(habit)
      )
      .mockResolvedValueOnce(
        createDeletionLockSnapshot(lock)
      );

    await expect(
      performUpdate()
    ).rejects.toThrow();

    expect(
      mocks.runTransaction
    ).not.toHaveBeenCalled();
  });

  it("rechecks deletion protection on transaction retries", async () => {
    const { habit, snapshot } =
      configureExistingHabit();

    const lock = createTestDeletionLock(habit);

    mocks.transactionGet
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(createMissingSnapshot())
      .mockResolvedValueOnce(createMissingSnapshot())
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(
        createDeletionLockSnapshot(lock)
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

        // Simulate an unsuccessful first transaction
        // attempt followed by a retry.
        await callback(transaction);

        return callback(transaction);
      }
    );

    await expect(
      performUpdate()
    ).rejects.toBeInstanceOf(
      HabitDeletionInProgressError
    );

    const lockReads =
      mocks.transactionGet.mock.calls.filter(
        ([reference]) =>
          reference.path === DELETION_LOCK_PATH
      );

    expect(lockReads).toHaveLength(2);

    // Only the first simulated attempt staged writes.
    // The second attempt was blocked before writing.
    expect(
      mocks.transactionSet
    ).toHaveBeenCalledTimes(2);
  });
});
