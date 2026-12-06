import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  Timestamp,
  FieldValue,
  serverTimestamp,
  type DocumentData,
  type DocumentSnapshot,
} from "firebase/firestore";

import {
  deserializeHabit,
  deserializeHabitRevision,
  deserializeHabitRecord,
  serializeNewHabit,
  serializeUpdatedHabit,
  serializeNewHabitRevision,
  serializeNewHabitRecord,
  serializeUpdatedHabitRecord,
  assertHabitRecordIdentity,
} from "./habitSerialization";

import {
  createTestHabit,
  createTestHabitRevision,
  createTestHabitRecord,
  TEST_USER_ID,
  TEST_TIMESTAMP,
} from "@/features/habits/testing/fixtures";

/* =========================================================
   Prevent Firebase client initialization
========================================================= */

vi.mock("./client", () => ({
  db: {},
}));

/* =========================================================
   Shared test helpers
========================================================= */

const CREATED_AT = Timestamp.fromDate(
  new Date(TEST_TIMESTAMP)
);

const UPDATED_AT = Timestamp.fromDate(
  new Date("2026-12-04T10:00:00.000Z")
);

const PRECISE_TIMESTAMP = new Timestamp(
  CREATED_AT.seconds,
  123456789
);

function createSnapshot(
  id: string,
  data?: DocumentData
): DocumentSnapshot<DocumentData> {
  return {
    id,
    exists: () => data !== undefined,
    data: () => data,
  } as unknown as DocumentSnapshot<DocumentData>;
}

function createStoredHabit(
  overrides: DocumentData = {}
): DocumentData {
  return {
    ...createTestHabit(),
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    ...overrides,
  };
}

function createStoredRevision(
  overrides: DocumentData = {}
): DocumentData {
  return {
    ...createTestHabitRevision(),
    createdAt: CREATED_AT,
    ...overrides,
  };
}

function createStoredRecord(
  overrides: DocumentData = {}
): DocumentData {
  return {
    ...createTestHabitRecord(),
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    ...overrides,
  };
}

function expectServerTimestamp(
  value: unknown
): void {
  expect(value).toBeInstanceOf(FieldValue);

  expect(
    (value as FieldValue).isEqual(
      serverTimestamp()
    )
  ).toBe(true);
}

/* =========================================================
   Habit deserialization
========================================================= */

describe("Habit deserialization", () => {
  it("deserializes a valid habit document", () => {
    const data = createStoredHabit();

    const result = deserializeHabit(
      createSnapshot(data.id, data),
      TEST_USER_ID
    );

    expect(result).toEqual({
      ...createTestHabit(),
      createdAt: CREATED_AT.toDate().toISOString(),
      updatedAt: UPDATED_AT.toDate().toISOString(),
    });
  });

  it("preserves nested tracking configuration", () => {
    const tracking = {
      type: "quantity",
      target: 20,
      unit: "pages",
    };

    const data = createStoredHabit({
      tracking,
    });

    const result = deserializeHabit(
      createSnapshot(data.id, data),
      TEST_USER_ID
    );

    expect(result.tracking).toEqual(tracking);
  });

  it("preserves recurrence configuration", () => {
    const recurrence = {
      type: "selected-days",
      days: ["monday", "wednesday", "friday"],
    };

    const data = createStoredHabit({
      recurrence,
    });

    const result = deserializeHabit(
      createSnapshot(data.id, data),
      TEST_USER_ID
    );

    expect(result.recurrence).toEqual(recurrence);
  });

  it("preserves nullable configuration fields", () => {
    const data = createStoredHabit();

    const result = deserializeHabit(
      createSnapshot(data.id, data),
      TEST_USER_ID
    );

    expect(result.customCategory).toBeNull();
    expect(result.endDate).toBeNull();
  });

  it("rejects a nonexistent document", () => {
    expect(() =>
      deserializeHabit(
        createSnapshot("missing-habit"),
        TEST_USER_ID
      )
    ).toThrow(/does not exist/i);
  });

  it("rejects a mismatched document identifier", () => {
    expect(() =>
      deserializeHabit(
        createSnapshot(
          "different-habit",
          createStoredHabit()
        ),
        TEST_USER_ID
      )
    ).toThrow(/ownership or identity/i);
  });

  it("rejects incorrect ownership", () => {
    const data = createStoredHabit({
      userId: "different-user",
    });

    expect(() =>
      deserializeHabit(
        createSnapshot(data.id, data),
        TEST_USER_ID
      )
    ).toThrow(/ownership or identity/i);
  });

  it("rejects an invalid requested user identifier", () => {
    const data = createStoredHabit();

    expect(() =>
      deserializeHabit(
        createSnapshot(data.id, data),
        "invalid/user"
      )
    ).toThrow();
  });

  it("rejects unexpected document fields", () => {
    const data = createStoredHabit({
      unexpectedField: true,
    });

    expect(() =>
      deserializeHabit(
        createSnapshot(data.id, data),
        TEST_USER_ID
      )
    ).toThrow();
  });

  it("rejects an invalid habit status", () => {
    const data = createStoredHabit({
      status: "deleted",
    });

    expect(() =>
      deserializeHabit(
        createSnapshot(data.id, data),
        TEST_USER_ID
      )
    ).toThrow();
  });

  it("rejects invalid document versions", () => {
    const data = createStoredHabit({
      version: 0,
    });

    expect(() =>
      deserializeHabit(
        createSnapshot(data.id, data),
        TEST_USER_ID
      )
    ).toThrow();
  });

  it("rejects invalid tracking configurations", () => {
    const data = createStoredHabit({
      tracking: {
        type: "quantity",
        target: -10,
        unit: "pages",
      },
    });

    expect(() =>
      deserializeHabit(
        createSnapshot(data.id, data),
        TEST_USER_ID
      )
    ).toThrow();
  });

  it("rejects invalid recurrence configurations", () => {
    const data = createStoredHabit({
      recurrence: {
        type: "selected-days",
        days: [],
      },
    });

    expect(() =>
      deserializeHabit(
        createSnapshot(data.id, data),
        TEST_USER_ID
      )
    ).toThrow();
  });

  it("does not mutate the original document data", () => {
    const data = createStoredHabit();

    const original = {
      ...data,
    };

    deserializeHabit(
      createSnapshot(data.id, data),
      TEST_USER_ID
    );

    expect(data).toEqual(original);
    expect(data.createdAt).toBe(CREATED_AT);
    expect(data.updatedAt).toBe(UPDATED_AT);
  });
});

/* =========================================================
   Strict timestamp validation
========================================================= */

describe("Habit Firestore timestamp validation", () => {
  const invalidTimestamps = [
    undefined,
    null,
    TEST_TIMESTAMP,
    new Date(TEST_TIMESTAMP),
    123456789,
    {},
    {
      seconds: CREATED_AT.seconds,
      nanoseconds: CREATED_AT.nanoseconds,
    },
    serverTimestamp(),
  ];

  it.each(invalidTimestamps)(
    "rejects invalid creation timestamp %s",
    (value) => {
      const data = createStoredHabit({
        createdAt: value,
      });

      expect(() =>
        deserializeHabit(
          createSnapshot(data.id, data),
          TEST_USER_ID
        )
      ).toThrow(/createdAt/i);
    }
  );

  it.each(invalidTimestamps)(
    "rejects invalid modification timestamp %s",
    (value) => {
      const data = createStoredHabit({
        updatedAt: value,
      });

      expect(() =>
        deserializeHabit(
          createSnapshot(data.id, data),
          TEST_USER_ID
        )
      ).toThrow(/updatedAt/i);
    }
  );

  it("converts precise Firestore timestamps to ISO strings", () => {
    const data = createStoredHabit({
      createdAt: PRECISE_TIMESTAMP,
    });

    const result = deserializeHabit(
      createSnapshot(data.id, data),
      TEST_USER_ID
    );

    expect(result.createdAt).toBe(
      PRECISE_TIMESTAMP.toDate().toISOString()
    );
  });
});

/* =========================================================
   Revision deserialization
========================================================= */

describe("Habit revision deserialization", () => {
  it("deserializes a valid historical revision", () => {
    const data = createStoredRevision();

    const result = deserializeHabitRevision(
      createSnapshot(data.id, data),
      TEST_USER_ID
    );

    expect(result).toEqual(
      createTestHabitRevision()
    );
  });

  it("preserves historical revision numbers", () => {
    const data = createStoredRevision({
      revisionNumber: 5,
    });

    const result = deserializeHabitRevision(
      createSnapshot(data.id, data),
      TEST_USER_ID
    );

    expect(result.revisionNumber).toBe(5);
  });

  it("preserves historical effective dates", () => {
    const data = createStoredRevision({
      effectiveFrom: "2026-12-03",
    });

    const result = deserializeHabitRevision(
      createSnapshot(data.id, data),
      TEST_USER_ID
    );

    expect(result.effectiveFrom).toBe(
      "2026-12-03"
    );
  });

  it("rejects nonexistent revisions", () => {
    expect(() =>
      deserializeHabitRevision(
        createSnapshot("missing-revision"),
        TEST_USER_ID
      )
    ).toThrow(/does not exist/i);
  });

  it("rejects incorrect revision ownership", () => {
    const data = createStoredRevision({
      userId: "different-user",
    });

    expect(() =>
      deserializeHabitRevision(
        createSnapshot(data.id, data),
        TEST_USER_ID
      )
    ).toThrow(/ownership or identity/i);
  });

  it("rejects mismatched revision identifiers", () => {
    expect(() =>
      deserializeHabitRevision(
        createSnapshot(
          "different-revision",
          createStoredRevision()
        ),
        TEST_USER_ID
      )
    ).toThrow(/ownership or identity/i);
  });

  it("rejects invalid revision numbers", () => {
    const data = createStoredRevision({
      revisionNumber: 0,
    });

    expect(() =>
      deserializeHabitRevision(
        createSnapshot(data.id, data),
        TEST_USER_ID
      )
    ).toThrow();
  });

  it("rejects invalid creation timestamps", () => {
    const data = createStoredRevision({
      createdAt: TEST_TIMESTAMP,
    });

    expect(() =>
      deserializeHabitRevision(
        createSnapshot(data.id, data),
        TEST_USER_ID
      )
    ).toThrow(/createdAt/i);
  });

  it("rejects unexpected modification timestamps", () => {
    const data = createStoredRevision({
      updatedAt: UPDATED_AT,
    });

    expect(() =>
      deserializeHabitRevision(
        createSnapshot(data.id, data),
        TEST_USER_ID
      )
    ).toThrow();
  });

  it("does not mutate historical revision data", () => {
    const data = createStoredRevision();

    const original = {
      ...data,
    };

    deserializeHabitRevision(
      createSnapshot(data.id, data),
      TEST_USER_ID
    );

    expect(data).toEqual(original);
  });
});

/* =========================================================
   Record identity
========================================================= */

describe("Deterministic habit record identity", () => {
  it("accepts a correctly generated record identifier", () => {
    expect(() =>
      assertHabitRecordIdentity(
        createTestHabitRecord()
      )
    ).not.toThrow();
  });

  it("rejects arbitrary record identifiers", () => {
    const record = {
      ...createTestHabitRecord(),
      id: "arbitrary-record",
    };

    expect(() =>
      assertHabitRecordIdentity(record)
    ).toThrow(/identifier/i);
  });

  it("rejects identifiers belonging to another habit", () => {
    const record = {
      ...createTestHabitRecord(),
      id: "different-habit_2026-11-30",
    };

    expect(() =>
      assertHabitRecordIdentity(record)
    ).toThrow(/identifier/i);
  });

  it("rejects identifiers belonging to another date", () => {
    const record = {
      ...createTestHabitRecord(),
      id: "test-habit-001_2026-12-01",
    };

    expect(() =>
      assertHabitRecordIdentity(record)
    ).toThrow(/identifier/i);
  });
});

/* =========================================================
   Record deserialization
========================================================= */

describe("Habit record deserialization", () => {
  it("deserializes a valid record", () => {
    const data = createStoredRecord();

    const result = deserializeHabitRecord(
      createSnapshot(data.id, data),
      TEST_USER_ID
    );

    expect(result).toEqual({
      ...createTestHabitRecord(),
      updatedAt: UPDATED_AT.toDate().toISOString(),
    });
  });

  it("preserves explicitly recorded zero values", () => {
    const data = createStoredRecord({
      value: 0,
    });

    const result = deserializeHabitRecord(
      createSnapshot(data.id, data),
      TEST_USER_ID
    );

    expect(result.value).toBe(0);
  });

  it("preserves fractional measurements", () => {
    const data = createStoredRecord({
      value: 12.75,
    });

    const result = deserializeHabitRecord(
      createSnapshot(data.id, data),
      TEST_USER_ID
    );

    expect(result.value).toBe(12.75);
  });

  it("preserves schedule-generated record sources", () => {
    const data = createStoredRecord({
      source: "schedule",
    });

    const result = deserializeHabitRecord(
      createSnapshot(data.id, data),
      TEST_USER_ID
    );

    expect(result.source).toBe("schedule");
  });

  it("preserves record notes", () => {
    const data = createStoredRecord({
      notes: "Completed today's activity.",
    });

    const result = deserializeHabitRecord(
      createSnapshot(data.id, data),
      TEST_USER_ID
    );

    expect(result.notes).toBe(
      "Completed today's activity."
    );
  });

  it("rejects nonexistent records", () => {
    expect(() =>
      deserializeHabitRecord(
        createSnapshot("missing-record"),
        TEST_USER_ID
      )
    ).toThrow(/does not exist/i);
  });

  it("rejects incorrect record ownership", () => {
    const data = createStoredRecord({
      userId: "different-user",
    });

    expect(() =>
      deserializeHabitRecord(
        createSnapshot(data.id, data),
        TEST_USER_ID
      )
    ).toThrow(/ownership or identity/i);
  });

  it("rejects mismatched snapshot identifiers", () => {
    expect(() =>
      deserializeHabitRecord(
        createSnapshot(
          "different-record",
          createStoredRecord()
        ),
        TEST_USER_ID
      )
    ).toThrow(/ownership or identity/i);
  });

  it("rejects matching but nondeterministic identifiers", () => {
    const data = createStoredRecord({
      id: "arbitrary-record",
    });

    expect(() =>
      deserializeHabitRecord(
        createSnapshot(data.id, data),
        TEST_USER_ID
      )
    ).toThrow(/identifier/i);
  });

  it("rejects negative measurements", () => {
    const data = createStoredRecord({
      value: -1,
    });

    expect(() =>
      deserializeHabitRecord(
        createSnapshot(data.id, data),
        TEST_USER_ID
      )
    ).toThrow();
  });

  it("rejects invalid record sources", () => {
    const data = createStoredRecord({
      source: "unknown",
    });

    expect(() =>
      deserializeHabitRecord(
        createSnapshot(data.id, data),
        TEST_USER_ID
      )
    ).toThrow();
  });

  it("rejects invalid creation timestamps", () => {
    const data = createStoredRecord({
      createdAt: null,
    });

    expect(() =>
      deserializeHabitRecord(
        createSnapshot(data.id, data),
        TEST_USER_ID
      )
    ).toThrow(/createdAt/i);
  });

  it("rejects invalid modification timestamps", () => {
    const data = createStoredRecord({
      updatedAt: TEST_TIMESTAMP,
    });

    expect(() =>
      deserializeHabitRecord(
        createSnapshot(data.id, data),
        TEST_USER_ID
      )
    ).toThrow(/updatedAt/i);
  });

  it("rejects unexpected document fields", () => {
    const data = createStoredRecord({
      unexpected: true,
    });

    expect(() =>
      deserializeHabitRecord(
        createSnapshot(data.id, data),
        TEST_USER_ID
      )
    ).toThrow();
  });

  it("does not mutate stored record data", () => {
    const data = createStoredRecord();

    const original = {
      ...data,
    };

    deserializeHabitRecord(
      createSnapshot(data.id, data),
      TEST_USER_ID
    );

    expect(data).toEqual(original);
  });
});

/* =========================================================
   New habit serialization
========================================================= */

describe("New habit serialization", () => {
  it("serializes a valid new habit", () => {
    const habit = createTestHabit();

    const result = serializeNewHabit(habit);

    expect(result.id).toBe(habit.id);
    expect(result.userId).toBe(habit.userId);
    expect(result.version).toBe(1);
    expect(result.tracking).toEqual(habit.tracking);
    expect(result.recurrence).toEqual(habit.recurrence);
  });

  it("uses server-generated creation timestamps", () => {
    const result = serializeNewHabit(
      createTestHabit()
    );

    expectServerTimestamp(result.createdAt);
  });

  it("uses server-generated modification timestamps", () => {
    const result = serializeNewHabit(
      createTestHabit()
    );

    expectServerTimestamp(result.updatedAt);
  });

  it("preserves nullable fields", () => {
    const result = serializeNewHabit(
      createTestHabit()
    );

    expect(result.customCategory).toBeNull();
    expect(result.endDate).toBeNull();
  });

  it("rejects versions greater than one", () => {
    expect(() =>
      serializeNewHabit(
        createTestHabit({
          version: 2,
        })
      )
    ).toThrow(/version one/i);
  });

  it("rejects invalid domain entities", () => {
    const habit = {
      ...createTestHabit(),
      name: "",
    };

    expect(() =>
      serializeNewHabit(habit)
    ).toThrow();
  });

  it("does not mutate the original habit", () => {
    const habit = createTestHabit();
    const original = structuredClone(habit);

    serializeNewHabit(habit);

    expect(habit).toEqual(original);
  });
});

/* =========================================================
   Updated habit serialization
========================================================= */

describe("Updated habit serialization", () => {
  it("serializes an incremented habit version", () => {
    const habit = createTestHabit({
      version: 2,
      name: "Updated Habit",
    });

    const result = serializeUpdatedHabit(
      habit,
      CREATED_AT
    );

    expect(result.version).toBe(2);
    expect(result.name).toBe("Updated Habit");
  });

  it("preserves the original creation timestamp", () => {
    const result = serializeUpdatedHabit(
      createTestHabit({
        version: 2,
      }),
      CREATED_AT
    );

    expect(result.createdAt).toBe(CREATED_AT);
  });

  it("preserves sub-millisecond timestamp precision", () => {
    const habit = createTestHabit({
      version: 2,
      createdAt:
        PRECISE_TIMESTAMP.toDate().toISOString(),
    });

    const result = serializeUpdatedHabit(
      habit,
      PRECISE_TIMESTAMP
    );

    expect(result.createdAt).toBe(
      PRECISE_TIMESTAMP
    );

    expect(result.createdAt.nanoseconds).toBe(
      123456789
    );
  });

  it("uses a server-generated modification timestamp", () => {
    const result = serializeUpdatedHabit(
      createTestHabit({
        version: 2,
      }),
      CREATED_AT
    );

    expectServerTimestamp(result.updatedAt);
  });

  it("rejects version-one updates", () => {
    expect(() =>
      serializeUpdatedHabit(
        createTestHabit(),
        CREATED_AT
      )
    ).toThrow(/incremented version/i);
  });

  it("rejects modified creation dates", () => {
    const habit = createTestHabit({
      version: 2,
      createdAt: "2026-12-04T10:00:00.000Z",
    });

    expect(() =>
      serializeUpdatedHabit(
        habit,
        CREATED_AT
      )
    ).toThrow(/cannot be changed/i);
  });

  it("rejects invalid original Firestore timestamps", () => {
    expect(() =>
      serializeUpdatedHabit(
        createTestHabit({
          version: 2,
        }),
        TEST_TIMESTAMP
      )
    ).toThrow(/createdAt/i);
  });

  it("does not mutate the original habit", () => {
    const habit = createTestHabit({
      version: 2,
    });

    const original = structuredClone(habit);

    serializeUpdatedHabit(
      habit,
      CREATED_AT
    );

    expect(habit).toEqual(original);
  });
});

/* =========================================================
   New revision serialization
========================================================= */

describe("New habit revision serialization", () => {
  it("serializes a valid initial revision", () => {
    const revision = createTestHabitRevision();

    const result =
      serializeNewHabitRevision(revision);

    expect(result.id).toBe(revision.id);
    expect(result.habitId).toBe(revision.habitId);
    expect(result.revisionNumber).toBe(1);
    expect(result.tracking).toEqual(
      revision.tracking
    );
  });

  it("supports subsequent immutable revisions", () => {
    const revision = createTestHabitRevision({
      revisionNumber: 5,
    });

    const result =
      serializeNewHabitRevision(revision);

    expect(result.revisionNumber).toBe(5);
  });

  it("uses a server-generated creation timestamp", () => {
    const result = serializeNewHabitRevision(
      createTestHabitRevision()
    );

    expectServerTimestamp(result.createdAt);
  });

  it("does not introduce a modification timestamp", () => {
    const result = serializeNewHabitRevision(
      createTestHabitRevision()
    );

    expect(result).not.toHaveProperty("updatedAt");
  });

  it("rejects invalid revision numbers", () => {
    const revision = {
      ...createTestHabitRevision(),
      revisionNumber: 0,
    };

    expect(() =>
      serializeNewHabitRevision(revision)
    ).toThrow();
  });

  it("rejects unexpected revision fields", () => {
    const revision = {
      ...createTestHabitRevision(),
      updatedAt: TEST_TIMESTAMP,
    };

    expect(() =>
      serializeNewHabitRevision(revision)
    ).toThrow();
  });

  it("does not mutate the original revision", () => {
    const revision = createTestHabitRevision();

    const original = structuredClone(revision);

    serializeNewHabitRevision(revision);

    expect(revision).toEqual(original);
  });
});

/* =========================================================
   New record serialization
========================================================= */

describe("New habit record serialization", () => {
  it("serializes a valid initial record", () => {
    const record = createTestHabitRecord();

    const result =
      serializeNewHabitRecord(record);

    expect(result.id).toBe(record.id);
    expect(result.habitId).toBe(record.habitId);
    expect(result.habitRevisionId).toBe(
      record.habitRevisionId
    );
    expect(result.version).toBe(1);
  });

  it("uses server-generated timestamps", () => {
    const result = serializeNewHabitRecord(
      createTestHabitRecord()
    );

    expectServerTimestamp(result.createdAt);
    expectServerTimestamp(result.updatedAt);
  });

  it("preserves explicitly recorded zero values", () => {
    const result = serializeNewHabitRecord(
      createTestHabitRecord({
        value: 0,
      })
    );

    expect(result.value).toBe(0);
  });

  it("preserves fractional values", () => {
    const result = serializeNewHabitRecord(
      createTestHabitRecord({
        value: 12.75,
      })
    );

    expect(result.value).toBe(12.75);
  });

  it("rejects nondeterministic record identifiers", () => {
    expect(() =>
      serializeNewHabitRecord(
        {
          ...createTestHabitRecord(),
          id: "invalid-record",
        }
      )
    ).toThrow(/identifier/i);
  });

  it("rejects versions greater than one", () => {
    expect(() =>
      serializeNewHabitRecord(
        createTestHabitRecord({
          version: 2,
        })
      )
    ).toThrow(/version one/i);
  });

  it("rejects invalid measurement values", () => {
    const record = {
      ...createTestHabitRecord(),
      value: -1,
    };

    expect(() =>
      serializeNewHabitRecord(record)
    ).toThrow();
  });

  it("does not mutate the original record", () => {
    const record = createTestHabitRecord();

    const original = structuredClone(record);

    serializeNewHabitRecord(record);

    expect(record).toEqual(original);
  });
});

/* =========================================================
   Updated record serialization
========================================================= */

describe("Updated habit record serialization", () => {
  it("serializes updated measurements", () => {
    const record = createTestHabitRecord({
      version: 2,
      value: 25,
      notes: "Updated measurement.",
    });

    const result = serializeUpdatedHabitRecord(
      record,
      CREATED_AT
    );

    expect(result.version).toBe(2);
    expect(result.value).toBe(25);
    expect(result.notes).toBe(
      "Updated measurement."
    );
  });

  it("preserves the original creation timestamp", () => {
    const result = serializeUpdatedHabitRecord(
      createTestHabitRecord({
        version: 2,
      }),
      CREATED_AT
    );

    expect(result.createdAt).toBe(CREATED_AT);
  });

  it("preserves sub-millisecond timestamp precision", () => {
    const record = createTestHabitRecord({
      version: 2,
      createdAt:
        PRECISE_TIMESTAMP.toDate().toISOString(),
    });

    const result = serializeUpdatedHabitRecord(
      record,
      PRECISE_TIMESTAMP
    );

    expect(result.createdAt).toBe(
      PRECISE_TIMESTAMP
    );

    expect(result.createdAt.nanoseconds).toBe(
      123456789
    );
  });

  it("uses a server-generated modification timestamp", () => {
    const result = serializeUpdatedHabitRecord(
      createTestHabitRecord({
        version: 2,
      }),
      CREATED_AT
    );

    expectServerTimestamp(result.updatedAt);
  });

  it("preserves zero-valued updates", () => {
    const result = serializeUpdatedHabitRecord(
      createTestHabitRecord({
        version: 2,
        value: 0,
      }),
      CREATED_AT
    );

    expect(result.value).toBe(0);
  });

  it("rejects version-one updates", () => {
    expect(() =>
      serializeUpdatedHabitRecord(
        createTestHabitRecord(),
        CREATED_AT
      )
    ).toThrow(/incremented version/i);
  });

  it("rejects nondeterministic record identifiers", () => {
    expect(() =>
      serializeUpdatedHabitRecord(
        {
          ...createTestHabitRecord({ version: 2 }),
          id: "invalid-record",
        },
        CREATED_AT
      )
    ).toThrow(/identifier/i);
  });

  it("rejects modified creation dates", () => {
    const record = createTestHabitRecord({
      version: 2,
      createdAt: "2026-12-04T10:00:00.000Z",
    });

    expect(() =>
      serializeUpdatedHabitRecord(
        record,
        CREATED_AT
      )
    ).toThrow(/cannot be changed/i);
  });

  it("rejects invalid original timestamps", () => {
    expect(() =>
      serializeUpdatedHabitRecord(
        createTestHabitRecord({
          version: 2,
        }),
        new Date(TEST_TIMESTAMP)
      )
    ).toThrow(/createdAt/i);
  });

  it("does not mutate the original record", () => {
    const record = createTestHabitRecord({
      version: 2,
    });

    const original = structuredClone(record);

    serializeUpdatedHabitRecord(
      record,
      CREATED_AT
    );

    expect(record).toEqual(original);
  });
});

/* =========================================================
   Serialization round trips

   Simulate committed server timestamps before reading
   serialized documents back into domain entities.
========================================================= */

describe("Habit serialization round trips", () => {
  it("preserves habit configuration through a round trip", () => {
    const habit = createTestHabit();

    const stored = {
      ...serializeNewHabit(habit),
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
    };

    const result = deserializeHabit(
      createSnapshot(habit.id, stored),
      TEST_USER_ID
    );

    expect(result).toEqual(habit);
  });

  it("preserves historical revisions through a round trip", () => {
    const revision = createTestHabitRevision();

    const stored = {
      ...serializeNewHabitRevision(revision),
      createdAt: CREATED_AT,
    };

    const result = deserializeHabitRevision(
      createSnapshot(revision.id, stored),
      TEST_USER_ID
    );

    expect(result).toEqual(revision);
  });

  it("preserves records through a round trip", () => {
    const record = createTestHabitRecord({
      value: 0,
    });

    const stored = {
      ...serializeNewHabitRecord(record),
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
    };

    const result = deserializeHabitRecord(
      createSnapshot(record.id, stored),
      TEST_USER_ID
    );

    expect(result).toEqual(record);
  });

  it("preserves creation timestamps across read and update operations", () => {
    const data = createStoredHabit({
      createdAt: PRECISE_TIMESTAMP,
    });

    const habit = deserializeHabit(
      createSnapshot(data.id, data),
      TEST_USER_ID
    );

    const updated = serializeUpdatedHabit(
      {
        ...habit,
        version: habit.version + 1,
        name: "Updated Habit",
      },
      data.createdAt
    );

    expect(updated.createdAt).toBe(
      PRECISE_TIMESTAMP
    );

    expect(updated.version).toBe(2);
    expectServerTimestamp(updated.updatedAt);
  });
});