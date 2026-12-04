import {
  describe,
  expect,
  it,
} from "vitest";

import {
  HABIT_DELETION_LIMITS,
} from "@/config/habitDeletion";

import {
  habitDeletionLockSchema,
  habitDeletionExpectationSchema,
  habitDeletionCounterSchema,
  habitDeletionBatchSizeSchema,
  beginHabitDeletionSchema,
  resumeHabitDeletionSchema,
} from "@/lib/validation/habitDeletion";

import {
  createTestHabit,
  TEST_HABIT_ID,
  TEST_USER_ID,
} from "@/features/habits/testing/fixtures";

import {
  HabitDeletionConflictError,
  HabitDeletionIntegrityError,
  HabitDeletionInProgressError,
  HabitDeletionPhaseError,
  getHabitDeletionExpectation,
  assertHabitDeletionExpectation,
  assertHabitDeletionLockOwnership,
  assertHabitDeletionOperation,
  assertHabitDeletionLockVersion,
  assertHabitDeletionLockExpectation,
  assertHabitNotBeingDeleted,
  createHabitDeletionLock,
  getNextHabitDeletionPhase,
  isHabitDeletionCleanupPhase,
  isHabitDeletionReadyToFinalize,
  applyHabitDeletionBatch,
  advanceHabitDeletionPhase,
  getHabitDeletionProgress,
  assertHabitDeletionCanFinalize,
  buildHabitPermanentDeletionResult,
} from "./deletion";

import type {
  HabitDeletionLock,
  HabitDeletionPhase,
} from "@/types/habitDeletion";

/* =========================================================
   Constants
========================================================= */

const OPERATION_ID = "deletion-operation-001";

const TIMESTAMP = "2026-12-04T10:00:00.000Z";

const LATER_TIMESTAMP = "2026-12-04T10:01:00.000Z";

const EARLIER_TIMESTAMP = "2026-12-04T09:59:00.000Z";

/* =========================================================
   Fixtures
========================================================= */

function createLock(
  overrides: Partial<HabitDeletionLock> = {}
): HabitDeletionLock {
  const habit = createTestHabit();

  const lock = createHabitDeletionLock({
    habit,

    expectation: getHabitDeletionExpectation(habit),

    operationId: OPERATION_ID,

    timestamp: TIMESTAMP,
  });

  return {
    ...lock,
    ...overrides,
  };
}

function createRevisionPhaseLock(
  overrides: Partial<HabitDeletionLock> = {}
): HabitDeletionLock {
  return createLock({
    phase: "revisions",

    deletedRecords: 50,

    version: 3,

    ...overrides,
  });
}

function createFinalizingLock(
  overrides: Partial<HabitDeletionLock> = {}
): HabitDeletionLock {
  return createLock({
    phase: "finalizing",

    deletedRecords: 50,

    deletedRevisions: 5,

    version: 5,

    ...overrides,
  });
}

function applyBatch(
  lock: HabitDeletionLock,
  deletedCount: number
): HabitDeletionLock {
  return applyHabitDeletionBatch({
    lock,

    expectedVersion: lock.version,

    operationId: lock.operationId,

    deletedCount,

    timestamp: LATER_TIMESTAMP,
  });
}

function advancePhase(
  lock: HabitDeletionLock,
  remainingDocuments = 0
): HabitDeletionLock {
  return advanceHabitDeletionPhase({
    lock,

    expectedVersion: lock.version,

    operationId: lock.operationId,

    remainingDocuments,

    timestamp: LATER_TIMESTAMP,
  });
}

function createFinalizationInput(
  lock = createFinalizingLock()
) {
  return {
    habit: createTestHabit(),

    lock,

    expectedVersion: lock.version,

    operationId: lock.operationId,

    remainingRecords: 0,

    remainingRevisions: 0,
  };
}

/* =========================================================
   Deletion Counter Validation
========================================================= */

describe("habitDeletionCounterSchema", () => {
  it.each([
    0,
    1,
    50,
    100,
    1000000,
    Number.MAX_SAFE_INTEGER,
  ])("accepts a valid counter: %s", (value) => {
    expect(
      habitDeletionCounterSchema.parse(value)
    ).toBe(value);
  });

  it.each([
    -1,
    -100,
    0.5,
    NaN,
    Infinity,
    -Infinity,
    Number.MAX_SAFE_INTEGER + 1,
    "10",
    null,
    undefined,
  ])("rejects an invalid counter: %s", (value) => {
    expect(
      habitDeletionCounterSchema.safeParse(value).success
    ).toBe(false);
  });
});

/* =========================================================
   Batch Size Validation
========================================================= */

describe("habitDeletionBatchSizeSchema", () => {
  it.each([
    1,
    10,
    50,
    HABIT_DELETION_LIMITS.MAX_BATCH_SIZE,
  ])("accepts a valid batch size: %s", (value) => {
    expect(
      habitDeletionBatchSizeSchema.parse(value)
    ).toBe(value);
  });

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    HABIT_DELETION_LIMITS.MAX_BATCH_SIZE + 1,
    "50",
    null,
    undefined,
  ])("rejects an invalid batch size: %s", (value) => {
    expect(
      habitDeletionBatchSizeSchema.safeParse(value).success
    ).toBe(false);
  });
});

/* =========================================================
   Expectation Validation
========================================================= */

describe("habitDeletionExpectationSchema", () => {
  it("accepts a valid habit identity", () => {
    const expectation = {
      version: 1,
      createdAt: TIMESTAMP,
    };

    expect(
      habitDeletionExpectationSchema.parse(expectation)
    ).toEqual(expectation);
  });

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
  ])("rejects an invalid version: %s", (version) => {
    expect(
      habitDeletionExpectationSchema.safeParse({
        version,
        createdAt: TIMESTAMP,
      }).success
    ).toBe(false);
  });

  it.each([
    "",
    "invalid",
    "2026-12-04",
    "2026-12-04T10:00:00",
  ])("rejects an invalid timestamp: %s", (createdAt) => {
    expect(
      habitDeletionExpectationSchema.safeParse({
        version: 1,
        createdAt,
      }).success
    ).toBe(false);
  });

  it("rejects unexpected properties", () => {
    expect(
      habitDeletionExpectationSchema.safeParse({
        version: 1,
        createdAt: TIMESTAMP,
        unexpected: true,
      }).success
    ).toBe(false);
  });
});

/* =========================================================
   Begin and Resume Validation
========================================================= */

describe("deletion parameter validation", () => {
  it("accepts valid begin parameters", () => {
    const parameters = {
      habitId: TEST_HABIT_ID,

      expectation: getHabitDeletionExpectation(
        createTestHabit()
      ),
    };

    expect(
      beginHabitDeletionSchema.parse(parameters)
    ).toEqual(parameters);
  });

  it("accepts valid resume parameters", () => {
    const parameters = {
      habitId: TEST_HABIT_ID,

      operationId: OPERATION_ID,
    };

    expect(
      resumeHabitDeletionSchema.parse(parameters)
    ).toEqual(parameters);
  });

  it.each([
    "",
    ".",
    "..",
    "invalid/habit",
    "a".repeat(151),
  ])("rejects an invalid habit ID: %s", (habitId) => {
    expect(
      beginHabitDeletionSchema.safeParse({
        habitId,

        expectation: getHabitDeletionExpectation(
          createTestHabit()
        ),
      }).success
    ).toBe(false);

    expect(
      resumeHabitDeletionSchema.safeParse({
        habitId,
        operationId: OPERATION_ID,
      }).success
    ).toBe(false);
  });

  it.each([
    "",
    ".",
    "..",
    "invalid/operation",
    "a".repeat(151),
  ])("rejects an invalid operation ID: %s", (operationId) => {
    expect(
      resumeHabitDeletionSchema.safeParse({
        habitId: TEST_HABIT_ID,
        operationId,
      }).success
    ).toBe(false);
  });

  it("rejects missing begin expectations", () => {
    expect(
      beginHabitDeletionSchema.safeParse({
        habitId: TEST_HABIT_ID,
      }).success
    ).toBe(false);
  });

  it("rejects missing resume operation IDs", () => {
    expect(
      resumeHabitDeletionSchema.safeParse({
        habitId: TEST_HABIT_ID,
      }).success
    ).toBe(false);
  });
});

/* =========================================================
   Lock Schema
========================================================= */

describe("habitDeletionLockSchema", () => {
  it("accepts a valid initial lock", () => {
    const lock = createLock();

    expect(
      habitDeletionLockSchema.parse(lock)
    ).toEqual(lock);
  });

  it("accepts a valid revision cleanup lock", () => {
    const lock = createRevisionPhaseLock();

    expect(
      habitDeletionLockSchema.parse(lock)
    ).toEqual(lock);
  });

  it("accepts a valid finalizing lock", () => {
    const lock = createFinalizingLock();

    expect(
      habitDeletionLockSchema.parse(lock)
    ).toEqual(lock);
  });

  it("rejects mismatched lock and habit IDs", () => {
    expect(
      habitDeletionLockSchema.safeParse(
        createLock({
          id: "another-habit",
        })
      ).success
    ).toBe(false);
  });

  it("rejects revision deletions during record cleanup", () => {
    expect(
      habitDeletionLockSchema.safeParse(
        createLock({
          version: 2,
          deletedRevisions: 1,
        })
      ).success
    ).toBe(false);
  });

  it("rejects a new lock with deleted records", () => {
    expect(
      habitDeletionLockSchema.safeParse(
        createLock({
          deletedRecords: 1,
        })
      ).success
    ).toBe(false);
  });

  it("rejects a new lock in the revisions phase", () => {
    expect(
      habitDeletionLockSchema.safeParse(
        createLock({
          phase: "revisions",
        })
      ).success
    ).toBe(false);
  });

  it("rejects a new lock in the finalizing phase", () => {
    expect(
      habitDeletionLockSchema.safeParse(
        createLock({
          phase: "finalizing",
        })
      ).success
    ).toBe(false);
  });

  it("rejects combined counter overflow", () => {
    expect(
      habitDeletionLockSchema.safeParse(
        createFinalizingLock({
          deletedRecords: Number.MAX_SAFE_INTEGER,
          deletedRevisions: 1,
        })
      ).success
    ).toBe(false);
  });

  it("reserves counter capacity for the parent habit", () => {
    expect(
      habitDeletionLockSchema.safeParse(
        createFinalizingLock({
          deletedRecords: Number.MAX_SAFE_INTEGER,
          deletedRevisions: 0,
        })
      ).success
    ).toBe(false);
  });

  it("rejects a lock created before its habit", () => {
    expect(
      habitDeletionLockSchema.safeParse(
        createLock({
          habitCreatedAt: LATER_TIMESTAMP,
        })
      ).success
    ).toBe(false);
  });

  it("rejects an update timestamp before lock creation", () => {
    expect(
      habitDeletionLockSchema.safeParse(
        createLock({
          updatedAt: EARLIER_TIMESTAMP,
        })
      ).success
    ).toBe(false);
  });

  it("rejects unknown properties", () => {
    expect(
      habitDeletionLockSchema.safeParse({
        ...createLock(),
        unexpected: true,
      }).success
    ).toBe(false);
  });

  it.each([
    "pending",
    "completed",
    "cancelled",
    "failed",
    "",
  ])("rejects an unsupported phase: %s", (phase) => {
    expect(
      habitDeletionLockSchema.safeParse({
        ...createLock(),
        phase,
      }).success
    ).toBe(false);
  });
});

/* =========================================================
   Habit Identity
========================================================= */

describe("getHabitDeletionExpectation", () => {
  it("extracts the version and creation timestamp", () => {
    const habit = createTestHabit();

    expect(
      getHabitDeletionExpectation(habit)
    ).toEqual({
      version: habit.version,
      createdAt: habit.createdAt,
    });
  });

  it("supports a habit with a higher version", () => {
    const habit = createTestHabit({
      version: 20,
    });

    expect(
      getHabitDeletionExpectation(habit).version
    ).toBe(20);
  });

  it("rejects an invalid habit", () => {
    expect(() =>
      getHabitDeletionExpectation(
        createTestHabit({
          version: 0,
        })
      )
    ).toThrow();
  });
});

describe("assertHabitDeletionExpectation", () => {
  it("accepts a matching identity", () => {
    const habit = createTestHabit();

    expect(() =>
      assertHabitDeletionExpectation(
        habit,
        getHabitDeletionExpectation(habit)
      )
    ).not.toThrow();
  });

  it("rejects a stale version", () => {
    const habit = createTestHabit({
      version: 2,
    });

    expect(() =>
      assertHabitDeletionExpectation(habit, {
        version: 1,
        createdAt: habit.createdAt,
      })
    ).toThrow(HabitDeletionConflictError);
  });

  it("rejects a newer expected version", () => {
    const habit = createTestHabit();

    expect(() =>
      assertHabitDeletionExpectation(habit, {
        version: 2,
        createdAt: habit.createdAt,
      })
    ).toThrow(HabitDeletionConflictError);
  });

  it("rejects a recreated habit with the same version", () => {
    const habit = createTestHabit();

    expect(() =>
      assertHabitDeletionExpectation(habit, {
        version: habit.version,
        createdAt: TIMESTAMP,
      })
    ).toThrow(HabitDeletionConflictError);
  });
});

/* =========================================================
   Initial Lock Creation
========================================================= */

describe("createHabitDeletionLock", () => {
  it("creates the expected initial lock", () => {
    const habit = createTestHabit();

    const lock = createHabitDeletionLock({
      habit,

      expectation: getHabitDeletionExpectation(habit),

      operationId: OPERATION_ID,

      timestamp: TIMESTAMP,
    });

    expect(lock).toEqual({
      id: habit.id,

      userId: habit.userId,

      habitId: habit.id,

      operationId: OPERATION_ID,

      habitVersion: habit.version,

      habitCreatedAt: habit.createdAt,

      phase: "records",

      deletedRecords: 0,

      deletedRevisions: 0,

      version: 1,

      createdAt: TIMESTAMP,

      updatedAt: TIMESTAMP,
    });
  });

  it.each([
    "active",
    "paused",
    "archived",
  ] as const)(
    "supports deleting a %s habit",
    (status) => {
      const habit = createTestHabit({ status });

      const lock = createHabitDeletionLock({
        habit,

        expectation: getHabitDeletionExpectation(habit),

        operationId: OPERATION_ID,

        timestamp: TIMESTAMP,
      });

      expect(lock.habitId).toBe(habit.id);
      expect(lock.phase).toBe("records");
    }
  );

  it("preserves the habit's current version", () => {
    const habit = createTestHabit({
      version: 15,
    });

    const lock = createHabitDeletionLock({
      habit,

      expectation: getHabitDeletionExpectation(habit),

      operationId: OPERATION_ID,

      timestamp: TIMESTAMP,
    });

    expect(lock.habitVersion).toBe(15);
    expect(lock.version).toBe(1);
  });

  it("does not modify the source habit", () => {
    const habit = createTestHabit();

    const original = structuredClone(habit);

    createHabitDeletionLock({
      habit,

      expectation: getHabitDeletionExpectation(habit),

      operationId: OPERATION_ID,

      timestamp: TIMESTAMP,
    });

    expect(habit).toEqual(original);
  });

  it("rejects stale habit expectations", () => {
    const habit = createTestHabit({
      version: 2,
    });

    expect(() =>
      createHabitDeletionLock({
        habit,

        expectation: {
          version: 1,
          createdAt: habit.createdAt,
        },

        operationId: OPERATION_ID,

        timestamp: TIMESTAMP,
      })
    ).toThrow(HabitDeletionConflictError);
  });

  it("rejects invalid operation IDs", () => {
    const habit = createTestHabit();

    expect(() =>
      createHabitDeletionLock({
        habit,

        expectation: getHabitDeletionExpectation(habit),

        operationId: "invalid/operation",

        timestamp: TIMESTAMP,
      })
    ).toThrow();
  });

  it("rejects invalid timestamps", () => {
    const habit = createTestHabit();

    expect(() =>
      createHabitDeletionLock({
        habit,

        expectation: getHabitDeletionExpectation(habit),

        operationId: OPERATION_ID,

        timestamp: "invalid",
      })
    ).toThrow();
  });
});

/* =========================================================
   Ownership
========================================================= */

describe("assertHabitDeletionLockOwnership", () => {
  it("accepts a matching habit and lock", () => {
    expect(() =>
      assertHabitDeletionLockOwnership(
        createLock(),
        createTestHabit()
      )
    ).not.toThrow();
  });

  it("rejects a different habit", () => {
    expect(() =>
      assertHabitDeletionLockOwnership(
        createLock(),

        createTestHabit({
          id: "another-habit",
        })
      )
    ).toThrow(HabitDeletionIntegrityError);
  });

  it("rejects a different owner", () => {
    expect(() =>
      assertHabitDeletionLockOwnership(
        createLock(),

        createTestHabit({
          userId: "another-user",
        })
      )
    ).toThrow(HabitDeletionIntegrityError);
  });

  it("rejects a changed habit version", () => {
    expect(() =>
      assertHabitDeletionLockOwnership(
        createLock(),

        createTestHabit({
          version: 2,
        })
      )
    ).toThrow(HabitDeletionConflictError);
  });

  it("rejects a recreated habit", () => {
    expect(() =>
      assertHabitDeletionLockOwnership(
        createLock(),

        createTestHabit({
          createdAt: TIMESTAMP,
          updatedAt: TIMESTAMP,
        })
      )
    ).toThrow(HabitDeletionConflictError);
  });
});

/* =========================================================
   Operation Identity and Concurrency
========================================================= */

describe("assertHabitDeletionOperation", () => {
  it("accepts the current operation", () => {
    expect(() =>
      assertHabitDeletionOperation(
        createLock(),
        OPERATION_ID
      )
    ).not.toThrow();
  });

  it("rejects an outdated operation", () => {
    expect(() =>
      assertHabitDeletionOperation(
        createLock(),
        "another-operation"
      )
    ).toThrow(HabitDeletionConflictError);
  });

  it("rejects malformed operation IDs", () => {
    expect(() =>
      assertHabitDeletionOperation(
        createLock(),
        "invalid/operation"
      )
    ).toThrow();
  });
});

describe("assertHabitDeletionLockVersion", () => {
  it("accepts the current version", () => {
    expect(() =>
      assertHabitDeletionLockVersion(
        createLock(),
        1
      )
    ).not.toThrow();
  });

  it("rejects an outdated version", () => {
    expect(() =>
      assertHabitDeletionLockVersion(
        createRevisionPhaseLock(),
        1
      )
    ).toThrow(HabitDeletionConflictError);
  });

  it("rejects a newer expected version", () => {
    expect(() =>
      assertHabitDeletionLockVersion(
        createLock(),
        2
      )
    ).toThrow(HabitDeletionConflictError);
  });

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
  ])("rejects an invalid expected version: %s", (version) => {
    expect(() =>
      assertHabitDeletionLockVersion(
        createLock(),
        version
      )
    ).toThrow(HabitDeletionIntegrityError);
  });
});

describe("assertHabitDeletionLockExpectation", () => {
  it("accepts matching operation and version", () => {
    const lock = createRevisionPhaseLock();

    expect(() =>
      assertHabitDeletionLockExpectation(
        lock,
        lock.operationId,
        lock.version
      )
    ).not.toThrow();
  });

  it("rejects an incorrect operation", () => {
    const lock = createLock();

    expect(() =>
      assertHabitDeletionLockExpectation(
        lock,
        "another-operation",
        lock.version
      )
    ).toThrow(HabitDeletionConflictError);
  });

  it("rejects an incorrect version", () => {
    const lock = createLock();

    expect(() =>
      assertHabitDeletionLockExpectation(
        lock,
        lock.operationId,
        lock.version + 1
      )
    ).toThrow(HabitDeletionConflictError);
  });
});

/* =========================================================
   Ordinary Mutation Protection
========================================================= */

describe("assertHabitNotBeingDeleted", () => {
  it("allows ordinary mutations when no lock exists", () => {
    expect(() =>
      assertHabitNotBeingDeleted(null)
    ).not.toThrow();
  });

  it.each([
    createLock(),
    createRevisionPhaseLock(),
    createFinalizingLock(),
  ])("blocks ordinary mutations during $phase", (lock) => {
    expect(() =>
      assertHabitNotBeingDeleted(lock)
    ).toThrow(HabitDeletionInProgressError);
  });

  it("includes the habit identity in the error", () => {
    try {
      assertHabitNotBeingDeleted(createLock());

      throw new Error("Expected deletion protection");
    } catch (error) {
      expect(error).toBeInstanceOf(
        HabitDeletionInProgressError
      );

      expect(error).toMatchObject({
        habitId: TEST_HABIT_ID,
      });
    }
  });

  it("fails closed when the lock is malformed", () => {
    expect(() =>
      assertHabitNotBeingDeleted(
        createLock({
          version: 0,
        })
      )
    ).toThrow();
  });
});

/* =========================================================
   Phase Helpers
========================================================= */

describe("deletion phase helpers", () => {
  it("advances records to revisions", () => {
    expect(
      getNextHabitDeletionPhase("records")
    ).toBe("revisions");
  });

  it("advances revisions to finalizing", () => {
    expect(
      getNextHabitDeletionPhase("revisions")
    ).toBe("finalizing");
  });

  it("does not advance beyond finalizing", () => {
    expect(
      getNextHabitDeletionPhase("finalizing")
    ).toBeNull();
  });

  it("rejects an unsupported phase", () => {
    expect(() =>
      getNextHabitDeletionPhase(
        "invalid" as HabitDeletionPhase
      )
    ).toThrow(HabitDeletionIntegrityError);
  });

  it.each([
    "records",
    "revisions",
  ] as const)(
    "recognizes %s as a cleanup phase",
    (phase) => {
      expect(
        isHabitDeletionCleanupPhase(phase)
      ).toBe(true);
    }
  );

  it("does not treat finalization as cleanup", () => {
    expect(
      isHabitDeletionCleanupPhase("finalizing")
    ).toBe(false);
  });

  it("recognizes a finalizing lock", () => {
    expect(
      isHabitDeletionReadyToFinalize(
        createFinalizingLock()
      )
    ).toBe(true);
  });

  it("does not finalize during record cleanup", () => {
    expect(
      isHabitDeletionReadyToFinalize(createLock())
    ).toBe(false);
  });

  it("does not finalize during revision cleanup", () => {
    expect(
      isHabitDeletionReadyToFinalize(
        createRevisionPhaseLock()
      )
    ).toBe(false);
  });
});

/* =========================================================
   Cleanup Batches
========================================================= */

describe("applyHabitDeletionBatch", () => {
  it("increments the record deletion counter", () => {
    const result = applyBatch(
      createLock(),
      50
    );

    expect(result.deletedRecords).toBe(50);
    expect(result.deletedRevisions).toBe(0);
    expect(result.phase).toBe("records");
  });

  it("increments the revision deletion counter", () => {
    const result = applyBatch(
      createRevisionPhaseLock(),
      5
    );

    expect(result.deletedRecords).toBe(50);
    expect(result.deletedRevisions).toBe(5);
    expect(result.phase).toBe("revisions");
  });

  it("accumulates multiple record batches", () => {
    let lock = createLock();

    lock = applyBatch(lock, 50);
    lock = applyBatch(lock, 50);
    lock = applyBatch(lock, 25);

    expect(lock.deletedRecords).toBe(125);
    expect(lock.version).toBe(4);
  });

  it("accumulates multiple revision batches", () => {
    let lock = createRevisionPhaseLock();

    lock = applyBatch(lock, 10);
    lock = applyBatch(lock, 5);

    expect(lock.deletedRecords).toBe(50);
    expect(lock.deletedRevisions).toBe(15);
    expect(lock.version).toBe(5);
  });

  it("increments the lock version exactly once", () => {
    const lock = createLock();

    const result = applyBatch(lock, 50);

    expect(result.version).toBe(
      lock.version + 1
    );
  });

  it("updates the progress timestamp", () => {
    const result = applyBatch(
      createLock(),
      10
    );

    expect(result.updatedAt).toBe(
      LATER_TIMESTAMP
    );
  });

  it("preserves immutable lock identity fields", () => {
    const lock = createLock();

    const result = applyBatch(lock, 10);

    expect(result).toMatchObject({
      id: lock.id,

      userId: lock.userId,

      habitId: lock.habitId,

      operationId: lock.operationId,

      habitVersion: lock.habitVersion,

      habitCreatedAt: lock.habitCreatedAt,

      createdAt: lock.createdAt,
    });
  });

  it("does not mutate the original lock", () => {
    const lock = createLock();

    const original = structuredClone(lock);

    applyBatch(lock, 10);

    expect(lock).toEqual(original);
  });

  it("accepts the maximum batch size", () => {
    const result = applyBatch(
      createLock(),

      HABIT_DELETION_LIMITS.MAX_BATCH_SIZE
    );

    expect(result.deletedRecords).toBe(
      HABIT_DELETION_LIMITS.MAX_BATCH_SIZE
    );
  });

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    HABIT_DELETION_LIMITS.MAX_BATCH_SIZE + 1,
  ])("rejects an invalid deletion count: %s", (count) => {
    expect(() =>
      applyBatch(createLock(), count)
    ).toThrow();
  });

  it("rejects cleanup during finalization", () => {
    expect(() =>
      applyBatch(
        createFinalizingLock(),
        1
      )
    ).toThrow(HabitDeletionPhaseError);
  });

  it("rejects a stale lock version", () => {
    const lock = createRevisionPhaseLock();

    expect(() =>
      applyHabitDeletionBatch({
        lock,

        expectedVersion: 1,

        operationId: OPERATION_ID,

        deletedCount: 5,

        timestamp: LATER_TIMESTAMP,
      })
    ).toThrow(HabitDeletionConflictError);
  });

  it("rejects an outdated operation", () => {
    const lock = createLock();

    expect(() =>
      applyHabitDeletionBatch({
        lock,

        expectedVersion: lock.version,

        operationId: "another-operation",

        deletedCount: 5,

        timestamp: LATER_TIMESTAMP,
      })
    ).toThrow(HabitDeletionConflictError);
  });

  it("rejects a backward progress timestamp", () => {
    const lock = createLock();

    expect(() =>
      applyHabitDeletionBatch({
        lock,

        expectedVersion: lock.version,

        operationId: lock.operationId,

        deletedCount: 5,

        timestamp: EARLIER_TIMESTAMP,
      })
    ).toThrow(HabitDeletionIntegrityError);
  });

  it("rejects malformed progress timestamps", () => {
    const lock = createLock();

    expect(() =>
      applyHabitDeletionBatch({
        lock,

        expectedVersion: lock.version,

        operationId: lock.operationId,

        deletedCount: 5,

        timestamp: "invalid",
      })
    ).toThrow();
  });

  it("rejects counter overflow", () => {
    const lock = createLock({
      version: 2,

      deletedRecords: Number.MAX_SAFE_INTEGER - 1,
    });

    expect(() =>
      applyBatch(lock, 10)
    ).toThrow(HabitDeletionIntegrityError);
  });

  it("rejects combined counter overflow", () => {
    const lock = createRevisionPhaseLock({
      deletedRecords: Number.MAX_SAFE_INTEGER - 10,

      deletedRevisions: 5,
    });

    expect(() =>
      applyBatch(lock, 10)
    ).toThrow();
  });

  it("rejects lock version overflow", () => {
    const lock = createLock({
      version: Number.MAX_SAFE_INTEGER,
    });

    expect(() =>
      applyBatch(lock, 1)
    ).toThrow(HabitDeletionIntegrityError);
  });
});

/* =========================================================
   Phase Advancement
========================================================= */

describe("advanceHabitDeletionPhase", () => {
  it("advances record cleanup to revision cleanup", () => {
    const result = advancePhase(
      createLock()
    );

    expect(result.phase).toBe("revisions");
    expect(result.version).toBe(2);
  });

  it("advances revision cleanup to finalization", () => {
    const lock = createRevisionPhaseLock();

    const result = advancePhase(lock);

    expect(result.phase).toBe("finalizing");
    expect(result.version).toBe(lock.version + 1);
  });

  it("preserves deletion counters", () => {
    const lock = createRevisionPhaseLock({
      deletedRecords: 150,

      deletedRevisions: 20,
    });

    const result = advancePhase(lock);

    expect(result.deletedRecords).toBe(150);
    expect(result.deletedRevisions).toBe(20);
  });

  it("updates the progress timestamp", () => {
    const result = advancePhase(
      createLock()
    );

    expect(result.updatedAt).toBe(
      LATER_TIMESTAMP
    );
  });

  it("does not mutate the original lock", () => {
    const lock = createLock();

    const original = structuredClone(lock);

    advancePhase(lock);

    expect(lock).toEqual(original);
  });

  it("rejects advancement while records remain", () => {
    expect(() =>
      advancePhase(createLock(), 1)
    ).toThrow(HabitDeletionPhaseError);
  });

  it("rejects advancement while revisions remain", () => {
    expect(() =>
      advancePhase(
        createRevisionPhaseLock(),
        1
      )
    ).toThrow(HabitDeletionPhaseError);
  });

  it("rejects advancement beyond finalization", () => {
    expect(() =>
      advancePhase(
        createFinalizingLock()
      )
    ).toThrow(HabitDeletionPhaseError);
  });

  it.each([
    -1,
    0.5,
    NaN,
    Infinity,
  ])("rejects an invalid remaining count: %s", (count) => {
    expect(() =>
      advancePhase(
        createLock(),
        count
      )
    ).toThrow();
  });

  it("rejects stale lock versions", () => {
    const lock = createRevisionPhaseLock();

    expect(() =>
      advanceHabitDeletionPhase({
        lock,

        expectedVersion: 1,

        operationId: lock.operationId,

        remainingDocuments: 0,

        timestamp: LATER_TIMESTAMP,
      })
    ).toThrow(HabitDeletionConflictError);
  });

  it("rejects an outdated operation", () => {
    const lock = createLock();

    expect(() =>
      advanceHabitDeletionPhase({
        lock,

        expectedVersion: lock.version,

        operationId: "another-operation",

        remainingDocuments: 0,

        timestamp: LATER_TIMESTAMP,
      })
    ).toThrow(HabitDeletionConflictError);
  });

  it("rejects a backward timestamp", () => {
    const lock = createLock();

    expect(() =>
      advanceHabitDeletionPhase({
        lock,

        expectedVersion: lock.version,

        operationId: lock.operationId,

        remainingDocuments: 0,

        timestamp: EARLIER_TIMESTAMP,
      })
    ).toThrow(HabitDeletionIntegrityError);
  });

  it("rejects lock version overflow", () => {
    expect(() =>
      advancePhase(
        createLock({
          version: Number.MAX_SAFE_INTEGER,
        })
      )
    ).toThrow(HabitDeletionIntegrityError);
  });
});

/* =========================================================
   Progress Reporting
========================================================= */

describe("getHabitDeletionProgress", () => {
  it("reports initial deletion progress", () => {
    expect(
      getHabitDeletionProgress(
        createLock()
      )
    ).toEqual({
      habitId: TEST_HABIT_ID,

      operationId: OPERATION_ID,

      phase: "records",

      deletedRecords: 0,

      deletedRevisions: 0,

      totalDeletedDocuments: 0,
    });
  });

  it("reports completed record batches", () => {
    const lock = applyBatch(
      createLock(),
      50
    );

    expect(
      getHabitDeletionProgress(lock)
    ).toMatchObject({
      deletedRecords: 50,

      deletedRevisions: 0,

      totalDeletedDocuments: 50,
    });
  });

  it("combines record and revision counters", () => {
    const lock = createFinalizingLock({
      deletedRecords: 150,

      deletedRevisions: 20,
    });

    expect(
      getHabitDeletionProgress(lock)
    ).toMatchObject({
      phase: "finalizing",

      deletedRecords: 150,

      deletedRevisions: 20,

      totalDeletedDocuments: 170,
    });
  });

  it("does not count the parent habit before finalization", () => {
    expect(
      getHabitDeletionProgress(
        createFinalizingLock()
      ).totalDeletedDocuments
    ).toBe(55);
  });

  it("rejects malformed locks", () => {
    expect(() =>
      getHabitDeletionProgress(
        createLock({
          version: 0,
        })
      )
    ).toThrow();
  });
});

/* =========================================================
   Finalization Preconditions
========================================================= */

describe("assertHabitDeletionCanFinalize", () => {
  it("accepts a valid completed cleanup operation", () => {
    expect(() =>
      assertHabitDeletionCanFinalize(
        createFinalizationInput()
      )
    ).not.toThrow();
  });

  it("rejects finalization during record cleanup", () => {
    expect(() =>
      assertHabitDeletionCanFinalize(
        createFinalizationInput(
          createLock()
        )
      )
    ).toThrow(HabitDeletionPhaseError);
  });

  it("rejects finalization during revision cleanup", () => {
    expect(() =>
      assertHabitDeletionCanFinalize(
        createFinalizationInput(
          createRevisionPhaseLock()
        )
      )
    ).toThrow(HabitDeletionPhaseError);
  });

  it("rejects finalization when records remain", () => {
    expect(() =>
      assertHabitDeletionCanFinalize({
        ...createFinalizationInput(),

        remainingRecords: 1,
      })
    ).toThrow(HabitDeletionIntegrityError);
  });

  it("rejects finalization when revisions remain", () => {
    expect(() =>
      assertHabitDeletionCanFinalize({
        ...createFinalizationInput(),

        remainingRevisions: 1,
      })
    ).toThrow(HabitDeletionIntegrityError);
  });

  it("rejects finalization when both document types remain", () => {
    expect(() =>
      assertHabitDeletionCanFinalize({
        ...createFinalizationInput(),

        remainingRecords: 5,

        remainingRevisions: 2,
      })
    ).toThrow(HabitDeletionIntegrityError);
  });

  it("rejects an unrelated parent habit", () => {
    expect(() =>
      assertHabitDeletionCanFinalize({
        ...createFinalizationInput(),

        habit: createTestHabit({
          id: "another-habit",
        }),
      })
    ).toThrow(HabitDeletionIntegrityError);
  });

  it("rejects an unrelated owner", () => {
    expect(() =>
      assertHabitDeletionCanFinalize({
        ...createFinalizationInput(),

        habit: createTestHabit({
          userId: "another-user",
        }),
      })
    ).toThrow(HabitDeletionIntegrityError);
  });

  it("rejects a changed parent habit version", () => {
    expect(() =>
      assertHabitDeletionCanFinalize({
        ...createFinalizationInput(),

        habit: createTestHabit({
          version: 2,
        }),
      })
    ).toThrow(HabitDeletionConflictError);
  });

  it("rejects a recreated parent habit", () => {
    expect(() =>
      assertHabitDeletionCanFinalize({
        ...createFinalizationInput(),

        habit: createTestHabit({
          createdAt: TIMESTAMP,

          updatedAt: TIMESTAMP,
        }),
      })
    ).toThrow(HabitDeletionConflictError);
  });

  it("rejects a stale lock version", () => {
    expect(() =>
      assertHabitDeletionCanFinalize({
        ...createFinalizationInput(),

        expectedVersion: 1,
      })
    ).toThrow(HabitDeletionConflictError);
  });

  it("rejects an outdated operation", () => {
    expect(() =>
      assertHabitDeletionCanFinalize({
        ...createFinalizationInput(),

        operationId: "another-operation",
      })
    ).toThrow(HabitDeletionConflictError);
  });

  it.each([
    -1,
    0.5,
    NaN,
    Infinity,
  ])("rejects invalid remaining counts: %s", (count) => {
    expect(() =>
      assertHabitDeletionCanFinalize({
        ...createFinalizationInput(),

        remainingRecords: count,
      })
    ).toThrow();

    expect(() =>
      assertHabitDeletionCanFinalize({
        ...createFinalizationInput(),

        remainingRevisions: count,
      })
    ).toThrow();
  });
});

/* =========================================================
   Permanent Deletion Result
========================================================= */

describe("buildHabitPermanentDeletionResult", () => {
  it("builds the expected permanent deletion result", () => {
    expect(
      buildHabitPermanentDeletionResult(
        createFinalizationInput()
      )
    ).toEqual({
      changed: true,

      operation: "permanent-delete",

      habitId: TEST_HABIT_ID,

      operationId: OPERATION_ID,

      deletedRecords: 50,

      deletedRevisions: 5,

      totalDeletedDocuments: 56,
    });
  });

  it("includes the parent habit in the total", () => {
    const lock = createFinalizingLock({
      deletedRecords: 0,

      deletedRevisions: 1,
    });

    expect(
      buildHabitPermanentDeletionResult(
        createFinalizationInput(lock)
      ).totalDeletedDocuments
    ).toBe(2);
  });

  it("does not count the temporary deletion lock", () => {
    const lock = createFinalizingLock({
      deletedRecords: 100,

      deletedRevisions: 10,
    });

    expect(
      buildHabitPermanentDeletionResult(
        createFinalizationInput(lock)
      ).totalDeletedDocuments
    ).toBe(111);
  });

  it("rejects incomplete cleanup", () => {
    expect(() =>
      buildHabitPermanentDeletionResult({
        ...createFinalizationInput(),

        remainingRecords: 1,
      })
    ).toThrow(HabitDeletionIntegrityError);
  });

  it("rejects an invalid finalization phase", () => {
    expect(() =>
      buildHabitPermanentDeletionResult(
        createFinalizationInput(
          createLock()
        )
      )
    ).toThrow(HabitDeletionPhaseError);
  });

  it("does not mutate the supplied lock or habit", () => {
    const input = createFinalizationInput();

    const original = structuredClone(input);

    buildHabitPermanentDeletionResult(input);

    expect(input).toEqual(original);
  });
});

/* =========================================================
   Complete Deletion Lifecycle
========================================================= */

describe("complete habit deletion lifecycle", () => {
  it("supports deletion of a habit with extensive history", () => {
    let lock = createLock();

    for (let index = 0; index < 20; index++) {
      lock = applyBatch(lock, 50);
    }

    expect(lock.deletedRecords).toBe(1000);

    lock = advancePhase(lock);

    expect(lock.phase).toBe("revisions");

    lock = applyBatch(lock, 50);
    lock = applyBatch(lock, 25);

    expect(lock.deletedRevisions).toBe(75);

    lock = advancePhase(lock);

    expect(lock.phase).toBe("finalizing");

    const result = buildHabitPermanentDeletionResult(
      createFinalizationInput(lock)
    );

    expect(result).toEqual({
      changed: true,

      operation: "permanent-delete",

      habitId: TEST_HABIT_ID,

      operationId: OPERATION_ID,

      deletedRecords: 1000,

      deletedRevisions: 75,

      totalDeletedDocuments: 1076,
    });
  });

  it("supports a habit without recorded activity", () => {
    let lock = createLock();

    lock = advancePhase(lock);

    lock = applyBatch(lock, 1);

    lock = advancePhase(lock);

    const result = buildHabitPermanentDeletionResult(
      createFinalizationInput(lock)
    );

    expect(result.deletedRecords).toBe(0);
    expect(result.deletedRevisions).toBe(1);
    expect(result.totalDeletedDocuments).toBe(2);
  });

  it("supports resuming interrupted record cleanup", () => {
    let lock = createLock();

    lock = applyBatch(lock, 50);
    lock = applyBatch(lock, 50);

    const persistedLock = JSON.stringify(lock);

    const restoredLock =
      habitDeletionLockSchema.parse(
        JSON.parse(persistedLock)
      );

    lock = applyBatch(restoredLock, 25);

    expect(lock.deletedRecords).toBe(125);
    expect(lock.operationId).toBe(OPERATION_ID);
    expect(lock.version).toBe(4);
  });

  it("supports resuming interrupted revision cleanup", () => {
    let lock = createLock();

    lock = applyBatch(lock, 50);

    lock = advancePhase(lock);

    lock = applyBatch(lock, 10);

    const restoredLock =
      habitDeletionLockSchema.parse(
        JSON.parse(JSON.stringify(lock))
      );

    lock = applyBatch(restoredLock, 5);

    expect(lock.phase).toBe("revisions");
    expect(lock.deletedRecords).toBe(50);
    expect(lock.deletedRevisions).toBe(15);
  });

  it("supports resuming interrupted finalization", () => {
    let lock = createLock();

    lock = applyBatch(lock, 10);
    lock = advancePhase(lock);
    lock = applyBatch(lock, 2);
    lock = advancePhase(lock);

    const restoredLock =
      habitDeletionLockSchema.parse(
        JSON.parse(JSON.stringify(lock))
      );

    const result = buildHabitPermanentDeletionResult(
      createFinalizationInput(restoredLock)
    );

    expect(result.totalDeletedDocuments).toBe(13);
  });

  it("rejects a stale worker after another worker advances progress", () => {
    const originalLock = createLock();

    const updatedLock = applyBatch(
      originalLock,
      50
    );

    expect(() =>
      applyHabitDeletionBatch({
        lock: updatedLock,

        expectedVersion: originalLock.version,

        operationId: OPERATION_ID,

        deletedCount: 50,

        timestamp: LATER_TIMESTAMP,
      })
    ).toThrow(HabitDeletionConflictError);
  });

  it("maintains ownership throughout the entire lifecycle", () => {
    const habit = createTestHabit();

    let lock = createLock();

    const verifyOwnership = () => {
      expect(lock.userId).toBe(TEST_USER_ID);
      expect(lock.habitId).toBe(TEST_HABIT_ID);

      expect(() =>
        assertHabitDeletionLockOwnership(
          lock,
          habit
        )
      ).not.toThrow();
    };

    verifyOwnership();

    lock = applyBatch(lock, 50);
    verifyOwnership();

    lock = advancePhase(lock);
    verifyOwnership();

    lock = applyBatch(lock, 5);
    verifyOwnership();

    lock = advancePhase(lock);
    verifyOwnership();
  });

  it("blocks ordinary mutations throughout the deletion lifecycle", () => {
    let lock = createLock();

    expect(() =>
      assertHabitNotBeingDeleted(lock)
    ).toThrow(HabitDeletionInProgressError);

    lock = advancePhase(lock);

    expect(() =>
      assertHabitNotBeingDeleted(lock)
    ).toThrow(HabitDeletionInProgressError);

    lock = advancePhase(lock);

    expect(() =>
      assertHabitNotBeingDeleted(lock)
    ).toThrow(HabitDeletionInProgressError);
  });
});