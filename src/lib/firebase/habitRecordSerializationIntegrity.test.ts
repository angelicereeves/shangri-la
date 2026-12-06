import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { ZodError } from "zod";

import {
  Timestamp,
  FieldValue,
  serverTimestamp,
  type DocumentData,
  type DocumentSnapshot,
} from "firebase/firestore";

import {
  assertHabitRecordIdentity,
  deserializeHabitRecord,
  serializeNewHabitRecord,
  serializeUpdatedHabitRecord,
} from "./habitSerialization";

import {
  HabitRecordIntegrityError,
} from "@/lib/errors/habitRecordErrors";

import {
  createHabitRecordId,
} from "@/lib/utils/habitIdentifiers";

import {
  HABIT_LIMITS,
} from "@/config/habits";

import {
  createTestHabitRecord,
  TEST_USER_ID,
  TEST_TIMESTAMP,
} from "@/features/habits/testing/fixtures";

import type { HabitRecord } from "@/types/habits";

vi.mock("./client", () => ({
  db: {},
}));

/* =========================================================
   Test helpers
========================================================= */

const CREATED_AT = Timestamp.fromDate(
  new Date(TEST_TIMESTAMP)
);

const PRECISE_TIMESTAMP = new Timestamp(
  CREATED_AT.seconds,
  123456789
);

function createRecord(
  overrides: Partial<HabitRecord> = {}
): HabitRecord {
  return {
    ...createTestHabitRecord(),
    ...overrides,
  };
}

function createStoredRecord(
  record: HabitRecord
): DocumentData {
  return {
    ...record,
    createdAt: Timestamp.fromDate(
      new Date(record.createdAt)
    ),
    updatedAt: Timestamp.fromDate(
      new Date(record.updatedAt)
    ),
  };
}

function createSnapshot(
  id: string,
  data: DocumentData
): DocumentSnapshot<DocumentData> {
  return {
    id,
    exists: () => true,
    data: () => data,
  } as unknown as DocumentSnapshot<DocumentData>;
}

function deserializeRecord(
  record: HabitRecord,
  snapshotId = record.id,
  uid = TEST_USER_ID
): HabitRecord {
  return deserializeHabitRecord(
    createSnapshot(
      snapshotId,
      createStoredRecord(record)
    ),
    uid
  );
}

function createRecordForHabit(
  habitId: string
): HabitRecord {
  const record = createRecord();

  return {
    ...record,
    habitId,
    id: createHabitRecordId(
      habitId,
      record.dateKey
    ),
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
   Maximum-length composite identifiers
========================================================= */

describe("Record serialization identifier boundaries", () => {
  const validHabitIds = [
    "a".repeat(139),
    "a".repeat(140),
    "a".repeat(149),
    "a".repeat(150),
    "é".repeat(150),
    "漢".repeat(150),
    "😀".repeat(75),
    " habit ",
    "habit_with_underscores",
    "habit_2026-12-05",
  ];

  it.each(validHabitIds)(
    "validates record identity for identifier %#",
    (habitId) => {
      const record = createRecordForHabit(habitId);

      expect(() =>
        assertHabitRecordIdentity(record)
      ).not.toThrow();
    }
  );

  it.each(validHabitIds)(
    "serializes a new record for identifier %#",
    (habitId) => {
      const record = createRecordForHabit(habitId);

      const result =
        serializeNewHabitRecord(record);

      expect(result.id).toBe(record.id);
      expect(result.habitId).toBe(habitId);
      expect(result.version).toBe(1);

      expectServerTimestamp(result.createdAt);
      expectServerTimestamp(result.updatedAt);
    }
  );

  it.each(validHabitIds)(
    "deserializes a record for identifier %#",
    (habitId) => {
      const record = createRecordForHabit(habitId);

      expect(
        deserializeRecord(record)
      ).toEqual(record);
    }
  );

  it.each(validHabitIds)(
    "serializes an updated record for identifier %#",
    (habitId) => {
      const record = {
        ...createRecordForHabit(habitId),
        version: 2,
      };

      const result = serializeUpdatedHabitRecord(
        record,
        CREATED_AT
      );

      expect(result.id).toBe(record.id);
      expect(result.habitId).toBe(habitId);
      expect(result.version).toBe(2);
      expect(result.createdAt).toBe(CREATED_AT);

      expectServerTimestamp(result.updatedAt);
    }
  );

  it("supports the maximum composite identifier length", () => {
    const record = createRecordForHabit(
      "a".repeat(HABIT_LIMITS.ENTITY_ID_LENGTH)
    );

    expect(
      serializeNewHabitRecord(record).id
    ).toHaveLength(HABIT_LIMITS.RECORD_ID_LENGTH);

    expect(record.id).toHaveLength(161);
  });

  it("rejects an oversized habit and composite identifier", () => {
    const habitId = "a".repeat(151);

    const record = createRecord({
      habitId,
    });

    record.id = `${habitId}_${record.dateKey}`;

    expect(() =>
      serializeNewHabitRecord(record)
    ).toThrow(ZodError);

    expect(() =>
      deserializeRecord(record)
    ).toThrow(ZodError);

    expect(() =>
      serializeUpdatedHabitRecord(
        {
          ...record,
          version: 2,
        },
        CREATED_AT
      )
    ).toThrow(ZodError);
  });
});

/* =========================================================
   Deterministic identity error classification
========================================================= */

describe("Record serialization integrity classification", () => {
  const identityMismatches: Partial<HabitRecord>[] = [
    {
      habitId: "another-habit",
    },
    {
      dateKey: "2026-12-05",
    },
    {
      id: "another-habit_2026-11-30",
    },
    {
      id: "test-habit-001_2026-12-04",
    },
  ];

  it.each(identityMismatches)(
    "rejects inconsistent identity at assertion boundary %#",
    (overrides) => {
      const record = createRecord(overrides);

      expect(() =>
        assertHabitRecordIdentity(record)
      ).toThrow(HabitRecordIntegrityError);
    }
  );

  it.each(identityMismatches)(
    "rejects inconsistent identity during creation %#",
    (overrides) => {
      const record = createRecord(overrides);

      expect(() =>
        serializeNewHabitRecord(record)
      ).toThrow(HabitRecordIntegrityError);
    }
  );

  it.each(identityMismatches)(
    "rejects inconsistent identity during retrieval %#",
    (overrides) => {
      const record = createRecord(overrides);

      expect(() =>
        deserializeRecord(record)
      ).toThrow(HabitRecordIntegrityError);
    }
  );

  it.each(identityMismatches)(
    "rejects inconsistent identity during update %#",
    (overrides) => {
      const record = createRecord({
        ...overrides,
        version: 2,
      });

      expect(() =>
        serializeUpdatedHabitRecord(
          record,
          CREATED_AT
        )
      ).toThrow(HabitRecordIntegrityError);
    }
  );
});

/* =========================================================
   Malformed record validation
========================================================= */

describe("Record serialization malformed data classification", () => {
  const malformedRecords: Partial<HabitRecord>[] = [
    { id: "" },
    { id: "arbitrary-record" },
    { id: "habit/001_2026-11-30" },
    { habitId: "" },
    { habitId: "habit/001" },
    { dateKey: "2026-02-30" },
    { userId: "" },
    { habitRevisionId: "" },
    { value: -1 },
    { timezone: "invalid-timezone" },
  ];

  it.each(malformedRecords)(
    "preserves creation validation errors %#",
    (overrides) => {
      const record = createRecord(overrides);

      expect(() =>
        serializeNewHabitRecord(record)
      ).toThrow(ZodError);
    }
  );

  it.each(malformedRecords)(
    "preserves retrieval validation errors %#",
    (overrides) => {
      const record = createRecord(overrides);

      expect(() =>
        deserializeRecord(record)
      ).toThrow(ZodError);
    }
  );

  it.each(malformedRecords)(
    "preserves update validation errors %#",
    (overrides) => {
      const record = createRecord({
        ...overrides,
        version: 2,
      });

      expect(() =>
        serializeUpdatedHabitRecord(
          record,
          CREATED_AT
        )
      ).toThrow(ZodError);
    }
  );

  it("preserves mixed creation validation failures", () => {
    const record = createRecord({
      habitId: "another-habit",
      value: -1,
    });

    expect(() =>
      serializeNewHabitRecord(record)
    ).toThrow(ZodError);
  });

  it("preserves mixed retrieval validation failures", () => {
    const record = createRecord({
      habitId: "another-habit",
      value: -1,
    });

    expect(() =>
      deserializeRecord(record)
    ).toThrow(ZodError);
  });

  it("preserves mixed update validation failures", () => {
    const record = createRecord({
      habitId: "another-habit",
      value: -1,
      version: 2,
    });

    expect(() =>
      serializeUpdatedHabitRecord(
        record,
        CREATED_AT
      )
    ).toThrow(ZodError);
  });
});

/* =========================================================
   Contextual ownership and document identity
========================================================= */

describe("Record serialization contextual integrity", () => {
  it("rejects valid records belonging to another account", () => {
    const record = createRecord({
      userId: "another-user",
    });

    expect(() =>
      deserializeRecord(record)
    ).toThrow(HabitRecordIntegrityError);
  });

  it("rejects mismatched Firestore document identifiers", () => {
    const record = createRecord();

    expect(() =>
      deserializeRecord(
        record,
        "another-habit_2026-11-30"
      )
    ).toThrow(HabitRecordIntegrityError);
  });

  it("rejects malformed requested account identifiers", () => {
    const record = createRecord();

    expect(() =>
      deserializeRecord(
        record,
        record.id,
        "invalid/user"
      )
    ).toThrow(ZodError);
  });

  it("rejects case-sensitive account ownership mismatches", () => {
    const record = createRecord({
      userId: "case-sensitive-user",
    });

    expect(() =>
      deserializeRecord(
        record,
        record.id,
        "Case-sensitive-user"
      )
    ).toThrow(HabitRecordIntegrityError);
  });

  it("does not normalize account identifiers", () => {
    const record = createRecord({
      userId: "user ",
    });

    expect(() =>
      deserializeRecord(
        record,
        record.id,
        "user"
      )
    ).toThrow(HabitRecordIntegrityError);
  });
});

/* =========================================================
   Preservation and round-trip regression
========================================================= */

describe("Record serialization preservation", () => {
  it("preserves a maximum-length record through a round trip", () => {
    const record = createRecordForHabit(
      "a".repeat(150)
    );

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

  it("preserves precise creation timestamps during updates", () => {
    const record = {
      ...createRecordForHabit("a".repeat(150)),
      version: 2,
      createdAt:
        PRECISE_TIMESTAMP.toDate().toISOString(),
    };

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

    expectServerTimestamp(result.updatedAt);
  });

  it("rejects modified creation timestamps", () => {
    const record = {
      ...createRecordForHabit("a".repeat(150)),
      version: 2,
      createdAt: "2026-12-05T12:00:00.000Z",
    };

    expect(() =>
      serializeUpdatedHabitRecord(
        record,
        CREATED_AT
      )
    ).toThrow(/cannot be changed/i);
  });

  it("preserves new record version requirements", () => {
    const record = {
      ...createRecordForHabit("a".repeat(150)),
      version: 2,
    };

    expect(() =>
      serializeNewHabitRecord(record)
    ).toThrow(/version one/i);
  });

  it("preserves updated record version requirements", () => {
    const record = createRecordForHabit(
      "a".repeat(150)
    );

    expect(() =>
      serializeUpdatedHabitRecord(
        record,
        CREATED_AT
      )
    ).toThrow(/incremented version/i);
  });

  it("does not mutate records during serialization", () => {
    const record = createRecordForHabit(
      "a".repeat(150)
    );

    const original = structuredClone(record);

    serializeNewHabitRecord(record);

    expect(record).toEqual(original);
  });

  it("does not mutate stored documents during retrieval", () => {
    const record = createRecordForHabit(
      "a".repeat(150)
    );

    const stored = createStoredRecord(record);
    const original = { ...stored };

    deserializeHabitRecord(
      createSnapshot(record.id, stored),
      TEST_USER_ID
    );

    expect(stored).toEqual(original);
    expect(stored.createdAt).toBe(
      original.createdAt
    );
    expect(stored.updatedAt).toBe(
      original.updatedAt
    );
  });
});