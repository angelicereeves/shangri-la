import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  GoalMeasurementRevision,
} from "@/types/goalRevision";

import type {
  GoalProgressReplayRecord,
} from "@/types/goalProgress";

import {
  createMeasurementRevision,
  createIncreaseConfiguration,
} from "../testing/measurementCompatibilityFixtures";

import {
  prepareGoalMeasurementHistory,
} from "./goalMeasurementHistoryPreparation";

import type {
  GoalMeasurementHistoryPreparationInput,
} from "./goalMeasurementHistoryPreparation";

/* =========================================================
   Test fixtures
   ========================================================= */

function createRevision(
  revision: number,
  overrides: Partial<GoalMeasurementRevision> = {},
): GoalMeasurementRevision {
  return createMeasurementRevision({
    revision,
    configuration: createIncreaseConfiguration(),
    ...overrides,
  });
}

function createRecord(
  sequence: number,
  measurementRevision = 1,
  overrides: Partial<GoalProgressReplayRecord> = {},
): GoalProgressReplayRecord {
  return {
    id: `record-${sequence}`,
    sequence,
    measurementRevision,
    effectiveDateKey: "2026-12-07",
    operation: {
      type: "set_value",
      value: sequence,
    },
    status: "effective",
    ...overrides,
  };
}

function createInput(
  overrides: Partial<
    GoalMeasurementHistoryPreparationInput
  > = {},
): GoalMeasurementHistoryPreparationInput {
  return {
    userId: "user-1",
    goalId: "goal-1",
    measurementRevisions: [
      createRevision(1),
      createRevision(2),
      createRevision(3),
    ],
    records: [],
    ...overrides,
  };
}

function deepFreeze<T>(value: T): T {
  if (
    value !== null &&
    typeof value === "object" &&
    !Object.isFrozen(value)
  ) {
    for (const child of Object.values(value)) {
      deepFreeze(child);
    }

    Object.freeze(value);
  }

  return value;
}

/* =========================================================
   Successful history preparation
   ========================================================= */

describe("measurement history preparation", () => {
  it("prepares a single initial revision", () => {
    const revision = createRevision(1);

    expect(
      prepareGoalMeasurementHistory(
        createInput({
          measurementRevisions: [revision],
        }),
      ),
    ).toEqual({
      status: "success",
      revisions: [
        {
          revision,
          records: [],
        },
      ],
      recordCount: 0,
      effectiveRecordCount: 0,
      excludedRecordCount: 0,
    });
  });

  it("preserves empty revision partitions", () => {
    const result =
      prepareGoalMeasurementHistory(createInput());

    expect(result.status).toBe("success");

    if (result.status !== "success") {
      throw new Error("Expected prepared history.");
    }

    expect(result.revisions).toHaveLength(3);

    expect(
      result.revisions.map(
        (partition) => partition.records.length,
      ),
    ).toEqual([0, 0, 0]);
  });

  it("orders measurement revisions by revision number", () => {
    const result =
      prepareGoalMeasurementHistory(
        createInput({
          measurementRevisions: [
            createRevision(3),
            createRevision(1),
            createRevision(2),
          ],
        }),
      );

    if (result.status !== "success") {
      throw new Error("Expected prepared history.");
    }

    expect(
      result.revisions.map(
        (partition) => partition.revision.revision,
      ),
    ).toEqual([1, 2, 3]);
  });

  it("does not order revisions by effective date", () => {
    const result =
      prepareGoalMeasurementHistory(
        createInput({
          measurementRevisions: [
            createRevision(1, {
              effectiveDateKey: "2026-12-07",
            }),
            createRevision(2, {
              effectiveDateKey: "2026-12-01",
            }),
          ],
        }),
      );

    if (result.status !== "success") {
      throw new Error("Expected prepared history.");
    }

    expect(
      result.revisions.map(
        (partition) => partition.revision.revision,
      ),
    ).toEqual([1, 2]);
  });

  it("partitions records by explicit revision reference", () => {
    const result =
      prepareGoalMeasurementHistory(
        createInput({
          records: [
            createRecord(3, 3),
            createRecord(1, 1),
            createRecord(2, 2),
            createRecord(4, 1),
          ],
        }),
      );

    if (result.status !== "success") {
      throw new Error("Expected prepared history.");
    }

    expect(
      result.revisions.map((partition) =>
        partition.records.map(
          (record) => record.sequence,
        ),
      ),
    ).toEqual([
      [1, 4],
      [2],
      [3],
    ]);
  });

  it("orders records by effective date within each revision", () => {
    const result =
      prepareGoalMeasurementHistory(
        createInput({
          records: [
            createRecord(1, 1, {
              effectiveDateKey: "2026-12-07",
            }),
            createRecord(2, 1, {
              effectiveDateKey: "2026-12-01",
            }),
            createRecord(3, 1, {
              effectiveDateKey: "2026-12-01",
            }),
          ],
        }),
      );

    if (result.status !== "success") {
      throw new Error("Expected prepared history.");
    }

    expect(
      result.revisions[0]?.records.map(
        (record) => record.sequence,
      ),
    ).toEqual([2, 3, 1]);
  });

  it("preserves voided records and reports accurate counts", () => {
    const result =
      prepareGoalMeasurementHistory(
        createInput({
          records: [
            createRecord(1, 1),
            createRecord(2, 2, {
              status: "voided",
            }),
            createRecord(3, 3),
          ],
        }),
      );

    if (result.status !== "success") {
      throw new Error("Expected prepared history.");
    }

    expect(result.recordCount).toBe(3);
    expect(result.effectiveRecordCount).toBe(2);
    expect(result.excludedRecordCount).toBe(1);

    expect(
      result.revisions[1]?.records[0]?.status,
    ).toBe("voided");
  });

  it("preserves empty partitions between populated revisions", () => {
    const result =
      prepareGoalMeasurementHistory(
        createInput({
          records: [
            createRecord(1, 1),
            createRecord(2, 3),
          ],
        }),
      );

    if (result.status !== "success") {
      throw new Error("Expected prepared history.");
    }

    expect(
      result.revisions.map(
        (partition) => partition.records.length,
      ),
    ).toEqual([1, 0, 1]);
  });
});

/* =========================================================
   Runtime input validation
   ========================================================= */

describe("measurement history input validation", () => {
  it.each([
    null,
    undefined,
    [],
    "invalid",
    123,
  ])("rejects malformed input %s", (input) => {
    expect(
      prepareGoalMeasurementHistory(
        input as unknown as
          GoalMeasurementHistoryPreparationInput,
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_input",
    });
  });

  it.each([
    "",
    " ",
    null,
    undefined,
    123,
  ])("rejects invalid user identity %s", (userId) => {
    expect(
      prepareGoalMeasurementHistory(
        createInput({
          userId: userId as unknown as string,
        }),
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_context",
    });
  });

  it.each([
    "",
    " ",
    null,
    undefined,
    123,
  ])("rejects invalid goal identity %s", (goalId) => {
    expect(
      prepareGoalMeasurementHistory(
        createInput({
          goalId: goalId as unknown as string,
        }),
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_context",
    });
  });

  it.each([
    null,
    undefined,
    {},
    "invalid",
    123,
  ])(
    "rejects malformed revision collections %s",
    (measurementRevisions) => {
      expect(
        prepareGoalMeasurementHistory(
          createInput({
            measurementRevisions,
          }),
        ),
      ).toEqual({
        status: "error",
        errorCode: "invalid_measurement_revisions",
      });
    },
  );

  it.each([
    null,
    undefined,
    {},
    [],
    "invalid",
    123,
  ])(
    "rejects malformed revision documents %s",
    (revision) => {
      expect(
        prepareGoalMeasurementHistory(
          createInput({
            measurementRevisions: [
              createRevision(1),
              revision,
            ],
          }),
        ),
      ).toEqual({
        status: "error",
        errorCode: "invalid_measurement_revision",
      });
    },
  );
});

/* =========================================================
   Historical revision integrity
   ========================================================= */

describe("measurement revision history integrity", () => {
  it("rejects empty measurement revision history", () => {
    expect(
      prepareGoalMeasurementHistory(
        createInput({
          measurementRevisions: [],
        }),
      ),
    ).toEqual({
      status: "error",
      errorCode:
        "invalid_measurement_revision_history",
    });
  });

  it("rejects missing initial revision", () => {
    expect(
      prepareGoalMeasurementHistory(
        createInput({
          measurementRevisions: [
            createRevision(2),
            createRevision(3),
          ],
        }),
      ),
    ).toEqual({
      status: "error",
      errorCode:
        "invalid_measurement_revision_history",
    });
  });

  it("rejects gaps in measurement revision history", () => {
    expect(
      prepareGoalMeasurementHistory(
        createInput({
          measurementRevisions: [
            createRevision(1),
            createRevision(3),
          ],
        }),
      ),
    ).toEqual({
      status: "error",
      errorCode:
        "invalid_measurement_revision_history",
    });
  });

  it("rejects duplicate revision numbers", () => {
    expect(
      prepareGoalMeasurementHistory(
        createInput({
          measurementRevisions: [
            createRevision(1),
            createRevision(2),
            createRevision(2, {
              id: "duplicate-revision",
            }),
          ],
        }),
      ),
    ).toEqual({
      status: "error",
      errorCode:
        "invalid_measurement_revision_history",
    });
  });

  it("rejects duplicate revision identifiers", () => {
    const first = createRevision(1);

    expect(
      prepareGoalMeasurementHistory(
        createInput({
          measurementRevisions: [
            first,
            createRevision(2, {
              id: first.id,
            }),
          ],
        }),
      ),
    ).toEqual({
      status: "error",
      errorCode:
        "invalid_measurement_revision_history",
    });
  });

  it("rejects revisions belonging to another user", () => {
    expect(
      prepareGoalMeasurementHistory(
        createInput({
          measurementRevisions: [
            createRevision(1),
            createRevision(2, {
              userId: "another-user",
            }),
          ],
        }),
      ),
    ).toEqual({
      status: "error",
      errorCode:
        "invalid_measurement_revision_history",
    });
  });

  it("rejects revisions belonging to another goal", () => {
    expect(
      prepareGoalMeasurementHistory(
        createInput({
          measurementRevisions: [
            createRevision(1),
            createRevision(2, {
              goalId: "another-goal",
            }),
          ],
        }),
      ),
    ).toEqual({
      status: "error",
      errorCode:
        "invalid_measurement_revision_history",
    });
  });

  it("rejects regressing revision creation timestamps", () => {
    expect(
      prepareGoalMeasurementHistory(
        createInput({
          measurementRevisions: [
            createRevision(1, {
              createdAt: "2026-12-07T12:00:00Z",
            }),
            createRevision(2, {
              createdAt: "2026-12-07T10:00:00Z",
            }),
          ],
        }),
      ),
    ).toEqual({
      status: "error",
      errorCode:
        "invalid_measurement_revision_history",
    });
  });
});

/* =========================================================
   Global progress record integrity
   ========================================================= */

describe("historical progress record preparation", () => {
  it.each([
    null,
    undefined,
    {},
    "invalid",
    123,
  ])(
    "rejects malformed record collections %s",
    (records) => {
      expect(
        prepareGoalMeasurementHistory(
          createInput({ records }),
        ),
      ).toEqual({
        status: "error",
        errorCode: "invalid_record",
      });
    },
  );

  it("rejects malformed individual records", () => {
    expect(
      prepareGoalMeasurementHistory(
        createInput({
          records: [
            createRecord(1),
            {},
          ],
        }),
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_record",
    });
  });

  it("rejects duplicate identifiers across revisions", () => {
    expect(
      prepareGoalMeasurementHistory(
        createInput({
          records: [
            createRecord(1, 1),
            createRecord(2, 2, {
              id: "record-1",
            }),
          ],
        }),
      ),
    ).toEqual({
      status: "error",
      errorCode: "duplicate_record",
      recordId: "record-1",
    });
  });

  it("rejects duplicate sequences across revisions", () => {
    expect(
      prepareGoalMeasurementHistory(
        createInput({
          records: [
            createRecord(1, 1),
            createRecord(1, 2, {
              id: "another-record",
            }),
          ],
        }),
      ),
    ).toEqual({
      status: "error",
      errorCode: "duplicate_sequence",
      recordId: "another-record",
    });
  });

  it("rejects duplicate sequences involving voided records", () => {
    expect(
      prepareGoalMeasurementHistory(
        createInput({
          records: [
            createRecord(1, 1),
            createRecord(1, 2, {
              id: "voided-record",
              status: "voided",
            }),
          ],
        }),
      ),
    ).toEqual({
      status: "error",
      errorCode: "duplicate_sequence",
      recordId: "voided-record",
    });
  });

  it.each([
    "effective",
    "voided",
  ] as const)(
    "rejects missing revision references for %s records",
    (status) => {
      expect(
        prepareGoalMeasurementHistory(
          createInput({
            records: [
              createRecord(1, 4, {
                status,
              }),
            ],
          }),
        ),
      ).toEqual({
        status: "error",
        errorCode:
          "missing_record_measurement_revision",
        measurementRevision: 4,
        recordId: "record-1",
      });
    },
  );
});

/* =========================================================
   Determinism and input immutability
   ========================================================= */

describe("measurement history preparation reliability", () => {
  it("is independent of revision collection ordering", () => {
    const revisions = [
      createRevision(1),
      createRevision(2),
      createRevision(3),
    ];

    expect(
      prepareGoalMeasurementHistory(
        createInput({
          measurementRevisions: revisions,
        }),
      ),
    ).toEqual(
      prepareGoalMeasurementHistory(
        createInput({
          measurementRevisions: [
            ...revisions,
          ].reverse(),
        }),
      ),
    );
  });

  it("is independent of progress record collection ordering", () => {
    const records = [
      createRecord(1, 1),
      createRecord(2, 2),
      createRecord(3, 1),
      createRecord(4, 3),
    ];

    expect(
      prepareGoalMeasurementHistory(
        createInput({ records }),
      ),
    ).toEqual(
      prepareGoalMeasurementHistory(
        createInput({
          records: [...records].reverse(),
        }),
      ),
    );
  });

  it("preserves deeply frozen input documents", () => {
    const input = deepFreeze(
      createInput({
        measurementRevisions: [
          createRevision(3),
          createRevision(1),
          createRevision(2),
        ],
        records: [
          createRecord(3, 3),
          createRecord(1, 1),
          createRecord(2, 2),
        ],
      }),
    );

    const original = structuredClone(input);

    expect(
      prepareGoalMeasurementHistory(input).status,
    ).toBe("success");

    expect(input).toEqual(original);
  });

  it("returns independent prepared collections", () => {
    const input = createInput({
      records: [
        createRecord(1),
      ],
    });

    const first =
      prepareGoalMeasurementHistory(input);

    const second =
      prepareGoalMeasurementHistory(input);

    expect(first).toEqual(second);

    if (
      first.status !== "success" ||
      second.status !== "success"
    ) {
      throw new Error("Expected prepared histories.");
    }

    expect(first.revisions)
      .not.toBe(second.revisions);

    expect(first.revisions[0]?.revision)
      .not.toBe(second.revisions[0]?.revision);

    expect(first.revisions[0]?.records)
      .not.toBe(second.revisions[0]?.records);

    expect(first.revisions[0]?.records[0])
      .not.toBe(second.revisions[0]?.records[0]);

    expect(first.revisions[0]?.records[0]?.operation)
      .not.toBe(second.revisions[0]?.records[0]?.operation);
  });

  it("preserves inputs when preparation fails", () => {
    const input = deepFreeze(
      createInput({
        records: [
          createRecord(1, 1),
          createRecord(2, 99),
        ],
      }),
    );

    const original = structuredClone(input);

    expect(
      prepareGoalMeasurementHistory(input).status,
    ).toBe("error");

    expect(input).toEqual(original);
  });
});

/* =========================================================
   Large historical collections
   ========================================================= */

describe("large measurement history preparation", () => {
  it("partitions 10000 records across 100 revisions", () => {
    const revisions = Array.from(
      { length: 100 },
      (_, index) => createRevision(index + 1),
    );

    const records = Array.from(
      { length: 10000 },
      (_, index) =>
        createRecord(
          index + 1,
          (index % 100) + 1,
          {
            status:
              index % 10 === 0
                ? "voided"
                : "effective",
          },
        ),
    );

    const result =
      prepareGoalMeasurementHistory(
        createInput({
          measurementRevisions:
            [...revisions].reverse(),

          records:
            [...records].reverse(),
        }),
      );

    if (result.status !== "success") {
      throw new Error("Expected prepared history.");
    }

    expect(result.revisions).toHaveLength(100);

    expect(result.recordCount).toBe(10000);

    expect(result.effectiveRecordCount).toBe(9000);

    expect(result.excludedRecordCount).toBe(1000);

    for (const partition of result.revisions) {
      expect(partition.records).toHaveLength(100);

      expect(
        partition.records.every(
          (record) =>
            record.measurementRevision ===
            partition.revision.revision,
        ),
      ).toBe(true);
    }
  });
});
