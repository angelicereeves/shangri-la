import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { Timestamp } from "firebase/firestore";

import {
  createTestHabit,
  TEST_USER_ID,
  TEST_HABIT_ID,
} from "@/features/habits/testing/fixtures";

import {
  createHabitDeletionLock,
} from "@/features/habits/utils/deletion";

import {
  getHabitDeletionLock,
  requireHabitDeletionLock,
  getHabitDeletionOperation,
  getHabitDeletionOperationProgress,
  assertCreatedHabitDeletionLockMatches,
  HabitDeletionLockNotFoundError,
} from "./habitDeletionService";

import type {
  HabitDeletionLock,
} from "@/types/habitDeletion";

/* =========================================================
   Firestore Mocks
========================================================= */

const mocks = vi.hoisted(() => ({
  getDocFromServer: vi.fn(),
  runTransaction: vi.fn(),
  get: vi.fn(),
  set: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
  operationId: vi.fn(),
  habitReference: {
    id: "test-habit-001",
    path: "users/test-user-001/habits/test-habit-001",
  },
  lockReference: {
    id: "test-habit-001",
    path:
      "users/test-user-001/habitDeletionLocks/test-habit-001",
  },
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

vi.mock("@/lib/firebase/habitReferences", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/lib/firebase/habitReferences")
    >();

  return {
    ...actual,
    habitDocument: vi.fn(() => mocks.habitReference),
  };
});

vi.mock("@/lib/firebase/habitDeletionReferences", () => ({
  habitDeletionLockDocument: vi.fn(
    () => mocks.lockReference
  ),

  newHabitDeletionOperationId: mocks.operationId,
}));

/* =========================================================
   Test Constants
========================================================= */

const OPERATION_ID = "test-deletion-operation-001";

const LOCK_TIMESTAMP = "2026-12-04T12:00:00.000Z";

const habit = createTestHabit();

const parameters = {
  habitId: TEST_HABIT_ID,

  expectation: {
    version: habit.version,
    createdAt: habit.createdAt,
  },
};

const resumeParameters = {
  habitId: TEST_HABIT_ID,
  operationId: OPERATION_ID,
};

const transaction = {
  get: mocks.get,
  set: mocks.set,
  update: mocks.update,
  delete: mocks.delete,
};

/* =========================================================
   Snapshot Helpers
========================================================= */

function missingSnapshot() {
  return {
    id: TEST_HABIT_ID,
    exists: () => false,
    data: () => undefined,
  };
}

function createLock(
  overrides: Partial<HabitDeletionLock> = {}
): HabitDeletionLock {
  return {
    ...createHabitDeletionLock({
      habit,
      expectation: parameters.expectation,
      operationId: OPERATION_ID,
      timestamp: LOCK_TIMESTAMP,
    }),

    ...overrides,
  };
}

function lockSnapshot(
  lock: HabitDeletionLock = createLock()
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

/* =========================================================
   Transaction Helpers
========================================================= */

function expectNoWrites() {
  expect(mocks.set).not.toHaveBeenCalled();
  expect(mocks.update).not.toHaveBeenCalled();
  expect(mocks.delete).not.toHaveBeenCalled();
}

function expectNoVerification() {
  expect(
    mocks.getDocFromServer
  ).not.toHaveBeenCalled();
}

/* =========================================================
   Setup
========================================================= */

beforeEach(() => {
  vi.resetAllMocks();

  mocks.operationId.mockReturnValue(OPERATION_ID);

  mocks.runTransaction.mockImplementation(
    async (
      _database: unknown,
      callback: (
        value: typeof transaction
      ) => Promise<unknown>
    ) => callback(transaction)
  );

  mocks.getDocFromServer.mockResolvedValue(
    lockSnapshot()
  );
});

/* =========================================================
   Persisted Identity Verification
========================================================= */

describe("assertCreatedHabitDeletionLockMatches", () => {
  it("accepts identical operation identities", () => {
    expect(() =>
      assertCreatedHabitDeletionLockMatches(
        createLock(),
        createLock()
      )
    ).not.toThrow();
  });

  it.each([
    ["id", "another-id"],
    ["userId", "another-user"],
    ["habitId", "another-habit"],
    ["operationId", "another-operation"],
    ["habitVersion", 2],
    ["habitCreatedAt", "2026-11-29T08:00:00.000Z"],
  ] as const)(
    "rejects a different %s",
    (field, value) => {
      expect(() =>
        assertCreatedHabitDeletionLockMatches(
          createLock(),

          createLock({
            [field]: value,
          })
        )
      ).toThrow();
    }
  );

  it("rejects a backward lock version", () => {
    expect(() =>
      assertCreatedHabitDeletionLockMatches(
        createLock({
          version: 3,
        }),

        createLock({
          version: 2,
        })
      )
    ).toThrow();
  });

  it("accepts a forward lock version", () => {
    expect(() =>
      assertCreatedHabitDeletionLockMatches(
        createLock(),

        createLock({
          version: 2,
          deletedRecords: 10,
        })
      )
    ).not.toThrow();
  });
});

/* =========================================================
   Lock Retrieval
========================================================= */

describe("getHabitDeletionLock", () => {
  it("retrieves an existing lock", async () => {
    const result = await getHabitDeletionLock(
      TEST_USER_ID,
      TEST_HABIT_ID
    );

    expect(result).toEqual(createLock());
  });

  it("returns null when no lock exists", async () => {
    mocks.getDocFromServer.mockResolvedValue(
      missingSnapshot()
    );

    await expect(
      getHabitDeletionLock(
        TEST_USER_ID,
        TEST_HABIT_ID
      )
    ).resolves.toBeNull();
  });

  it("rejects a lock belonging to another user", async () => {
    mocks.getDocFromServer.mockResolvedValue(
      lockSnapshot(
        createLock({
          userId: "another-user",
        })
      )
    );

    await expect(
      getHabitDeletionLock(
        TEST_USER_ID,
        TEST_HABIT_ID
      )
    ).rejects.toThrow();
  });

  it("propagates a server read failure", async () => {
    const failure = new Error("Server unavailable.");

    mocks.getDocFromServer.mockRejectedValue(failure);

    await expect(
      getHabitDeletionLock(
        TEST_USER_ID,
        TEST_HABIT_ID
      )
    ).rejects.toBe(failure);
  });

  it("does not create or modify a lock", async () => {
    await getHabitDeletionLock(
      TEST_USER_ID,
      TEST_HABIT_ID
    );

    expect(mocks.runTransaction).not.toHaveBeenCalled();

    expectNoWrites();
  });
});

/* =========================================================
   Required Lock Retrieval
========================================================= */

describe("requireHabitDeletionLock", () => {
  it("returns the required lock", async () => {
    await expect(
      requireHabitDeletionLock(
        TEST_USER_ID,
        TEST_HABIT_ID
      )
    ).resolves.toEqual(createLock());
  });

  it("throws when the lock is missing", async () => {
    mocks.getDocFromServer.mockResolvedValue(
      missingSnapshot()
    );

    await expect(
      requireHabitDeletionLock(
        TEST_USER_ID,
        TEST_HABIT_ID
      )
    ).rejects.toBeInstanceOf(
      HabitDeletionLockNotFoundError
    );
  });

  it("includes the missing habit identifier", async () => {
    mocks.getDocFromServer.mockResolvedValue(
      missingSnapshot()
    );

    await expect(
      requireHabitDeletionLock(
        TEST_USER_ID,
        TEST_HABIT_ID
      )
    ).rejects.toMatchObject({
      habitId: TEST_HABIT_ID,
    });
  });
});

/* =========================================================
   Operation Recovery
========================================================= */

describe("getHabitDeletionOperation", () => {
  it("recovers the existing operation", async () => {
    await expect(
      getHabitDeletionOperation(
        TEST_USER_ID,
        resumeParameters
      )
    ).resolves.toEqual(createLock());
  });

  it("recovers an advanced operation", async () => {
    const advancedLock = createLock({
      phase: "revisions",
      deletedRecords: 100,
      deletedRevisions: 5,
      version: 5,
    });

    mocks.getDocFromServer.mockResolvedValue(
      lockSnapshot(advancedLock)
    );

    await expect(
      getHabitDeletionOperation(
        TEST_USER_ID,
        resumeParameters
      )
    ).resolves.toEqual(advancedLock);
  });

  it("rejects an incorrect operation ID", async () => {
    await expect(
      getHabitDeletionOperation(TEST_USER_ID, {
        ...resumeParameters,
        operationId: "incorrect-operation",
      })
    ).rejects.toThrow();

    expectNoWrites();
  });

  it("rejects an invalid operation ID", async () => {
    await expect(
      getHabitDeletionOperation(TEST_USER_ID, {
        ...resumeParameters,
        operationId: "invalid/operation",
      })
    ).rejects.toThrow();

    expectNoVerification();
    expectNoWrites();
  });

  it("rejects a missing operation", async () => {
    mocks.getDocFromServer.mockResolvedValue(
      missingSnapshot()
    );

    await expect(
      getHabitDeletionOperation(
        TEST_USER_ID,
        resumeParameters
      )
    ).rejects.toBeInstanceOf(
      HabitDeletionLockNotFoundError
    );
  });

  it("does not generate a replacement operation ID", async () => {
    await getHabitDeletionOperation(
      TEST_USER_ID,
      resumeParameters
    );

    expect(mocks.operationId).not.toHaveBeenCalled();

    expect(mocks.runTransaction).not.toHaveBeenCalled();

    expectNoWrites();
  });
});

/* =========================================================
   Progress Retrieval
========================================================= */

describe("getHabitDeletionOperationProgress", () => {
  it("returns initial deletion progress", async () => {
    const result =
      await getHabitDeletionOperationProgress(
        TEST_USER_ID,
        resumeParameters
      );

    expect(result).toEqual({
      habitId: TEST_HABIT_ID,
      operationId: OPERATION_ID,
      phase: "records",
      deletedRecords: 0,
      deletedRevisions: 0,
      totalDeletedDocuments: 0,
    });
  });

  it("returns accumulated deletion progress", async () => {
    mocks.getDocFromServer.mockResolvedValue(
      lockSnapshot(
        createLock({
          phase: "revisions",
          deletedRecords: 100,
          deletedRevisions: 10,
          version: 5,
        })
      )
    );

    const result =
      await getHabitDeletionOperationProgress(
        TEST_USER_ID,
        resumeParameters
      );

    expect(result).toEqual({
      habitId: TEST_HABIT_ID,
      operationId: OPERATION_ID,
      phase: "revisions",
      deletedRecords: 100,
      deletedRevisions: 10,
      totalDeletedDocuments: 110,
    });
  });

  it("does not count the habit before final deletion", async () => {
    mocks.getDocFromServer.mockResolvedValue(
      lockSnapshot(
        createLock({
          phase: "finalizing",
          deletedRecords: 20,
          deletedRevisions: 5,
          version: 5,
        })
      )
    );

    const result =
      await getHabitDeletionOperationProgress(
        TEST_USER_ID,
        resumeParameters
      );

    expect(result.totalDeletedDocuments).toBe(25);
  });

  it("rejects an incorrect operation identity", async () => {
    await expect(
      getHabitDeletionOperationProgress(
        TEST_USER_ID,
        {
          ...resumeParameters,
          operationId: "incorrect-operation",
        }
      )
    ).rejects.toThrow();
  });

  it("does not modify persisted progress", async () => {
    await getHabitDeletionOperationProgress(
      TEST_USER_ID,
      resumeParameters
    );

    expect(mocks.runTransaction).not.toHaveBeenCalled();

    expectNoWrites();
  });
});