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
  HabitDeletionIntegrityError,
} from "@/features/habits/utils/deletion";

import {
  RequestCancelledError,
} from "@/lib/utils/requestCancellation";

import type {
  HabitDeletionLock,
} from "@/types/habitDeletion";

/* =========================================================
   Firestore mocks
========================================================= */

const mocks = vi.hoisted(() => ({
  getDocsFromServer: vi.fn(),
  getDocFromServer: vi.fn(),
  runTransaction: vi.fn(),

  habitDeletionLocksCollection: vi.fn(),
  habitDeletionLockDocument: vi.fn(),

  collectionReference: {
    path: "users/test-user-001/habitDeletionLocks",
  },
}));

vi.mock("@/lib/firebase/client", () => ({
  db: {},
}));

vi.mock("firebase/firestore", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("firebase/firestore")
    >();

  return {
    ...actual,

    getDocsFromServer:
      mocks.getDocsFromServer,

    getDocFromServer:
      mocks.getDocFromServer,

    runTransaction:
      mocks.runTransaction,
  };
});

vi.mock("@/lib/firebase/habitDeletionReferences", () => ({
  habitDeletionLocksCollection:
    mocks.habitDeletionLocksCollection,

  habitDeletionLockDocument:
    mocks.habitDeletionLockDocument,
}));

import {
  listHabitDeletionLocks,
} from "./habitDeletionService";

/* =========================================================
   Test configuration
========================================================= */

const LOCK_TIMESTAMP =
  "2026-12-04T12:00:00.000Z";

const OPERATION_ID =
  "test-deletion-operation-001";

/* =========================================================
   Test helpers
========================================================= */

function createLock(
  habitId = TEST_HABIT_ID,
  overrides: Partial<HabitDeletionLock> = {}
): HabitDeletionLock {
  const habit = createTestHabit({
    id: habitId,
  });

  return {
    ...createHabitDeletionLock({
      habit,

      expectation: {
        version: habit.version,
        createdAt: habit.createdAt,
      },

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

function querySnapshot(
  documents: ReturnType<typeof lockSnapshot>[] = []
) {
  return {
    docs: documents,
    size: documents.length,
    empty: documents.length === 0,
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

/* =========================================================
   Setup
========================================================= */

beforeEach(() => {
  vi.resetAllMocks();

  mocks.habitDeletionLocksCollection
    .mockReturnValue(
      mocks.collectionReference
    );

  mocks.getDocsFromServer
    .mockResolvedValue(
      querySnapshot()
    );
});

/* =========================================================
   Successful retrieval
========================================================= */

describe("listHabitDeletionLocks retrieval", () => {
  it("returns an empty array when no locks exist", async () => {
    await expect(
      listHabitDeletionLocks(TEST_USER_ID)
    ).resolves.toEqual([]);

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(1);
  });

  it("retrieves one existing deletion lock", async () => {
    const lock = createLock();

    mocks.getDocsFromServer
      .mockResolvedValue(
        querySnapshot([
          lockSnapshot(lock),
        ])
      );

    await expect(
      listHabitDeletionLocks(TEST_USER_ID)
    ).resolves.toEqual([lock]);
  });

  it("retrieves multiple deletion locks", async () => {
    const locks = [
      createLock("habit-001"),
      createLock("habit-002"),
      createLock("habit-003"),
    ];

    mocks.getDocsFromServer
      .mockResolvedValue(
        querySnapshot(
          locks.map(lockSnapshot)
        )
      );

    await expect(
      listHabitDeletionLocks(TEST_USER_ID)
    ).resolves.toEqual(locks);

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(1);
  });

  it("retrieves locks in every deletion phase", async () => {
    const locks = [
      createLock("habit-001"),

      createLock("habit-002", {
        phase: "revisions",
        version: 5,
        deletedRecords: 100,
        deletedRevisions: 10,
      }),

      createLock("habit-003", {
        phase: "finalizing",
        version: 8,
        deletedRecords: 200,
        deletedRevisions: 15,
      }),
    ];

    mocks.getDocsFromServer
      .mockResolvedValue(
        querySnapshot(
          locks.map(lockSnapshot)
        )
      );

    await expect(
      listHabitDeletionLocks(TEST_USER_ID)
    ).resolves.toEqual(locks);
  });

  it("uses the account-scoped collection reference", async () => {
    await listHabitDeletionLocks(
      TEST_USER_ID
    );

    expect(
      mocks.habitDeletionLocksCollection
    ).toHaveBeenCalledExactlyOnceWith(
      TEST_USER_ID
    );

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledExactlyOnceWith(
      mocks.collectionReference
    );
  });

  it("does not perform individual document reads or transactions", async () => {
    const locks = Array.from(
      { length: 20 },
      (_, index) =>
        createLock(`habit-${index + 1}`)
    );

    mocks.getDocsFromServer
      .mockResolvedValue(
        querySnapshot(
          locks.map(lockSnapshot)
        )
      );

    const result =
      await listHabitDeletionLocks(
        TEST_USER_ID
      );

    expect(result).toHaveLength(20);

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.getDocFromServer
    ).not.toHaveBeenCalled();

    expect(
      mocks.habitDeletionLockDocument
    ).not.toHaveBeenCalled();

    expect(
      mocks.runTransaction
    ).not.toHaveBeenCalled();
  });

  it("retrieves 130 locks through one collection request", async () => {
    const locks = Array.from(
      { length: 130 },
      (_, index) =>
        createLock(`habit-${index + 1}`)
    );

    mocks.getDocsFromServer
      .mockResolvedValue(
        querySnapshot(
          locks.map(lockSnapshot)
        )
      );

    const result =
      await listHabitDeletionLocks(
        TEST_USER_ID
      );

    expect(result).toEqual(locks);

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(1);

    expect(
      new Set(
        result.map(
          (lock) => lock.habitId
        )
      ).size
    ).toBe(130);
  });
});

/* =========================================================
   User identity validation
========================================================= */

describe("listHabitDeletionLocks user validation", () => {
  it.each([
    "",
    "invalid/user",
  ])(
    "rejects invalid user ID: %s",
    async (uid) => {
      await expect(
        listHabitDeletionLocks(uid)
      ).rejects.toThrow();

      expect(
        mocks.habitDeletionLocksCollection
      ).not.toHaveBeenCalled();

      expect(
        mocks.getDocsFromServer
      ).not.toHaveBeenCalled();
    }
  );

  it("rejects a lock belonging to another user", async () => {
    const lock = createLock(
      TEST_HABIT_ID,
      {
        userId: "another-user",
      }
    );

    mocks.getDocsFromServer
      .mockResolvedValue(
        querySnapshot([
          lockSnapshot(lock),
        ])
      );

    await expect(
      listHabitDeletionLocks(TEST_USER_ID)
    ).rejects.toBeInstanceOf(
      HabitDeletionIntegrityError
    );
  });

  it("rejects a mixed-ownership collection instead of returning partial results", async () => {
    mocks.getDocsFromServer
      .mockResolvedValue(
        querySnapshot([
          lockSnapshot(
            createLock("habit-001")
          ),

          lockSnapshot(
            createLock("habit-002", {
              userId: "another-user",
            })
          ),
        ])
      );

    await expect(
      listHabitDeletionLocks(TEST_USER_ID)
    ).rejects.toBeInstanceOf(
      HabitDeletionIntegrityError
    );
  });
});

/* =========================================================
   Document integrity
========================================================= */

describe("listHabitDeletionLocks integrity", () => {
  it("rejects a mismatched document identifier", async () => {
    const document = {
      ...lockSnapshot(),

      id: "incorrect-document-id",
    };

    mocks.getDocsFromServer
      .mockResolvedValue(
        querySnapshot([document])
      );

    await expect(
      listHabitDeletionLocks(TEST_USER_ID)
    ).rejects.toBeInstanceOf(
      HabitDeletionIntegrityError
    );
  });

  it("rejects a mismatched habit identifier", async () => {
    const lock = createLock(
      TEST_HABIT_ID,
      {
        habitId: "another-habit",
      }
    );

    mocks.getDocsFromServer
      .mockResolvedValue(
        querySnapshot([
          lockSnapshot(lock),
        ])
      );

    await expect(
      listHabitDeletionLocks(TEST_USER_ID)
    ).rejects.toThrow();
  });

  it("rejects an invalid lock version", async () => {
    const lock = createLock(
      TEST_HABIT_ID,
      {
        version: 0,
      }
    );

    mocks.getDocsFromServer
      .mockResolvedValue(
        querySnapshot([
          lockSnapshot(lock),
        ])
      );

    await expect(
      listHabitDeletionLocks(TEST_USER_ID)
    ).rejects.toThrow();
  });

  it("rejects invalid Firestore timestamps", async () => {
    const document = lockSnapshot();

    mocks.getDocsFromServer
      .mockResolvedValue({
        docs: [
          {
            ...document,

            data: () => ({
              ...document.data(),

              createdAt:
                "2026-12-04T12:00:00.000Z",
            }),
          },
        ],
      });

    await expect(
      listHabitDeletionLocks(TEST_USER_ID)
    ).rejects.toBeInstanceOf(
      HabitDeletionIntegrityError
    );
  });

  it("rejects a missing document snapshot", async () => {
    mocks.getDocsFromServer
      .mockResolvedValue({
        docs: [
          {
            id: TEST_HABIT_ID,

            exists: () => false,

            data: () => undefined,
          },
        ],
      });

    await expect(
      listHabitDeletionLocks(TEST_USER_ID)
    ).rejects.toBeInstanceOf(
      HabitDeletionIntegrityError
    );
  });

  it("rejects duplicate habit deletion locks", async () => {
    const lock = createLock();

    mocks.getDocsFromServer
      .mockResolvedValue(
        querySnapshot([
          lockSnapshot(lock),
          lockSnapshot(lock),
        ])
      );

    await expect(
      listHabitDeletionLocks(TEST_USER_ID)
    ).rejects.toThrow(
      "Duplicate habit deletion locks were returned."
    );
  });

  it("rejects an invalid later document without returning valid earlier locks", async () => {
    const validDocument =
      lockSnapshot(
        createLock("habit-001")
      );

    const invalidDocument = {
      ...lockSnapshot(
        createLock("habit-002")
      ),

      id: "incorrect-document-id",
    };

    mocks.getDocsFromServer
      .mockResolvedValue(
        querySnapshot([
          validDocument,
          invalidDocument,
        ])
      );

    await expect(
      listHabitDeletionLocks(TEST_USER_ID)
    ).rejects.toBeInstanceOf(
      HabitDeletionIntegrityError
    );
  });
});

/* =========================================================
   Cooperative cancellation
========================================================= */

describe("listHabitDeletionLocks cancellation", () => {
  it("does not access Firestore when already cancelled", async () => {
    const controller =
      new AbortController();

    controller.abort();

    await expect(
      listHabitDeletionLocks(
        TEST_USER_ID,
        {
          signal: controller.signal,
        }
      )
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    expect(
      mocks.habitDeletionLocksCollection
    ).not.toHaveBeenCalled();

    expect(
      mocks.getDocsFromServer
    ).not.toHaveBeenCalled();
  });

  it("checks cancellation before starting the collection query", async () => {
    const controller =
      new AbortController();

    mocks.habitDeletionLocksCollection
      .mockImplementationOnce(() => {
        controller.abort();

        return mocks.collectionReference;
      });

    await expect(
      listHabitDeletionLocks(
        TEST_USER_ID,
        {
          signal: controller.signal,
        }
      )
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    expect(
      mocks.getDocsFromServer
    ).not.toHaveBeenCalled();
  });

  it("rejects cancellation during collection retrieval", async () => {
    const controller =
      new AbortController();

    const pending = createDeferred<
      ReturnType<typeof querySnapshot>
    >();

    mocks.getDocsFromServer
      .mockReturnValueOnce(
        pending.promise
      );

    const request =
      listHabitDeletionLocks(
        TEST_USER_ID,
        {
          signal: controller.signal,
        }
      );

    const assertion = expect(
      request
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(1);

    controller.abort();

    pending.resolve(
      querySnapshot([
        lockSnapshot(),
      ])
    );

    await assertion;
  });

  it("does not deserialize documents after retrieval is cancelled", async () => {
    const controller =
      new AbortController();

    const document = lockSnapshot();

    const readData = vi.fn(
      document.data
    );

    mocks.getDocsFromServer
      .mockImplementationOnce(
        async () => {
          controller.abort();

          return {
            docs: [
              {
                ...document,
                data: readData,
              },
            ],
          };
        }
      );

    await expect(
      listHabitDeletionLocks(
        TEST_USER_ID,
        {
          signal: controller.signal,
        }
      )
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    expect(
      readData
    ).not.toHaveBeenCalled();
  });

  it("does not process subsequent documents after cancellation", async () => {
    const controller =
      new AbortController();

    const firstDocument =
      lockSnapshot(
        createLock("habit-001")
      );

    const secondDocument =
      lockSnapshot(
        createLock("habit-002")
      );

    const readSecondDocument =
      vi.fn(secondDocument.data);

    mocks.getDocsFromServer
      .mockResolvedValue({
        docs: [
          {
            ...firstDocument,

            data: () => {
              controller.abort();

              return firstDocument.data();
            },
          },

          {
            ...secondDocument,

            data: readSecondDocument,
          },
        ],
      });

    await expect(
      listHabitDeletionLocks(
        TEST_USER_ID,
        {
          signal: controller.signal,
        }
      )
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    expect(
      readSecondDocument
    ).not.toHaveBeenCalled();
  });

  it("rejects cancellation before returning the final collection", async () => {
    const controller =
      new AbortController();

    const document = lockSnapshot();

    mocks.getDocsFromServer
      .mockResolvedValue({
        docs: [
          {
            ...document,

            data: () => {
              controller.abort();

              return document.data();
            },
          },
        ],
      });

    await expect(
      listHabitDeletionLocks(
        TEST_USER_ID,
        {
          signal: controller.signal,
        }
      )
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );
  });

  it("returns complete results with an active signal", async () => {
    const controller =
      new AbortController();

    const lock = createLock();

    mocks.getDocsFromServer
      .mockResolvedValue(
        querySnapshot([
          lockSnapshot(lock),
        ])
      );

    await expect(
      listHabitDeletionLocks(
        TEST_USER_ID,
        {
          signal: controller.signal,
        }
      )
    ).resolves.toEqual([lock]);

    expect(
      controller.signal.aborted
    ).toBe(false);
  });
});

/* =========================================================
   Request isolation
========================================================= */

describe("listHabitDeletionLocks request isolation", () => {
  it("cancels one request without affecting another", async () => {
    const firstController =
      new AbortController();

    const secondController =
      new AbortController();

    const pending = createDeferred<
      ReturnType<typeof querySnapshot>
    >();

    const lock = createLock();

    mocks.getDocsFromServer
      .mockReturnValueOnce(
        pending.promise
      )
      .mockResolvedValueOnce(
        querySnapshot([
          lockSnapshot(lock),
        ])
      );

    const firstRequest =
      listHabitDeletionLocks(
        TEST_USER_ID,
        {
          signal: firstController.signal,
        }
      );

    const firstAssertion = expect(
      firstRequest
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    const secondRequest =
      listHabitDeletionLocks(
        TEST_USER_ID,
        {
          signal: secondController.signal,
        }
      );

    firstController.abort();

    pending.resolve(
      querySnapshot([
        lockSnapshot(lock),
      ])
    );

    await Promise.all([
      firstAssertion,

      expect(
        secondRequest
      ).resolves.toEqual([lock]),
    ]);

    expect(
      secondController.signal.aborted
    ).toBe(false);

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(2);
  });
});

/* =========================================================
   Error preservation
========================================================= */

describe("listHabitDeletionLocks error preservation", () => {
  it("preserves genuine Firestore errors", async () => {
    const error = new Error(
      "Firestore temporarily unavailable."
    );

    mocks.getDocsFromServer
      .mockRejectedValueOnce(error);

    await expect(
      listHabitDeletionLocks(TEST_USER_ID)
    ).rejects.toBe(error);
  });

  it("preserves permission errors", async () => {
    const error = Object.assign(
      new Error("Permission denied."),
      {
        code: "permission-denied",
      }
    );

    mocks.getDocsFromServer
      .mockRejectedValueOnce(error);

    await expect(
      listHabitDeletionLocks(TEST_USER_ID)
    ).rejects.toBe(error);
  });
});