import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const mocks = vi.hoisted(() => ({
  assertHabitMutationAllowedFromServer: vi.fn(),
  assertHabitMutationAllowedInTransaction: vi.fn(),
  getDocFromServer: vi.fn(),
  runTransaction: vi.fn(),
  getValidatedHabitRevisionHistory: vi.fn(),
  transactionGet: vi.fn(),
  transactionSet: vi.fn(),
  transactionUpdate: vi.fn(),
  transactionDelete: vi.fn(),
}));

vi.mock("@/lib/firebase/habitDeletionProtection", () => ({
  assertHabitMutationAllowedFromServer:
    mocks.assertHabitMutationAllowedFromServer,
  assertHabitMutationAllowedInTransaction:
    mocks.assertHabitMutationAllowedInTransaction,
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
  habitRevisionsCollection: vi.fn(),
  habitRecordsCollection: vi.fn(),
  newHabitDocument: vi.fn(),
  newHabitRevisionDocument: vi.fn(),

  habitDocument: (uid: string, habitId: string) => ({
    id: habitId,
    path: `users/${uid}/habits/${habitId}`,
  }),

  habitRevisionDocument: (
    uid: string,
    revisionId: string
  ) => ({
    id: revisionId,
    path: `users/${uid}/habitRevisions/${revisionId}`,
  }),

  getHabitRecordId: (
    habitId: string,
    dateKey: string
  ) => `${habitId}_${dateKey}`,

  habitRecordDocument: (
    uid: string,
    recordId: string
  ) => ({
    id: recordId,
    path: `users/${uid}/habitRecords/${recordId}`,
  }),

  habitRecordForDateDocument: (
    uid: string,
    habitId: string,
    dateKey: string
  ) => ({
    id: `${habitId}_${dateKey}`,
    path: `users/${uid}/habitRecords/${habitId}_${dateKey}`,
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
  deleteHabitRecord,
  HabitRecordDeletionVerificationError,
  type DeleteHabitRecordParameters,
} from "./habitRecordMutationService";

import { HabitNotFoundError } from "./habitService";

import {
  HabitRecordConflictError,
} from "@/features/habits/utils/records";

import {
  getHabitRecordIdentity,
  type HabitRecordIdentity,
} from "@/features/habits/utils/recordConcurrency";

import {
  createTestHabit,
  createTestHabitRecord,
  TEST_USER_ID,
  TEST_HABIT_ID,
  TEST_TODAY,
} from "@/features/habits/testing/fixtures";

import type {
  Habit,
  HabitRecord,
} from "@/types/habits";

/* =========================================================
   Constants
========================================================= */

const RECORD_ID = `${TEST_HABIT_ID}_${TEST_TODAY}`;

const HABIT_PATH =
  `users/${TEST_USER_ID}/habits/${TEST_HABIT_ID}`;

const RECORD_PATH =
  `users/${TEST_USER_ID}/habitRecords/${RECORD_ID}`;

const RECREATED_TIMESTAMP =
  "2026-12-04T12:00:00.000Z";

/* =========================================================
   Mock Types
========================================================= */

interface MockDocumentReference {
  id: string;
  path: string;
}

interface MockTransaction {
  get: typeof mocks.transactionGet;
  set: typeof mocks.transactionSet;
  update: typeof mocks.transactionUpdate;
  delete: typeof mocks.transactionDelete;
}

interface ConfigureDeletionOptions {
  habit?: Habit | null;
  record?: HabitRecord | null;
  expectation?: HabitRecordIdentity;
  dateKey?: string;
}

/* =========================================================
   Snapshot Helpers
========================================================= */

function createHabitSnapshot(habit: Habit) {
  return {
    id: habit.id,
    exists: () => true,

    data: () => ({
      ...habit,

      createdAt: Timestamp.fromDate(
        new Date(habit.createdAt)
      ),

      updatedAt: Timestamp.fromDate(
        new Date(habit.updatedAt)
      ),
    }),
  };
}

function createRecordSnapshot(record: HabitRecord) {
  return {
    id: record.id,
    exists: () => true,

    data: () => ({
      ...record,

      createdAt: Timestamp.fromDate(
        new Date(record.createdAt)
      ),

      updatedAt: Timestamp.fromDate(
        new Date(record.updatedAt)
      ),
    }),
  };
}

function createMissingSnapshot(id: string) {
  return {
    id,
    exists: () => false,
    data: () => undefined,
  };
}

/* =========================================================
   Fixture Helpers
========================================================= */

function createCurrentRecord(
  overrides: Partial<HabitRecord> = {}
): HabitRecord {
  return createTestHabitRecord({
    id: RECORD_ID,
    dateKey: TEST_TODAY,
    ...overrides,
  });
}

function configureDeletion(
  options: ConfigureDeletionOptions = {}
) {
  const dateKey = options.dateKey ?? TEST_TODAY;

  const recordId = `${TEST_HABIT_ID}_${dateKey}`;

  const habit =
    options.habit === undefined
      ? createTestHabit()
      : options.habit;

  const defaultRecord = createCurrentRecord({
    id: recordId,
    dateKey,
  });

  const record =
    options.record === undefined
      ? defaultRecord
      : options.record;

  const expectation =
    options.expectation ??
    getHabitRecordIdentity(defaultRecord);

  const parameters: DeleteHabitRecordParameters = {
    habitId: TEST_HABIT_ID,
    dateKey,
    expectation,
  };

  const recordPath =
    `users/${TEST_USER_ID}/habitRecords/${recordId}`;

  mocks.transactionGet.mockImplementation(
    async (reference: MockDocumentReference) => {
      if (reference.path === HABIT_PATH) {
        return habit === null
          ? createMissingSnapshot(TEST_HABIT_ID)
          : createHabitSnapshot(habit);
      }

      if (reference.path === recordPath) {
        return record === null
          ? createMissingSnapshot(recordId)
          : createRecordSnapshot(record);
      }

      throw new Error(
        `Unexpected transaction read: ${reference.path}`
      );
    }
  );

  mocks.getDocFromServer.mockImplementation(
    async (reference: MockDocumentReference) => {
      if (reference.path !== recordPath) {
        throw new Error(
          `Unexpected verification read: ${reference.path}`
        );
      }

      return createMissingSnapshot(recordId);
    }
  );

  return {
    habit,
    record,
    recordId,
    recordPath,
    parameters,
  };
}

function expectNoWrites() {
  expect(mocks.transactionDelete).not.toHaveBeenCalled();
  expect(mocks.transactionSet).not.toHaveBeenCalled();
  expect(mocks.transactionUpdate).not.toHaveBeenCalled();
}

function expectNoVerification() {
  expect(mocks.getDocFromServer).not.toHaveBeenCalled();
}

/* =========================================================
   Test Setup
========================================================= */

beforeEach(() => {
  vi.resetAllMocks();

  mocks.assertHabitMutationAllowedFromServer
    .mockResolvedValue(undefined);

  mocks.assertHabitMutationAllowedInTransaction
    .mockResolvedValue(undefined);

  mocks.runTransaction.mockImplementation(
    async (
      _database: unknown,
      callback: (
        transaction: MockTransaction
      ) => Promise<unknown>
    ) => {
      return callback({
        get: mocks.transactionGet,
        set: mocks.transactionSet,
        update: mocks.transactionUpdate,
        delete: mocks.transactionDelete,
      });
    }
  );
});

/* =========================================================
   Successful Deletion
========================================================= */

describe("deleteHabitRecord: successful deletion", () => {
  it("permanently deletes an existing habit record", async () => {
    const context = configureDeletion();

    const result = await deleteHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result).toEqual({
      changed: true,
      operation: "delete",
      habitId: TEST_HABIT_ID,
      recordId: RECORD_ID,
      dateKey: TEST_TODAY,
      deletedRecord: context.record,
    });
  });

  it("uses a single transaction", async () => {
    const context = configureDeletion();

    await deleteHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(mocks.runTransaction).toHaveBeenCalledTimes(1);
  });

  it("reads the parent habit before the record", async () => {
    const context = configureDeletion();

    await deleteHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(mocks.transactionGet).toHaveBeenCalledTimes(2);

    expect(mocks.transactionGet).toHaveBeenNthCalledWith(
      1,
      {
        id: TEST_HABIT_ID,
        path: HABIT_PATH,
      }
    );

    expect(mocks.transactionGet).toHaveBeenNthCalledWith(
      2,
      {
        id: RECORD_ID,
        path: RECORD_PATH,
      }
    );
  });

  it("deletes only the requested record document", async () => {
    const context = configureDeletion();

    await deleteHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(mocks.transactionDelete).toHaveBeenCalledTimes(1);

    expect(mocks.transactionDelete).toHaveBeenCalledWith({
      id: RECORD_ID,
      path: RECORD_PATH,
    });
  });

  it("does not write or update any other document", async () => {
    const context = configureDeletion();

    await deleteHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(mocks.transactionSet).not.toHaveBeenCalled();
    expect(mocks.transactionUpdate).not.toHaveBeenCalled();
  });

  it("does not load the habit revision history", async () => {
    const context = configureDeletion();

    await deleteHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).not.toHaveBeenCalled();
  });

  it("verifies the deleted document using a server read", async () => {
    const context = configureDeletion();

    await deleteHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(mocks.getDocFromServer).toHaveBeenCalledTimes(1);

    expect(mocks.getDocFromServer).toHaveBeenCalledWith({
      id: RECORD_ID,
      path: RECORD_PATH,
    });
  });

  it("verifies deletion after the transaction finishes", async () => {
    const context = configureDeletion();

    const events: string[] = [];

    mocks.runTransaction.mockImplementation(
      async (
        _database: unknown,
        callback: (
          transaction: MockTransaction
        ) => Promise<unknown>
      ) => {
        events.push("transaction-start");

        const result = await callback({
          get: mocks.transactionGet,
          set: mocks.transactionSet,
          update: mocks.transactionUpdate,
          delete: mocks.transactionDelete,
        });

        events.push("transaction-finished");

        return result;
      }
    );

    mocks.transactionDelete.mockImplementation(() => {
      events.push("delete");
    });

    mocks.getDocFromServer.mockImplementation(async () => {
      events.push("verification");

      return createMissingSnapshot(RECORD_ID);
    });

    await deleteHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(events).toEqual([
      "transaction-start",
      "delete",
      "transaction-finished",
      "verification",
    ]);
  });

  it("returns the original record with its notes intact", async () => {
    const record = createCurrentRecord({
      notes: "Completed my morning exercise.",
    });

    const context = configureDeletion({
      record,
      expectation: getHabitRecordIdentity(record),
    });

    const result = await deleteHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result.deletedRecord).toEqual(record);
  });

  it("supports deleting a record with a higher version", async () => {
    const record = createCurrentRecord({
      version: 12,
    });

    const context = configureDeletion({
      record,
      expectation: getHabitRecordIdentity(record),
    });

    const result = await deleteHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result.deletedRecord.version).toBe(12);
  });

  it.each(["manual", "schedule"] as const)(
    "supports deleting records from the %s source",
    async (source) => {
      const record = createCurrentRecord({ source });

      const context = configureDeletion({
        record,
        expectation: getHabitRecordIdentity(record),
      });

      const result = await deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      );

      expect(result.deletedRecord.source).toBe(source);
    }
  );

  it("supports deleting an explicit zero-value record", async () => {
    const record = createCurrentRecord({
      value: 0,
    });

    const context = configureDeletion({
      record,
      expectation: getHabitRecordIdentity(record),
    });

    const result = await deleteHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result.deletedRecord.value).toBe(0);
  });
});

/* =========================================================
   Missing Documents
========================================================= */

describe("deleteHabitRecord: missing documents", () => {
  it("rejects deletion when the parent habit is missing", async () => {
    const context = configureDeletion({
      habit: null,
    });

    await expect(
      deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(HabitNotFoundError);

    expectNoWrites();
    expectNoVerification();
  });

  it("does not read the record when the parent is missing", async () => {
    const context = configureDeletion({
      habit: null,
    });

    await expect(
      deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(HabitNotFoundError);

    expect(mocks.transactionGet).toHaveBeenCalledTimes(1);
  });

  it("rejects deletion when the record no longer exists", async () => {
    const context = configureDeletion({
      record: null,
    });

    await expect(
      deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(HabitRecordConflictError);

    expectNoWrites();
    expectNoVerification();
  });

  it("does not silently succeed for an already deleted record", async () => {
    const context = configureDeletion({
      record: null,
    });

    await expect(
      deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toThrow(/no longer exists/i);

    expectNoWrites();
  });
});

/* =========================================================
   Optimistic Concurrency
========================================================= */

describe("deleteHabitRecord: optimistic concurrency", () => {
  it("rejects an outdated record version", async () => {
    const record = createCurrentRecord({
      version: 2,
    });

    const context = configureDeletion({
      record,
      expectation: {
        version: 1,
        createdAt: record.createdAt,
      },
    });

    await expect(
      deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(HabitRecordConflictError);

    expectNoWrites();
    expectNoVerification();
  });

  it("rejects an expectation newer than the existing record", async () => {
    const record = createCurrentRecord({
      version: 2,
    });

    const context = configureDeletion({
      record,
      expectation: {
        version: 3,
        createdAt: record.createdAt,
      },
    });

    await expect(
      deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(HabitRecordConflictError);

    expectNoWrites();
  });

  it("rejects a recreated record with the same version", async () => {
    const originalRecord = createCurrentRecord();

    const recreatedRecord = createCurrentRecord({
      version: originalRecord.version,
      createdAt: RECREATED_TIMESTAMP,
      updatedAt: RECREATED_TIMESTAMP,
    });

    const context = configureDeletion({
      record: recreatedRecord,
      expectation: getHabitRecordIdentity(originalRecord),
    });

    await expect(
      deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(HabitRecordConflictError);

    expectNoWrites();
    expectNoVerification();
  });

  it("rejects a recreated record with a different version", async () => {
    const originalRecord = createCurrentRecord();

    const recreatedRecord = createCurrentRecord({
      version: 5,
      createdAt: RECREATED_TIMESTAMP,
      updatedAt: RECREATED_TIMESTAMP,
    });

    const context = configureDeletion({
      record: recreatedRecord,
      expectation: getHabitRecordIdentity(originalRecord),
    });

    await expect(
      deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(HabitRecordConflictError);

    expectNoWrites();
  });

  it("allows deletion after loading the recreated record identity", async () => {
    const record = createCurrentRecord({
      createdAt: RECREATED_TIMESTAMP,
      updatedAt: RECREATED_TIMESTAMP,
    });

    const context = configureDeletion({
      record,
      expectation: getHabitRecordIdentity(record),
    });

    const result = await deleteHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result.deletedRecord.createdAt).toBe(
      RECREATED_TIMESTAMP
    );

    expect(mocks.transactionDelete).toHaveBeenCalledTimes(1);
  });

  it("rechecks concurrency when Firestore retries the transaction", async () => {
    const originalRecord = createCurrentRecord();

    const updatedRecord = createCurrentRecord({
      version: originalRecord.version + 1,
      updatedAt: RECREATED_TIMESTAMP,
    });

    const context = configureDeletion({
      record: originalRecord,
      expectation: getHabitRecordIdentity(originalRecord),
    });

    const transaction: MockTransaction = {
      get: mocks.transactionGet,
      set: mocks.transactionSet,
      update: mocks.transactionUpdate,
      delete: mocks.transactionDelete,
    };

    mocks.runTransaction.mockImplementation(
      async (
        _database: unknown,
        callback: (
          transaction: MockTransaction
        ) => Promise<unknown>
      ) => {
        // Simulate an initial attempt whose writes
        // are discarded because of a conflict.
        await callback(transaction);

        mocks.transactionGet.mockImplementation(
          async (reference: MockDocumentReference) => {
            if (reference.path === HABIT_PATH) {
              return createHabitSnapshot(createTestHabit());
            }

            return createRecordSnapshot(updatedRecord);
          }
        );

        // The retried transaction must reject
        // the now-outdated expectation.
        return callback(transaction);
      }
    );

    await expect(
      deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(HabitRecordConflictError);

    expect(mocks.transactionGet).toHaveBeenCalledTimes(4);

    // Only the discarded first attempt staged a deletion.
    expect(mocks.transactionDelete).toHaveBeenCalledTimes(1);

    expectNoVerification();
  });
});

/* =========================================================
   Ownership and Document Integrity
========================================================= */

describe("deleteHabitRecord: document integrity", () => {
  it("rejects a parent habit belonging to another user", async () => {
    const context = configureDeletion({
      habit: createTestHabit({
        userId: "another-user",
      }),
    });

    await expect(
      deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toThrow();

    expectNoWrites();
    expectNoVerification();
  });

  it("rejects a parent habit with the wrong identity", async () => {
    const context = configureDeletion({
      habit: createTestHabit({
        id: "another-habit",
      }),
    });

    await expect(
      deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toThrow();

    expectNoWrites();
  });

  it("rejects a record belonging to another user", async () => {
    const context = configureDeletion({
      record: createCurrentRecord({
        userId: "another-user",
      }),
    });

    await expect(
      deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toThrow();

    expectNoWrites();
    expectNoVerification();
  });

  it("rejects a record belonging to another habit", async () => {
    const context = configureDeletion({
      record: createCurrentRecord({
        habitId: "another-habit",
        id: `another-habit_${TEST_TODAY}`,
      }),
    });

    await expect(
      deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toThrow();

    expectNoWrites();
  });

  it("rejects a record containing a different date", async () => {
    const context = configureDeletion({
      record: createCurrentRecord({
        dateKey: "2026-12-03",
        id: `${TEST_HABIT_ID}_2026-12-03`,
      }),
    });

    await expect(
      deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toThrow();

    expectNoWrites();
  });

  it("rejects an invalid deterministic record ID", async () => {
    const context = configureDeletion({
      record: {
        ...createCurrentRecord(),
        id: "incorrect-record-id",
      },
    });

    await expect(
      deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toThrow();

    expectNoWrites();
  });

  it("rejects a malformed stored record", async () => {
    const context = configureDeletion();

    mocks.transactionGet.mockImplementation(
      async (reference: MockDocumentReference) => {
        if (reference.path === HABIT_PATH) {
          return createHabitSnapshot(createTestHabit());
        }

        const snapshot = createRecordSnapshot(
          createCurrentRecord()
        );

        return {
          ...snapshot,

          data: () => ({
            ...snapshot.data(),
            version: 0,
          }),
        };
      }
    );

    await expect(
      deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toThrow();

    expectNoWrites();
    expectNoVerification();
  });

  it("rejects an invalid stored creation timestamp", async () => {
    const context = configureDeletion();

    mocks.transactionGet.mockImplementation(
      async (reference: MockDocumentReference) => {
        if (reference.path === HABIT_PATH) {
          return createHabitSnapshot(createTestHabit());
        }

        const snapshot = createRecordSnapshot(
          createCurrentRecord()
        );

        return {
          ...snapshot,

          data: () => ({
            ...snapshot.data(),
            createdAt: "not-a-firestore-timestamp",
          }),
        };
      }
    );

    await expect(
      deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toThrow();

    expectNoWrites();
  });
});

/* =========================================================
   Historical Records and Lifecycle Independence
========================================================= */

describe("deleteHabitRecord: historical records", () => {
  it.each([
    "active",
    "paused",
    "archived",
  ] as const)(
    "allows deletion when the parent habit is %s",
    async (status) => {
      const context = configureDeletion({
        habit: createTestHabit({ status }),
      });

      const result = await deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      );

      expect(result.operation).toBe("delete");

      expect(
        mocks.getValidatedHabitRevisionHistory
      ).not.toHaveBeenCalled();
    }
  );

  it("allows deletion of a historical record", async () => {
    const context = configureDeletion({
      dateKey: "2026-11-30",
    });

    const result = await deleteHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result.dateKey).toBe("2026-11-30");

    expect(result.recordId).toBe(
      `${TEST_HABIT_ID}_2026-11-30`
    );
  });

  it("allows deletion after the habit has ended", async () => {
    const context = configureDeletion({
      habit: createTestHabit({
        endDate: "2026-12-01",
      }),

      dateKey: "2026-12-01",
    });

    const result = await deleteHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result.operation).toBe("delete");
  });

  it("allows deletion of a record associated with an older revision", async () => {
    const habit = createTestHabit({
      currentRevisionId: "test-revision-002",
      version: 2,
    });

    const record = createCurrentRecord({
      habitRevisionId: "test-revision-001",
    });

    const context = configureDeletion({
      habit,
      record,
      expectation: getHabitRecordIdentity(record),
    });

    const result = await deleteHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result.deletedRecord.habitRevisionId).toBe(
      "test-revision-001"
    );

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).not.toHaveBeenCalled();
  });

  it("does not require the record to match the current tracking method", async () => {
    const habit = createTestHabit({
      tracking: {
        type: "duration",
        target: 30,
      },

      currentRevisionId: "test-revision-002",
      version: 2,
    });

    const context = configureDeletion({
      habit,
    });

    const result = await deleteHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result.operation).toBe("delete");
  });

  it("does not require the record to match the current recurrence", async () => {
    const habit = createTestHabit({
      recurrence: {
        type: "selected-days",
        days: ["monday"],
      },

      currentRevisionId: "test-revision-002",
      version: 2,
    });

    const context = configureDeletion({
      habit,
    });

    const result = await deleteHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result.operation).toBe("delete");
  });
});

/* =========================================================
   Transaction Failures
========================================================= */

describe("deleteHabitRecord: transaction failures", () => {
  it("propagates a transaction failure", async () => {
    const context = configureDeletion();

    const error = new Error("Transaction unavailable");

    mocks.runTransaction.mockRejectedValue(error);

    await expect(
      deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBe(error);

    expectNoWrites();
    expectNoVerification();
  });

  it("propagates a parent document read failure", async () => {
    const context = configureDeletion();

    const error = new Error("Parent read failed");

    mocks.transactionGet.mockRejectedValueOnce(error);

    await expect(
      deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBe(error);

    expectNoWrites();
    expectNoVerification();
  });

  it("propagates a record document read failure", async () => {
    const context = configureDeletion();

    const error = new Error("Record read failed");

    mocks.transactionGet
      .mockResolvedValueOnce(
        createHabitSnapshot(createTestHabit())
      )
      .mockRejectedValueOnce(error);

    await expect(
      deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBe(error);

    expectNoWrites();
    expectNoVerification();
  });

  it("propagates a deletion staging failure", async () => {
    const context = configureDeletion();

    const error = new Error("Unable to stage deletion");

    mocks.transactionDelete.mockImplementation(() => {
      throw error;
    });

    await expect(
      deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBe(error);

    expectNoVerification();
  });

  it("does not verify deletion when the transaction fails to commit", async () => {
    const context = configureDeletion();

    const error = new Error("Commit failed");

    mocks.runTransaction.mockImplementation(
      async (
        _database: unknown,
        callback: (
          transaction: MockTransaction
        ) => Promise<unknown>
      ) => {
        await callback({
          get: mocks.transactionGet,
          set: mocks.transactionSet,
          update: mocks.transactionUpdate,
          delete: mocks.transactionDelete,
        });

        throw error;
      }
    );

    await expect(
      deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBe(error);

    expectNoVerification();
  });
});

/* =========================================================
   Post-Commit Verification
========================================================= */

describe("deleteHabitRecord: post-commit verification", () => {
  it("throws a verification error if the record still exists", async () => {
    const context = configureDeletion();

    mocks.getDocFromServer.mockResolvedValue(
      createRecordSnapshot(createCurrentRecord())
    );

    await expect(
      deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(
      HabitRecordDeletionVerificationError
    );

    expect(mocks.transactionDelete).toHaveBeenCalledTimes(1);
  });

  it("throws a verification error if the record was recreated", async () => {
    const context = configureDeletion();

    mocks.getDocFromServer.mockResolvedValue(
      createRecordSnapshot(
        createCurrentRecord({
          createdAt: RECREATED_TIMESTAMP,
          updatedAt: RECREATED_TIMESTAMP,
        })
      )
    );

    await expect(
      deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(
      HabitRecordDeletionVerificationError
    );
  });

  it("throws a verification error when the server read fails", async () => {
    const context = configureDeletion();

    mocks.getDocFromServer.mockRejectedValue(
      new Error("Server unavailable")
    );

    await expect(
      deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(
      HabitRecordDeletionVerificationError
    );
  });

  it("includes the habit and record identities in verification errors", async () => {
    const context = configureDeletion();

    mocks.getDocFromServer.mockRejectedValue(
      new Error("Server unavailable")
    );

    await expect(
      deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toMatchObject({
      name: "HabitRecordDeletionVerificationError",
      habitId: TEST_HABIT_ID,
      recordId: RECORD_ID,
    });
  });

  it("instructs the caller to refresh after a verification failure", async () => {
    const context = configureDeletion();

    mocks.getDocFromServer.mockRejectedValue(
      new Error("Server unavailable")
    );

    await expect(
      deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toThrow(/refresh before trying again/i);
  });

  it("does not automatically retry deletion after verification fails", async () => {
    const context = configureDeletion();

    mocks.getDocFromServer.mockRejectedValue(
      new Error("Server unavailable")
    );

    await expect(
      deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(
      HabitRecordDeletionVerificationError
    );

    expect(mocks.runTransaction).toHaveBeenCalledTimes(1);
    expect(mocks.transactionDelete).toHaveBeenCalledTimes(1);
    expect(mocks.getDocFromServer).toHaveBeenCalledTimes(1);
  });

  it("does not attempt to restore the deleted record after verification fails", async () => {
    const context = configureDeletion();

    mocks.getDocFromServer.mockRejectedValue(
      new Error("Server unavailable")
    );

    await expect(
      deleteHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(
      HabitRecordDeletionVerificationError
    );

    expect(mocks.transactionSet).not.toHaveBeenCalled();
    expect(mocks.transactionUpdate).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Input Validation
========================================================= */

describe("deleteHabitRecord: input validation", () => {
  it.each([
    "",
    ".",
    "..",
    "invalid/user",
    "a".repeat(151),
  ])("rejects an invalid user ID: %s", async (uid) => {
    const context = configureDeletion();

    await expect(
      deleteHabitRecord(uid, context.parameters)
    ).rejects.toThrow();

    expect(mocks.runTransaction).not.toHaveBeenCalled();

    expectNoWrites();
    expectNoVerification();
  });

  it.each([
    "",
    ".",
    "..",
    "invalid/habit",
    "a".repeat(151),
  ])("rejects an invalid habit ID: %s", async (habitId) => {
    const context = configureDeletion();

    await expect(
      deleteHabitRecord(TEST_USER_ID, {
        ...context.parameters,
        habitId,
      })
    ).rejects.toThrow();

    expect(mocks.runTransaction).not.toHaveBeenCalled();

    expectNoWrites();
    expectNoVerification();
  });

  it.each([
    "",
    "2026-2-01",
    "2026-02-30",
    "2026-13-01",
    "2026-00-01",
    "2026-12-32",
    "not-a-date",
    "2026-12-04T10:00:00Z",
  ])("rejects an invalid date key: %s", async (dateKey) => {
    const context = configureDeletion();

    await expect(
      deleteHabitRecord(TEST_USER_ID, {
        ...context.parameters,
        dateKey,
      })
    ).rejects.toThrow();

    expect(mocks.runTransaction).not.toHaveBeenCalled();

    expectNoWrites();
    expectNoVerification();
  });

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
  ])("rejects an invalid expected version: %s", async (version) => {
    const context = configureDeletion();

    await expect(
      deleteHabitRecord(TEST_USER_ID, {
        ...context.parameters,

        expectation: {
          ...context.parameters.expectation,
          version,
        },
      })
    ).rejects.toThrow();

    expect(mocks.runTransaction).not.toHaveBeenCalled();

    expectNoWrites();
  });

  it.each([
    "",
    "not-a-timestamp",
    "2026-12-04",
    "2026-12-04T10:00:00",
  ])("rejects an invalid creation timestamp: %s", async (createdAt) => {
    const context = configureDeletion();

    await expect(
      deleteHabitRecord(TEST_USER_ID, {
        ...context.parameters,

        expectation: {
          ...context.parameters.expectation,
          createdAt,
        },
      })
    ).rejects.toThrow();

    expect(mocks.runTransaction).not.toHaveBeenCalled();

    expectNoWrites();
  });

  it.each([
    null,
    undefined,
    {},
    { version: 1 },
    { createdAt: RECREATED_TIMESTAMP },
    {
      version: 1,
      createdAt: RECREATED_TIMESTAMP,
      unexpected: true,
    },
  ])("rejects a malformed deletion expectation", async (expectation) => {
    const context = configureDeletion();

    await expect(
      deleteHabitRecord(TEST_USER_ID, {
        ...context.parameters,

        expectation:
          expectation as unknown as HabitRecordIdentity,
      })
    ).rejects.toThrow();

    expect(mocks.runTransaction).not.toHaveBeenCalled();

    expectNoWrites();
    expectNoVerification();
  });
});