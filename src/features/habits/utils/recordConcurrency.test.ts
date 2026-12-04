import { describe, expect, it } from "vitest";

import {
  habitRecordIdentitySchema,
  habitRecordExpectationSchema,
  getHabitRecordIdentity,
  areHabitRecordIdentitiesEqual,
  assertHabitRecordExpectation,
  assertHabitRecordDeletionExpectation,
} from "./recordConcurrency";

import { HabitRecordConflictError } from "./records";

import {
  createTestHabitRecord,
} from "@/features/habits/testing/fixtures";

const CREATED_AT = "2026-11-30T08:00:00.000Z";
const RECREATED_AT = "2026-12-04T10:00:00.000Z";

function createRecord() {
  return createTestHabitRecord({
    version: 1,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
  });
}

function createIdentity() {
  return {
    version: 1,
    createdAt: CREATED_AT,
  };
}

/* =========================================================
   Identity Validation
========================================================= */

describe("habitRecordIdentitySchema", () => {
  it("accepts a valid record identity", () => {
    const identity = createIdentity();

    expect(
      habitRecordIdentitySchema.parse(identity)
    ).toEqual(identity);
  });

  it("accepts higher record versions", () => {
    expect(
      habitRecordIdentitySchema.parse({
        ...createIdentity(),
        version: 10,
      }).version
    ).toBe(10);
  });

  it("accepts the maximum safe integer version", () => {
    expect(
      habitRecordIdentitySchema.parse({
        ...createIdentity(),
        version: Number.MAX_SAFE_INTEGER,
      }).version
    ).toBe(Number.MAX_SAFE_INTEGER);
  });

  it.each([
    0,
    -1,
    1.5,
    Infinity,
    NaN,
    Number.MAX_SAFE_INTEGER + 1,
    "1",
    null,
    undefined,
  ])("rejects invalid version %s", (version) => {
    expect(
      habitRecordIdentitySchema.safeParse({
        ...createIdentity(),
        version,
      }).success
    ).toBe(false);
  });

  it.each([
    "",
    "invalid",
    "2026-11-30",
    "2026-11-30T08:00:00",
    "2026-13-30T08:00:00.000Z",
    null,
    undefined,
    123,
  ])("rejects invalid creation timestamp %s", (createdAt) => {
    expect(
      habitRecordIdentitySchema.safeParse({
        ...createIdentity(),
        createdAt,
      }).success
    ).toBe(false);
  });

  it("rejects missing version", () => {
    expect(
      habitRecordIdentitySchema.safeParse({
        createdAt: CREATED_AT,
      }).success
    ).toBe(false);
  });

  it("rejects missing creation timestamp", () => {
    expect(
      habitRecordIdentitySchema.safeParse({
        version: 1,
      }).success
    ).toBe(false);
  });

  it("rejects unexpected fields", () => {
    expect(
      habitRecordIdentitySchema.safeParse({
        ...createIdentity(),
        updatedAt: CREATED_AT,
      }).success
    ).toBe(false);
  });

  it.each([null, undefined, [], 1, "identity"])(
    "rejects invalid identity %s",
    (identity) => {
      expect(
        habitRecordIdentitySchema.safeParse(identity).success
      ).toBe(false);
    }
  );
});

/* =========================================================
   Expectation Validation
========================================================= */

describe("habitRecordExpectationSchema", () => {
  it("accepts null for a new record", () => {
    expect(
      habitRecordExpectationSchema.parse(null)
    ).toBeNull();
  });

  it("accepts an existing record identity", () => {
    const identity = createIdentity();

    expect(
      habitRecordExpectationSchema.parse(identity)
    ).toEqual(identity);
  });

  it("rejects an undefined expectation", () => {
    expect(
      habitRecordExpectationSchema.safeParse(undefined)
        .success
    ).toBe(false);
  });

  it("rejects a legacy version-only expectation", () => {
    expect(
      habitRecordExpectationSchema.safeParse(1).success
    ).toBe(false);
  });

  it("rejects an incomplete identity", () => {
    expect(
      habitRecordExpectationSchema.safeParse({
        version: 1,
      }).success
    ).toBe(false);
  });
});

/* =========================================================
   Identity Extraction
========================================================= */

describe("getHabitRecordIdentity", () => {
  it("extracts the version and creation timestamp", () => {
    expect(
      getHabitRecordIdentity(createRecord())
    ).toEqual(createIdentity());
  });

  it("extracts the current record version", () => {
    const record = {
      ...createRecord(),
      version: 7,
    };

    expect(
      getHabitRecordIdentity(record).version
    ).toBe(7);
  });

  it("does not include unrelated record fields", () => {
    const identity = getHabitRecordIdentity(
      createRecord()
    );

    expect(Object.keys(identity).sort()).toEqual([
      "createdAt",
      "version",
    ]);
  });

  it("uses createdAt rather than updatedAt", () => {
    const record = {
      ...createRecord(),
      version: 2,
      updatedAt: RECREATED_AT,
    };

    expect(
      getHabitRecordIdentity(record)
    ).toEqual({
      version: 2,
      createdAt: CREATED_AT,
    });
  });

  it("does not mutate the original record", () => {
    const record = createRecord();
    const original = { ...record };

    getHabitRecordIdentity(record);

    expect(record).toEqual(original);
  });

  it("rejects an invalid record version", () => {
    expect(() =>
      getHabitRecordIdentity({
        ...createRecord(),
        version: 0,
      })
    ).toThrow();
  });

  it("rejects an invalid record timestamp", () => {
    expect(() =>
      getHabitRecordIdentity({
        ...createRecord(),
        createdAt: "invalid",
      })
    ).toThrow();
  });

  it("rejects an otherwise invalid record", () => {
    expect(() =>
      getHabitRecordIdentity({
        ...createRecord(),
        value: -1,
      })
    ).toThrow();
  });
});

/* =========================================================
   Identity Comparison
========================================================= */

describe("areHabitRecordIdentitiesEqual", () => {
  it("recognizes identical identities", () => {
    expect(
      areHabitRecordIdentitiesEqual(
        createIdentity(),
        createIdentity()
      )
    ).toBe(true);
  });

  it("detects different versions", () => {
    expect(
      areHabitRecordIdentitiesEqual(
        createIdentity(),
        {
          ...createIdentity(),
          version: 2,
        }
      )
    ).toBe(false);
  });

  it("detects different creation timestamps", () => {
    expect(
      areHabitRecordIdentitiesEqual(
        createIdentity(),
        {
          ...createIdentity(),
          createdAt: RECREATED_AT,
        }
      )
    ).toBe(false);
  });

  it("detects differences in both identity fields", () => {
    expect(
      areHabitRecordIdentitiesEqual(
        createIdentity(),
        {
          version: 2,
          createdAt: RECREATED_AT,
        }
      )
    ).toBe(false);
  });

  it("compares identities symmetrically", () => {
    const first = createIdentity();

    const second = {
      ...first,
      version: 2,
    };

    expect(
      areHabitRecordIdentitiesEqual(first, second)
    ).toBe(
      areHabitRecordIdentitiesEqual(second, first)
    );
  });

  it("validates the first identity", () => {
    expect(() =>
      areHabitRecordIdentitiesEqual(
        {
          ...createIdentity(),
          version: 0,
        },
        createIdentity()
      )
    ).toThrow();
  });

  it("validates the second identity", () => {
    expect(() =>
      areHabitRecordIdentitiesEqual(
        createIdentity(),
        {
          ...createIdentity(),
          createdAt: "invalid",
        }
      )
    ).toThrow();
  });
});

/* =========================================================
   Record Creation Expectations
========================================================= */

describe("assertHabitRecordExpectation creation", () => {
  it("allows creation when no record exists", () => {
    expect(() =>
      assertHabitRecordExpectation(null, null)
    ).not.toThrow();
  });

  it("rejects creation when a record already exists", () => {
    expect(() =>
      assertHabitRecordExpectation(
        createRecord(),
        null
      )
    ).toThrow(HabitRecordConflictError);
  });

  it("provides an existing-record conflict message", () => {
    expect(() =>
      assertHabitRecordExpectation(
        createRecord(),
        null
      )
    ).toThrow(/already exists/);
  });

  it("instructs the caller to refresh after a conflict", () => {
    expect(() =>
      assertHabitRecordExpectation(
        createRecord(),
        null
      )
    ).toThrow(/Refresh/);
  });
});

/* =========================================================
   Record Update Expectations
========================================================= */

describe("assertHabitRecordExpectation updates", () => {
  it("accepts a matching record identity", () => {
    expect(() =>
      assertHabitRecordExpectation(
        createRecord(),
        createIdentity()
      )
    ).not.toThrow();
  });

  it("accepts matching higher versions", () => {
    const record = {
      ...createRecord(),
      version: 8,
    };

    expect(() =>
      assertHabitRecordExpectation(
        record,
        getHabitRecordIdentity(record)
      )
    ).not.toThrow();
  });

  it("rejects an update when the record no longer exists", () => {
    expect(() =>
      assertHabitRecordExpectation(
        null,
        createIdentity()
      )
    ).toThrow(HabitRecordConflictError);
  });

  it("provides a missing-record conflict message", () => {
    expect(() =>
      assertHabitRecordExpectation(
        null,
        createIdentity()
      )
    ).toThrow(/no longer exists/);
  });

  it("rejects an outdated record version", () => {
    expect(() =>
      assertHabitRecordExpectation(
        {
          ...createRecord(),
          version: 2,
        },
        createIdentity()
      )
    ).toThrow(HabitRecordConflictError);
  });

  it("rejects an expectation newer than the stored record", () => {
    expect(() =>
      assertHabitRecordExpectation(
        createRecord(),
        {
          ...createIdentity(),
          version: 2,
        }
      )
    ).toThrow(HabitRecordConflictError);
  });

  it("provides a stale-version conflict message", () => {
    expect(() =>
      assertHabitRecordExpectation(
        {
          ...createRecord(),
          version: 2,
        },
        createIdentity()
      )
    ).toThrow(/has changed/);
  });

  it("does not require the update timestamp to match", () => {
    expect(() =>
      assertHabitRecordExpectation(
        {
          ...createRecord(),
          updatedAt: RECREATED_AT,
        },
        createIdentity()
      )
    ).not.toThrow();
  });

  it("rejects an invalid expectation", () => {
    expect(() =>
      assertHabitRecordExpectation(
        createRecord(),
        {
          ...createIdentity(),
          version: 0,
        }
      )
    ).toThrow();
  });
});

/* =========================================================
   Deleted and Recreated Records (ABA Protection)
========================================================= */

describe("habit record recreation protection", () => {
  it("rejects a recreated record with the same ID and version", () => {
    const original = createRecord();

    const expectation =
      getHabitRecordIdentity(original);

    const recreated = {
      ...original,
      createdAt: RECREATED_AT,
      updatedAt: RECREATED_AT,
    };

    expect(recreated.id).toBe(original.id);
    expect(recreated.version).toBe(original.version);

    expect(() =>
      assertHabitRecordExpectation(
        recreated,
        expectation
      )
    ).toThrow(HabitRecordConflictError);
  });

  it("provides a recreated-record conflict message", () => {
    const recreated = {
      ...createRecord(),
      createdAt: RECREATED_AT,
      updatedAt: RECREATED_AT,
    };

    expect(() =>
      assertHabitRecordExpectation(
        recreated,
        createIdentity()
      )
    ).toThrow(/has been replaced/);
  });

  it("rejects recreation even when all user-entered values match", () => {
    const original = createRecord();

    const recreated = {
      ...original,
      createdAt: RECREATED_AT,
      updatedAt: RECREATED_AT,
    };

    expect(recreated.value).toBe(original.value);
    expect(recreated.notes).toBe(original.notes);
    expect(recreated.source).toBe(original.source);

    expect(() =>
      assertHabitRecordExpectation(
        recreated,
        getHabitRecordIdentity(original)
      )
    ).toThrow(HabitRecordConflictError);
  });

  it("allows updates using the newly loaded identity", () => {
    const recreated = {
      ...createRecord(),
      createdAt: RECREATED_AT,
      updatedAt: RECREATED_AT,
    };

    expect(() =>
      assertHabitRecordExpectation(
        recreated,
        getHabitRecordIdentity(recreated)
      )
    ).not.toThrow();
  });

  it("prioritizes recreation detection over version conflicts", () => {
    const recreated = {
      ...createRecord(),
      version: 3,
      createdAt: RECREATED_AT,
      updatedAt: RECREATED_AT,
    };

    expect(() =>
      assertHabitRecordExpectation(
        recreated,
        createIdentity()
      )
    ).toThrow(/has been replaced/);
  });
});

/* =========================================================
   Record Deletion Expectations
========================================================= */

describe("assertHabitRecordDeletionExpectation", () => {
  it("returns the matching existing record", () => {
    const record = createRecord();

    expect(
      assertHabitRecordDeletionExpectation(
        record,
        createIdentity()
      )
    ).toEqual(record);
  });

  it("accepts matching higher record versions", () => {
    const record = {
      ...createRecord(),
      version: 5,
    };

    expect(
      assertHabitRecordDeletionExpectation(
        record,
        getHabitRecordIdentity(record)
      )
    ).toEqual(record);
  });

  it("rejects deletion of a missing record", () => {
    expect(() =>
      assertHabitRecordDeletionExpectation(
        null,
        createIdentity()
      )
    ).toThrow(HabitRecordConflictError);
  });

  it("rejects deletion using an outdated version", () => {
    expect(() =>
      assertHabitRecordDeletionExpectation(
        {
          ...createRecord(),
          version: 2,
        },
        createIdentity()
      )
    ).toThrow(HabitRecordConflictError);
  });

  it("rejects deletion of a recreated record", () => {
    const recreated = {
      ...createRecord(),
      createdAt: RECREATED_AT,
      updatedAt: RECREATED_AT,
    };

    expect(() =>
      assertHabitRecordDeletionExpectation(
        recreated,
        createIdentity()
      )
    ).toThrow(HabitRecordConflictError);
  });

  it("allows deletion after refreshing a recreated record", () => {
    const recreated = {
      ...createRecord(),
      createdAt: RECREATED_AT,
      updatedAt: RECREATED_AT,
    };

    expect(
      assertHabitRecordDeletionExpectation(
        recreated,
        getHabitRecordIdentity(recreated)
      )
    ).toEqual(recreated);
  });

  it("rejects an invalid deletion version", () => {
    expect(() =>
      assertHabitRecordDeletionExpectation(
        createRecord(),
        {
          ...createIdentity(),
          version: 0,
        }
      )
    ).toThrow();
  });

  it("rejects an invalid deletion timestamp", () => {
    expect(() =>
      assertHabitRecordDeletionExpectation(
        createRecord(),
        {
          ...createIdentity(),
          createdAt: "invalid",
        }
      )
    ).toThrow();
  });

  it("does not mutate the record being deleted", () => {
    const record = createRecord();
    const original = { ...record };

    assertHabitRecordDeletionExpectation(
      record,
      createIdentity()
    );

    expect(record).toEqual(original);
  });
});