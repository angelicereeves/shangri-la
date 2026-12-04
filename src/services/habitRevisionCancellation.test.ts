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

/* =========================================================
   Firestore mocks
========================================================= */

const mocks = vi.hoisted(() => ({
  getDocFromServer: vi.fn(),
  getDocsFromServer: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
  orderBy: vi.fn(),
  limit: vi.fn(),
  startAfter: vi.fn(),
  habitDocument: vi.fn(),
  habitRevisionDocument: vi.fn(),
  habitRevisionsCollection: vi.fn(),
  deserializeHabit: vi.fn(),
  deserializeHabitRevision: vi.fn(),
}));

vi.mock("firebase/firestore", () => ({
  getDocFromServer: mocks.getDocFromServer,
  getDocsFromServer: mocks.getDocsFromServer,
  query: mocks.query,
  where: mocks.where,
  orderBy: mocks.orderBy,
  limit: mocks.limit,
  startAfter: mocks.startAfter,
}));

vi.mock("@/lib/firebase/habitReferences", () => ({
  habitDocument: mocks.habitDocument,
  habitRevisionDocument: mocks.habitRevisionDocument,
  habitRevisionsCollection:
    mocks.habitRevisionsCollection,
}));

vi.mock("@/lib/firebase/habitSerialization", () => ({
  deserializeHabit: mocks.deserializeHabit,
  deserializeHabitRevision:
    mocks.deserializeHabitRevision,
}));

/* =========================================================
   Production functions
========================================================= */

import {
  getHabitRevisionsPage,
  listHabitRevisions,
  getValidatedHabitRevisionHistory,
  getLatestSavedHabitRevision,
  getEffectiveHabitRevision,
  getCurrentEffectiveHabitRevision,
  HabitRevisionReadConflictError,
  HabitRevisionIntegrityError,
} from "./habitRevisionService";

import {
  RequestCancelledError,
} from "@/lib/utils/requestCancellation";

import { HABIT_LIMITS } from "@/config/habits";

import {
  createTestHabit,
  createTestHabitRevision,
  TEST_USER_ID,
  TEST_HABIT_ID,
  TEST_REVISION_ID,
  TEST_TODAY,
} from "@/features/habits/testing/fixtures";

/* =========================================================
   Snapshot fixtures
========================================================= */

function getCollectionPath(
  userId: string = TEST_USER_ID
): string {
  return `users/${userId}/habitRevisions`;
}

function createHabitSnapshot(
  habit: Habit = createTestHabit()
) {
  return {
    id: habit.id,

    exists: () => true,

    data: () => habit,
  };
}

function createRevisionSnapshot(
  revision: HabitRevision
) {
  return {
    id: revision.id,

    exists: () => true,

    data: () => revision,

    ref: {
      parent: {
        path: getCollectionPath(
          revision.userId
        ),
      },
    },
  };
}

function createQuerySnapshot(
  revisions: readonly HabitRevision[]
) {
  return {
    docs: revisions.map(
      createRevisionSnapshot
    ),
  };
}

function createRevisions(
  count: number
): HabitRevision[] {
  return Array.from(
    { length: count },
    (_, index) =>
      createTestHabitRevision({
        id:
          index === 0
            ? TEST_REVISION_ID
            : `revision-${index + 1}`,

        revisionNumber: index + 1,
      })
  );
}

/* =========================================================
   Controlled asynchronous responses
========================================================= */

function createDeferred<T>() {
  let resolve!: (
    value: T | PromiseLike<T>
  ) => void;

  let reject!: (
    reason?: unknown
  ) => void;

  const promise = new Promise<T>(
    (resolvePromise, rejectPromise) => {
      resolve = resolvePromise;
      reject = rejectPromise;
    }
  );

  return {
    promise,
    resolve,
    reject,
  };
}

/* =========================================================
   Default mock configuration
========================================================= */

beforeEach(() => {
  vi.resetAllMocks();

  mocks.habitDocument.mockImplementation(
    (userId: string, habitId: string) => ({
      id: habitId,
      path: `users/${userId}/habits/${habitId}`,
    })
  );

  mocks.habitRevisionDocument.mockImplementation(
    (userId: string, revisionId: string) => ({
      id: revisionId,
      path:
        `${getCollectionPath(userId)}/` +
        revisionId,
    })
  );

  mocks.habitRevisionsCollection.mockImplementation(
    (userId: string) => ({
      path: getCollectionPath(userId),
    })
  );

  mocks.where.mockImplementation(
    (...args: unknown[]) => ({
      type: "where",
      args,
    })
  );

  mocks.orderBy.mockImplementation(
    (...args: unknown[]) => ({
      type: "orderBy",
      args,
    })
  );

  mocks.limit.mockImplementation(
    (count: number) => ({
      type: "limit",
      count,
    })
  );

  mocks.startAfter.mockImplementation(
    (cursor: unknown) => ({
      type: "startAfter",
      cursor,
    })
  );

  mocks.query.mockImplementation(
    (
      reference: unknown,
      ...constraints: unknown[]
    ) => ({
      reference,
      constraints,
    })
  );

  mocks.deserializeHabit.mockImplementation(
    (
      snapshot: ReturnType<
        typeof createHabitSnapshot
      >
    ) => snapshot.data()
  );

  mocks.deserializeHabitRevision.mockImplementation(
    (
      snapshot: ReturnType<
        typeof createRevisionSnapshot
      >
    ) => snapshot.data()
  );

  mocks.getDocFromServer.mockResolvedValue(
    createHabitSnapshot()
  );

  mocks.getDocsFromServer.mockResolvedValue(
    createQuerySnapshot([
      createTestHabitRevision(),
    ])
  );
});

/* =========================================================
   Cancellation before retrieval
========================================================= */

describe("Revision cancellation before retrieval", () => {
  it("rejects a cancelled revision page before querying Firestore", async () => {
    const controller = new AbortController();

    controller.abort();

    await expect(
      getHabitRevisionsPage(
        TEST_USER_ID,
        TEST_HABIT_ID,
        HABIT_LIMITS.PAGE_SIZE,
        null,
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

    expect(
      mocks.query
    ).not.toHaveBeenCalled();
  });

  it("rejects cancelled complete revision retrieval before querying Firestore", async () => {
    const controller = new AbortController();

    controller.abort();

    await expect(
      listHabitRevisions(
        TEST_USER_ID,
        TEST_HABIT_ID,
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

  it("rejects cancelled validated retrieval before reading the parent habit", async () => {
    const controller = new AbortController();

    controller.abort();

    await expect(
      getValidatedHabitRevisionHistory(
        TEST_USER_ID,
        TEST_HABIT_ID,
        {
          signal: controller.signal,
        }
      )
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    expect(
      mocks.getDocFromServer
    ).not.toHaveBeenCalled();

    expect(
      mocks.getDocsFromServer
    ).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Revision pagination cancellation
========================================================= */

describe("Revision pagination cancellation", () => {
  it("discards a revision page when cancellation occurs during its query", async () => {
    const controller = new AbortController();

    mocks.getDocsFromServer.mockImplementationOnce(
      async () => {
        controller.abort();

        return createQuerySnapshot([
          createTestHabitRevision(),
        ]);
      }
    );

    await expect(
      getHabitRevisionsPage(
        TEST_USER_ID,
        TEST_HABIT_ID,
        HABIT_LIMITS.PAGE_SIZE,
        null,
        {
          signal: controller.signal,
        }
      )
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.deserializeHabitRevision
    ).not.toHaveBeenCalled();
  });

  it("does not retrieve a second page after cancellation during the first page", async () => {
    const controller = new AbortController();

    const revisions = createRevisions(
      HABIT_LIMITS.MAX_PAGE_SIZE + 1
    );

    mocks.getDocsFromServer.mockImplementationOnce(
      async () => {
        controller.abort();

        return createQuerySnapshot(
          revisions
        );
      }
    );

    await expect(
      listHabitRevisions(
        TEST_USER_ID,
        TEST_HABIT_ID,
        {
          signal: controller.signal,
        }
      )
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.startAfter
    ).not.toHaveBeenCalled();
  });

  it("does not return partial history after cancellation during the second page", async () => {
    const controller = new AbortController();

    const pageSize =
      HABIT_LIMITS.MAX_PAGE_SIZE;

    const revisions = createRevisions(
      pageSize * 2 + 1
    );

    mocks.getDocsFromServer
      .mockResolvedValueOnce(
        createQuerySnapshot(
          revisions.slice(
            0,
            pageSize + 1
          )
        )
      )
      .mockImplementationOnce(
        async () => {
          controller.abort();

          return createQuerySnapshot(
            revisions.slice(
              pageSize,
              pageSize * 2 + 1
            )
          );
        }
      );

    await expect(
      listHabitRevisions(
        TEST_USER_ID,
        TEST_HABIT_ID,
        {
          signal: controller.signal,
        }
      )
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(2);

    expect(
      mocks.startAfter
    ).toHaveBeenCalledTimes(1);
  });

  it("retrieves complete multi-page history when the signal remains active", async () => {
    const controller = new AbortController();

    const pageSize =
      HABIT_LIMITS.MAX_PAGE_SIZE;

    const revisions = createRevisions(
      pageSize + 5
    );

    mocks.getDocsFromServer
      .mockResolvedValueOnce(
        createQuerySnapshot(
          revisions.slice(
            0,
            pageSize + 1
          )
        )
      )
      .mockResolvedValueOnce(
        createQuerySnapshot(
          revisions.slice(pageSize)
        )
      );

    await expect(
      listHabitRevisions(
        TEST_USER_ID,
        TEST_HABIT_ID,
        {
          signal: controller.signal,
        }
      )
    ).resolves.toEqual(revisions);

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(2);

    expect(
      mocks.startAfter
    ).toHaveBeenCalledTimes(1);

    expect(
      controller.signal.aborted
    ).toBe(false);
  });
});

/* =========================================================
   Validated history cancellation
========================================================= */

describe("Validated revision history cancellation", () => {
  it("does not retrieve revisions after cancellation during the initial parent read", async () => {
    const controller = new AbortController();

    mocks.getDocFromServer.mockImplementationOnce(
      async () => {
        controller.abort();

        return createHabitSnapshot();
      }
    );

    await expect(
      getValidatedHabitRevisionHistory(
        TEST_USER_ID,
        TEST_HABIT_ID,
        {
          signal: controller.signal,
        }
      )
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    expect(
      mocks.getDocFromServer
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.getDocsFromServer
    ).not.toHaveBeenCalled();

    expect(
      mocks.deserializeHabit
    ).not.toHaveBeenCalled();
  });

  it("does not perform the final parent read after cancellation during revision retrieval", async () => {
    const controller = new AbortController();

    mocks.getDocsFromServer.mockImplementationOnce(
      async () => {
        controller.abort();

        return createQuerySnapshot([
          createTestHabitRevision(),
        ]);
      }
    );

    await expect(
      getValidatedHabitRevisionHistory(
        TEST_USER_ID,
        TEST_HABIT_ID,
        {
          signal: controller.signal,
        }
      )
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    expect(
      mocks.getDocFromServer
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(1);
  });

  it("does not return validated history after cancellation during the final parent read", async () => {
    const controller = new AbortController();

    mocks.getDocFromServer
      .mockResolvedValueOnce(
        createHabitSnapshot()
      )
      .mockImplementationOnce(
        async () => {
          controller.abort();

          return createHabitSnapshot();
        }
      );

    await expect(
      getValidatedHabitRevisionHistory(
        TEST_USER_ID,
        TEST_HABIT_ID,
        {
          signal: controller.signal,
        }
      )
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    expect(
      mocks.getDocFromServer
    ).toHaveBeenCalledTimes(2);

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.deserializeHabit
    ).toHaveBeenCalledTimes(1);
  });

  it("returns complete validated history when cancellation does not occur", async () => {
    const controller = new AbortController();

    const revisions = createRevisions(3);

    const habit = createTestHabit({
      currentRevisionId: revisions[2].id,
      version: 3,
    });

    mocks.getDocFromServer.mockResolvedValue(
      createHabitSnapshot(habit)
    );

    mocks.getDocsFromServer.mockResolvedValue(
      createQuerySnapshot(revisions)
    );

    await expect(
      getValidatedHabitRevisionHistory(
        TEST_USER_ID,
        TEST_HABIT_ID,
        {
          signal: controller.signal,
        }
      )
    ).resolves.toEqual(revisions);

    expect(
      mocks.getDocFromServer
    ).toHaveBeenCalledTimes(2);

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(1);
  });

  it("preserves retrieval behavior when no cancellation signal is supplied", async () => {
    await expect(
      getValidatedHabitRevisionHistory(
        TEST_USER_ID,
        TEST_HABIT_ID
      )
    ).resolves.toEqual([
      createTestHabitRevision(),
    ]);

    expect(
      mocks.getDocFromServer
    ).toHaveBeenCalledTimes(2);

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(1);
  });
});

/* =========================================================
   Independent concurrent requests
========================================================= */

describe("Independent revision request cancellation", () => {
  it("cancels one request without affecting another active request", async () => {
    const firstController =
      new AbortController();

    const secondController =
      new AbortController();

    const firstRevision =
      createTestHabitRevision();

    const secondHabitId =
      "another-habit";

    const secondRevision =
      createTestHabitRevision({
        id: "another-revision",
        habitId: secondHabitId,
      });

    const pending = createDeferred<
      ReturnType<typeof createQuerySnapshot>
    >();

    mocks.getDocsFromServer
      .mockReturnValueOnce(
        pending.promise
      )
      .mockResolvedValueOnce(
        createQuerySnapshot([
          secondRevision,
        ])
      );

    const firstRequest =
      listHabitRevisions(
        TEST_USER_ID,
        TEST_HABIT_ID,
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
      listHabitRevisions(
        TEST_USER_ID,
        secondHabitId,
        {
          signal: secondController.signal,
        }
      );

    firstController.abort();

    pending.resolve(
      createQuerySnapshot([
        firstRevision,
      ])
    );

    await Promise.all([
      firstAssertion,

      expect(secondRequest).resolves.toEqual([
        secondRevision,
      ]),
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
   Convenience function cancellation
========================================================= */

describe("Revision convenience function cancellation", () => {
  it("forwards cancellation through latest saved revision retrieval", async () => {
    const controller = new AbortController();

    mocks.getDocFromServer.mockImplementationOnce(
      async () => {
        controller.abort();

        return createHabitSnapshot();
      }
    );

    await expect(
      getLatestSavedHabitRevision(
        TEST_USER_ID,
        TEST_HABIT_ID,
        {
          signal: controller.signal,
        }
      )
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    expect(
      mocks.getDocFromServer
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.getDocsFromServer
    ).not.toHaveBeenCalled();
  });

  it("forwards cancellation through effective revision retrieval", async () => {
    const controller = new AbortController();

    mocks.getDocFromServer.mockImplementationOnce(
      async () => {
        controller.abort();

        return createHabitSnapshot();
      }
    );

    await expect(
      getEffectiveHabitRevision(
        TEST_USER_ID,
        TEST_HABIT_ID,
        TEST_TODAY,
        {
          signal: controller.signal,
        }
      )
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    expect(
      mocks.getDocFromServer
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.getDocsFromServer
    ).not.toHaveBeenCalled();
  });

  it("forwards cancellation through current effective revision retrieval", async () => {
    const controller = new AbortController();

    mocks.getDocFromServer.mockImplementationOnce(
      async () => {
        controller.abort();

        return createHabitSnapshot();
      }
    );

    await expect(
      getCurrentEffectiveHabitRevision(
        TEST_USER_ID,
        TEST_HABIT_ID,
        TEST_TODAY,
        {
          signal: controller.signal,
        }
      )
    ).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    expect(
      mocks.getDocFromServer
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.getDocsFromServer
    ).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Error and integrity preservation
========================================================= */

describe("Revision cancellation error preservation", () => {
  it("preserves concurrent configuration conflicts when the signal remains active", async () => {
    const controller = new AbortController();

    const initialHabit = createTestHabit();

    const updatedHabit = createTestHabit({
      version: 2,
      currentRevisionId: "revision-002",
    });

    mocks.getDocFromServer
      .mockResolvedValueOnce(
        createHabitSnapshot(initialHabit)
      )
      .mockResolvedValueOnce(
        createHabitSnapshot(updatedHabit)
      );

    await expect(
      getValidatedHabitRevisionHistory(
        TEST_USER_ID,
        TEST_HABIT_ID,
        {
          signal: controller.signal,
        }
      )
    ).rejects.toBeInstanceOf(
      HabitRevisionReadConflictError
    );

    expect(
      controller.signal.aborted
    ).toBe(false);

    expect(
      mocks.getDocFromServer
    ).toHaveBeenCalledTimes(2);
  });

  it("preserves historical integrity failures when the signal remains active", async () => {
    const controller = new AbortController();

    mocks.getDocsFromServer.mockResolvedValueOnce(
      createQuerySnapshot([])
    );

    await expect(
      getValidatedHabitRevisionHistory(
        TEST_USER_ID,
        TEST_HABIT_ID,
        {
          signal: controller.signal,
        }
      )
    ).rejects.toBeInstanceOf(
      HabitRevisionIntegrityError
    );

    expect(
      controller.signal.aborted
    ).toBe(false);

    expect(
      mocks.getDocFromServer
    ).toHaveBeenCalledTimes(2);
  });

  it("preserves genuine Firestore failures without performing unnecessary parent reads", async () => {
    const controller = new AbortController();

    const error = new Error(
      "Firestore temporarily unavailable."
    );

    mocks.getDocsFromServer.mockRejectedValueOnce(
      error
    );

    await expect(
      getValidatedHabitRevisionHistory(
        TEST_USER_ID,
        TEST_HABIT_ID,
        {
          signal: controller.signal,
        }
      )
    ).rejects.toBe(error);

    expect(
      mocks.getDocFromServer
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(1);

    expect(
      controller.signal.aborted
    ).toBe(false);
  });
});