import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import type { z } from "zod";

import type {
  GoalProgressRecord,
  GoalProgressRecordStatus,
  GoalProgressReplayRecord,
  GoalProgressOperation,
} from "@/types/goalProgress";

import {
  goalProgressRecordStatusSchema,
  goalProgressRecordSchema,
  goalProgressReplayRecordSchema,
} from "./goalProgressRecord";

/* =========================================================
   Fixtures
   ========================================================= */

const CREATED_AT =
  "2026-12-07T10:00:00Z";

const UPDATED_AT =
  "2026-12-07T12:00:00Z";

const VOIDED_AT =
  "2026-12-07T11:00:00Z";

function createRecord(
  overrides: Partial<GoalProgressRecord> = {},
): GoalProgressRecord {
  return {
    id: "record-1",

    userId: "user-1",

    goalId: "goal-1",

    operationId: "operation-1",

    sequence: 1,

    version: 1,

    measurementRevision: 1,

    effectiveDateKey: "2026-12-07",

    recordedAt: CREATED_AT,

    createdAt: CREATED_AT,

    updatedAt: CREATED_AT,

    operation: {
      type: "set_value",
      value: 100,
    },

    status: "effective",

    currentRevision: 1,

    ...overrides,
  };
}

function createVoidedRecord(
  overrides: Partial<GoalProgressRecord> = {},
): GoalProgressRecord {
  return createRecord({
    status: "voided",

    version: 2,

    currentRevision: 2,

    updatedAt: UPDATED_AT,

    voidedAt: VOIDED_AT,

    ...overrides,
  });
}

function createReplayRecord(
  overrides: Partial<GoalProgressReplayRecord> = {},
): GoalProgressReplayRecord {
  return {
    id: "record-1",

    sequence: 1,

    measurementRevision: 1,

    effectiveDateKey: "2026-12-07",

    operation: {
      type: "set_value",
      value: 100,
    },

    status: "effective",

    ...overrides,
  };
}

const operations: GoalProgressOperation[] = [
  {
    type: "set_value",
    value: 100,
  },
  {
    type: "add_contribution",
    amount: 100,
  },
  {
    type: "subtract_contribution",
    amount: 50,
  },
  {
    type: "set_percentage",
    percentage: 5000,
  },
  {
    type: "record_assessment",
    assessment: 3,
  },
  {
    type: "record_observation",
    value: 100,
    assessmentSlotKey: "2026-12-07",
  },
];

/* =========================================================
   Type alignment
   ========================================================= */

describe("Progress record type alignment", () => {
  it("matches progress record status", () => {
    expectTypeOf<
      z.infer<typeof goalProgressRecordStatusSchema>
    >().toEqualTypeOf<GoalProgressRecordStatus>();
  });

  it("matches persisted progress records", () => {
    expectTypeOf<
      z.infer<typeof goalProgressRecordSchema>
    >().toEqualTypeOf<GoalProgressRecord>();
  });

  it("matches replay records", () => {
    expectTypeOf<
      z.infer<typeof goalProgressReplayRecordSchema>
    >().toEqualTypeOf<GoalProgressReplayRecord>();
  });
});

/* =========================================================
   Valid progress records
   ========================================================= */

describe("Valid persisted progress records", () => {
  it("accepts an original effective record", () => {
    const record = createRecord();

    expect(
      goalProgressRecordSchema.parse(record),
    ).toEqual(record);
  });

  it("accepts a corrected effective record", () => {
    const record = createRecord({
      version: 2,

      currentRevision: 2,

      updatedAt: UPDATED_AT,

      operation: {
        type: "set_value",
        value: 200,
      },
    });

    expect(
      goalProgressRecordSchema.parse(record),
    ).toEqual(record);
  });

  it("accepts a voided record", () => {
    const record = createVoidedRecord();

    expect(
      goalProgressRecordSchema.parse(record),
    ).toEqual(record);
  });

  it("accepts a restored effective record", () => {
    const record = createRecord({
      version: 3,

      currentRevision: 3,

      updatedAt: UPDATED_AT,
    });

    expect(
      goalProgressRecordSchema.parse(record),
    ).toEqual(record);
  });

  it("accepts a record with a private notes reference", () => {
    const record = createRecord({
      notesId: "notes-1",
    });

    expect(
      goalProgressRecordSchema.parse(record),
    ).toEqual(record);
  });

  it("accepts backdated effective dates", () => {
    const record = createRecord({
      effectiveDateKey: "2026-11-01",
    });

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(true);
  });

  it.each(
    operations.map((operation) => ({
      operation,
    })),
  )("accepts $operation.type", ({ operation }) => {
    const record = createRecord({
      operation,
    });

    expect(
      goalProgressRecordSchema.parse(record),
    ).toEqual(record);
  });
});

/* =========================================================
   Identifier integrity
   ========================================================= */

describe("Progress record identifier integrity", () => {
  const requiredIdentifiers = [
    "id",
    "userId",
    "goalId",
    "operationId",
  ] as const;

  describe.each(requiredIdentifiers)(
    "%s validation",
    (field) => {
      it.each([
        { value: "" },
        { value: " " },
        { value: " invalid" },
        { value: "invalid " },
        { value: "invalid/id" },
        { value: "." },
        { value: ".." },
        { value: "__reserved__" },
        { value: "a".repeat(151) },
        { value: null },
        { value: undefined },
        { value: 100 },
        { value: [] },
        { value: {} },
      ])("rejects invalid identifier $value", ({ value }) => {
        expect(
          goalProgressRecordSchema.safeParse({
            ...createRecord(),

            [field]: value,
          }).success,
        ).toBe(false);
      });

      it("accepts maximum-length identifiers", () => {
        expect(
          goalProgressRecordSchema.safeParse({
            ...createRecord(),

            [field]: "a".repeat(150),
          }).success,
        ).toBe(true);
      });

      it("preserves case-sensitive identifiers", () => {
        const parsed =
          goalProgressRecordSchema.parse({
            ...createRecord(),

            [field]: "Identifier-ABC",
          });

        expect(parsed[field]).toBe(
          "Identifier-ABC",
        );
      });
    },
  );

  it.each([
    { value: "" },
    { value: "notes/1" },
    { value: "." },
    { value: "__reserved__" },
    { value: "a".repeat(151) },
    { value: null },
    { value: 100 },
    { value: [] },
    { value: {} },
  ])("rejects invalid notes references", ({ value }) => {
    expect(
      goalProgressRecordSchema.safeParse({
        ...createRecord(),

        notesId: value,
      }).success,
    ).toBe(false);
  });

  it("accepts records without notes references", () => {
    expect(
      goalProgressRecordSchema.parse(
        createRecord(),
      ),
    ).not.toHaveProperty("notesId");
  });
});

/* =========================================================
   Version and sequence integrity
   ========================================================= */

describe("Progress record version integrity", () => {
  const versionFields = [
    "sequence",
    "version",
    "measurementRevision",
    "currentRevision",
  ] as const;

  describe.each(versionFields)(
    "%s validation",
    (field) => {
      it.each([
        { value: 0 },
        { value: -1 },
        { value: 1.5 },
        { value: Number.NaN },
        { value: Infinity },
        { value: Number.MAX_SAFE_INTEGER + 1 },
        { value: "1" },
        { value: null },
        { value: undefined },
        { value: true },
        { value: [] },
        { value: {} },
      ])("rejects invalid version $value", ({ value }) => {
        expect(
          goalProgressRecordSchema.safeParse({
            ...createRecord(),

            [field]: value,
          }).success,
        ).toBe(false);
      });
    },
  );

  it("accepts independent sequence and measurement revisions", () => {
    const record = createRecord({
      sequence: 500,

      measurementRevision: 4,

      version: 2,

      currentRevision: 2,

      updatedAt: UPDATED_AT,
    });

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(true);
  });

  it("accepts maximum safe integer versions", () => {
    const record = createRecord({
      sequence: Number.MAX_SAFE_INTEGER,

      measurementRevision: Number.MAX_SAFE_INTEGER,

      version: Number.MAX_SAFE_INTEGER,

      currentRevision: Number.MAX_SAFE_INTEGER,

      updatedAt: UPDATED_AT,
    });

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(true);
  });

  it("rejects a revision exceeding record version", () => {
    const record = createRecord({
      version: 2,

      currentRevision: 3,

      updatedAt: UPDATED_AT,
    });

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(false);
  });

  it("allows record metadata versions to exceed revision numbers", () => {
    const record = createRecord({
      version: 5,

      currentRevision: 3,

      updatedAt: UPDATED_AT,
    });

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(true);
  });
});

/* =========================================================
   Effective date validation
   ========================================================= */

describe("Progress record effective dates", () => {
  it.each([
    "2024-02-29",
    "2026-01-01",
    "2026-12-07",
    "2026-12-31",
    "2000-02-29",
  ])("accepts calendar date %s", (effectiveDateKey) => {
    expect(
      goalProgressRecordSchema.safeParse(
        createRecord({
          effectiveDateKey,
        }),
      ).success,
    ).toBe(true);
  });

  it.each([
    { value: "2026-02-29" },
    { value: "1900-02-29" },
    { value: "2026-13-01" },
    { value: "2026-12-32" },
    { value: "2026-1-1" },
    { value: "0000-01-01" },
    { value: "12/07/2026" },
    { value: "2026-12-07T12:00:00Z" },
    { value: "" },
    { value: null },
    { value: undefined },
    { value: 20261207 },
    { value: [] },
  ])("rejects invalid date $value", ({ value }) => {
    expect(
      goalProgressRecordSchema.safeParse({
        ...createRecord(),

        effectiveDateKey: value,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Timestamp validation
   ========================================================= */

describe("Progress record timestamps", () => {
  const timestampFields = [
    "createdAt",
    "updatedAt",
    "recordedAt",
  ] as const;

  describe.each(timestampFields)(
    "%s validation",
    (field) => {
      it.each([
        { value: "" },
        { value: "invalid" },
        { value: "2026-12-07" },
        { value: "2026-12-07T10:00:00" },
        { value: "2026-02-30T10:00:00Z" },
        { value: null },
        { value: undefined },
        { value: 100 },
        { value: [] },
        { value: {} },
      ])("rejects invalid timestamp $value", ({ value }) => {
        expect(
          goalProgressRecordSchema.safeParse({
            ...createRecord(),

            [field]: value,
          }).success,
        ).toBe(false);
      });
    },
  );

  it("accepts identical creation and recording timestamps", () => {
    expect(
      goalProgressRecordSchema.safeParse(
        createRecord(),
      ).success,
    ).toBe(true);
  });

  it("accepts equivalent timestamps with different offsets", () => {
    const record = createRecord({
      recordedAt:
        "2026-12-07T11:00:00+01:00",
    });

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(true);
  });

  it("rejects an update preceding creation", () => {
    const record = createRecord({
      updatedAt:
        "2026-12-07T09:59:59Z",
    });

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(false);
  });

  it("rejects recording timestamps preceding creation", () => {
    const record = createRecord({
      recordedAt:
        "2026-12-07T09:00:00Z",
    });

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(false);
  });

  it("rejects recording timestamps after creation", () => {
    const record = createRecord({
      recordedAt:
        "2026-12-07T11:00:00Z",

      updatedAt: UPDATED_AT,
    });

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(false);
  });

  it("preserves original recording time after corrections", () => {
    const record = createRecord({
      version: 2,

      currentRevision: 2,

      updatedAt: UPDATED_AT,
    });

    const parsed =
      goalProgressRecordSchema.parse(record);

    expect(parsed.recordedAt).toBe(
      CREATED_AT,
    );

    expect(parsed.createdAt).toBe(
      CREATED_AT,
    );

    expect(parsed.updatedAt).toBe(
      UPDATED_AT,
    );
  });
});

/* =========================================================
   Record status validation
   ========================================================= */

describe("Progress record status", () => {
  it.each([
    "effective",
    "voided",
  ])("accepts status %s", (status) => {
    expect(
      goalProgressRecordStatusSchema.parse(status),
    ).toBe(status);
  });

  it.each([
    { status: "pending" },
    { status: "active" },
    { status: "archived" },
    { status: "deleted" },
    { status: "corrected" },
    { status: "restored" },
    { status: "EFFECTIVE" },
    { status: "" },
    { status: null },
    { status: undefined },
    { status: true },
    { status: [] },
    { status: {} },
  ])("rejects unsupported status $status", ({ status }) => {
    expect(
      goalProgressRecordStatusSchema.safeParse(status)
        .success,
    ).toBe(false);

    expect(
      goalProgressRecordSchema.safeParse({
        ...createRecord(),

        status,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Effective record consistency
   ========================================================= */

describe("Effective progress record consistency", () => {
  it("accepts effective records without void timestamps", () => {
    expect(
      goalProgressRecordSchema.safeParse(
        createRecord(),
      ).success,
    ).toBe(true);
  });

  it("rejects effective records with void timestamps", () => {
    const record = createRecord({
      updatedAt: UPDATED_AT,

      voidedAt: VOIDED_AT,
    });

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(false);
  });

  it("requires restored records to clear their current void timestamp", () => {
    const record = createRecord({
      version: 3,

      currentRevision: 3,

      updatedAt: UPDATED_AT,

      voidedAt: VOIDED_AT,
    });

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(false);
  });
});

/* =========================================================
   Voided record consistency
   ========================================================= */

describe("Voided progress record consistency", () => {
  it("requires a void timestamp", () => {
    const record = createVoidedRecord({
      voidedAt: undefined,
    });

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(false);
  });

  it("rejects an original revision marked as voided", () => {
    const record = createVoidedRecord({
      version: 1,

      currentRevision: 1,
    });

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(false);
  });

  it("rejects a voided record without a subsequent revision", () => {
    const record = createVoidedRecord({
      version: 2,

      currentRevision: 1,
    });

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(false);
  });

  it("rejects void timestamps preceding creation", () => {
    const record = createVoidedRecord({
      voidedAt:
        "2026-12-07T09:00:00Z",
    });

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(false);
  });

  it("rejects void timestamps after the latest update", () => {
    const record = createVoidedRecord({
      voidedAt:
        "2026-12-07T13:00:00Z",
    });

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(false);
  });

  it("accepts a void timestamp matching the latest update", () => {
    const record = createVoidedRecord({
      voidedAt: UPDATED_AT,
    });

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(true);
  });

  it("accepts later metadata updates to voided records", () => {
    const record = createVoidedRecord({
      version: 3,

      currentRevision: 2,

      updatedAt:
        "2026-12-08T12:00:00Z",
    });

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(true);
  });

  it.each([
    { value: "" },
    { value: "invalid" },
    { value: "2026-12-07" },
    { value: null },
    { value: 100 },
    { value: [] },
  ])("rejects malformed void timestamps", ({ value }) => {
    expect(
      goalProgressRecordSchema.safeParse({
        ...createVoidedRecord(),

        voidedAt: value,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Nested operation validation
   ========================================================= */

describe("Persisted progress operation integrity", () => {
  it.each([
    {
      operation: {
        type: "set_value",
        value: 0.5,
      },
    },
    {
      operation: {
        type: "add_contribution",
        amount: 0,
      },
    },
    {
      operation: {
        type: "subtract_contribution",
        amount: -100,
      },
    },
    {
      operation: {
        type: "set_percentage",
        percentage: 10001,
      },
    },
    {
      operation: {
        type: "record_assessment",
        assessment: 6,
      },
    },
    {
      operation: {
        type: "record_observation",
        value: 100,
        assessmentSlotKey: "2026-02-30",
      },
    },
    {
      operation: {
        type: "unknown",
      },
    },
    {
      operation: null,
    },
    {
      operation: undefined,
    },
    {
      operation: [],
    },
  ])("rejects invalid nested operations", ({ operation }) => {
    expect(
      goalProgressRecordSchema.safeParse({
        ...createRecord(),

        operation,
      }).success,
    ).toBe(false);
  });

  it("validates operations even when records are voided", () => {
    expect(
      goalProgressRecordSchema.safeParse({
        ...createVoidedRecord(),

        operation: {
          type: "add_contribution",

          amount: -100,
        },
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Strict document validation
   ========================================================= */

describe("Strict persisted progress documents", () => {
  it.each([
    "archivedAt",
    "deletedAt",
    "previousValue",
    "resultingValue",
    "rawPercentage",
    "displayPercentage",
    "notes",
    "reason",
    "expectation",
    "correctedOperation",
    "force",
    "unexpected",
  ])("rejects unsupported field %s", (field) => {
    expect(
      goalProgressRecordSchema.safeParse({
        ...createRecord(),

        [field]: true,
      }).success,
    ).toBe(false);
  });

  it.each([
    { value: null },
    { value: undefined },
    { value: [] },
    { value: {} },
    { value: "record" },
    { value: 100 },
  ])("rejects invalid document input", ({ value }) => {
    expect(
      goalProgressRecordSchema.safeParse(value)
        .success,
    ).toBe(false);
  });
});

/* =========================================================
   Replay record validation
   ========================================================= */

describe("Progress replay records", () => {
  it("accepts a minimal replay record", () => {
    const record = createReplayRecord();

    expect(
      goalProgressReplayRecordSchema.parse(record),
    ).toEqual(record);
  });

  it("accepts voided replay records", () => {
    const record = createReplayRecord({
      status: "voided",
    });

    expect(
      goalProgressReplayRecordSchema.parse(record),
    ).toEqual(record);
  });

  it.each(
    operations.map((operation) => ({
      operation,
    })),
  )("accepts replay operation $operation.type", ({ operation }) => {
    const record = createReplayRecord({
      operation,
    });

    expect(
      goalProgressReplayRecordSchema.parse(record),
    ).toEqual(record);
  });

  it("accepts historical effective dates", () => {
    expect(
      goalProgressReplayRecordSchema.safeParse(
        createReplayRecord({
          effectiveDateKey: "2025-01-01",
        }),
      ).success,
    ).toBe(true);
  });

  it.each([
    {
      field: "id",
      value: "invalid/id",
    },
    {
      field: "sequence",
      value: 0,
    },
    {
      field: "sequence",
      value: 1.5,
    },
    {
      field: "measurementRevision",
      value: -1,
    },
    {
      field: "effectiveDateKey",
      value: "2026-02-30",
    },
    {
      field: "status",
      value: "deleted",
    },
    {
      field: "operation",
      value: {
        type: "set_percentage",
        percentage: 10001,
      },
    },
  ])("rejects invalid replay field $field", ({ field, value }) => {
    expect(
      goalProgressReplayRecordSchema.safeParse({
        ...createReplayRecord(),

        [field]: value,
      }).success,
    ).toBe(false);
  });

  it.each([
    "id",
    "sequence",
    "measurementRevision",
    "effectiveDateKey",
    "operation",
    "status",
  ] as const)(
    "requires replay field %s",
    (field) => {
      const record = {
        ...createReplayRecord(),

        [field]: undefined,
      };

      expect(
        goalProgressReplayRecordSchema.safeParse(record)
          .success,
      ).toBe(false);
    },
  );

  it("rejects full persisted records as replay inputs", () => {
    expect(
      goalProgressReplayRecordSchema.safeParse(
        createRecord(),
      ).success,
    ).toBe(false);
  });

  it("accepts explicitly projected persisted records", () => {
    const record =
      goalProgressRecordSchema.parse(
        createRecord(),
      );

    const replayRecord = {
      id: record.id,

      sequence: record.sequence,

      measurementRevision:
        record.measurementRevision,

      effectiveDateKey:
        record.effectiveDateKey,

      operation: record.operation,

      status: record.status,
    };

    expect(
      goalProgressReplayRecordSchema.parse(
        replayRecord,
      ),
    ).toEqual(replayRecord);
  });

  it.each([
    "userId",
    "goalId",
    "notesId",
    "notes",
    "reason",
    "recordedAt",
    "createdAt",
    "updatedAt",
    "version",
    "currentRevision",
    "previousValue",
    "resultingValue",
  ])("rejects unnecessary replay field %s", (field) => {
    expect(
      goalProgressReplayRecordSchema.safeParse({
        ...createReplayRecord(),

        [field]: true,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Input immutability
   ========================================================= */

describe("Progress record immutability", () => {
  it("does not mutate valid persisted records", () => {
    const record = createRecord();

    const original = structuredClone(record);

    goalProgressRecordSchema.parse(record);

    expect(record).toEqual(original);
  });

  it("does not mutate invalid persisted records", () => {
    const record = createVoidedRecord({
      voidedAt: undefined,
    });

    const original = structuredClone(record);

    goalProgressRecordSchema.safeParse(record);

    expect(record).toEqual(original);
  });

  it("supports frozen persisted records", () => {
    const record = createRecord();

    Object.freeze(record.operation);

    Object.freeze(record);

    expect(
      goalProgressRecordSchema.parse(record),
    ).toEqual(record);
  });

  it("returns independent parsed operations", () => {
    const record = createRecord();

    const parsed =
      goalProgressRecordSchema.parse(record);

    expect(parsed).not.toBe(record);

    expect(parsed.operation).not.toBe(
      record.operation,
    );
  });

  it("does not mutate replay records", () => {
    const record = createReplayRecord();

    const original = structuredClone(record);

    goalProgressReplayRecordSchema.parse(record);

    expect(record).toEqual(original);
  });
});