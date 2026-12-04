import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const mocks = vi.hoisted(() => ({
  collection: vi.fn(),
  doc: vi.fn(),
  getDocFromServer: vi.fn(),
  getDocsFromServer: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
  orderBy: vi.fn(),
  limit: vi.fn(),
  startAfter: vi.fn(),
}));

vi.mock("@/lib/firebase/client", () => ({
  db: {},
}));

vi.mock("firebase/firestore", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("firebase/firestore")>();

  return {
    ...actual,

    collection: mocks.collection,
    doc: mocks.doc,
    getDocFromServer: mocks.getDocFromServer,
    getDocsFromServer: mocks.getDocsFromServer,
    query: mocks.query,
    where: mocks.where,
    orderBy: mocks.orderBy,
    limit: mocks.limit,
    startAfter: mocks.startAfter,
  };
});

import {
  Timestamp,
  type DocumentData,
  type QueryDocumentSnapshot,
} from "firebase/firestore";

import {
  validateHabitRecordFilters,
  assertHabitRecordMatchesFilters,
  getHabitRecord,
  getHabitRecordForDate,
  getHabitRecordsPage,
  getHabitRecordsForHabitPage,
  listHabitRecords,
  listHabitRecordsForHabit,
  listHabitRecordsForHabitDateRange,
  listHabitRecordsForDateRange,
  listHabitRecordsForDate,
} from "./habitRecordService";

import {
  HabitRecordIntegrityError,
  HabitRecordConflictError,
} from "@/features/habits/utils/records";

import {
  createTestHabitRecord,
  TEST_USER_ID,
  TEST_HABIT_ID,
  TEST_REVISION_ID,
  TEST_START_DATE,
  TEST_TODAY,
  TEST_TIMESTAMP,
} from "@/features/habits/testing/fixtures";

import { HABIT_LIMITS } from "@/config/habits";

import type { HabitRecord } from "@/types/habits";

/* =========================================================
   Shared constants
========================================================= */

const OTHER_USER_ID = "another-user";

const OTHER_HABIT_ID = "another-habit";

const COLLECTION_PATH =
  `users/${TEST_USER_ID}/habitRecords`;

const OTHER_COLLECTION_PATH =
  `users/${OTHER_USER_ID}/habitRecords`;

const INVALID_IDS = [
  "",
  ".",
  "..",
  "invalid/id",
  "a".repeat(151),
];

const INVALID_DATES = [
  "",
  "invalid-date",
  "2026-2-01",
  "2026-02-30",
  "2026-13-01",
  "2026-00-01",
  "2026-12-32",
  "2026-12-04T10:00:00Z",
];

/* =========================================================
   Snapshot helpers

   Real Firestore timestamps are retained so the actual
   serialization layer can validate retrieved documents.
========================================================= */

interface SnapshotOptions {
  snapshotId?: string;

  collectionPath?: string;

  dataOverrides?: Record<string, unknown>;
}

function createRecordSnapshot(
  record: HabitRecord = createTestHabitRecord(),
  options: SnapshotOptions = {}
): QueryDocumentSnapshot<DocumentData> {
  const snapshotId =
    options.snapshotId ?? record.id;

  const collectionPath =
    options.collectionPath ?? COLLECTION_PATH;

  const data = {
    ...record,

    createdAt: Timestamp.fromDate(
      new Date(record.createdAt)
    ),

    updatedAt: Timestamp.fromDate(
      new Date(record.updatedAt)
    ),

    ...options.dataOverrides,
  };

  return {
    id: snapshotId,

    exists: () => true,

    data: () => data,

    ref: {
      id: snapshotId,

      path: `${collectionPath}/${snapshotId}`,

      parent: {
        path: collectionPath,
      },
    },
  } as unknown as QueryDocumentSnapshot<DocumentData>;
}

function createMissingSnapshot() {
  return {
    exists: () => false,

    data: () => undefined,
  };
}

function createQuerySnapshot(
  documents: QueryDocumentSnapshot<DocumentData>[] = []
) {
  return {
    docs: documents,

    size: documents.length,

    empty: documents.length === 0,
  };
}

function createRecords(
  count: number
): HabitRecord[] {
  return Array.from(
    { length: count },
    (_, index) => {
      const date = new Date(
        Date.UTC(2026, 11, 4)
      );

      date.setUTCDate(
        date.getUTCDate() - index
      );

      return createTestHabitRecord({
        dateKey: date.toISOString().slice(0, 10),
      });
    }
  );
}

function configureQueryRecords(
  records: HabitRecord[]
): void {
  mocks.getDocsFromServer.mockResolvedValue(
    createQuerySnapshot(
      records.map((record) =>
        createRecordSnapshot(record)
      )
    )
  );
}

/* =========================================================
   Mock configuration
========================================================= */

beforeEach(() => {
  vi.resetAllMocks();

  mocks.collection.mockImplementation(
    (_database: unknown, ...segments: string[]) => ({
      path: segments.join("/"),
    })
  );

  mocks.doc.mockImplementation(
    (
      parent: { path: string },
      id: string
    ) => ({
      id,

      path: `${parent.path}/${id}`,

      parent,
    })
  );

  mocks.where.mockImplementation(
    (
      field: string,
      operator: string,
      value: unknown
    ) => ({
      type: "where",

      field,

      operator,

      value,
    })
  );

  mocks.orderBy.mockImplementation(
    (
      field: string,
      direction: string
    ) => ({
      type: "orderBy",

      field,

      direction,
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

  mocks.getDocFromServer.mockResolvedValue(
    createMissingSnapshot()
  );

  mocks.getDocsFromServer.mockResolvedValue(
    createQuerySnapshot()
  );
});

/* =========================================================
   Filter validation
========================================================= */

describe("Habit record filter validation", () => {
  it("accepts an empty filter object", () => {
    expect(
      validateHabitRecordFilters({})
    ).toEqual({
      habitId: undefined,

      startDate: undefined,

      endDate: undefined,
    });
  });

  it("accepts a habit identifier", () => {
    expect(
      validateHabitRecordFilters({
        habitId: TEST_HABIT_ID,
      }).habitId
    ).toBe(TEST_HABIT_ID);
  });

  it("accepts a start date without an end date", () => {
    expect(
      validateHabitRecordFilters({
        startDate: TEST_START_DATE,
      }).startDate
    ).toBe(TEST_START_DATE);
  });

  it("accepts an end date without a start date", () => {
    expect(
      validateHabitRecordFilters({
        endDate: TEST_TODAY,
      }).endDate
    ).toBe(TEST_TODAY);
  });

  it("accepts an inclusive date range", () => {
    const filters = {
      habitId: TEST_HABIT_ID,

      startDate: TEST_START_DATE,

      endDate: TEST_TODAY,
    };

    expect(
      validateHabitRecordFilters(filters)
    ).toEqual(filters);
  });

  it("accepts identical date boundaries", () => {
    expect(
      validateHabitRecordFilters({
        startDate: TEST_TODAY,

        endDate: TEST_TODAY,
      })
    ).toMatchObject({
      startDate: TEST_TODAY,

      endDate: TEST_TODAY,
    });
  });

  it("rejects reversed date boundaries", () => {
    expect(() =>
      validateHabitRecordFilters({
        startDate: TEST_TODAY,

        endDate: TEST_START_DATE,
      })
    ).toThrow();
  });

  it.each(INVALID_IDS)(
    "rejects invalid habit identifier %s",
    (habitId) => {
      expect(() =>
        validateHabitRecordFilters({
          habitId,
        })
      ).toThrow();
    }
  );

  it.each(INVALID_DATES)(
    "rejects invalid starting date %s",
    (startDate) => {
      expect(() =>
        validateHabitRecordFilters({
          startDate,
        })
      ).toThrow();
    }
  );

  it.each(INVALID_DATES)(
    "rejects invalid ending date %s",
    (endDate) => {
      expect(() =>
        validateHabitRecordFilters({
          endDate,
        })
      ).toThrow();
    }
  );

  it("does not mutate supplied filters", () => {
    const filters = {
      habitId: TEST_HABIT_ID,

      startDate: TEST_START_DATE,

      endDate: TEST_TODAY,
    };

    const original = { ...filters };

    validateHabitRecordFilters(filters);

    expect(filters).toEqual(original);
  });
});

/* =========================================================
   Retrieved record filter integrity
========================================================= */

describe("Retrieved habit record filter integrity", () => {
  it("accepts a record without filters", () => {
    expect(() =>
      assertHabitRecordMatchesFilters(
        createTestHabitRecord(),
        {}
      )
    ).not.toThrow();
  });

  it("accepts a record belonging to the requested habit", () => {
    expect(() =>
      assertHabitRecordMatchesFilters(
        createTestHabitRecord(),
        {
          habitId: TEST_HABIT_ID,
        }
      )
    ).not.toThrow();
  });

  it("rejects a record belonging to another habit", () => {
    expect(() =>
      assertHabitRecordMatchesFilters(
        createTestHabitRecord(),
        {
          habitId: OTHER_HABIT_ID,
        }
      )
    ).toThrow(HabitRecordIntegrityError);
  });

  it("accepts the inclusive starting boundary", () => {
    expect(() =>
      assertHabitRecordMatchesFilters(
        createTestHabitRecord({
          dateKey: TEST_START_DATE,
        }),
        {
          startDate: TEST_START_DATE,

          endDate: TEST_TODAY,
        }
      )
    ).not.toThrow();
  });

  it("accepts the inclusive ending boundary", () => {
    expect(() =>
      assertHabitRecordMatchesFilters(
        createTestHabitRecord({
          dateKey: TEST_TODAY,
        }),
        {
          startDate: TEST_START_DATE,

          endDate: TEST_TODAY,
        }
      )
    ).not.toThrow();
  });

  it("rejects a record before the starting boundary", () => {
    expect(() =>
      assertHabitRecordMatchesFilters(
        createTestHabitRecord({
          dateKey: "2026-11-29",
        }),
        {
          startDate: TEST_START_DATE,
        }
      )
    ).toThrow(HabitRecordIntegrityError);
  });

  it("rejects a record after the ending boundary", () => {
    expect(() =>
      assertHabitRecordMatchesFilters(
        createTestHabitRecord({
          dateKey: "2026-12-05",
        }),
        {
          endDate: TEST_TODAY,
        }
      )
    ).toThrow(HabitRecordIntegrityError);
  });
});

/* =========================================================
   Individual record retrieval
========================================================= */

describe("Individual habit record retrieval", () => {
  it("retrieves an existing record", async () => {
    const record = createTestHabitRecord();

    mocks.getDocFromServer.mockResolvedValue(
      createRecordSnapshot(record)
    );

    await expect(
      getHabitRecord(
        TEST_USER_ID,
        record.id
      )
    ).resolves.toEqual(record);
  });

  it("returns null when a record does not exist", async () => {
    await expect(
      getHabitRecord(
        TEST_USER_ID,
        createTestHabitRecord().id
      )
    ).resolves.toBeNull();
  });

  it("reads the requested user-owned document path", async () => {
    const record = createTestHabitRecord();

    await getHabitRecord(
      TEST_USER_ID,
      record.id
    );

    expect(
      mocks.getDocFromServer
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        id: record.id,

        path: `${COLLECTION_PATH}/${record.id}`,
      })
    );
  });

  it("preserves an explicitly recorded zero", async () => {
    const record = createTestHabitRecord({
      value: 0,
    });

    mocks.getDocFromServer.mockResolvedValue(
      createRecordSnapshot(record)
    );

    const result = await getHabitRecord(
      TEST_USER_ID,
      record.id
    );

    expect(result).not.toBeNull();

    expect(result?.value).toBe(0);
  });

  it("preserves decimal values", async () => {
    const record = createTestHabitRecord({
      value: 2.5,
    });

    mocks.getDocFromServer.mockResolvedValue(
      createRecordSnapshot(record)
    );

    const result = await getHabitRecord(
      TEST_USER_ID,
      record.id
    );

    expect(result?.value).toBe(2.5);
  });

  it("preserves record notes", async () => {
    const record = createTestHabitRecord({
      notes: "Completed before breakfast.",
    });

    mocks.getDocFromServer.mockResolvedValue(
      createRecordSnapshot(record)
    );

    const result = await getHabitRecord(
      TEST_USER_ID,
      record.id
    );

    expect(result?.notes).toBe(record.notes);
  });

  it("preserves the historical revision identifier", async () => {
    const record = createTestHabitRecord();

    mocks.getDocFromServer.mockResolvedValue(
      createRecordSnapshot(record)
    );

    const result = await getHabitRecord(
      TEST_USER_ID,
      record.id
    );

    expect(result?.habitRevisionId).toBe(
      TEST_REVISION_ID
    );
  });

  it("preserves schedule-generated record sources", async () => {
    const record = createTestHabitRecord({
      source: "schedule",
    });

    mocks.getDocFromServer.mockResolvedValue(
      createRecordSnapshot(record)
    );

    const result = await getHabitRecord(
      TEST_USER_ID,
      record.id
    );

    expect(result?.source).toBe("schedule");
  });

  it("preserves record versions", async () => {
    const record = createTestHabitRecord({
      version: 7,
    });

    mocks.getDocFromServer.mockResolvedValue(
      createRecordSnapshot(record)
    );

    const result = await getHabitRecord(
      TEST_USER_ID,
      record.id
    );

    expect(result?.version).toBe(7);
  });

  it("preserves original timestamps", async () => {
    const record = createTestHabitRecord({
      updatedAt: "2026-12-04T10:00:00.000Z",
    });

    mocks.getDocFromServer.mockResolvedValue(
      createRecordSnapshot(record)
    );

    const result = await getHabitRecord(
      TEST_USER_ID,
      record.id
    );

    expect(result?.createdAt).toBe(
      TEST_TIMESTAMP
    );

    expect(result?.updatedAt).toBe(
      record.updatedAt
    );
  });

  it("rejects a different valid record returned for the requested identifier", async () => {
    const requested = createTestHabitRecord();

    const different = createTestHabitRecord({
      dateKey: TEST_TODAY,
    });

    mocks.getDocFromServer.mockResolvedValue(
      createRecordSnapshot(different)
    );

    await expect(
      getHabitRecord(
        TEST_USER_ID,
        requested.id
      )
    ).rejects.toBeInstanceOf(
      HabitRecordIntegrityError
    );
  });

  it("propagates Firestore read failures", async () => {
    const error = new Error(
      "Firestore unavailable."
    );

    mocks.getDocFromServer.mockRejectedValue(
      error
    );

    await expect(
      getHabitRecord(
        TEST_USER_ID,
        createTestHabitRecord().id
      )
    ).rejects.toBe(error);
  });
});

/* =========================================================
   Deserialization and ownership integrity
========================================================= */

describe("Retrieved habit record document integrity", () => {
  it("rejects records owned by another user", async () => {
    const record = createTestHabitRecord({
      userId: OTHER_USER_ID,
    });

    mocks.getDocFromServer.mockResolvedValue(
      createRecordSnapshot(record)
    );

    await expect(
      getHabitRecord(
        TEST_USER_ID,
        record.id
      )
    ).rejects.toThrow(/ownership or identity/i);
  });

  it("rejects mismatched snapshot identifiers", async () => {
    const record = createTestHabitRecord();

    mocks.getDocFromServer.mockResolvedValue(
      createRecordSnapshot(record, {
        snapshotId: "incorrect-record-id",
      })
    );

    await expect(
      getHabitRecord(
        TEST_USER_ID,
        record.id
      )
    ).rejects.toThrow(/ownership or identity/i);
  });

  it("rejects non-deterministic record identifiers", async () => {
    const record = createTestHabitRecord();

    const invalidId = "incorrect-record-id";

    mocks.getDocFromServer.mockResolvedValue(
      createRecordSnapshot(record, {
        snapshotId: invalidId,

        dataOverrides: {
          id: invalidId,
        },
      })
    );

    await expect(
      getHabitRecord(
        TEST_USER_ID,
        invalidId
      )
    ).rejects.toThrow(
      /identifier does not match/i
    );
  });

  it.each([
    "createdAt",
    "updatedAt",
  ])(
    "rejects invalid Firestore timestamp field %s",
    async (field) => {
      const record = createTestHabitRecord();

      mocks.getDocFromServer.mockResolvedValue(
        createRecordSnapshot(record, {
          dataOverrides: {
            [field]: TEST_TIMESTAMP,
          },
        })
      );

      await expect(
        getHabitRecord(
          TEST_USER_ID,
          record.id
        )
      ).rejects.toThrow(
        /invalid Firestore timestamp/i
      );
    }
  );

  it.each([
    {
      value: -1,
    },
    {
      value: Number.NaN,
    },
    {
      value: Number.POSITIVE_INFINITY,
    },
    {
      version: 0,
    },
    {
      version: 1.5,
    },
    {
      dateKey: "2026-02-30",
    },
    {
      timezone: "Invalid/Timezone",
    },
    {
      source: "unknown-source",
    },
    {
      habitRevisionId: "",
    },
    {
      notes: "a".repeat(
        HABIT_LIMITS.NOTES_LENGTH + 1
      ),
    },
    {
      unexpectedField: true,
    },
  ])(
    "rejects malformed record data %j",
    async (dataOverrides) => {
      const record = createTestHabitRecord();

      mocks.getDocFromServer.mockResolvedValue(
        createRecordSnapshot(record, {
          dataOverrides,
        })
      );

      await expect(
        getHabitRecord(
          TEST_USER_ID,
          record.id
        )
      ).rejects.toThrow();
    }
  );
});

/* =========================================================
   Retrieval by habit and date
========================================================= */

describe("Habit record retrieval by calendar date", () => {
  it("retrieves the record for a habit and date", async () => {
    const record = createTestHabitRecord({
      dateKey: TEST_TODAY,
    });

    mocks.getDocFromServer.mockResolvedValue(
      createRecordSnapshot(record)
    );

    await expect(
      getHabitRecordForDate(
        TEST_USER_ID,
        TEST_HABIT_ID,
        TEST_TODAY
      )
    ).resolves.toEqual(record);
  });

  it("uses the deterministic document identifier", async () => {
    await getHabitRecordForDate(
      TEST_USER_ID,
      TEST_HABIT_ID,
      TEST_TODAY
    );

    expect(
      mocks.getDocFromServer
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        id: `${TEST_HABIT_ID}_${TEST_TODAY}`,

        path:
          `${COLLECTION_PATH}/` +
          `${TEST_HABIT_ID}_${TEST_TODAY}`,
      })
    );
  });

  it("returns null for an unrecorded date", async () => {
    await expect(
      getHabitRecordForDate(
        TEST_USER_ID,
        TEST_HABIT_ID,
        TEST_TODAY
      )
    ).resolves.toBeNull();
  });

  it("does not issue a collection query", async () => {
    await getHabitRecordForDate(
      TEST_USER_ID,
      TEST_HABIT_ID,
      TEST_TODAY
    );

    expect(
      mocks.getDocsFromServer
    ).not.toHaveBeenCalled();
  });

  it("rejects a record belonging to another habit", async () => {
    const record = createTestHabitRecord({
      habitId: OTHER_HABIT_ID,

      dateKey: TEST_TODAY,
    });

    mocks.getDocFromServer.mockResolvedValue(
      createRecordSnapshot(record)
    );

    await expect(
      getHabitRecordForDate(
        TEST_USER_ID,
        TEST_HABIT_ID,
        TEST_TODAY
      )
    ).rejects.toBeInstanceOf(
      HabitRecordIntegrityError
    );
  });

  it("rejects a record for another date", async () => {
    mocks.getDocFromServer.mockResolvedValue(
      createRecordSnapshot(
        createTestHabitRecord({
          dateKey: TEST_START_DATE,
        })
      )
    );

    await expect(
      getHabitRecordForDate(
        TEST_USER_ID,
        TEST_HABIT_ID,
        TEST_TODAY
      )
    ).rejects.toBeInstanceOf(
      HabitRecordIntegrityError
    );
  });

  it("propagates document read failures", async () => {
    const error = new Error("Read failed.");

    mocks.getDocFromServer.mockRejectedValue(
      error
    );

    await expect(
      getHabitRecordForDate(
        TEST_USER_ID,
        TEST_HABIT_ID,
        TEST_TODAY
      )
    ).rejects.toBe(error);
  });
});

/* =========================================================
   Pagination query construction
========================================================= */

describe("Habit record query construction", () => {
  it("queries the correct user-owned collection", async () => {
    await getHabitRecordsPage(
      TEST_USER_ID
    );

    expect(mocks.query).toHaveBeenCalledWith(
      expect.objectContaining({
        path: COLLECTION_PATH,
      }),

      expect.anything(),

      expect.anything(),

      expect.anything()
    );
  });

  it("uses the default page size plus one", async () => {
    await getHabitRecordsPage(
      TEST_USER_ID
    );

    expect(mocks.limit).toHaveBeenCalledWith(
      HABIT_LIMITS.PAGE_SIZE + 1
    );
  });

  it("supports a custom page size", async () => {
    await getHabitRecordsPage(
      TEST_USER_ID,
      {
        pageSize: 5,
      }
    );

    expect(mocks.limit).toHaveBeenCalledWith(6);
  });

  it("supports the minimum page size", async () => {
    await getHabitRecordsPage(
      TEST_USER_ID,
      {
        pageSize: 1,
      }
    );

    expect(mocks.limit).toHaveBeenCalledWith(2);
  });

  it("supports the maximum page size", async () => {
    await getHabitRecordsPage(
      TEST_USER_ID,
      {
        pageSize: HABIT_LIMITS.MAX_PAGE_SIZE,
      }
    );

    expect(mocks.limit).toHaveBeenCalledWith(
      HABIT_LIMITS.MAX_PAGE_SIZE + 1
    );
  });

  it("orders records by date descending", async () => {
    await getHabitRecordsPage(
      TEST_USER_ID
    );

    expect(mocks.orderBy).toHaveBeenNthCalledWith(
      1,
      "dateKey",
      "desc"
    );
  });

  it("uses original creation time as secondary ordering", async () => {
    await getHabitRecordsPage(
      TEST_USER_ID
    );

    expect(mocks.orderBy).toHaveBeenNthCalledWith(
      2,
      "createdAt",
      "desc"
    );
  });

  it("does not order records by modification time", async () => {
    await getHabitRecordsPage(
      TEST_USER_ID
    );

    expect(mocks.orderBy).not.toHaveBeenCalledWith(
      "updatedAt",
      expect.anything()
    );
  });

  it("does not add unnecessary filters", async () => {
    await getHabitRecordsPage(
      TEST_USER_ID
    );

    expect(mocks.where).not.toHaveBeenCalled();
  });

  it("adds the requested habit filter", async () => {
    await getHabitRecordsPage(
      TEST_USER_ID,
      {
        habitId: TEST_HABIT_ID,
      }
    );

    expect(mocks.where).toHaveBeenCalledWith(
      "habitId",
      "==",
      TEST_HABIT_ID
    );
  });

  it("adds an inclusive starting date filter", async () => {
    await getHabitRecordsPage(
      TEST_USER_ID,
      {
        startDate: TEST_START_DATE,
      }
    );

    expect(mocks.where).toHaveBeenCalledWith(
      "dateKey",
      ">=",
      TEST_START_DATE
    );

    expect(mocks.where).toHaveBeenCalledTimes(1);
  });

  it("adds an inclusive ending date filter", async () => {
    await getHabitRecordsPage(
      TEST_USER_ID,
      {
        endDate: TEST_TODAY,
      }
    );

    expect(mocks.where).toHaveBeenCalledWith(
      "dateKey",
      "<=",
      TEST_TODAY
    );

    expect(mocks.where).toHaveBeenCalledTimes(1);
  });

  it("combines habit and date range filters", async () => {
    await getHabitRecordsPage(
      TEST_USER_ID,
      {
        habitId: TEST_HABIT_ID,

        startDate: TEST_START_DATE,

        endDate: TEST_TODAY,
      }
    );

    expect(mocks.where).toHaveBeenCalledWith(
      "habitId",
      "==",
      TEST_HABIT_ID
    );

    expect(mocks.where).toHaveBeenCalledWith(
      "dateKey",
      ">=",
      TEST_START_DATE
    );

    expect(mocks.where).toHaveBeenCalledWith(
      "dateKey",
      "<=",
      TEST_TODAY
    );

    expect(mocks.where).toHaveBeenCalledTimes(3);
  });

  it("uses equality for a single-day query", async () => {
    await getHabitRecordsPage(
      TEST_USER_ID,
      {
        startDate: TEST_TODAY,

        endDate: TEST_TODAY,
      }
    );

    expect(mocks.where).toHaveBeenCalledExactlyOnceWith(
      "dateKey",
      "==",
      TEST_TODAY
    );
  });

  it("does not use a cursor on the initial page", async () => {
    await getHabitRecordsPage(
      TEST_USER_ID
    );

    expect(
      mocks.startAfter
    ).not.toHaveBeenCalled();
  });

  it("passes the constructed query to Firestore", async () => {
    await getHabitRecordsPage(
      TEST_USER_ID
    );

    const constructedQuery =
      mocks.query.mock.results[0].value;

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledExactlyOnceWith(
      constructedQuery
    );
  });
});

/* =========================================================
   Pagination result behavior
========================================================= */

describe("Habit record pagination results", () => {
  it("returns an empty page when no records exist", async () => {
    await expect(
      getHabitRecordsPage(TEST_USER_ID)
    ).resolves.toEqual({
      records: [],

      cursor: null,

      hasMore: false,
    });
  });

  it("returns records in the order provided by Firestore", async () => {
    const records = createRecords(3);

    configureQueryRecords(records);

    const page = await getHabitRecordsPage(
      TEST_USER_ID
    );

    expect(page.records).toEqual(records);
  });

  it("returns the last included document as the cursor", async () => {
    const records = createRecords(3);

    const documents = records.map(
      (record) => createRecordSnapshot(record)
    );

    mocks.getDocsFromServer.mockResolvedValue(
      createQuerySnapshot(documents)
    );

    const page = await getHabitRecordsPage(
      TEST_USER_ID
    );

    expect(page.cursor).toBe(documents[2]);
  });

  it("reports no additional page when fewer records exist", async () => {
    configureQueryRecords(
      createRecords(2)
    );

    const page = await getHabitRecordsPage(
      TEST_USER_ID,
      {
        pageSize: 3,
      }
    );

    expect(page.hasMore).toBe(false);
  });

  it("reports no additional page when the page is exactly full", async () => {
    configureQueryRecords(
      createRecords(3)
    );

    const page = await getHabitRecordsPage(
      TEST_USER_ID,
      {
        pageSize: 3,
      }
    );

    expect(page.records).toHaveLength(3);

    expect(page.hasMore).toBe(false);
  });

  it("detects an additional page using the lookahead document", async () => {
    configureQueryRecords(
      createRecords(4)
    );

    const page = await getHabitRecordsPage(
      TEST_USER_ID,
      {
        pageSize: 3,
      }
    );

    expect(page.hasMore).toBe(true);

    expect(page.records).toHaveLength(3);
  });

  it("does not return the lookahead document", async () => {
    const records = createRecords(4);

    configureQueryRecords(records);

    const page = await getHabitRecordsPage(
      TEST_USER_ID,
      {
        pageSize: 3,
      }
    );

    expect(page.records).toEqual(
      records.slice(0, 3)
    );
  });

  it("does not use the lookahead document as the cursor", async () => {
    const records = createRecords(4);

    const documents = records.map(
      (record) => createRecordSnapshot(record)
    );

    mocks.getDocsFromServer.mockResolvedValue(
      createQuerySnapshot(documents)
    );

    const page = await getHabitRecordsPage(
      TEST_USER_ID,
      {
        pageSize: 3,
      }
    );

    expect(page.cursor).toBe(documents[2]);

    expect(page.cursor).not.toBe(documents[3]);
  });

  it("supports a one-record page with additional results", async () => {
    configureQueryRecords(
      createRecords(2)
    );

    const page = await getHabitRecordsPage(
      TEST_USER_ID,
      {
        pageSize: 1,
      }
    );

    expect(page.records).toHaveLength(1);

    expect(page.hasMore).toBe(true);
  });

  it("preserves explicit zero values in paginated results", async () => {
    const record = createTestHabitRecord({
      value: 0,
    });

    configureQueryRecords([record]);

    const page = await getHabitRecordsPage(
      TEST_USER_ID
    );

    expect(page.records[0].value).toBe(0);
  });

  it("supports multiple habits recorded on the same date", async () => {
    const records = [
      createTestHabitRecord({
        dateKey: TEST_TODAY,
      }),

      createTestHabitRecord({
        habitId: OTHER_HABIT_ID,

        dateKey: TEST_TODAY,
      }),
    ];

    configureQueryRecords(records);

    const page = await getHabitRecordsPage(
      TEST_USER_ID
    );

    expect(page.records).toEqual(records);
  });
});

/* =========================================================
   Pagination cursor validation
========================================================= */

describe("Habit record pagination cursors", () => {
  it("accepts a valid cursor from the requested collection", async () => {
    const cursor = createRecordSnapshot();

    await getHabitRecordsPage(
      TEST_USER_ID,
      {
        cursor,
      }
    );

    expect(
      mocks.startAfter
    ).toHaveBeenCalledExactlyOnceWith(
      cursor
    );
  });

  it("accepts an explicit null cursor", async () => {
    await getHabitRecordsPage(
      TEST_USER_ID,
      {
        cursor: null,
      }
    );

    expect(
      mocks.startAfter
    ).not.toHaveBeenCalled();
  });

  it("rejects a cursor from another user's collection", async () => {
    const cursor = createRecordSnapshot(
      createTestHabitRecord(),
      {
        collectionPath: OTHER_COLLECTION_PATH,
      }
    );

    await expect(
      getHabitRecordsPage(
        TEST_USER_ID,
        {
          cursor,
        }
      )
    ).rejects.toBeInstanceOf(
      HabitRecordIntegrityError
    );

    expect(
      mocks.getDocsFromServer
    ).not.toHaveBeenCalled();
  });

  it("rejects a cursor from another collection", async () => {
    const cursor = createRecordSnapshot(
      createTestHabitRecord(),
      {
        collectionPath:
          `users/${TEST_USER_ID}/journalEntries`,
      }
    );

    await expect(
      getHabitRecordsPage(
        TEST_USER_ID,
        {
          cursor,
        }
      )
    ).rejects.toBeInstanceOf(
      HabitRecordIntegrityError
    );
  });

  it("rejects a cursor owned by another user", async () => {
    const cursor = createRecordSnapshot(
      createTestHabitRecord({
        userId: OTHER_USER_ID,
      })
    );

    await expect(
      getHabitRecordsPage(
        TEST_USER_ID,
        {
          cursor,
        }
      )
    ).rejects.toThrow(
      /ownership or identity/i
    );
  });

  it("rejects a cursor belonging to another habit", async () => {
    const cursor = createRecordSnapshot(
      createTestHabitRecord({
        habitId: OTHER_HABIT_ID,
      })
    );

    await expect(
      getHabitRecordsPage(
        TEST_USER_ID,
        {
          habitId: TEST_HABIT_ID,

          cursor,
        }
      )
    ).rejects.toBeInstanceOf(
      HabitRecordIntegrityError
    );
  });

  it("rejects a cursor before the requested date range", async () => {
    const cursor = createRecordSnapshot(
      createTestHabitRecord({
        dateKey: "2026-11-29",
      })
    );

    await expect(
      getHabitRecordsPage(
        TEST_USER_ID,
        {
          startDate: TEST_START_DATE,

          cursor,
        }
      )
    ).rejects.toBeInstanceOf(
      HabitRecordIntegrityError
    );
  });

  it("rejects a cursor after the requested date range", async () => {
    const cursor = createRecordSnapshot(
      createTestHabitRecord({
        dateKey: "2026-12-05",
      })
    );

    await expect(
      getHabitRecordsPage(
        TEST_USER_ID,
        {
          endDate: TEST_TODAY,

          cursor,
        }
      )
    ).rejects.toBeInstanceOf(
      HabitRecordIntegrityError
    );
  });

  it("accepts a cursor on an inclusive date boundary", async () => {
    const cursor = createRecordSnapshot(
      createTestHabitRecord({
        dateKey: TEST_START_DATE,
      })
    );

    await expect(
      getHabitRecordsPage(
        TEST_USER_ID,
        {
          startDate: TEST_START_DATE,

          endDate: TEST_TODAY,

          cursor,
        }
      )
    ).resolves.toMatchObject({
      records: [],
    });
  });

  it("rejects a cursor containing malformed document data", async () => {
    const cursor = createRecordSnapshot(
      createTestHabitRecord(),
      {
        dataOverrides: {
          version: 0,
        },
      }
    );

    await expect(
      getHabitRecordsPage(
        TEST_USER_ID,
        {
          cursor,
        }
      )
    ).rejects.toThrow();

    expect(
      mocks.startAfter
    ).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Paginated result integrity
========================================================= */

describe("Paginated habit record integrity", () => {
  it("rejects duplicate records within one page", async () => {
    const record = createTestHabitRecord();

    configureQueryRecords([
      record,
      record,
    ]);

    await expect(
      getHabitRecordsPage(
        TEST_USER_ID
      )
    ).rejects.toBeInstanceOf(
      HabitRecordIntegrityError
    );
  });

  it("rejects records belonging to another user", async () => {
    configureQueryRecords([
      createTestHabitRecord({
        userId: OTHER_USER_ID,
      }),
    ]);

    await expect(
      getHabitRecordsPage(
        TEST_USER_ID
      )
    ).rejects.toThrow(
      /ownership or identity/i
    );
  });

  it("rejects records outside the requested habit filter", async () => {
    configureQueryRecords([
      createTestHabitRecord({
        habitId: OTHER_HABIT_ID,
      }),
    ]);

    await expect(
      getHabitRecordsPage(
        TEST_USER_ID,
        {
          habitId: TEST_HABIT_ID,
        }
      )
    ).rejects.toBeInstanceOf(
      HabitRecordIntegrityError
    );
  });

  it("rejects records before the requested date range", async () => {
    configureQueryRecords([
      createTestHabitRecord({
        dateKey: "2026-11-29",
      }),
    ]);

    await expect(
      getHabitRecordsPage(
        TEST_USER_ID,
        {
          startDate: TEST_START_DATE,
        }
      )
    ).rejects.toBeInstanceOf(
      HabitRecordIntegrityError
    );
  });

  it("rejects records after the requested date range", async () => {
    configureQueryRecords([
      createTestHabitRecord({
        dateKey: "2026-12-05",
      }),
    ]);

    await expect(
      getHabitRecordsPage(
        TEST_USER_ID,
        {
          endDate: TEST_TODAY,
        }
      )
    ).rejects.toBeInstanceOf(
      HabitRecordIntegrityError
    );
  });

  it("accepts records on both inclusive boundaries", async () => {
    const records = [
      createTestHabitRecord({
        dateKey: TEST_TODAY,
      }),

      createTestHabitRecord({
        dateKey: TEST_START_DATE,
      }),
    ];

    configureQueryRecords(records);

    const page = await getHabitRecordsPage(
      TEST_USER_ID,
      {
        startDate: TEST_START_DATE,

        endDate: TEST_TODAY,
      }
    );

    expect(page.records).toEqual(records);
  });

  it("rejects malformed records within a page", async () => {
    mocks.getDocsFromServer.mockResolvedValue(
      createQuerySnapshot([
        createRecordSnapshot(
          createTestHabitRecord(),
          {
            dataOverrides: {
              value: -1,
            },
          }
        ),
      ])
    );

    await expect(
      getHabitRecordsPage(
        TEST_USER_ID
      )
    ).rejects.toThrow();
  });

  it("propagates collection query failures", async () => {
    const error = new Error(
      "Collection query failed."
    );

    mocks.getDocsFromServer.mockRejectedValue(
      error
    );

    await expect(
      getHabitRecordsPage(
        TEST_USER_ID
      )
    ).rejects.toBe(error);
  });
});

/* =========================================================
   Habit-specific pagination wrapper
========================================================= */

describe("Habit-specific record pagination", () => {
  it("applies the requested habit identifier", async () => {
    await getHabitRecordsForHabitPage(
      TEST_USER_ID,
      TEST_HABIT_ID
    );

    expect(mocks.where).toHaveBeenCalledWith(
      "habitId",
      "==",
      TEST_HABIT_ID
    );
  });

  it("uses the default page size", async () => {
    await getHabitRecordsForHabitPage(
      TEST_USER_ID,
      TEST_HABIT_ID
    );

    expect(mocks.limit).toHaveBeenCalledWith(
      HABIT_LIMITS.PAGE_SIZE + 1
    );
  });

  it("forwards a custom page size", async () => {
    await getHabitRecordsForHabitPage(
      TEST_USER_ID,
      TEST_HABIT_ID,
      10
    );

    expect(mocks.limit).toHaveBeenCalledWith(11);
  });

  it("forwards the pagination cursor", async () => {
    const cursor = createRecordSnapshot();

    await getHabitRecordsForHabitPage(
      TEST_USER_ID,
      TEST_HABIT_ID,
      10,
      cursor
    );

    expect(
      mocks.startAfter
    ).toHaveBeenCalledWith(cursor);
  });

  it("returns the requested habit records", async () => {
    const records = createRecords(3);

    configureQueryRecords(records);

    const page =
      await getHabitRecordsForHabitPage(
        TEST_USER_ID,
        TEST_HABIT_ID
      );

    expect(page.records).toEqual(records);
  });
});

/* =========================================================
   Complete history retrieval
========================================================= */

describe("Complete habit record history retrieval", () => {
  it("returns an empty array when no records exist", async () => {
    await expect(
      listHabitRecords(TEST_USER_ID)
    ).resolves.toEqual([]);
  });

  it("returns all records when one page is sufficient", async () => {
    const records = createRecords(10);

    configureQueryRecords(records);

    await expect(
      listHabitRecords(TEST_USER_ID)
    ).resolves.toEqual(records);

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(1);
  });

  it("uses bounded queries for complete history retrieval", async () => {
    await listHabitRecords(TEST_USER_ID);

    expect(mocks.limit).toHaveBeenCalledWith(
      HABIT_LIMITS.MAX_PAGE_SIZE + 1
    );
  });

  it("retrieves records across two pages without losing the lookahead record", async () => {
    const pageSize =
      HABIT_LIMITS.MAX_PAGE_SIZE;

    const records = createRecords(
      pageSize + 5
    );

    const documents = records.map(
      (record) => createRecordSnapshot(record)
    );

    mocks.getDocsFromServer
      .mockResolvedValueOnce(
        createQuerySnapshot(
          documents.slice(0, pageSize + 1)
        )
      )
      .mockResolvedValueOnce(
        createQuerySnapshot(
          documents.slice(pageSize)
        )
      );

    const result = await listHabitRecords(
      TEST_USER_ID
    );

    expect(result).toEqual(records);

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(2);

    expect(
      mocks.startAfter
    ).toHaveBeenCalledWith(
      documents[pageSize - 1]
    );
  });

  it("retrieves records across three pages", async () => {
    const pageSize =
      HABIT_LIMITS.MAX_PAGE_SIZE;

    const records = createRecords(
      pageSize * 2 + 3
    );

    const documents = records.map(
      (record) => createRecordSnapshot(record)
    );

    mocks.getDocsFromServer
      .mockResolvedValueOnce(
        createQuerySnapshot(
          documents.slice(0, pageSize + 1)
        )
      )
      .mockResolvedValueOnce(
        createQuerySnapshot(
          documents.slice(
            pageSize,
            pageSize * 2 + 1
          )
        )
      )
      .mockResolvedValueOnce(
        createQuerySnapshot(
          documents.slice(pageSize * 2)
        )
      );

    const result = await listHabitRecords(
      TEST_USER_ID
    );

    expect(result).toEqual(records);

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(3);

    expect(
      mocks.startAfter
    ).toHaveBeenNthCalledWith(
      1,
      documents[pageSize - 1]
    );

    expect(
      mocks.startAfter
    ).toHaveBeenNthCalledWith(
      2,
      documents[pageSize * 2 - 1]
    );
  });

  it("stops when the final page is exactly full", async () => {
    const records = createRecords(
      HABIT_LIMITS.MAX_PAGE_SIZE
    );

    configureQueryRecords(records);

    const result = await listHabitRecords(
      TEST_USER_ID
    );

    expect(result).toEqual(records);

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(1);
  });

  it("handles an empty subsequent page", async () => {
    const pageSize =
      HABIT_LIMITS.MAX_PAGE_SIZE;

    const records = createRecords(
      pageSize + 1
    );

    mocks.getDocsFromServer
      .mockResolvedValueOnce(
        createQuerySnapshot(
          records.map(
            (record) => createRecordSnapshot(record)
          )
        )
      )
      .mockResolvedValueOnce(
        createQuerySnapshot()
      );

    const result = await listHabitRecords(
      TEST_USER_ID
    );

    expect(result).toEqual(
      records.slice(0, pageSize)
    );

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(2);
  });

  it("preserves habit filters across multiple pages", async () => {
    const pageSize =
      HABIT_LIMITS.MAX_PAGE_SIZE;

    const records = createRecords(
      pageSize + 1
    );

    const documents = records.map(
      (record) => createRecordSnapshot(record)
    );

    mocks.getDocsFromServer
      .mockResolvedValueOnce(
        createQuerySnapshot(documents)
      )
      .mockResolvedValueOnce(
        createQuerySnapshot(
          documents.slice(pageSize)
        )
      );

    await listHabitRecords(
      TEST_USER_ID,
      {
        habitId: TEST_HABIT_ID,
      }
    );

    expect(mocks.where).toHaveBeenCalledTimes(2);

    expect(mocks.where).toHaveBeenNthCalledWith(
      1,
      "habitId",
      "==",
      TEST_HABIT_ID
    );

    expect(mocks.where).toHaveBeenNthCalledWith(
      2,
      "habitId",
      "==",
      TEST_HABIT_ID
    );
  });

  it("preserves date range filters across multiple pages", async () => {
    const pageSize =
      HABIT_LIMITS.MAX_PAGE_SIZE;

    const records = createRecords(
      pageSize + 1
    );

    const documents = records.map(
      (record) => createRecordSnapshot(record)
    );

    const startDate =
      records[records.length - 1].dateKey;

    const endDate =
      records[0].dateKey;

    mocks.getDocsFromServer
      .mockResolvedValueOnce(
        createQuerySnapshot(documents)
      )
      .mockResolvedValueOnce(
        createQuerySnapshot(
          documents.slice(pageSize)
        )
      );

    const result = await listHabitRecords(
      TEST_USER_ID,
      {
        startDate,

        endDate,
      }
    );

    expect(result).toEqual(records);

    expect(mocks.where).toHaveBeenCalledTimes(4);

    expect(mocks.where).toHaveBeenNthCalledWith(
      3,
      "dateKey",
      ">=",
      startDate
    );

    expect(mocks.where).toHaveBeenNthCalledWith(
      4,
      "dateKey",
      "<=",
      endDate
    );
  });

  it("rejects duplicate records across separate pages", async () => {
    const pageSize =
      HABIT_LIMITS.MAX_PAGE_SIZE;

    const records = createRecords(
      pageSize + 1
    );

    const documents = records.map(
      (record) => createRecordSnapshot(record)
    );

    mocks.getDocsFromServer
      .mockResolvedValueOnce(
        createQuerySnapshot(documents)
      )
      .mockResolvedValueOnce(
        createQuerySnapshot([
          documents[pageSize - 1],

          documents[pageSize],
        ])
      );

    await expect(
      listHabitRecords(TEST_USER_ID)
    ).rejects.toBeInstanceOf(
      HabitRecordConflictError
    );
  });

  it("rejects a repeated page rather than looping indefinitely", async () => {
    const records = createRecords(
      HABIT_LIMITS.MAX_PAGE_SIZE + 1
    );

    configureQueryRecords(records);

    await expect(
      listHabitRecords(TEST_USER_ID)
    ).rejects.toBeInstanceOf(
      HabitRecordConflictError
    );

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(2);
  });

  it("propagates a later page failure instead of returning partial history", async () => {
    const records = createRecords(
      HABIT_LIMITS.MAX_PAGE_SIZE + 1
    );

    const error = new Error(
      "Second page failed."
    );

    mocks.getDocsFromServer
      .mockResolvedValueOnce(
        createQuerySnapshot(
          records.map(
            (record) => createRecordSnapshot(record)
          )
        )
      )
      .mockRejectedValueOnce(error);

    await expect(
      listHabitRecords(TEST_USER_ID)
    ).rejects.toBe(error);
  });
});

/* =========================================================
   Complete history convenience functions
========================================================= */

describe("Habit record history convenience functions", () => {
  it("retrieves complete history for one habit", async () => {
    const records = createRecords(3);

    configureQueryRecords(records);

    await expect(
      listHabitRecordsForHabit(
        TEST_USER_ID,
        TEST_HABIT_ID
      )
    ).resolves.toEqual(records);

    expect(mocks.where).toHaveBeenCalledWith(
      "habitId",
      "==",
      TEST_HABIT_ID
    );
  });

  it("retrieves one habit within an inclusive date range", async () => {
    const records = createRecords(3);

    configureQueryRecords(records);

    await expect(
      listHabitRecordsForHabitDateRange(
        TEST_USER_ID,
        TEST_HABIT_ID,
        TEST_START_DATE,
        TEST_TODAY
      )
    ).resolves.toEqual(records);

    expect(mocks.where).toHaveBeenCalledWith(
      "habitId",
      "==",
      TEST_HABIT_ID
    );

    expect(mocks.where).toHaveBeenCalledWith(
      "dateKey",
      ">=",
      TEST_START_DATE
    );

    expect(mocks.where).toHaveBeenCalledWith(
      "dateKey",
      "<=",
      TEST_TODAY
    );
  });

  it("retrieves multiple habits within a date range", async () => {
    const records = [
      createTestHabitRecord({
        dateKey: TEST_TODAY,
      }),

      createTestHabitRecord({
        habitId: OTHER_HABIT_ID,

        dateKey: TEST_START_DATE,
      }),
    ];

    configureQueryRecords(records);

    await expect(
      listHabitRecordsForDateRange(
        TEST_USER_ID,
        TEST_START_DATE,
        TEST_TODAY
      )
    ).resolves.toEqual(records);

    expect(mocks.where).not.toHaveBeenCalledWith(
      "habitId",
      expect.anything(),
      expect.anything()
    );
  });

  it("retrieves all records for a single date", async () => {
    const records = [
      createTestHabitRecord({
        dateKey: TEST_TODAY,
      }),

      createTestHabitRecord({
        habitId: OTHER_HABIT_ID,

        dateKey: TEST_TODAY,
      }),
    ];

    configureQueryRecords(records);

    await expect(
      listHabitRecordsForDate(
        TEST_USER_ID,
        TEST_TODAY
      )
    ).resolves.toEqual(records);

    expect(mocks.where).toHaveBeenCalledExactlyOnceWith(
      "dateKey",
      "==",
      TEST_TODAY
    );
  });

  it("returns an empty array for a date without check-ins", async () => {
    await expect(
      listHabitRecordsForDate(
        TEST_USER_ID,
        TEST_TODAY
      )
    ).resolves.toEqual([]);
  });

  it("retrieves a single habit for a single-day date range", async () => {
    const record = createTestHabitRecord({
      dateKey: TEST_TODAY,
    });

    configureQueryRecords([record]);

    await expect(
      listHabitRecordsForHabitDateRange(
        TEST_USER_ID,
        TEST_HABIT_ID,
        TEST_TODAY,
        TEST_TODAY
      )
    ).resolves.toEqual([record]);

    expect(mocks.where).toHaveBeenCalledWith(
      "habitId",
      "==",
      TEST_HABIT_ID
    );

    expect(mocks.where).toHaveBeenCalledWith(
      "dateKey",
      "==",
      TEST_TODAY
    );
  });

  it("retrieves historical records without querying the current habit definition", async () => {
    const record = createTestHabitRecord();

    configureQueryRecords([record]);

    await listHabitRecordsForHabit(
      TEST_USER_ID,
      TEST_HABIT_ID
    );

    expect(
      mocks.getDocFromServer
    ).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Invalid retrieval inputs
========================================================= */

describe("Habit record retrieval input validation", () => {
  it.each(INVALID_IDS)(
    "rejects invalid user identifier %s for individual retrieval",
    async (uid) => {
      await expect(
        getHabitRecord(
          uid,
          createTestHabitRecord().id
        )
      ).rejects.toThrow();

      expect(
        mocks.getDocFromServer
      ).not.toHaveBeenCalled();
    }
  );

  it.each(INVALID_IDS)(
    "rejects invalid record identifier %s",
    async (recordId) => {
      await expect(
        getHabitRecord(
          TEST_USER_ID,
          recordId
        )
      ).rejects.toThrow();

      expect(
        mocks.getDocFromServer
      ).not.toHaveBeenCalled();
    }
  );

  it.each(INVALID_IDS)(
    "rejects invalid habit identifier %s for date retrieval",
    async (habitId) => {
      await expect(
        getHabitRecordForDate(
          TEST_USER_ID,
          habitId,
          TEST_TODAY
        )
      ).rejects.toThrow();

      expect(
        mocks.getDocFromServer
      ).not.toHaveBeenCalled();
    }
  );

  it.each(INVALID_DATES)(
    "rejects invalid date %s for individual date retrieval",
    async (dateKey) => {
      await expect(
        getHabitRecordForDate(
          TEST_USER_ID,
          TEST_HABIT_ID,
          dateKey
        )
      ).rejects.toThrow();

      expect(
        mocks.getDocFromServer
      ).not.toHaveBeenCalled();
    }
  );

  it.each(INVALID_IDS)(
    "rejects invalid user identifier %s for pagination",
    async (uid) => {
      await expect(
        getHabitRecordsPage(uid)
      ).rejects.toThrow();

      expect(
        mocks.getDocsFromServer
      ).not.toHaveBeenCalled();
    }
  );

  it.each([
    0,
    -1,
    1.5,
    HABIT_LIMITS.MAX_PAGE_SIZE + 1,
    Number.NaN,
    Number.POSITIVE_INFINITY,
  ])(
    "rejects invalid page size %s",
    async (pageSize) => {
      await expect(
        getHabitRecordsPage(
          TEST_USER_ID,
          {
            pageSize,
          }
        )
      ).rejects.toThrow();

      expect(
        mocks.getDocsFromServer
      ).not.toHaveBeenCalled();
    }
  );

  it("rejects invalid pagination filters before querying", async () => {
    await expect(
      getHabitRecordsPage(
        TEST_USER_ID,
        {
          habitId: "invalid/habit",
        }
      )
    ).rejects.toThrow();

    expect(
      mocks.getDocsFromServer
    ).not.toHaveBeenCalled();
  });

  it("rejects reversed pagination date ranges", async () => {
    await expect(
      getHabitRecordsPage(
        TEST_USER_ID,
        {
          startDate: TEST_TODAY,

          endDate: TEST_START_DATE,
        }
      )
    ).rejects.toThrow();

    expect(
      mocks.getDocsFromServer
    ).not.toHaveBeenCalled();
  });

  it("rejects invalid habit identifiers for complete history", async () => {
    await expect(
      listHabitRecordsForHabit(
        TEST_USER_ID,
        "invalid/habit"
      )
    ).rejects.toThrow();

    expect(
      mocks.getDocsFromServer
    ).not.toHaveBeenCalled();
  });

  it("rejects reversed habit-specific history ranges", async () => {
    await expect(
      listHabitRecordsForHabitDateRange(
        TEST_USER_ID,
        TEST_HABIT_ID,
        TEST_TODAY,
        TEST_START_DATE
      )
    ).rejects.toThrow();

    expect(
      mocks.getDocsFromServer
    ).not.toHaveBeenCalled();
  });

  it("rejects reversed module-wide history ranges", async () => {
    await expect(
      listHabitRecordsForDateRange(
        TEST_USER_ID,
        TEST_TODAY,
        TEST_START_DATE
      )
    ).rejects.toThrow();

    expect(
      mocks.getDocsFromServer
    ).not.toHaveBeenCalled();
  });

  it.each(INVALID_DATES)(
    "rejects invalid daily history date %s",
    async (dateKey) => {
      await expect(
        listHabitRecordsForDate(
          TEST_USER_ID,
          dateKey
        )
      ).rejects.toThrow();

      expect(
        mocks.getDocsFromServer
      ).not.toHaveBeenCalled();
    }
  );

  it("rejects an invalid user before complete history retrieval", async () => {
    await expect(
      listHabitRecords("invalid/user")
    ).rejects.toThrow();

    expect(
      mocks.getDocsFromServer
    ).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Cooperative request cancellation
========================================================= */

describe("Habit record request cancellation", () => {
  it("rejects a cancelled page request before querying Firestore", async () => {
    const controller = new AbortController();

    controller.abort();

    await expect(
      getHabitRecordsPage(TEST_USER_ID, {
        signal: controller.signal,
      })
    ).rejects.toMatchObject({
      name: "RequestCancelledError",
    });

    expect(
      mocks.getDocsFromServer
    ).not.toHaveBeenCalled();

    expect(mocks.query).not.toHaveBeenCalled();
  });

  it("rejects cancelled complete history retrieval before querying Firestore", async () => {
    const controller = new AbortController();

    controller.abort();

    await expect(
      listHabitRecords(
        TEST_USER_ID,
        {},
        {
          signal: controller.signal,
        }
      )
    ).rejects.toMatchObject({
      name: "RequestCancelledError",
    });

    expect(
      mocks.getDocsFromServer
    ).not.toHaveBeenCalled();
  });

  it("discards page results when cancellation occurs during a query", async () => {
    const controller = new AbortController();

    const record = createTestHabitRecord();

    mocks.getDocsFromServer.mockImplementationOnce(
      async () => {
        controller.abort();

        return createQuerySnapshot([
          createRecordSnapshot(record),
        ]);
      }
    );

    await expect(
      getHabitRecordsPage(TEST_USER_ID, {
        signal: controller.signal,
      })
    ).rejects.toMatchObject({
      name: "RequestCancelledError",
    });

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(1);
  });

  it("does not request another page after cancellation during the first page", async () => {
    const controller = new AbortController();

    const records = createRecords(
      HABIT_LIMITS.MAX_PAGE_SIZE + 1
    );

    const documents = records.map(
      (record) => createRecordSnapshot(record)
    );

    mocks.getDocsFromServer.mockImplementationOnce(
      async () => {
        controller.abort();

        return createQuerySnapshot(documents);
      }
    );

    await expect(
      listHabitRecords(
        TEST_USER_ID,
        {},
        {
          signal: controller.signal,
        }
      )
    ).rejects.toMatchObject({
      name: "RequestCancelledError",
    });

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.startAfter
    ).not.toHaveBeenCalled();
  });

  it("does not return partial history or request a third page after cancellation during the second page", async () => {
    const controller = new AbortController();

    const pageSize =
      HABIT_LIMITS.MAX_PAGE_SIZE;

    const records = createRecords(
      pageSize * 2 + 1
    );

    const documents = records.map(
      (record) => createRecordSnapshot(record)
    );

    mocks.getDocsFromServer
      .mockResolvedValueOnce(
        createQuerySnapshot(
          documents.slice(0, pageSize + 1)
        )
      )
      .mockImplementationOnce(async () => {
        controller.abort();

        return createQuerySnapshot(
          documents.slice(
            pageSize,
            pageSize * 2 + 1
          )
        );
      });

    await expect(
      listHabitRecords(
        TEST_USER_ID,
        {},
        {
          signal: controller.signal,
        }
      )
    ).rejects.toMatchObject({
      name: "RequestCancelledError",
    });

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(2);

    expect(
      mocks.startAfter
    ).toHaveBeenCalledTimes(1);
  });

  it("isolates cancellation between concurrent history requests", async () => {
    const firstController = new AbortController();

    const secondController = new AbortController();

    const firstRecord = createTestHabitRecord();

    const secondRecord = createTestHabitRecord({
      habitId: OTHER_HABIT_ID,
    });

    const firstSnapshot = createQuerySnapshot([
      createRecordSnapshot(firstRecord),
    ]);

    let completeFirstQuery!: (
      snapshot: ReturnType<typeof createQuerySnapshot>
    ) => void;

    const pendingFirstQuery = new Promise<
      ReturnType<typeof createQuerySnapshot>
    >((resolve) => {
      completeFirstQuery = resolve;
    });

    mocks.getDocsFromServer
      .mockReturnValueOnce(pendingFirstQuery)
      .mockResolvedValueOnce(
        createQuerySnapshot([
          createRecordSnapshot(secondRecord),
        ])
      );

    const firstRequest = listHabitRecords(
      TEST_USER_ID,
      {
        habitId: TEST_HABIT_ID,
      },
      {
        signal: firstController.signal,
      }
    );

    const firstAssertion = expect(
      firstRequest
    ).rejects.toMatchObject({
      name: "RequestCancelledError",
    });

    const secondRequest = listHabitRecords(
      TEST_USER_ID,
      {
        habitId: OTHER_HABIT_ID,
      },
      {
        signal: secondController.signal,
      }
    );

    firstController.abort();

    completeFirstQuery(firstSnapshot);

    await Promise.all([
      firstAssertion,

      expect(secondRequest).resolves.toEqual([
        secondRecord,
      ]),
    ]);

    expect(
      secondController.signal.aborted
    ).toBe(false);

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(2);
  });

  it("forwards cancellation through habit-specific date range retrieval", async () => {
    const controller = new AbortController();

    mocks.getDocsFromServer.mockImplementationOnce(
      async () => {
        controller.abort();

        return createQuerySnapshot([
          createRecordSnapshot(
            createTestHabitRecord({
              dateKey: TEST_TODAY,
            })
          ),
        ]);
      }
    );

    await expect(
      listHabitRecordsForHabitDateRange(
        TEST_USER_ID,
        TEST_HABIT_ID,
        TEST_START_DATE,
        TEST_TODAY,
        {
          signal: controller.signal,
        }
      )
    ).rejects.toMatchObject({
      name: "RequestCancelledError",
    });

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(1);

    expect(mocks.where).toHaveBeenCalledWith(
      "habitId",
      "==",
      TEST_HABIT_ID
    );
  });

  it("forwards cancellation through module-wide date range retrieval", async () => {
    const controller = new AbortController();

    mocks.getDocsFromServer.mockImplementationOnce(
      async () => {
        controller.abort();

        return createQuerySnapshot([
          createRecordSnapshot(
            createTestHabitRecord({
              dateKey: TEST_TODAY,
            })
          ),
        ]);
      }
    );

    await expect(
      listHabitRecordsForDateRange(
        TEST_USER_ID,
        TEST_START_DATE,
        TEST_TODAY,
        {
          signal: controller.signal,
        }
      )
    ).rejects.toMatchObject({
      name: "RequestCancelledError",
    });

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(1);
  });

  it("forwards cancellation through habit-specific history retrieval", async () => {
    const controller = new AbortController();

    mocks.getDocsFromServer.mockImplementationOnce(
      async () => {
        controller.abort();

        return createQuerySnapshot([
          createRecordSnapshot(),
        ]);
      }
    );

    await expect(
      listHabitRecordsForHabit(
        TEST_USER_ID,
        TEST_HABIT_ID,
        {
          signal: controller.signal,
        }
      )
    ).rejects.toMatchObject({
      name: "RequestCancelledError",
    });

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(1);
  });

  it("forwards cancellation through single-day history retrieval", async () => {
    const controller = new AbortController();

    mocks.getDocsFromServer.mockImplementationOnce(
      async () => {
        controller.abort();

        return createQuerySnapshot([
          createRecordSnapshot(
            createTestHabitRecord({
              dateKey: TEST_TODAY,
            })
          ),
        ]);
      }
    );

    await expect(
      listHabitRecordsForDate(
        TEST_USER_ID,
        TEST_TODAY,
        {
          signal: controller.signal,
        }
      )
    ).rejects.toMatchObject({
      name: "RequestCancelledError",
    });

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(1);
  });

  it("retrieves complete multi-page history when the signal remains active", async () => {
    const controller = new AbortController();

    const pageSize =
      HABIT_LIMITS.MAX_PAGE_SIZE;

    const records = createRecords(
      pageSize + 5
    );

    const documents = records.map(
      (record) => createRecordSnapshot(record)
    );

    mocks.getDocsFromServer
      .mockResolvedValueOnce(
        createQuerySnapshot(
          documents.slice(0, pageSize + 1)
        )
      )
      .mockResolvedValueOnce(
        createQuerySnapshot(
          documents.slice(pageSize)
        )
      );

    await expect(
      listHabitRecords(
        TEST_USER_ID,
        {},
        {
          signal: controller.signal,
        }
      )
    ).resolves.toEqual(records);

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(2);

    expect(
      controller.signal.aborted
    ).toBe(false);
  });

  it("preserves genuine Firestore failures when the signal remains active", async () => {
    const controller = new AbortController();

    const error = new Error(
      "Firestore temporarily unavailable."
    );

    mocks.getDocsFromServer.mockRejectedValueOnce(
      error
    );

    await expect(
      listHabitRecords(
        TEST_USER_ID,
        {},
        {
          signal: controller.signal,
        }
      )
    ).rejects.toBe(error);

    expect(
      controller.signal.aborted
    ).toBe(false);

    expect(
      mocks.getDocsFromServer
    ).toHaveBeenCalledTimes(1);
  });
});
