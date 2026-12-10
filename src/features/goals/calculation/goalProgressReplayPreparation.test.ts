import { describe, expect, it } from "vitest";

import type {
  GoalProgressReplayRecord,
} from "@/types/goalProgress";

import {
  prepareGoalProgressReplayRecords,
} from "./goalProgressReplayPreparation";

function createRecord(
  overrides: Partial<GoalProgressReplayRecord> = {},
): GoalProgressReplayRecord {
  return {
    id: "record-1",
    sequence: 1,
    measurementRevision: 1,
    effectiveDateKey: "2026-12-01",
    operation: {
      type: "set_value",
      value: 100,
    },
    status: "effective",
    ...overrides,
  };
}

function requireSuccess(input: unknown) {
  const result = prepareGoalProgressReplayRecords(input);

  if (result.status !== "success") {
    throw new Error(
      `Unexpected preparation failure: ${result.errorCode}`,
    );
  }

  return result;
}

/* =========================================================
   Replay ordering
   ========================================================= */

describe("replay record ordering", () => {
  it("supports empty histories", () => {
    expect(
      prepareGoalProgressReplayRecords([]),
    ).toEqual({
      status: "success",
      records: [],
      effectiveRecords: [],
      excludedRecordCount: 0,
    });
  });

  it("orders records by effective date before sequence", () => {
    const records = [
      createRecord({
        id: "record-1",
        sequence: 1,
        effectiveDateKey: "2026-12-08",
      }),
      createRecord({
        id: "record-2",
        sequence: 2,
        effectiveDateKey: "2026-12-01",
      }),
      createRecord({
        id: "record-3",
        sequence: 3,
        effectiveDateKey: "2026-12-04",
      }),
    ];

    const result = requireSuccess(records);

    expect(
      result.records.map((record) => record.id),
    ).toEqual([
      "record-2",
      "record-3",
      "record-1",
    ]);
  });

  it("uses sequence numbers for same-day records", () => {
    const records = [3, 1, 2].map((sequence) =>
      createRecord({
        id: `record-${sequence}`,
        sequence,
      }),
    );

    const result = requireSuccess(records);

    expect(
      result.records.map((record) => record.sequence),
    ).toEqual([1, 2, 3]);
  });

  it("does not require contiguous sequence numbers", () => {
    const records = [100, 1, 50].map((sequence) =>
      createRecord({
        id: `record-${sequence}`,
        sequence,
      }),
    );

    expect(
      requireSuccess(records).records.map(
        (record) => record.sequence,
      ),
    ).toEqual([1, 50, 100]);
  });

  it("produces identical output for reversed input", () => {
    const records = [3, 1, 2].map((sequence) =>
      createRecord({
        id: `record-${sequence}`,
        sequence,
      }),
    );

    expect(
      requireSuccess(records),
    ).toEqual(
      requireSuccess([...records].reverse()),
    );
  });
});

/* =========================================================
   Record exclusion
   ========================================================= */

describe("voided record exclusion", () => {
  it("retains voided records in validated history", () => {
    const records = [
      createRecord(),
      createRecord({
        id: "record-2",
        sequence: 2,
        status: "voided",
      }),
    ];

    const result = requireSuccess(records);

    expect(result.records).toHaveLength(2);
    expect(result.effectiveRecords).toHaveLength(1);
    expect(result.excludedRecordCount).toBe(1);

    expect(result.effectiveRecords[0].id).toBe("record-1");
  });

  it("supports histories containing only voided records", () => {
    const result = requireSuccess([
      createRecord({ status: "voided" }),
    ]);

    expect(result.records).toHaveLength(1);
    expect(result.effectiveRecords).toEqual([]);
    expect(result.excludedRecordCount).toBe(1);
  });

  it("rejects malformed voided records", () => {
    expect(
      prepareGoalProgressReplayRecords([
        {
          ...createRecord({ status: "voided" }),
          operation: {
            type: "add_contribution",
            amount: -1,
          },
        },
      ]),
    ).toEqual({
      status: "error",
      errorCode: "invalid_record",
      recordId: "record-1",
    });
  });
});

/* =========================================================
   Duplicate detection
   ========================================================= */

describe("duplicate replay records", () => {
  it("rejects duplicate record identifiers", () => {
    expect(
      prepareGoalProgressReplayRecords([
        createRecord(),
        createRecord({ sequence: 2 }),
      ]),
    ).toEqual({
      status: "error",
      errorCode: "duplicate_record",
      recordId: "record-1",
    });
  });

  it("rejects duplicate sequence numbers", () => {
    expect(
      prepareGoalProgressReplayRecords([
        createRecord(),
        createRecord({ id: "record-2" }),
      ]),
    ).toEqual({
      status: "error",
      errorCode: "duplicate_sequence",
      recordId: "record-2",
    });
  });

  it("rejects duplicate identifiers involving voided records", () => {
    expect(
      prepareGoalProgressReplayRecords([
        createRecord(),
        createRecord({
          sequence: 2,
          status: "voided",
        }),
      ]),
    ).toMatchObject({
      status: "error",
      errorCode: "duplicate_record",
    });
  });

  it("rejects duplicate sequences involving voided records", () => {
    expect(
      prepareGoalProgressReplayRecords([
        createRecord(),
        createRecord({
          id: "record-2",
          status: "voided",
        }),
      ]),
    ).toMatchObject({
      status: "error",
      errorCode: "duplicate_sequence",
    });
  });

  it("prioritizes duplicate identity when both are duplicated", () => {
    expect(
      prepareGoalProgressReplayRecords([
        createRecord(),
        createRecord(),
      ]),
    ).toMatchObject({
      status: "error",
      errorCode: "duplicate_record",
    });
  });
});

/* =========================================================
   Runtime validation
   ========================================================= */

describe("replay record runtime validation", () => {
  it.each([
    null,
    undefined,
    {},
    "invalid",
    100,
  ])("rejects invalid collections %#", (input) => {
    expect(
      prepareGoalProgressReplayRecords(input),
    ).toEqual({
      status: "error",
      errorCode: "invalid_record",
    });
  });

  it.each([
    null,
    undefined,
    {},
    100,
    "invalid",
  ])("rejects invalid record entries %#", (record) => {
    expect(
      prepareGoalProgressReplayRecords([record]),
    ).toEqual({
      status: "error",
      errorCode: "invalid_record",
    });
  });

  it.each([
    { sequence: 0 },
    { sequence: -1 },
    { sequence: 1.5 },
    { sequence: Number.MAX_SAFE_INTEGER + 1 },
    { measurementRevision: 0 },
    { measurementRevision: -1 },
    { effectiveDateKey: "invalid" },
    { effectiveDateKey: "2026-02-30" },
    { status: "deleted" },
    { operation: null },
    { operation: { type: "unknown" } },
    { operation: { type: "set_value", value: Infinity } },
    { unexpected: true },
  ])("rejects malformed record %#", (overrides) => {
    expect(
      prepareGoalProgressReplayRecords([
        {
          ...createRecord(),
          ...overrides,
        },
      ]),
    ).toEqual({
      status: "error",
      errorCode: "invalid_record",
      recordId: "record-1",
    });
  });

  it("rejects malformed records after valid records", () => {
    expect(
      prepareGoalProgressReplayRecords([
        createRecord(),
        {
          ...createRecord({
            id: "record-2",
            sequence: 2,
          }),
          operation: null,
        },
      ]),
    ).toEqual({
      status: "error",
      errorCode: "invalid_record",
      recordId: "record-2",
    });
  });
});

/* =========================================================
   Operation coverage
   ========================================================= */

describe("supported replay operations", () => {
  it.each<GoalProgressReplayRecord["operation"]>([
    { type: "set_value", value: 100 },
    { type: "add_contribution", amount: 25 },
    { type: "subtract_contribution", amount: 25 },
    { type: "set_percentage", percentage: 5000 },
    { type: "record_assessment", assessment: 3 },
    {
      type: "record_observation",
      value: 50,
      assessmentSlotKey: "2026-12-01",
    },
  ])("accepts $type operations", (operation) => {
    const result = requireSuccess([
      createRecord({ operation }),
    ]);

    expect(result.effectiveRecords[0].operation).toEqual(
      operation,
    );
  });
});

/* =========================================================
   Immutability and scalability
   ========================================================= */

describe("replay preparation immutability", () => {
  it("does not mutate frozen input collections", () => {
    const records = Object.freeze([
      Object.freeze(createRecord({
        id: "record-2",
        sequence: 2,
      })),
      Object.freeze(createRecord()),
    ]);

    const original = structuredClone(records);

    const result = requireSuccess(records);

    expect(records).toEqual(original);

    expect(
      result.records.map((record) => record.sequence),
    ).toEqual([1, 2]);

    expect(result.records).not.toBe(records);
    expect(result.records[0]).not.toBe(records[1]);
  });

  it("does not share operation payloads with input records", () => {
    const record = createRecord();

    const result = requireSuccess([record]);

    expect(result.records[0].operation).not.toBe(
      record.operation,
    );

    result.records[0].operation = {
      type: "set_value",
      value: 500,
    };

    expect(record.operation).toEqual({
      type: "set_value",
      value: 100,
    });
  });

  it("returns independent results across repeated calls", () => {
    const records = [createRecord()];

    const first = requireSuccess(records);
    const second = requireSuccess(records);

    expect(first).toEqual(second);
    expect(first.records).not.toBe(second.records);
    expect(first.records[0]).not.toBe(second.records[0]);
  });

  it("handles 10000 records with deterministic ordering", () => {
    const records = Array.from(
      { length: 10000 },
      (_, index) => {
        const sequence = 10000 - index;

        return createRecord({
          id: `record-${sequence}`,
          sequence,
          status:
            sequence % 5 === 0
              ? "voided"
              : "effective",
        });
      },
    );

    const result = requireSuccess(records);

    expect(result.records).toHaveLength(10000);
    expect(result.effectiveRecords).toHaveLength(8000);
    expect(result.excludedRecordCount).toBe(2000);

    expect(result.records[0].sequence).toBe(1);
    expect(result.records[9999].sequence).toBe(10000);

    expect(records[0].sequence).toBe(10000);
  });
});
