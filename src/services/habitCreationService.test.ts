import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { Timestamp } from "firebase/firestore";

const mocks = vi.hoisted(() => ({
  getDocFromServer: vi.fn(),
  runTransaction: vi.fn(),
  transactionGet: vi.fn(),
  transactionSet: vi.fn(),
}));

vi.mock("firebase/firestore", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("firebase/firestore")>();

  return {
    ...original,
    getDocFromServer: mocks.getDocFromServer,
    runTransaction: mocks.runTransaction,
  };
});

vi.mock("@/lib/firebase/client", () => ({
  db: {},
}));

vi.mock("@/lib/firebase/habitReferences", () => {
  function reference(
    uid: string,
    collection: string,
    id: string
  ) {
    return {
      id,
      path: `users/${uid}/${collection}/${id}`,
    };
  }

  return {
    habitsCollection: (uid: string) => ({
      path: `users/${uid}/habits`,
    }),

    habitDocument: (uid: string, id: string) =>
      reference(uid, "habits", id),

    newHabitDocument: (uid: string) =>
      reference(uid, "habits", "new-habit-001"),

    habitRevisionDocument: (uid: string, id: string) =>
      reference(uid, "habitRevisions", id),

    newHabitRevisionDocument: (uid: string) =>
      reference(uid, "habitRevisions", "new-revision-001"),

    habitRevisionsCollection: (uid: string) => ({
      path: `users/${uid}/habitRevisions`,
    }),
  };
});

vi.mock("@/lib/firebase/habitDeletionReferences", () => ({
  habitDeletionLockDocument: (
    uid: string,
    habitId: string
  ) => ({
    id: habitId,
    path: `users/${uid}/habitDeletionLocks/${habitId}`,
  }),
}));

import {
  createHabit,
  HabitConflictError,
  HabitNotFoundError,
  HabitCreationVerificationError,
} from "./habitService";

import {
  createHabitDeletionLock,
  getHabitDeletionExpectation,
  HabitDeletionInProgressError,
} from "@/features/habits/utils/deletion";

import {
  createTestHabit,
  createTestHabitConfiguration,
  createTestHabitRevision,
  TEST_USER_ID,
  TEST_HABIT_ID,
} from "@/features/habits/testing/fixtures";

import type { Habit } from "@/types/habits";

import type {
  HabitDeletionLock,
  HabitDeletionPhase,
} from "@/types/habitDeletion";

/* =========================================================
   Test constants
========================================================= */

const NEW_HABIT_ID = "new-habit-001";
const NEW_REVISION_ID = "new-revision-001";

const NOW = "2026-12-04T10:00:00.000Z";

const SOURCE_PATH =
  `users/${TEST_USER_ID}/habits/${TEST_HABIT_ID}`;

const LOCK_PATH =
  `users/${TEST_USER_ID}/habitDeletionLocks/${TEST_HABIT_ID}`;

const NEW_HABIT_PATH =
  `users/${TEST_USER_ID}/habits/${NEW_HABIT_ID}`;

const NEW_REVISION_PATH =
  `users/${TEST_USER_ID}/habitRevisions/${NEW_REVISION_ID}`;

/* =========================================================
   Firestore snapshot helpers
========================================================= */

function missingSnapshot(id: string) {
  return {
    id,
    exists: () => false,
    data: () => undefined,
  };
}

function existingSnapshot(
  id: string,
  data: Record<string, unknown>
) {
  return {
    id,
    exists: () => true,
    data: () => data,
  };
}

function habitSnapshot(habit: Habit) {
  return existingSnapshot(habit.id, {
    ...habit,
    createdAt: Timestamp.fromDate(
      new Date(habit.createdAt)
    ),
    updatedAt: Timestamp.fromDate(
      new Date(habit.updatedAt)
    ),
  });
}

function lockSnapshot(lock: HabitDeletionLock) {
  return existingSnapshot(lock.id, {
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
  });
}

/* =========================================================
   Deletion lock fixtures
========================================================= */

function makeLock(
  habit: Habit,
  phase: HabitDeletionPhase = "records"
): HabitDeletionLock {
  const initial = createHabitDeletionLock({
    habit,
    expectation: getHabitDeletionExpectation(habit),
    operationId: "deletion-operation-001",
    timestamp: NOW,
  });

  if (phase === "records") {
    return initial;
  }

  return {
    ...initial,
    phase,
    version: phase === "revisions" ? 2 : 3,
  };
}

/* =========================================================
   Transaction configuration
========================================================= */

function configureTransaction(
  source: Habit = createTestHabit(),
  lock: HabitDeletionLock | null = null
) {
  mocks.transactionGet.mockImplementation(
    async (reference: { id: string; path: string }) => {
      switch (reference.path) {
        case SOURCE_PATH:
          return habitSnapshot(source);

        case LOCK_PATH:
          return lock === null
            ? missingSnapshot(source.id)
            : lockSnapshot(lock);

        case NEW_HABIT_PATH:
        case NEW_REVISION_PATH:
          return missingSnapshot(reference.id);

        default:
          throw new Error(
            `Unexpected transaction read: ${reference.path}`
          );
      }
    }
  );
}

function configureVerification() {
  const configuration = createTestHabitConfiguration();

  const habit = createTestHabit({
    ...configuration,
    id: NEW_HABIT_ID,
    currentRevisionId: NEW_REVISION_ID,
    createdAt: NOW,
    updatedAt: NOW,
  });

  const revision = createTestHabitRevision({
    ...configuration,
    id: NEW_REVISION_ID,
    habitId: NEW_HABIT_ID,
    effectiveFrom: configuration.startDate,
    createdAt: NOW,
  });

  mocks.getDocFromServer.mockImplementation(
    async (reference: { path: string }) => {
      switch (reference.path) {
        case NEW_HABIT_PATH:
          return habitSnapshot(habit);

        case NEW_REVISION_PATH:
          return existingSnapshot(revision.id, {
            ...revision,
            createdAt: Timestamp.fromDate(
              new Date(revision.createdAt)
            ),
          });

        default:
          throw new Error(
            `Unexpected verification read: ${reference.path}`
          );
      }
    }
  );
}

function performCreation(sourceHabit?: Habit) {
  return createHabit(
    TEST_USER_ID,
    createTestHabitConfiguration(),
    sourceHabit === undefined
      ? {}
      : { sourceHabit }
  );
}

function getTransactionReadPaths(): string[] {
  return mocks.transactionGet.mock.calls.map(
    ([reference]) => reference.path
  );
}

function getTransactionWritePaths(): string[] {
  return mocks.transactionSet.mock.calls.map(
    ([reference]) => reference.path
  );
}

beforeEach(() => {
  vi.resetAllMocks();

  configureTransaction();
  configureVerification();

  mocks.runTransaction.mockImplementation(
    async (
      _database: unknown,
      callback: (transaction: {
        get: typeof mocks.transactionGet;
        set: typeof mocks.transactionSet;
      }) => Promise<unknown>
    ) =>
      callback({
        get: mocks.transactionGet,
        set: mocks.transactionSet,
      })
  );
});

/* =========================================================
   Ordinary creation
========================================================= */

describe("Ordinary habit creation", () => {
  it("creates a habit without a source habit", async () => {
    const result = await performCreation();

    expect(result.id).toBe(NEW_HABIT_ID);
    expect(result.status).toBe("active");
    expect(result.version).toBe(1);
  });

  it("does not read a source habit or deletion lock", async () => {
    await performCreation();

    expect(getTransactionReadPaths()).toEqual([
      NEW_HABIT_PATH,
      NEW_REVISION_PATH,
    ]);
  });

  it("writes the habit and initial revision", async () => {
    await performCreation();

    expect(getTransactionWritePaths()).toEqual([
      NEW_HABIT_PATH,
      NEW_REVISION_PATH,
    ]);
  });

  it("uses a single creation transaction", async () => {
    await performCreation();

    expect(mocks.runTransaction).toHaveBeenCalledTimes(1);
  });

  it("preserves the initial revision relationship", async () => {
    await performCreation();

    const habitData =
      mocks.transactionSet.mock.calls[0][1];

    const revisionData =
      mocks.transactionSet.mock.calls[1][1];

    expect(habitData.currentRevisionId)
      .toBe(NEW_REVISION_ID);

    expect(revisionData.habitId)
      .toBe(NEW_HABIT_ID);

    expect(revisionData.revisionNumber)
      .toBe(1);
  });
});

/* =========================================================
   Transactional duplication
========================================================= */

describe("Transactional habit duplication", () => {
  it("creates a duplicate from an unchanged source", async () => {
    const result = await performCreation(
      createTestHabit()
    );

    expect(result.id).toBe(NEW_HABIT_ID);
    expect(result.id).not.toBe(TEST_HABIT_ID);
  });

  it("reads the source and deletion lock before new documents", async () => {
    await performCreation(createTestHabit());

    expect(getTransactionReadPaths()).toEqual([
      SOURCE_PATH,
      LOCK_PATH,
      NEW_HABIT_PATH,
      NEW_REVISION_PATH,
    ]);
  });

  it("completes all transaction reads before writing", async () => {
    await performCreation(createTestHabit());

    const readOrders =
      mocks.transactionGet.mock.invocationCallOrder;

    const writeOrders =
      mocks.transactionSet.mock.invocationCallOrder;

    expect(Math.max(...readOrders))
      .toBeLessThan(Math.min(...writeOrders));
  });

  it("never writes to the source habit or deletion lock", async () => {
    await performCreation(createTestHabit());

    expect(getTransactionWritePaths()).toEqual([
      NEW_HABIT_PATH,
      NEW_REVISION_PATH,
    ]);
  });

  it.each([
    "active",
    "paused",
    "archived",
  ] as const)(
    "supports duplication from a %s source",
    async (status) => {
      const source = createTestHabit({ status });

      configureTransaction(source);

      const result = await performCreation(source);

      expect(result.status).toBe("active");
      expect(result.version).toBe(1);
    }
  );
});

/* =========================================================
   Source integrity
========================================================= */

describe("Source habit integrity", () => {
  it("rejects a source belonging to another user", async () => {
    const source = createTestHabit({
      userId: "another-user",
    });

    await expect(
      performCreation(source)
    ).rejects.toBeInstanceOf(HabitConflictError);

    expect(mocks.runTransaction)
      .not.toHaveBeenCalled();

    expect(mocks.transactionSet)
      .not.toHaveBeenCalled();
  });

  it("rejects a source deleted before the transaction", async () => {
    mocks.transactionGet.mockResolvedValueOnce(
      missingSnapshot(TEST_HABIT_ID)
    );

    await expect(
      performCreation(createTestHabit())
    ).rejects.toBeInstanceOf(HabitNotFoundError);

    expect(mocks.transactionSet)
      .not.toHaveBeenCalled();
  });

  it("rejects a changed source version", async () => {
    const source = createTestHabit();

    configureTransaction({
      ...source,
      version: source.version + 1,
    });

    await expect(
      performCreation(source)
    ).rejects.toBeInstanceOf(HabitConflictError);

    expect(mocks.transactionSet)
      .not.toHaveBeenCalled();
  });

  it("rejects changed source configuration", async () => {
    const source = createTestHabit();

    configureTransaction({
      ...source,
      name: "Changed source habit",
    });

    await expect(
      performCreation(source)
    ).rejects.toBeInstanceOf(HabitConflictError);

    expect(mocks.transactionSet)
      .not.toHaveBeenCalled();
  });

  it("rejects a changed source revision pointer", async () => {
    const source = createTestHabit();

    configureTransaction({
      ...source,
      currentRevisionId: "different-revision",
    });

    await expect(
      performCreation(source)
    ).rejects.toBeInstanceOf(HabitConflictError);

    expect(mocks.transactionSet)
      .not.toHaveBeenCalled();
  });

  it("rejects changed source lifecycle status", async () => {
    const source = createTestHabit();

    configureTransaction({
      ...source,
      status: "paused",
    });

    await expect(
      performCreation(source)
    ).rejects.toBeInstanceOf(HabitConflictError);

    expect(mocks.transactionSet)
      .not.toHaveBeenCalled();
  });

  it("rejects a recreated source with different creation time", async () => {
    const source = createTestHabit();

    configureTransaction({
      ...source,
      createdAt: NOW,
      updatedAt: NOW,
    });

    await expect(
      performCreation(source)
    ).rejects.toBeInstanceOf(HabitConflictError);

    expect(mocks.transactionSet)
      .not.toHaveBeenCalled();
  });
});

/* =========================================================
   Permanent deletion protection
========================================================= */

describe("Transactional deletion protection", () => {
  it.each([
    "records",
    "revisions",
    "finalizing",
  ] as const)(
    "rejects duplication during the %s deletion phase",
    async (phase) => {
      const source = createTestHabit();

      configureTransaction(
        source,
        makeLock(source, phase)
      );

      await expect(
        performCreation(source)
      ).rejects.toBeInstanceOf(
        HabitDeletionInProgressError
      );

      expect(mocks.transactionSet)
        .not.toHaveBeenCalled();

      expect(mocks.getDocFromServer)
        .not.toHaveBeenCalled();
    }
  );

  it("fails closed when the deletion lock read fails", async () => {
    const source = createTestHabit();

    const error = new Error("Deletion lock read failed.");

    mocks.transactionGet
      .mockResolvedValueOnce(habitSnapshot(source))
      .mockRejectedValueOnce(error);

    await expect(
      performCreation(source)
    ).rejects.toBe(error);

    expect(mocks.transactionSet)
      .not.toHaveBeenCalled();
  });

  it("rejects malformed deletion lock data", async () => {
    const source = createTestHabit();

    mocks.transactionGet
      .mockResolvedValueOnce(habitSnapshot(source))
      .mockResolvedValueOnce(
        existingSnapshot(source.id, {
          invalid: true,
        })
      );

    await expect(
      performCreation(source)
    ).rejects.toThrow();

    expect(mocks.transactionSet)
      .not.toHaveBeenCalled();
  });

  it("rejects inconsistent lock ownership", async () => {
    const source = createTestHabit();

    configureTransaction(source, {
      ...makeLock(source),
      userId: "another-user",
    });

    await expect(
      performCreation(source)
    ).rejects.toThrow();

    expect(mocks.transactionSet)
      .not.toHaveBeenCalled();
  });

  it("rejects a lock referencing another source version", async () => {
    const source = createTestHabit();

    configureTransaction(source, {
      ...makeLock(source),
      habitVersion: source.version + 1,
    });

    await expect(
      performCreation(source)
    ).rejects.toThrow();

    expect(mocks.transactionSet)
      .not.toHaveBeenCalled();
  });

  it("stops before checking new identifiers when deletion is active", async () => {
    const source = createTestHabit();

    configureTransaction(source, makeLock(source));

    await expect(
      performCreation(source)
    ).rejects.toBeInstanceOf(
      HabitDeletionInProgressError
    );

    expect(getTransactionReadPaths()).toEqual([
      SOURCE_PATH,
      LOCK_PATH,
    ]);
  });
});

/* =========================================================
   Transaction retries
========================================================= */

describe("Creation transaction retries", () => {
  it("rechecks source integrity on every attempt", async () => {
    const source = createTestHabit();

    mocks.runTransaction.mockImplementation(
      async (_database, callback) => {
        const transaction = {
          get: mocks.transactionGet,
          set: mocks.transactionSet,
        };

        await callback(transaction);

        mocks.transactionSet.mockClear();

        return callback(transaction);
      }
    );

    await performCreation(source);

    expect(
      getTransactionReadPaths().filter(
        (path) => path === SOURCE_PATH
      )
    ).toHaveLength(2);

    expect(
      getTransactionReadPaths().filter(
        (path) => path === LOCK_PATH
      )
    ).toHaveLength(2);

    expect(mocks.transactionSet)
      .toHaveBeenCalledTimes(2);
  });

  it("rejects deletion beginning between attempts", async () => {
    const source = createTestHabit();

    mocks.runTransaction.mockImplementation(
      async (_database, callback) => {
        const transaction = {
          get: mocks.transactionGet,
          set: mocks.transactionSet,
        };

        await callback(transaction);

        // Simulate Firestore discarding the first attempt.
        mocks.transactionSet.mockClear();

        configureTransaction(source, makeLock(source));

        return callback(transaction);
      }
    );

    await expect(
      performCreation(source)
    ).rejects.toBeInstanceOf(
      HabitDeletionInProgressError
    );

    expect(mocks.transactionSet)
      .not.toHaveBeenCalled();

    expect(mocks.getDocFromServer)
      .not.toHaveBeenCalled();
  });

  it("rejects source modifications between attempts", async () => {
    const source = createTestHabit();

    mocks.runTransaction.mockImplementation(
      async (_database, callback) => {
        const transaction = {
          get: mocks.transactionGet,
          set: mocks.transactionSet,
        };

        await callback(transaction);

        mocks.transactionSet.mockClear();

        configureTransaction({
          ...source,
          version: source.version + 1,
        });

        return callback(transaction);
      }
    );

    await expect(
      performCreation(source)
    ).rejects.toBeInstanceOf(HabitConflictError);

    expect(mocks.transactionSet)
      .not.toHaveBeenCalled();
  });
});

/* =========================================================
   Identifier collisions and read failures
========================================================= */

describe("Creation transaction failures", () => {
  it("rejects an existing new habit identifier", async () => {
    mocks.transactionGet.mockResolvedValueOnce(
      existingSnapshot(NEW_HABIT_ID, {})
    );

    await expect(
      performCreation()
    ).rejects.toThrow();

    expect(mocks.transactionSet)
      .not.toHaveBeenCalled();
  });

  it("rejects an existing initial revision identifier", async () => {
    mocks.transactionGet
      .mockResolvedValueOnce(
        missingSnapshot(NEW_HABIT_ID)
      )
      .mockResolvedValueOnce(
        existingSnapshot(NEW_REVISION_ID, {})
      );

    await expect(
      performCreation()
    ).rejects.toThrow();

    expect(mocks.transactionSet)
      .not.toHaveBeenCalled();
  });

  it("propagates transaction read failures", async () => {
    const error = new Error("Transaction read failed.");

    mocks.transactionGet.mockRejectedValueOnce(error);

    await expect(
      performCreation()
    ).rejects.toBe(error);

    expect(mocks.transactionSet)
      .not.toHaveBeenCalled();
  });

  it("propagates transaction execution failures", async () => {
    const error = new Error("Transaction failed.");

    mocks.runTransaction.mockRejectedValueOnce(error);

    await expect(
      performCreation()
    ).rejects.toBe(error);

    expect(mocks.getDocFromServer)
      .not.toHaveBeenCalled();
  });
});

/* =========================================================
   Post-commit verification
========================================================= */

describe("Creation verification", () => {
  it("retrieves both newly created documents", async () => {
    await performCreation();

    const paths = mocks.getDocFromServer.mock.calls.map(
      ([reference]) => reference.path
    );

    expect(paths).toHaveLength(2);

    expect(paths).toEqual(
      expect.arrayContaining([
        NEW_HABIT_PATH,
        NEW_REVISION_PATH,
      ])
    );
  });

  it("returns persisted server timestamps", async () => {
    const result = await performCreation();

    expect(result.createdAt).toBe(NOW);
    expect(result.updatedAt).toBe(NOW);
  });

  it("reports a missing habit after commit", async () => {
    mocks.getDocFromServer.mockResolvedValueOnce(
      missingSnapshot(NEW_HABIT_ID)
    );

    await expect(
      performCreation()
    ).rejects.toBeInstanceOf(
      HabitCreationVerificationError
    );
  });

  it("reports failed server verification", async () => {
    mocks.getDocFromServer.mockRejectedValueOnce(
      new Error("Server verification failed.")
    );

    await expect(
      performCreation()
    ).rejects.toBeInstanceOf(
      HabitCreationVerificationError
    );
  });

  it("does not repeat creation after verification fails", async () => {
    mocks.getDocFromServer.mockRejectedValueOnce(
      new Error("Server verification failed.")
    );

    await expect(
      performCreation()
    ).rejects.toBeInstanceOf(
      HabitCreationVerificationError
    );

    expect(mocks.runTransaction)
      .toHaveBeenCalledTimes(1);

    expect(mocks.transactionSet)
      .toHaveBeenCalledTimes(2);
  });
});