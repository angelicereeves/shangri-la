import {
  afterEach,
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

import {
  Timestamp,
  serverTimestamp,
} from "firebase/firestore";

import {
  saveHabitRecord,
  assertSavedHabitRecordMatches,
  HabitRecordSaveVerificationError,
} from "./habitRecordMutationService";

import {
  HabitConflictError,
  HabitNotFoundError,
} from "./habitService";

import {
  HabitRevisionIntegrityError,
} from "./habitRevisionService";

import {
  HabitRecordConflictError,
  HabitRecordEligibilityError,
  HabitRecordIntegrityError,
  planHabitRecordSave,
} from "@/features/habits/utils/records";

import {
  createTestHabit,
  createTestHabitRevision,
  createTestHabitRecord,
  createQuantityHabitFixture,
  createDurationHabitFixture,
  createLimitHabitFixture,
  TEST_USER_ID,
  TEST_HABIT_ID,
  TEST_TODAY,
} from "@/features/habits/testing/fixtures";

import type {
  Habit,
  HabitRevision,
  HabitRecord,
  SaveHabitRecordInput,
} from "@/types/habits";

/* =========================================================
   Constants
========================================================= */

const NOW = "2026-12-04T10:00:00.000Z";

const SERVER_TIMESTAMP =
  "2026-12-04T10:00:01.000Z";

const HABIT_PATH =
  `users/${TEST_USER_ID}/habits/${TEST_HABIT_ID}`;

const RECORD_ID =
  `${TEST_HABIT_ID}_${TEST_TODAY}`;

const RECORD_PATH =
  `users/${TEST_USER_ID}/habitRecords/${RECORD_ID}`;

const SECOND_REVISION_ID = "test-revision-002";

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
}

interface ConfigureSaveOptions {
  habit?: Habit;
  revisions?: HabitRevision[];
  existingRecord?: HabitRecord | null;
  input?: Partial<SaveHabitRecordInput>;
  expectedVersion?: number | null;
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

function createRecordSnapshot(
  record: HabitRecord,
  createdAt = Timestamp.fromDate(
    new Date(record.createdAt)
  )
) {
  return {
    id: record.id,

    exists: () => true,

    data: () => ({
      ...record,

      createdAt,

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

function createSaveInput(
  overrides: Partial<SaveHabitRecordInput> = {}
): SaveHabitRecordInput {
  return {
    habitId: TEST_HABIT_ID,
    dateKey: TEST_TODAY,
    value: 1,
    notes: "",
    source: "manual",

    ...overrides,
  };
}

function createCurrentRecord(
  overrides: Partial<HabitRecord> = {}
): HabitRecord {
  return createTestHabitRecord({
    id: RECORD_ID,
    dateKey: TEST_TODAY,

    ...overrides,
  });
}

function configureSave(
  options: ConfigureSaveOptions = {}
) {
  const habit =
    options.habit ?? createTestHabit();

  const revisions =
    options.revisions ?? [
      createTestHabitRevision(),
    ];

  const existingRecord =
    options.existingRecord ?? null;

  const input = createSaveInput(options.input);

  const expectedVersion =
    options.expectedVersion === undefined
      ? existingRecord?.version ?? null
      : options.expectedVersion;

  const recordId =
    `${input.habitId}_${input.dateKey}`;

  const recordPath =
    `users/${TEST_USER_ID}/habitRecords/${recordId}`;

  const habitSnapshot =
    createHabitSnapshot(habit);

  const recordSnapshot = existingRecord
    ? createRecordSnapshot(existingRecord)
    : createMissingSnapshot(recordId);

  mocks.getDocFromServer.mockImplementation(
    async (reference: MockDocumentReference) => {
      if (reference.path === HABIT_PATH) {
        return habitSnapshot;
      }

      throw new Error(
        `Unexpected server read: ${reference.path}`
      );
    }
  );

  mocks.getValidatedHabitRevisionHistory
    .mockResolvedValue(revisions);

  mocks.transactionGet.mockImplementation(
    async (reference: MockDocumentReference) => {
      if (reference.path === HABIT_PATH) {
        return habitSnapshot;
      }

      if (reference.path === recordPath) {
        return recordSnapshot;
      }

      throw new Error(
        `Unexpected transaction read: ${reference.path}`
      );
    }
  );

  return {
    habit,
    revisions,
    existingRecord,
    input,
    expectedVersion,
    recordId,
    recordPath,
    habitSnapshot,
    recordSnapshot,

    parameters: {
      input,
      expectation:
        expectedVersion === null
          ? null
          : {
              version: expectedVersion,
              createdAt:
                existingRecord?.createdAt ??
                "2026-11-30T08:00:00.000Z",
            },
    },
  };
}

function configureSuccessfulSave(
  options: ConfigureSaveOptions = {}
) {
  const context = configureSave(options);

  const plan = planHabitRecordSave({
    habit: context.habit,
    revisions: context.revisions,
    existingRecord: context.existingRecord,
    input: context.input,
    expectedVersion: context.expectedVersion,
    today: TEST_TODAY,
    timestamp: NOW,
  });

  const committedRecord: HabitRecord =
    plan.operation === "unchanged"
      ? plan.record
      : {
          ...plan.record,

          createdAt:
            plan.operation === "create"
              ? SERVER_TIMESTAMP
              : plan.record.createdAt,

          updatedAt: SERVER_TIMESTAMP,
        };

  mocks.getDocFromServer.mockImplementation(
    async (reference: MockDocumentReference) => {
      if (reference.path === HABIT_PATH) {
        return context.habitSnapshot;
      }

      if (reference.path === context.recordPath) {
        return createRecordSnapshot(
          committedRecord
        );
      }

      throw new Error(
        `Unexpected server read: ${reference.path}`
      );
    }
  );

  return {
    ...context,
    plan,
    committedRecord,
  };
}

/* =========================================================
   Historical Revision Helpers
========================================================= */

function createHistoricalStatusFixture(
  status: "paused" | "archived"
) {
  const firstRevision =
    createTestHabitRevision();

  const secondRevision =
    createTestHabitRevision({
      id: SECOND_REVISION_ID,
      status,
      effectiveFrom: "2026-12-03",
      revisionNumber: 2,
      createdAt: "2026-12-02T10:00:00.000Z",
    });

  const habit = createTestHabit({
    status,
    version: 2,
    currentRevisionId: SECOND_REVISION_ID,
    updatedAt: "2026-12-02T10:00:00.000Z",
  });

  return {
    habit,

    revisions: [
      firstRevision,
      secondRevision,
    ],
  };
}

/* =========================================================
   Setup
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
      });
    }
  );
});

afterEach(() => {
  vi.useRealTimers();
});

/* =========================================================
   Record Creation
========================================================= */

describe("saveHabitRecord creation", () => {
  it("creates a new habit record", async () => {
    const context = configureSuccessfulSave();

    const result = await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result.changed).toBe(true);
    expect(result.operation).toBe("create");
    expect(result.record.version).toBe(1);
    expect(result.record.value).toBe(1);
  });

  it("uses the deterministic daily record ID", async () => {
    const context = configureSuccessfulSave();

    const result = await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result.record.id).toBe(RECORD_ID);

    expect(
      mocks.transactionSet
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        id: RECORD_ID,
        path: RECORD_PATH,
      }),
      expect.objectContaining({
        id: RECORD_ID,
      })
    );
  });

  it("assigns the correct owner and habit", async () => {
    const context = configureSuccessfulSave();

    const result = await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result.record.userId).toBe(
      TEST_USER_ID
    );

    expect(result.record.habitId).toBe(
      TEST_HABIT_ID
    );
  });

  it("assigns the effective revision", async () => {
    const context = configureSuccessfulSave();

    const result = await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(
      result.record.habitRevisionId
    ).toBe(context.revisions[0].id);

    expect(result.revision).toEqual(
      context.revisions[0]
    );
  });

  it("preserves notes and source", async () => {
    const context = configureSuccessfulSave({
      input: {
        notes: "Completed this morning.",
        source: "schedule",
      },
    });

    const result = await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result.record.notes).toBe(
      "Completed this morning."
    );

    expect(result.record.source).toBe(
      "schedule"
    );
  });

  it("writes exactly one document", async () => {
    const context = configureSuccessfulSave();

    await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(
      mocks.transactionSet
    ).toHaveBeenCalledTimes(1);
  });

  it("does not modify the parent habit", async () => {
    const context = configureSuccessfulSave();

    await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    const writtenReference =
      mocks.transactionSet.mock.calls[0][0];

    expect(writtenReference.path).toBe(
      RECORD_PATH
    );

    expect(writtenReference.path).not.toBe(
      HABIT_PATH
    );
  });

  it("reads the habit and record before writing", async () => {
    const context = configureSuccessfulSave();

    await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(
      mocks.transactionGet
    ).toHaveBeenCalledTimes(2);

    expect(
      mocks.transactionGet
    ).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        path: HABIT_PATH,
      })
    );

    expect(
      mocks.transactionGet
    ).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        path: RECORD_PATH,
      })
    );

    const readOrder =
      mocks.transactionGet.mock.invocationCallOrder;

    const writeOrder =
      mocks.transactionSet.mock.invocationCallOrder;

    expect(readOrder[1]).toBeLessThan(
      writeOrder[0]
    );
  });

  it("loads revision history for the correct habit", async () => {
    const context = configureSuccessfulSave();

    await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(
      mocks.getValidatedHabitRevisionHistory
    ).toHaveBeenCalledWith(
      TEST_USER_ID,
      TEST_HABIT_ID
    );
  });

  it("uses server timestamps when creating", async () => {
    const context = configureSuccessfulSave();

    await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    const data =
      mocks.transactionSet.mock.calls[0][1];

    expect(data.createdAt).toEqual(
      serverTimestamp()
    );

    expect(data.updatedAt).toEqual(
      serverTimestamp()
    );
  });

  it("returns committed server timestamps", async () => {
    const context = configureSuccessfulSave();

    const result = await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result.record.createdAt).toBe(
      SERVER_TIMESTAMP
    );

    expect(result.record.updatedAt).toBe(
      SERVER_TIMESTAMP
    );
  });
});

/* =========================================================
   Record Updates
========================================================= */

describe("saveHabitRecord updates", () => {
  it("updates an existing record", async () => {
    const context = configureSuccessfulSave({
      existingRecord: createCurrentRecord(),

      input: {
        value: 0,
      },
    });

    const result = await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result.operation).toBe("update");
    expect(result.changed).toBe(true);
    expect(result.record.value).toBe(0);
    expect(result.record.version).toBe(2);
  });

  it("increments an existing higher version", async () => {
    const context = configureSuccessfulSave({
      existingRecord: createCurrentRecord({
        version: 7,
      }),

      input: {
        notes: "Updated notes.",
      },
    });

    const result = await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result.record.version).toBe(8);
  });

  it("preserves immutable record fields", async () => {
    const existingRecord =
      createCurrentRecord();

    const context = configureSuccessfulSave({
      existingRecord,

      input: {
        value: 0,
        notes: "Updated.",
      },
    });

    const result = await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result.record).toMatchObject({
      id: existingRecord.id,
      userId: existingRecord.userId,
      habitId: existingRecord.habitId,
      habitRevisionId:
        existingRecord.habitRevisionId,
      dateKey: existingRecord.dateKey,
      timezone: existingRecord.timezone,
      createdAt: existingRecord.createdAt,
    });
  });

  it("preserves the original Firestore creation timestamp", async () => {
    const existingRecord =
      createCurrentRecord();

    const context = configureSuccessfulSave({
      existingRecord,

      input: {
        notes: "Updated.",
      },
    });

    await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    const data =
      mocks.transactionSet.mock.calls[0][1];

    expect(data.createdAt).toEqual(
      Timestamp.fromDate(
        new Date(existingRecord.createdAt)
      )
    );

    expect(data.updatedAt).toEqual(
      serverTimestamp()
    );
  });

  it("returns the committed update timestamp", async () => {
    const context = configureSuccessfulSave({
      existingRecord: createCurrentRecord(),

      input: {
        notes: "Updated.",
      },
    });

    const result = await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result.record.updatedAt).toBe(
      SERVER_TIMESTAMP
    );
  });

  it("supports a notes-only update", async () => {
    const context = configureSuccessfulSave({
      existingRecord: createCurrentRecord(),

      input: {
        notes: "Additional context.",
      },
    });

    const result = await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result.operation).toBe("update");

    expect(result.record.notes).toBe(
      "Additional context."
    );

    expect(result.record.value).toBe(1);
  });

  it("supports a source-only update", async () => {
    const context = configureSuccessfulSave({
      existingRecord: createCurrentRecord(),

      input: {
        source: "schedule",
      },
    });

    const result = await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result.operation).toBe("update");
    expect(result.record.source).toBe("schedule");
  });

  it("writes only the existing record document", async () => {
    const context = configureSuccessfulSave({
      existingRecord: createCurrentRecord(),

      input: {
        value: 0,
      },
    });

    await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(
      mocks.transactionSet
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.transactionSet.mock.calls[0][0].path
    ).toBe(RECORD_PATH);
  });
});

/* =========================================================
   Unchanged Records
========================================================= */

describe("saveHabitRecord unchanged records", () => {
  it("returns an unchanged result", async () => {
    const existingRecord =
      createCurrentRecord();

    const context = configureSave({
      existingRecord,
    });

    const result = await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result.operation).toBe("unchanged");
    expect(result.changed).toBe(false);
    expect(result.record).toEqual(existingRecord);
  });

  it("does not write unchanged records", async () => {
    const context = configureSave({
      existingRecord: createCurrentRecord(),
    });

    await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });

  it("does not increment an unchanged record version", async () => {
    const context = configureSave({
      existingRecord: createCurrentRecord({
        version: 5,
      }),
    });

    const result = await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result.record.version).toBe(5);
  });

  it("does not perform post-commit verification for a no-op", async () => {
    const context = configureSave({
      existingRecord: createCurrentRecord(),
    });

    await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(
      mocks.getDocFromServer
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.getDocFromServer
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        path: HABIT_PATH,
      })
    );
  });
});

/* =========================================================
   Tracking Methods
========================================================= */

describe("saveHabitRecord tracking methods", () => {
  it("stores an explicit boolean zero", async () => {
    const context = configureSuccessfulSave({
      input: {
        value: 0,
      },
    });

    const result = await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result.operation).toBe("create");
    expect(result.record.value).toBe(0);

    expect(
      mocks.transactionSet
    ).toHaveBeenCalledTimes(1);
  });

  it.each([0.5, 2, 10])(
    "rejects invalid boolean value %s",
    async (value) => {
      const context = configureSave({
        input: {
          value,
        },
      });

      await expect(
        saveHabitRecord(
          TEST_USER_ID,
          context.parameters
        )
      ).rejects.toThrow();

      expect(
        mocks.transactionSet
      ).not.toHaveBeenCalled();
    }
  );

  it.each([0, 2.5, 10, 25])(
    "supports quantity value %s",
    async (value) => {
      const fixture =
        createQuantityHabitFixture(
          10,
          "pages"
        );

      const context = configureSuccessfulSave({
        habit: fixture.habit,
        revisions: [fixture.revision],

        input: {
          value,
        },
      });

      const result = await saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      );

      expect(result.record.value).toBe(value);
    }
  );

  it.each([0, 15, 30, 45.5])(
    "supports duration value %s",
    async (value) => {
      const fixture =
        createDurationHabitFixture(30);

      const context = configureSuccessfulSave({
        habit: fixture.habit,
        revisions: [fixture.revision],

        input: {
          value,
        },
      });

      const result = await saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      );

      expect(result.record.value).toBe(value);
    }
  );

  it.each([0, 1, 5])(
    "supports limit value %s",
    async (value) => {
      const fixture =
        createLimitHabitFixture(
          0,
          "cigarettes"
        );

      const context = configureSuccessfulSave({
        habit: fixture.habit,
        revisions: [fixture.revision],

        input: {
          value,
        },
      });

      const result = await saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      );

      expect(result.record.value).toBe(value);
    }
  );

  it("records a limit violation instead of rejecting it", async () => {
    const fixture =
      createLimitHabitFixture(
        0,
        "cigarettes"
      );

    const context = configureSuccessfulSave({
      habit: fixture.habit,
      revisions: [fixture.revision],

      input: {
        value: 3,
      },
    });

    const result = await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result.operation).toBe("create");
    expect(result.record.value).toBe(3);
  });
});

/* =========================================================
   Optimistic Concurrency
========================================================= */

describe("saveHabitRecord concurrency", () => {
  it("rejects a stale record version", async () => {
    const context = configureSave({
      existingRecord: createCurrentRecord({
        version: 3,
      }),

      expectedVersion: 2,

      input: {
        value: 0,
      },
    });

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(
      HabitRecordConflictError
    );

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });

  it("rejects a create when the record already exists", async () => {
    const context = configureSave({
      existingRecord: createCurrentRecord(),
      expectedVersion: null,
    });

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(
      HabitRecordConflictError
    );

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });

  it("rejects an update when the record no longer exists", async () => {
    const context = configureSave({
      existingRecord: null,
      expectedVersion: 1,
    });

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(
      HabitRecordConflictError
    );

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });

  it("rejects stale versions even for unchanged values", async () => {
    const context = configureSave({
      existingRecord: createCurrentRecord({
        version: 2,
      }),

      expectedVersion: 1,
    });

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(
      HabitRecordConflictError
    );
  });

  it("rejects a concurrently modified habit", async () => {
    const context = configureSave();

    mocks.transactionGet.mockResolvedValueOnce(
      createHabitSnapshot({
        ...context.habit,
        version: 2,
      })
    );

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(
      HabitConflictError
    );

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });

  it("rejects a concurrently changed habit configuration", async () => {
    const context = configureSave();

    mocks.transactionGet.mockResolvedValueOnce(
      createHabitSnapshot({
        ...context.habit,
        name: "Changed habit",
      })
    );

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(
      HabitConflictError
    );

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });

  it("rejects a concurrently changed revision pointer", async () => {
    const context = configureSave();

    mocks.transactionGet.mockResolvedValueOnce(
      createHabitSnapshot({
        ...context.habit,
        currentRevisionId: SECOND_REVISION_ID,
      })
    );

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(
      HabitConflictError
    );

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Habit and Revision Availability
========================================================= */

describe("saveHabitRecord habit availability", () => {
  it("rejects a missing habit before the transaction", async () => {
    const context = configureSave();

    mocks.getDocFromServer.mockResolvedValueOnce(
      createMissingSnapshot(TEST_HABIT_ID)
    );

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(
      HabitNotFoundError
    );

    expect(
      mocks.runTransaction
    ).not.toHaveBeenCalled();
  });

  it("rejects a habit deleted before the transaction read", async () => {
    const context = configureSave();

    mocks.transactionGet.mockResolvedValueOnce(
      createMissingSnapshot(TEST_HABIT_ID)
    );

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(
      HabitNotFoundError
    );

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });

  it("rejects an empty revision history", async () => {
    const context = configureSave({
      revisions: [],
    });

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(
      HabitRevisionIntegrityError
    );

    expect(
      mocks.runTransaction
    ).not.toHaveBeenCalled();
  });

  it("rejects a revision history with missing revisions", async () => {
    const context = configureSave({
      habit: createTestHabit({
        currentRevisionId: SECOND_REVISION_ID,
        version: 2,
      }),

      revisions: [
        createTestHabitRevision({
          id: SECOND_REVISION_ID,
          revisionNumber: 2,
        }),
      ],
    });

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toThrow();

    expect(
      mocks.runTransaction
    ).not.toHaveBeenCalled();
  });

  it("rejects a mismatched current revision pointer", async () => {
    const context = configureSave({
      habit: createTestHabit({
        currentRevisionId: SECOND_REVISION_ID,
      }),
    });

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toThrow();

    expect(
      mocks.runTransaction
    ).not.toHaveBeenCalled();
  });

  it("propagates revision-history read failures", async () => {
    const context = configureSave();

    const error = new Error(
      "Revision history unavailable."
    );

    mocks.getValidatedHabitRevisionHistory
      .mockRejectedValueOnce(error);

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBe(error);

    expect(
      mocks.runTransaction
    ).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Historical Eligibility
========================================================= */

describe("saveHabitRecord historical eligibility", () => {
  it("rejects future dates", async () => {
    const context = configureSave({
      input: {
        dateKey: "2026-12-05",
      },
    });

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(
      HabitRecordEligibilityError
    );

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });

  it("rejects dates before the habit starts", async () => {
    const context = configureSave({
      input: {
        dateKey: "2026-11-29",
      },
    });

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(
      HabitRecordEligibilityError
    );
  });

  it("rejects dates after the habit ends", async () => {
    const context = configureSave({
      habit: createTestHabit({
        endDate: "2026-12-02",
      }),

      revisions: [
        createTestHabitRevision({
          endDate: "2026-12-02",
        }),
      ],
    });

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(
      HabitRecordEligibilityError
    );
  });

  it("allows the final eligible date", async () => {
    const context = configureSuccessfulSave({
      habit: createTestHabit({
        endDate: "2026-12-02",
      }),

      revisions: [
        createTestHabitRevision({
          endDate: "2026-12-02",
        }),
      ],

      input: {
        dateKey: "2026-12-02",
      },
    });

    const result = await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result.record.dateKey).toBe(
      "2026-12-02"
    );
  });

  it("rejects an unscheduled weekday", async () => {
    const recurrence = {
      type: "selected-days" as const,
      days: ["monday" as const],
    };

    const context = configureSave({
      habit: createTestHabit({
        recurrence,
      }),

      revisions: [
        createTestHabitRevision({
          recurrence,
        }),
      ],
    });

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(
      HabitRecordEligibilityError
    );
  });

  it("allows a scheduled historical weekday", async () => {
    const recurrence = {
      type: "selected-days" as const,
      days: ["monday" as const],
    };

    const context = configureSuccessfulSave({
      habit: createTestHabit({
        recurrence,
      }),

      revisions: [
        createTestHabitRevision({
          recurrence,
        }),
      ],

      input: {
        dateKey: "2026-11-30",
      },
    });

    const result = await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result.operation).toBe("create");
  });

  it.each(["paused", "archived"] as const)(
    "rejects dates when the habit is %s",
    async (status) => {
      const fixture =
        createHistoricalStatusFixture(status);

      const context = configureSave({
        ...fixture,
      });

      await expect(
        saveHabitRecord(
          TEST_USER_ID,
          context.parameters
        )
      ).rejects.toBeInstanceOf(
        HabitRecordEligibilityError
      );

      expect(
        mocks.transactionSet
      ).not.toHaveBeenCalled();
    }
  );

  it.each(["paused", "archived"] as const)(
    "allows eligible historical dates for a currently %s habit",
    async (status) => {
      const fixture =
        createHistoricalStatusFixture(status);

      const context = configureSuccessfulSave({
        ...fixture,

        input: {
          dateKey: "2026-12-02",
        },
      });

      const result = await saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      );

      expect(result.operation).toBe("create");

      expect(
        result.record.habitRevisionId
      ).toBe(fixture.revisions[0].id);

      expect(result.revision.status).toBe(
        "active"
      );
    }
  );

  it("uses the historical tracking configuration", async () => {
    const firstRevision =
      createTestHabitRevision();

    const tracking = {
      type: "quantity" as const,
      target: 10,
      unit: "pages",
    };

    const secondRevision =
      createTestHabitRevision({
        id: SECOND_REVISION_ID,
        tracking,
        revisionNumber: 2,
        effectiveFrom: "2026-12-03",
      });

    const habit = createTestHabit({
      tracking,
      version: 2,
      currentRevisionId: SECOND_REVISION_ID,
    });

    const context = configureSave({
      habit,

      revisions: [
        firstRevision,
        secondRevision,
      ],

      input: {
        dateKey: "2026-12-02",
        value: 5,
      },
    });

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toThrow();

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });

  it("preserves the original revision after a presentation change", async () => {
    const firstRevision =
      createTestHabitRevision();

    const secondRevision =
      createTestHabitRevision({
        id: SECOND_REVISION_ID,
        name: "Renamed habit",
        revisionNumber: 2,
        effectiveFrom: TEST_TODAY,
      });

    const habit = createTestHabit({
      name: "Renamed habit",
      version: 2,
      currentRevisionId: SECOND_REVISION_ID,
    });

    const existingRecord =
      createCurrentRecord({
        habitRevisionId: firstRevision.id,
      });

    const context = configureSuccessfulSave({
      habit,

      revisions: [
        firstRevision,
        secondRevision,
      ],

      existingRecord,

      input: {
        notes: "Updated after rename.",
      },
    });

    const result = await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result.operation).toBe("update");

    expect(
      result.record.habitRevisionId
    ).toBe(firstRevision.id);

    expect(result.revision.id).toBe(
      secondRevision.id
    );
  });
});

/* =========================================================
   Regional Dates
========================================================= */

describe("saveHabitRecord regional dates", () => {
  it("uses the habit timezone rather than the UTC date", async () => {
    vi.setSystemTime(
      new Date("2026-12-03T23:30:00.000Z")
    );

    const context = configureSuccessfulSave();

    const result = await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result.record.dateKey).toBe(
      TEST_TODAY
    );
  });

  it("rejects a date that is still tomorrow in the habit timezone", async () => {
    vi.setSystemTime(
      new Date("2026-12-03T22:30:00.000Z")
    );

    const context = configureSave();

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(
      HabitRecordEligibilityError
    );

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Input Validation
========================================================= */

describe("saveHabitRecord input validation", () => {
  it.each(["", "/", ".", ".."])(
    "rejects invalid user ID %s",
    async (uid) => {
      await expect(
        saveHabitRecord(uid, {
          input: createSaveInput(),
          expectation: null,
        })
      ).rejects.toThrow();

      expect(
        mocks.getDocFromServer
      ).not.toHaveBeenCalled();

      expect(
        mocks.runTransaction
      ).not.toHaveBeenCalled();
    }
  );

  it.each(["", "/", ".", ".."])(
    "rejects invalid habit ID %s",
    async (habitId) => {
      await expect(
        saveHabitRecord(TEST_USER_ID, {
          input: createSaveInput({
            habitId,
          }),

          expectation: null,
        })
      ).rejects.toThrow();

      expect(
        mocks.getDocFromServer
      ).not.toHaveBeenCalled();
    }
  );

  it.each([
    "",
    "2026-02-30",
    "2026-13-01",
    "12/04/2026",
  ])(
    "rejects invalid date %s",
    async (dateKey) => {
      await expect(
        saveHabitRecord(TEST_USER_ID, {
          input: createSaveInput({
            dateKey,
          }),

          expectation: null,
        })
      ).rejects.toThrow();

      expect(
        mocks.runTransaction
      ).not.toHaveBeenCalled();
    }
  );

  it.each([
    -1,
    Infinity,
    NaN,
    1000001,
  ])(
    "rejects invalid record value %s",
    async (value) => {
      await expect(
        saveHabitRecord(TEST_USER_ID, {
          input: createSaveInput({
            value,
          }),

          expectation: null,
        })
      ).rejects.toThrow();

      expect(
        mocks.getDocFromServer
      ).not.toHaveBeenCalled();
    }
  );

  it.each([
    0,
    -1,
    1.5,
    Infinity,
    NaN,
    Number.MAX_SAFE_INTEGER + 1,
  ])(
    "rejects invalid expected version %s",
    async (expectedVersion) => {
      await expect(
        saveHabitRecord(TEST_USER_ID, {
          input: createSaveInput(),
          expectation: {
            version: expectedVersion,
            createdAt: "2026-11-30T08:00:00.000Z",
          },
        })
      ).rejects.toThrow();

      expect(
        mocks.runTransaction
      ).not.toHaveBeenCalled();
    }
  );

  it("rejects excessive notes", async () => {
    await expect(
      saveHabitRecord(TEST_USER_ID, {
        input: createSaveInput({
          notes: "a".repeat(2001),
        }),

        expectation: null,
      })
    ).rejects.toThrow();

    expect(
      mocks.getDocFromServer
    ).not.toHaveBeenCalled();
  });

  it("rejects unsupported record sources", async () => {
    await expect(
      saveHabitRecord(TEST_USER_ID, {
        input: createSaveInput({
          source:
            "unknown" as SaveHabitRecordInput["source"],
        }),

        expectation: null,
      })
    ).rejects.toThrow();

    expect(
      mocks.runTransaction
    ).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Ownership and Document Integrity
========================================================= */

describe("saveHabitRecord document integrity", () => {
  it("rejects a habit belonging to another user", async () => {
    const context = configureSave({
      habit: createTestHabit({
        userId: "another-user",
      }),
    });

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toThrow();

    expect(
      mocks.runTransaction
    ).not.toHaveBeenCalled();
  });

  it("rejects a revision belonging to another user", async () => {
    const context = configureSave({
      revisions: [
        createTestHabitRevision({
          userId: "another-user",
        }),
      ],
    });

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toThrow();

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });

  it("rejects a revision belonging to another habit", async () => {
    const context = configureSave({
      revisions: [
        createTestHabitRevision({
          habitId: "another-habit",
        }),
      ],
    });

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toThrow();

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });

  it("rejects a record belonging to another user", async () => {
    const context = configureSave({
      existingRecord: createCurrentRecord({
        userId: "another-user",
      }),
    });

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toThrow();

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });

  it("rejects an invalid deterministic record ID", async () => {
    const context = configureSave({
      existingRecord: {
        ...createCurrentRecord(),
        id: "incorrect-record-id",
      },
    });

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toThrow();

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });

  it("rejects an unknown original record revision", async () => {
    const context = configureSave({
      existingRecord: createCurrentRecord({
        habitRevisionId: "unknown-revision",
      }),
    });

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(
      HabitRecordIntegrityError
    );

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });

  it("rejects an incompatible record timezone", async () => {
    const context = configureSave({
      existingRecord: createCurrentRecord({
        timezone: "America/Chicago",
      }),
    });

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(
      HabitRecordIntegrityError
    );

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });

  it("rejects record version overflow", async () => {
    const context = configureSave({
      existingRecord: createCurrentRecord({
        version: Number.MAX_SAFE_INTEGER,
      }),

      input: {
        value: 0,
      },
    });

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(
      HabitRecordIntegrityError
    );

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Transaction Failures and Retries
========================================================= */

describe("saveHabitRecord transaction behavior", () => {
  it("propagates transaction failures", async () => {
    const context = configureSave();

    const error = new Error(
      "Transaction unavailable."
    );

    mocks.runTransaction.mockRejectedValueOnce(
      error
    );

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBe(error);

    expect(
      mocks.getDocFromServer
    ).toHaveBeenCalledTimes(1);
  });

  it("propagates transaction read failures", async () => {
    const context = configureSave();

    const error = new Error(
      "Transaction read failed."
    );

    mocks.transactionGet.mockRejectedValueOnce(
      error
    );

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBe(error);

    expect(
      mocks.transactionSet
    ).not.toHaveBeenCalled();
  });

  it("propagates transaction write failures", async () => {
    const context = configureSave();

    const error = new Error(
      "Transaction write failed."
    );

    mocks.transactionSet.mockImplementationOnce(
      () => {
        throw error;
      }
    );

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBe(error);

    expect(
      mocks.getDocFromServer
    ).toHaveBeenCalledTimes(1);
  });

  it("reuses the deterministic record ID on a transaction retry", async () => {
    const context = configureSuccessfulSave();

    mocks.runTransaction.mockImplementationOnce(
      async (
        _database: unknown,
        callback: (
          transaction: MockTransaction
        ) => Promise<unknown>
      ) => {
        const transaction = {
          get: mocks.transactionGet,
          set: mocks.transactionSet,
        };

        await callback(transaction);

        return callback(transaction);
      }
    );

    const result = await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result.operation).toBe("create");

    expect(
      mocks.transactionSet
    ).toHaveBeenCalledTimes(2);

    for (const call of
      mocks.transactionSet.mock.calls) {
      expect(call[0].id).toBe(RECORD_ID);
      expect(call[0].path).toBe(RECORD_PATH);
      expect(call[1].version).toBe(1);
    }
  });

  it("detects a concurrent creation during a retry", async () => {
    const context = configureSave();

    mocks.runTransaction.mockImplementationOnce(
      async (
        _database: unknown,
        callback: (
          transaction: MockTransaction
        ) => Promise<unknown>
      ) => {
        const transaction = {
          get: mocks.transactionGet,
          set: mocks.transactionSet,
        };

        await callback(transaction);

        mocks.transactionGet.mockImplementation(
          async (
            reference: MockDocumentReference
          ) => {
            if (reference.path === HABIT_PATH) {
              return context.habitSnapshot;
            }

            return createRecordSnapshot(
              createCurrentRecord()
            );
          }
        );

        return callback(transaction);
      }
    );

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(
      HabitRecordConflictError
    );

    expect(
      mocks.getDocFromServer
    ).toHaveBeenCalledTimes(1);
  });

  it("detects a concurrent update during a retry", async () => {
    const existingRecord =
      createCurrentRecord();

    const context = configureSave({
      existingRecord,

      input: {
        value: 0,
      },
    });

    mocks.runTransaction.mockImplementationOnce(
      async (
        _database: unknown,
        callback: (
          transaction: MockTransaction
        ) => Promise<unknown>
      ) => {
        const transaction = {
          get: mocks.transactionGet,
          set: mocks.transactionSet,
        };

        await callback(transaction);

        mocks.transactionGet.mockImplementation(
          async (
            reference: MockDocumentReference
          ) => {
            if (reference.path === HABIT_PATH) {
              return context.habitSnapshot;
            }

            return createRecordSnapshot({
              ...existingRecord,
              version: 2,
              notes: "Concurrent update.",
            });
          }
        );

        return callback(transaction);
      }
    );

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(
      HabitRecordConflictError
    );

    expect(
      mocks.getDocFromServer
    ).toHaveBeenCalledTimes(1);
  });
});

/* =========================================================
   Post-Commit Verification
========================================================= */

describe("saveHabitRecord post-commit verification", () => {
  it("reads the committed record from the server", async () => {
    const context = configureSuccessfulSave();

    await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(
      mocks.getDocFromServer
    ).toHaveBeenCalledTimes(2);

    expect(
      mocks.getDocFromServer
    ).toHaveBeenLastCalledWith(
      expect.objectContaining({
        path: RECORD_PATH,
      })
    );
  });

  it("returns the verified committed record", async () => {
    const context = configureSuccessfulSave();

    const result = await saveHabitRecord(
      TEST_USER_ID,
      context.parameters
    );

    expect(result.record).toEqual(
      context.committedRecord
    );
  });

  it("reports a missing committed record", async () => {
    const context = configureSave();

    mocks.getDocFromServer.mockImplementation(
      async (
        reference: MockDocumentReference
      ) => {
        if (reference.path === HABIT_PATH) {
          return context.habitSnapshot;
        }

        return createMissingSnapshot(RECORD_ID);
      }
    );

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toMatchObject({
      name: "HabitRecordSaveVerificationError",
      habitId: TEST_HABIT_ID,
      recordId: RECORD_ID,
    });

    expect(
      mocks.transactionSet
    ).toHaveBeenCalledTimes(1);
  });

  it("reports a failed verification read", async () => {
    const context = configureSave();

    mocks.getDocFromServer.mockImplementation(
      async (
        reference: MockDocumentReference
      ) => {
        if (reference.path === HABIT_PATH) {
          return context.habitSnapshot;
        }

        throw new Error(
          "Verification unavailable."
        );
      }
    );

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(
      HabitRecordSaveVerificationError
    );
  });

  const committedMismatches: Array<{
    label: string;
    changes: Partial<HabitRecord>;
  }> = [
    {
      label: "value",
      changes: {
        value: 0,
      },
    },
    {
      label: "notes",
      changes: {
        notes: "Unexpected notes.",
      },
    },
    {
      label: "source",
      changes: {
        source: "schedule",
      },
    },
    {
      label: "version",
      changes: {
        version: 2,
      },
    },
    {
      label: "owner",
      changes: {
        userId: "another-user",
      },
    },
    {
      label: "revision",
      changes: {
        habitRevisionId: "another-revision",
      },
    },
    {
      label: "timezone",
      changes: {
        timezone: "America/Chicago",
      },
    },
  ];

  it.each(committedMismatches)(
    "rejects a committed $label mismatch",
    async ({ changes }) => {
      const context = configureSuccessfulSave();

      mocks.getDocFromServer.mockImplementation(
        async (
          reference: MockDocumentReference
        ) => {
          if (reference.path === HABIT_PATH) {
            return context.habitSnapshot;
          }

          return createRecordSnapshot({
            ...context.committedRecord,
            ...changes,
          });
        }
      );

      await expect(
        saveHabitRecord(
          TEST_USER_ID,
          context.parameters
        )
      ).rejects.toBeInstanceOf(
        HabitRecordSaveVerificationError
      );

      expect(
        mocks.transactionSet
      ).toHaveBeenCalledTimes(1);
    }
  );

  it("rejects a changed creation timestamp after an update", async () => {
    const context = configureSuccessfulSave({
      existingRecord: createCurrentRecord(),

      input: {
        value: 0,
      },
    });

    mocks.getDocFromServer.mockImplementation(
      async (
        reference: MockDocumentReference
      ) => {
        if (reference.path === HABIT_PATH) {
          return context.habitSnapshot;
        }

        return createRecordSnapshot({
          ...context.committedRecord,
          createdAt: NOW,
        });
      }
    );

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(
      HabitRecordSaveVerificationError
    );
  });

  it("rejects unequal initial timestamps", async () => {
    const context = configureSuccessfulSave();

    mocks.getDocFromServer.mockImplementation(
      async (
        reference: MockDocumentReference
      ) => {
        if (reference.path === HABIT_PATH) {
          return context.habitSnapshot;
        }

        return createRecordSnapshot({
          ...context.committedRecord,
          createdAt: NOW,
        });
      }
    );

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(
      HabitRecordSaveVerificationError
    );
  });

  it("does not automatically retry a committed verification failure", async () => {
    const context = configureSave();

    await expect(
      saveHabitRecord(
        TEST_USER_ID,
        context.parameters
      )
    ).rejects.toBeInstanceOf(
      HabitRecordSaveVerificationError
    );

    expect(
      mocks.runTransaction
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.transactionSet
    ).toHaveBeenCalledTimes(1);
  });
});

/* =========================================================
   Verification Utility
========================================================= */

describe("assertSavedHabitRecordMatches", () => {
  it("accepts matching created records", () => {
    const record = createCurrentRecord();

    expect(() =>
      assertSavedHabitRecordMatches(
        record,
        record,
        "create"
      )
    ).not.toThrow();
  });

  it("accepts server-generated creation timestamps", () => {
    const expected = createCurrentRecord();

    const actual = {
      ...expected,
      createdAt: SERVER_TIMESTAMP,
      updatedAt: SERVER_TIMESTAMP,
    };

    expect(() =>
      assertSavedHabitRecordMatches(
        expected,
        actual,
        "create"
      )
    ).not.toThrow();
  });

  it("accepts a server-generated update timestamp", () => {
    const expected = createCurrentRecord({
      version: 2,
      updatedAt: NOW,
    });

    const actual = {
      ...expected,
      updatedAt: SERVER_TIMESTAMP,
    };

    expect(() =>
      assertSavedHabitRecordMatches(
        expected,
        actual,
        "update"
      )
    ).not.toThrow();
  });

  const mismatches: Array<{
    field: string;
    changes: Partial<HabitRecord>;
  }> = [
    {
      field: "id",
      changes: {
        id: "another-record",
      },
    },
    {
      field: "userId",
      changes: {
        userId: "another-user",
      },
    },
    {
      field: "habitId",
      changes: {
        habitId: "another-habit",
      },
    },
    {
      field: "habitRevisionId",
      changes: {
        habitRevisionId: "another-revision",
      },
    },
    {
      field: "dateKey",
      changes: {
        dateKey: "2026-12-03",
      },
    },
    {
      field: "timezone",
      changes: {
        timezone: "America/Chicago",
      },
    },
    {
      field: "value",
      changes: {
        value: 0,
      },
    },
    {
      field: "notes",
      changes: {
        notes: "Different notes.",
      },
    },
    {
      field: "source",
      changes: {
        source: "schedule",
      },
    },
    {
      field: "version",
      changes: {
        version: 2,
      },
    },
  ];

  it.each(mismatches)(
    "rejects a $field mismatch",
    ({ changes }) => {
      const expected = createCurrentRecord();

      expect(() =>
        assertSavedHabitRecordMatches(
          expected,
          {
            ...expected,
            ...changes,
          },
          "create"
        )
      ).toThrow(HabitRecordIntegrityError);
    }
  );

  it("rejects a changed original creation timestamp", () => {
    const expected = createCurrentRecord({
      version: 2,
      updatedAt: NOW,
    });

    expect(() =>
      assertSavedHabitRecordMatches(
        expected,
        {
          ...expected,
          createdAt: NOW,
        },
        "update"
      )
    ).toThrow(HabitRecordIntegrityError);
  });

  it("rejects different initial creation and update timestamps", () => {
    const expected = createCurrentRecord();

    expect(() =>
      assertSavedHabitRecordMatches(
        expected,
        {
          ...expected,
          updatedAt: SERVER_TIMESTAMP,
        },
        "create"
      )
    ).toThrow(HabitRecordIntegrityError);
  });

  it("rejects an update timestamp preceding creation", () => {
    const expected = createCurrentRecord({
      version: 2,
      createdAt: NOW,
      updatedAt: SERVER_TIMESTAMP,
    });

    expect(() =>
      assertSavedHabitRecordMatches(
        expected,
        {
          ...expected,
          updatedAt:
            "2026-12-03T10:00:00.000Z",
        },
        "update"
      )
    ).toThrow(HabitRecordIntegrityError);
  });
});

/* =========================================================
   Verification Error
========================================================= */

describe("HabitRecordSaveVerificationError", () => {
  it("provides the affected habit and record IDs", () => {
    const error =
      new HabitRecordSaveVerificationError(
        TEST_HABIT_ID,
        RECORD_ID
      );

    expect(error.name).toBe(
      "HabitRecordSaveVerificationError"
    );

    expect(error.habitId).toBe(TEST_HABIT_ID);
    expect(error.recordId).toBe(RECORD_ID);
    expect(error).toBeInstanceOf(Error);
  });

  it("instructs the caller to refresh", () => {
    const error =
      new HabitRecordSaveVerificationError(
        TEST_HABIT_ID,
        RECORD_ID
      );

    expect(error.message).toContain("Refresh");
  });
});