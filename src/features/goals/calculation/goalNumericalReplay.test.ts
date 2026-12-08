import { describe, expect, it } from "vitest";

import type {
  GoalProgressReplayRecord,
} from "@/types/goalProgress";

import {
  createIncreaseConfiguration,
  createDecreaseConfiguration,
  createAccumulationConfiguration,
  createMaintainRangeConfiguration,
  createPercentageConfiguration,
} from "../testing/measurementCompatibilityFixtures";

import {
  replayGoalNumericalProgress,
} from "./goalNumericalReplay";

const MAXIMUM_VALUE = 1_000_000_000_000;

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

function replay(
  configuration: unknown,
  initialValue: unknown,
  records: unknown,
  measurementRevision: unknown = 1,
) {
  return replayGoalNumericalProgress({
    configuration,
    measurementRevision,
    initialValue,
    records,
  });
}

/* =========================================================
   Basic numerical replay
   ========================================================= */

describe("basic numerical replay", () => {
  it.each([
    createIncreaseConfiguration(),
    createDecreaseConfiguration(),
    createAccumulationConfiguration(),
  ])("preserves initial values for empty histories", (configuration) => {
    expect(
      replay(configuration, 25, []),
    ).toEqual({
      status: "success",
      initialValue: 25,
      finalValue: 25,
      appliedRecordCount: 0,
      excludedRecordCount: 0,
      points: [],
    });
  });

  it.each([
    createIncreaseConfiguration(),
    createDecreaseConfiguration(),
    createAccumulationConfiguration(),
  ])("replays absolute numerical values", (configuration) => {
    expect(
      replay(configuration, 25, [createRecord()]),
    ).toEqual({
      status: "success",
      initialValue: 25,
      finalValue: 100,
      appliedRecordCount: 1,
      excludedRecordCount: 0,
      points: [
        {
          recordId: "record-1",
          sequence: 1,
          effectiveDateKey: "2026-12-01",
          previousValue: 25,
          resultingValue: 100,
        },
      ],
    });
  });

  it("normalizes negative zero in the initial value", () => {
    expect(
      replay(
        createAccumulationConfiguration(),
        -0,
        [],
      ),
    ).toMatchObject({
      status: "success",
      initialValue: 0,
      finalValue: 0,
    });
  });

  it("preserves negative directional values", () => {
    expect(
      replay(
        createDecreaseConfiguration(),
        -100,
        [],
      ),
    ).toMatchObject({
      status: "success",
      finalValue: -100,
    });
  });
});

/* =========================================================
   Historical ordering and exact arithmetic
   ========================================================= */

describe("historical numerical replay", () => {
  it("replays effective dates before sequence numbers", () => {
    const records = [
      createRecord({
        id: "record-1",
        sequence: 1,
        effectiveDateKey: "2026-12-08",
        operation: {
          type: "add_contribution",
          amount: 25,
        },
      }),
      createRecord({
        id: "record-2",
        sequence: 2,
        effectiveDateKey: "2026-12-01",
        operation: {
          type: "set_value",
          value: 200,
        },
      }),
    ];

    expect(
      replay(
        createAccumulationConfiguration(),
        0,
        records,
      ),
    ).toEqual({
      status: "success",
      initialValue: 0,
      finalValue: 225,
      appliedRecordCount: 2,
      excludedRecordCount: 0,
      points: [
        {
          recordId: "record-2",
          sequence: 2,
          effectiveDateKey: "2026-12-01",
          previousValue: 0,
          resultingValue: 200,
        },
        {
          recordId: "record-1",
          sequence: 1,
          effectiveDateKey: "2026-12-08",
          previousValue: 200,
          resultingValue: 225,
        },
      ],
    });
  });

  it("uses sequence order for same-day operations", () => {
    const records = [
      createRecord({
        id: "record-2",
        sequence: 2,
        operation: {
          type: "subtract_contribution",
          amount: 25,
        },
      }),
      createRecord({
        id: "record-1",
        sequence: 1,
        operation: {
          type: "add_contribution",
          amount: 100,
        },
      }),
    ];

    expect(
      replay(
        createAccumulationConfiguration(),
        0,
        records,
      ),
    ).toMatchObject({
      status: "success",
      finalValue: 75,
      appliedRecordCount: 2,
    });
  });

  it("supports the maximum scaled measurement value", () => {
    expect(
      replay(
        createAccumulationConfiguration(),
        MAXIMUM_VALUE - 1,
        [
          createRecord({
            operation: {
              type: "add_contribution",
              amount: 1,
            },
          }),
        ],
      ),
    ).toMatchObject({
      status: "success",
      finalValue: MAXIMUM_VALUE,
    });
  });

  it("rejects arithmetic overflow", () => {
    expect(
      replay(
        createAccumulationConfiguration(),
        MAXIMUM_VALUE,
        [
          createRecord({
            operation: {
              type: "add_contribution",
              amount: 1,
            },
          }),
        ],
      ),
    ).toEqual({
      status: "error",
      errorCode: "arithmetic_overflow",
      recordId: "record-1",
    });
  });

  it("rejects negative intermediate accumulation totals", () => {
    expect(
      replay(
        createAccumulationConfiguration(),
        25,
        [
          createRecord({
            operation: {
              type: "subtract_contribution",
              amount: 26,
            },
          }),
          createRecord({
            id: "record-2",
            sequence: 2,
            operation: {
              type: "add_contribution",
              amount: 100,
            },
          }),
        ],
      ),
    ).toEqual({
      status: "error",
      errorCode: "negative_total",
      recordId: "record-1",
    });
  });
});

/* =========================================================
   Voided records and revision compatibility
   ========================================================= */

describe("historical record compatibility", () => {
  it("excludes voided operations from arithmetic", () => {
    expect(
      replay(
        createAccumulationConfiguration(),
        25,
        [
          createRecord({
            status: "voided",
            operation: {
              type: "subtract_contribution",
              amount: 100,
            },
          }),
        ],
      ),
    ).toEqual({
      status: "success",
      initialValue: 25,
      finalValue: 25,
      appliedRecordCount: 0,
      excludedRecordCount: 1,
      points: [],
    });
  });

  it("excludes voided records from historical points", () => {
    expect(
      replay(
        createIncreaseConfiguration(),
        0,
        [
          createRecord({ status: "voided" }),
          createRecord({
            id: "record-2",
            sequence: 2,
            operation: {
              type: "set_value",
              value: 200,
            },
          }),
        ],
      ),
    ).toMatchObject({
      status: "success",
      finalValue: 200,
      appliedRecordCount: 1,
      excludedRecordCount: 1,
      points: [
        {
          recordId: "record-2",
          previousValue: 0,
          resultingValue: 200,
        },
      ],
    });
  });

  it.each(["effective", "voided"] as const)(
    "rejects mismatched revisions for %s records",
    (status) => {
      expect(
        replay(
          createIncreaseConfiguration(),
          0,
          [
            createRecord({
              measurementRevision: 2,
              status,
            }),
          ],
        ),
      ).toEqual({
        status: "error",
        errorCode: "incompatible_revision",
        recordId: "record-1",
      });
    },
  );

  it("supports explicitly selected later revisions", () => {
    expect(
      replay(
        createIncreaseConfiguration(),
        50,
        [
          createRecord({
            measurementRevision: 5,
          }),
        ],
        5,
      ),
    ).toMatchObject({
      status: "success",
      finalValue: 100,
    });
  });

  it.each(["effective", "voided"] as const)(
    "rejects incompatible operations for %s records",
    (status) => {
      expect(
        replay(
          createIncreaseConfiguration(),
          0,
          [
            createRecord({
              status,
              operation: {
                type: "set_percentage",
                percentage: 5000,
              },
            }),
          ],
        ),
      ).toEqual({
        status: "error",
        errorCode: "incompatible_operation",
        recordId: "record-1",
      });
    },
  );
});

/* =========================================================
   Runtime validation
   ========================================================= */

describe("numerical replay runtime validation", () => {
  it.each([
    null,
    undefined,
    NaN,
    Infinity,
    -Infinity,
    1.5,
    MAXIMUM_VALUE + 1,
    -MAXIMUM_VALUE - 1,
    "100",
  ])("rejects invalid initial values %#", (initialValue) => {
    expect(
      replay(
        createIncreaseConfiguration(),
        initialValue,
        [],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_initial_value",
    });
  });

  it("rejects negative initial accumulation values", () => {
    expect(
      replay(
        createAccumulationConfiguration(),
        -1,
        [],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_initial_value",
    });
  });

  it.each([
    null,
    {},
    createMaintainRangeConfiguration(),
    createPercentageConfiguration(),
  ])("rejects incompatible configurations %#", (configuration) => {
    expect(
      replay(configuration, 0, []),
    ).toEqual({
      status: "error",
      errorCode: "incompatible_revision",
    });
  });

  it.each([0, -1, 1.5, null, "1"])(
    "rejects invalid revision identifiers %#",
    (revision) => {
      expect(
        replay(
          createIncreaseConfiguration(),
          0,
          [],
          revision,
        ),
      ).toEqual({
        status: "error",
        errorCode: "incompatible_revision",
      });
    },
  );

  it("propagates malformed record errors", () => {
    expect(
      replay(
        createIncreaseConfiguration(),
        0,
        [
          {
            ...createRecord(),
            operation: null,
          },
        ],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_record",
      recordId: "record-1",
    });
  });

  it("propagates duplicate record errors", () => {
    expect(
      replay(
        createIncreaseConfiguration(),
        0,
        [
          createRecord(),
          createRecord({ sequence: 2 }),
        ],
      ),
    ).toEqual({
      status: "error",
      errorCode: "duplicate_record",
      recordId: "record-1",
    });
  });

  it("propagates duplicate sequence errors", () => {
    expect(
      replay(
        createIncreaseConfiguration(),
        0,
        [
          createRecord(),
          createRecord({ id: "record-2" }),
        ],
      ),
    ).toEqual({
      status: "error",
      errorCode: "duplicate_sequence",
      recordId: "record-2",
    });
  });
});

/* =========================================================
   Large historical replay
   ========================================================= */

describe("large numerical histories", () => {
  it("replays 10000 records with exact arithmetic", () => {
    const records = Array.from(
      { length: 10000 },
      (_, index) =>
        createRecord({
          id: `record-${index + 1}`,
          sequence: index + 1,
          operation: {
            type: "add_contribution",
            amount: 1,
          },
        }),
    ).reverse();

    const result = replay(
      createAccumulationConfiguration(),
      0,
      records,
    );

    expect(result.status).toBe("success");

    if (result.status !== "success") {
      throw new Error("Unexpected replay failure.");
    }

    expect(result.finalValue).toBe(10000);
    expect(result.appliedRecordCount).toBe(10000);
    expect(result.excludedRecordCount).toBe(0);
    expect(result.points).toHaveLength(10000);

    expect(result.points[0]).toMatchObject({
      sequence: 1,
      previousValue: 0,
      resultingValue: 1,
    });

    expect(result.points[9999]).toMatchObject({
      sequence: 10000,
      previousValue: 9999,
      resultingValue: 10000,
    });

    expect(records[0].sequence).toBe(10000);
  });

  it("handles large histories containing voided records", () => {
    const records = Array.from(
      { length: 10000 },
      (_, index) =>
        createRecord({
          id: `record-${index + 1}`,
          sequence: index + 1,
          status:
            (index + 1) % 5 === 0
              ? "voided"
              : "effective",
          operation: {
            type: "add_contribution",
            amount: 2,
          },
        }),
    );

    expect(
      replay(
        createAccumulationConfiguration(),
        100,
        records,
      ),
    ).toMatchObject({
      status: "success",
      finalValue: 16100,
      appliedRecordCount: 8000,
      excludedRecordCount: 2000,
    });
  });

  it("produces identical results for different input orders", () => {
    const configuration = createAccumulationConfiguration();

    const records = Array.from(
      { length: 100 },
      (_, index) =>
        createRecord({
          id: `record-${index + 1}`,
          sequence: index + 1,
          operation: {
            type: "add_contribution",
            amount: index + 1,
          },
        }),
    );

    const forward = replay(configuration, 0, records);

    const reversed = replay(
      configuration,
      0,
      [...records].reverse(),
    );

    const reordered = replay(
      configuration,
      0,
      [
        ...records.slice(50),
        ...records.slice(0, 50),
      ],
    );

    expect(forward).toMatchObject({
      status: "success",
      finalValue: 5050,
    });

    expect(forward).toEqual(reversed);
    expect(forward).toEqual(reordered);
  });
});

/* =========================================================
   Numerical replay immutability
   ========================================================= */

describe("numerical replay immutability", () => {
  it("does not mutate frozen historical inputs", () => {
    const configuration = Object.freeze(
      createAccumulationConfiguration(),
    );

    const record = createRecord({
      operation: {
        type: "add_contribution",
        amount: 50,
      },
    });

    Object.freeze(record.operation);
    Object.freeze(record);

    const records = Object.freeze([record]);

    const originalConfiguration =
      structuredClone(configuration);

    const originalRecords =
      structuredClone(records);

    expect(
      replay(configuration, 100, records),
    ).toMatchObject({
      status: "success",
      finalValue: 150,
    });

    expect(configuration).toEqual(
      originalConfiguration,
    );

    expect(records).toEqual(originalRecords);
  });

  it("returns independent historical replay points", () => {
    const configuration = createIncreaseConfiguration();
    const records = [createRecord()];

    const first = replay(configuration, 0, records);
    const second = replay(configuration, 0, records);

    if (
      first.status !== "success" ||
      second.status !== "success"
    ) {
      throw new Error("Unexpected replay failure.");
    }

    expect(first).toEqual(second);
    expect(first.points).not.toBe(second.points);
    expect(first.points[0]).not.toBe(second.points[0]);

    first.points[0].resultingValue = 500;

    expect(second.points[0].resultingValue).toBe(100);

    expect(records[0].operation).toEqual({
      type: "set_value",
      value: 100,
    });
  });

  it("does not mutate history when replay fails", () => {
    const records = [
      createRecord({
        operation: {
          type: "add_contribution",
          amount: 100,
        },
      }),
      createRecord({
        id: "record-2",
        sequence: 2,
        operation: {
          type: "subtract_contribution",
          amount: 101,
        },
      }),
    ];

    const original = structuredClone(records);

    expect(
      replay(
        createAccumulationConfiguration(),
        0,
        records,
      ),
    ).toEqual({
      status: "error",
      errorCode: "negative_total",
      recordId: "record-2",
    });

    expect(records).toEqual(original);
  });
});

/* =========================================================
   Corrected historical records
   ========================================================= */

describe("corrected numerical history", () => {
  it("recalculates subsequent points after a corrected value", () => {
    const configuration = createAccumulationConfiguration();

    const records = [
      createRecord({
        operation: {
          type: "add_contribution",
          amount: 100,
        },
      }),
      createRecord({
        id: "record-2",
        sequence: 2,
        operation: {
          type: "add_contribution",
          amount: 50,
        },
      }),
    ];

    const original = replay(configuration, 0, records);

    const corrected = replay(configuration, 0, [
      {
        ...records[0],
        operation: {
          type: "add_contribution",
          amount: 200,
        },
      },
      records[1],
    ]);

    expect(original).toMatchObject({
      status: "success",
      finalValue: 150,
    });

    expect(corrected).toMatchObject({
      status: "success",
      finalValue: 250,
      points: [
        {
          previousValue: 0,
          resultingValue: 200,
        },
        {
          previousValue: 200,
          resultingValue: 250,
        },
      ],
    });
  });

  it("reorders records after an effective date correction", () => {
    const configuration = createAccumulationConfiguration();

    const records = [
      createRecord({
        effectiveDateKey: "2026-12-01",
        operation: {
          type: "set_value",
          value: 100,
        },
      }),
      createRecord({
        id: "record-2",
        sequence: 2,
        effectiveDateKey: "2026-12-05",
        operation: {
          type: "add_contribution",
          amount: 50,
        },
      }),
    ];

    expect(
      replay(configuration, 0, records),
    ).toMatchObject({
      status: "success",
      finalValue: 150,
    });

    expect(
      replay(configuration, 0, [
        {
          ...records[0],
          effectiveDateKey: "2026-12-08",
        },
        records[1],
      ]),
    ).toMatchObject({
      status: "success",
      finalValue: 100,
      points: [
        {
          recordId: "record-2",
          resultingValue: 50,
        },
        {
          recordId: "record-1",
          previousValue: 50,
          resultingValue: 100,
        },
      ],
    });
  });

  it("rejects corrections that invalidate subsequent arithmetic", () => {
    const records = [
      createRecord({
        operation: {
          type: "add_contribution",
          amount: 25,
        },
      }),
      createRecord({
        id: "record-2",
        sequence: 2,
        operation: {
          type: "subtract_contribution",
          amount: 50,
        },
      }),
    ];

    expect(
      replay(
        createAccumulationConfiguration(),
        0,
        records,
      ),
    ).toEqual({
      status: "error",
      errorCode: "negative_total",
      recordId: "record-2",
    });
  });
});

/* =========================================================
   Voiding and restoring authoritative records
   ========================================================= */

describe("voided and restored numerical history", () => {
  it("recalculates subsequent points after a record is voided", () => {
    const configuration = createAccumulationConfiguration();

    const records = [
      createRecord({
        operation: {
          type: "add_contribution",
          amount: 100,
        },
      }),
      createRecord({
        id: "record-2",
        sequence: 2,
        operation: {
          type: "add_contribution",
          amount: 50,
        },
      }),
    ];

    expect(
      replay(configuration, 0, [
        {
          ...records[0],
          status: "voided",
        },
        records[1],
      ]),
    ).toMatchObject({
      status: "success",
      finalValue: 50,
      appliedRecordCount: 1,
      excludedRecordCount: 1,
      points: [
        {
          recordId: "record-2",
          previousValue: 0,
          resultingValue: 50,
        },
      ],
    });
  });

  it("reconstructs the original result after restoration", () => {
    const configuration = createAccumulationConfiguration();

    const records = [
      createRecord({
        operation: {
          type: "add_contribution",
          amount: 100,
        },
      }),
      createRecord({
        id: "record-2",
        sequence: 2,
        operation: {
          type: "subtract_contribution",
          amount: 25,
        },
      }),
    ];

    const original = replay(configuration, 0, records);

    const voidedRecords = [
      {
        ...records[0],
        status: "voided" as const,
      },
      records[1],
    ];

    expect(
      replay(configuration, 0, voidedRecords),
    ).toEqual({
      status: "error",
      errorCode: "negative_total",
      recordId: "record-2",
    });

    const restored = replay(configuration, 0, [
      {
        ...voidedRecords[0],
        status: "effective",
      },
      voidedRecords[1],
    ]);

    expect(original).toMatchObject({
      status: "success",
      finalValue: 75,
    });

    expect(restored).toEqual(original);
  });

  it("does not apply a restored record more than once", () => {
    const record = createRecord({
      operation: {
        type: "add_contribution",
        amount: 100,
      },
    });

    expect(
      replay(
        createAccumulationConfiguration(),
        0,
        [
          record,
          {
            ...record,
            status: "voided",
          },
        ],
      ),
    ).toEqual({
      status: "error",
      errorCode: "duplicate_record",
      recordId: "record-1",
    });
  });
});

/* =========================================================
   Numerical replay adapter regression
   ========================================================= */

describe("numerical replay adapter error contracts", () => {
  it("preserves configuration validation precedence", () => {
    expect(
      replay(null, null, null, null),
    ).toEqual({
      status: "error",
      errorCode: "incompatible_revision",
    });
  });

  it("preserves revision validation precedence", () => {
    expect(
      replay(
        createIncreaseConfiguration(),
        null,
        null,
        0,
      ),
    ).toEqual({
      status: "error",
      errorCode: "incompatible_revision",
    });
  });

  it("validates initial values before historical records", () => {
    expect(
      replay(
        createAccumulationConfiguration(),
        -1,
        null,
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_initial_value",
    });
  });

  it("preserves historical validation before arithmetic", () => {
    const records = [
      createRecord({
        operation: {
          type: "subtract_contribution",
          amount: 100,
        },
      }),
      createRecord({
        id: "record-2",
        sequence: 2,
        measurementRevision: 2,
      }),
    ];

    expect(
      replay(
        createAccumulationConfiguration(),
        0,
        records,
      ),
    ).toEqual({
      status: "error",
      errorCode: "incompatible_revision",
      recordId: "record-2",
    });
  });

  it("preserves compatibility validation before arithmetic", () => {
    const records = [
      createRecord({
        operation: {
          type: "subtract_contribution",
          amount: 100,
        },
      }),
      createRecord({
        id: "record-2",
        sequence: 2,
        operation: {
          type: "set_percentage",
          percentage: 5000,
        },
      }),
    ];

    expect(
      replay(
        createAccumulationConfiguration(),
        0,
        records,
      ),
    ).toEqual({
      status: "error",
      errorCode: "incompatible_operation",
      recordId: "record-2",
    });
  });

  it("preserves negative absolute accumulation diagnostics", () => {
    expect(
      replay(
        createAccumulationConfiguration(),
        100,
        [
          createRecord({
            operation: {
              type: "set_value",
              value: -1,
            },
          }),
        ],
      ),
    ).toEqual({
      status: "error",
      errorCode: "incompatible_operation",
      recordId: "record-1",
    });
  });

  it("preserves arithmetic errors after successful operations", () => {
    const records = [
      createRecord({
        operation: {
          type: "add_contribution",
          amount: 1,
        },
      }),
      createRecord({
        id: "record-2",
        sequence: 2,
        operation: {
          type: "add_contribution",
          amount: 1,
        },
      }),
    ];

    expect(
      replay(
        createAccumulationConfiguration(),
        MAXIMUM_VALUE - 1,
        records,
      ),
    ).toEqual({
      status: "error",
      errorCode: "arithmetic_overflow",
      recordId: "record-2",
    });
  });

  it("preserves negative zero normalization after delegation", () => {
    const result = replay(
      createAccumulationConfiguration(),
      -0,
      [
        createRecord({
          operation: {
            type: "set_value",
            value: -0,
          },
        }),
      ],
    );

    if (result.status !== "success") {
      throw new Error("Unexpected replay failure.");
    }

    expect(Object.is(result.initialValue, -0)).toBe(false);
    expect(Object.is(result.finalValue, -0)).toBe(false);

    expect(
      Object.is(result.points[0].previousValue, -0),
    ).toBe(false);

    expect(
      Object.is(result.points[0].resultingValue, -0),
    ).toBe(false);
  });
});
