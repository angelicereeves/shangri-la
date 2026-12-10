import {
  describe,
  expect,
  it,
} from "vitest";

import {
  reconstructGoalMeasurementState,
  type GoalStateReconstructionInput,
} from "./goalStateReconstruction";

import {
  createProgressHistoryFixture,
  createMeasurementRevision,
  createSetValueOperation,
} from "../testing/measurementCompatibilityFixtures";

/* =========================================================
   Reconstruction fixtures
   ========================================================= */

function createInput() {
  const fixture = createProgressHistoryFixture();

  return {
    context: {
      userId: fixture.record.userId,
      goalId: fixture.record.goalId,
      measurementRevision: 1,
      historyVersion: 10,
    },

    records: [fixture.record],
    revisions: fixture.revisions,

    measurementRevisions: [
      createMeasurementRevision(),
    ],
  };
}

/* =========================================================
   Successful authoritative reconstruction
   ========================================================= */

describe("reconstructGoalMeasurementState", () => {
  it("reconstructs authoritative numerical progress", () => {
    const result =
      reconstructGoalMeasurementState(createInput());

    expect(result.status).toBe("success");

    if (result.status !== "success") {
      throw new Error("Expected successful reconstruction");
    }

    expect(result.state).toEqual({
      type: "numerical",
      mode: "increase",
      currentValue: 50,
    });
  });

  it("preserves the authoritative reconstruction context", () => {
    const input = createInput();

    const result =
      reconstructGoalMeasurementState(input);

    expect(result).toMatchObject({
      status: "success",
      context: input.context,
    });
  });

  it("returns the governing measurement revision", () => {
    const input = createInput();

    const result =
      reconstructGoalMeasurementState(input);

    expect(result).toMatchObject({
      status: "success",
      measurementRevision:
        input.measurementRevisions[0],
    });
  });

  it("returns validated authoritative history", () => {
    const input = createInput();

    const result =
      reconstructGoalMeasurementState(input);

    expect(result).toMatchObject({
      status: "success",
      history: {
        status: "success",
        records: input.records,
        revisions: input.revisions,
        measurementRevisions:
          input.measurementRevisions,
      },
    });
  });

  it("returns complete historical replay information", () => {
    const result =
      reconstructGoalMeasurementState(createInput());

    expect(result).toMatchObject({
      status: "success",
      replay: {
        status: "success",
        finalMeasurementRevision: 1,
        revisionCount: 1,
        appliedRecordCount: 1,
        excludedRecordCount: 0,
      },
    });
  });

  it("reconstructs an empty progress history", () => {
    const result =
      reconstructGoalMeasurementState({
        ...createInput(),
        records: [],
        revisions: [],
      });

    expect(result).toMatchObject({
      status: "success",
      state: {
        type: "numerical",
        mode: "increase",
        currentValue: 0,
      },
      replay: {
        appliedRecordCount: 0,
        excludedRecordCount: 0,
      },
    });
  });

  it("reconstructs corrected authoritative progress", () => {
    const fixture = createProgressHistoryFixture([
      {
        type: "correction",
        operation: createSetValueOperation({
          value: 75,
        }),
      },
    ]);

    const result =
      reconstructGoalMeasurementState({
        ...createInput(),
        records: [fixture.record],
        revisions: fixture.revisions,
      });

    expect(result).toMatchObject({
      status: "success",
      state: {
        currentValue: 75,
      },
    });
  });

  it("excludes voided authoritative records", () => {
    const fixture = createProgressHistoryFixture([
      { type: "void" },
    ]);

    const result =
      reconstructGoalMeasurementState({
        ...createInput(),
        records: [fixture.record],
        revisions: fixture.revisions,
      });

    expect(result).toMatchObject({
      status: "success",
      state: {
        currentValue: 0,
      },
      replay: {
        appliedRecordCount: 0,
        excludedRecordCount: 1,
      },
    });
  });

  it("includes restored authoritative records", () => {
    const fixture = createProgressHistoryFixture([
      { type: "void" },
      { type: "restore" },
    ]);

    const result =
      reconstructGoalMeasurementState({
        ...createInput(),
        records: [fixture.record],
        revisions: fixture.revisions,
      });

    expect(result).toMatchObject({
      status: "success",
      state: {
        currentValue: 50,
      },
      replay: {
        appliedRecordCount: 1,
        excludedRecordCount: 0,
      },
    });
  });

  it("reconstructs a continuous mutation lifecycle", () => {
    const fixture = createProgressHistoryFixture([
      {
        type: "correction",
        operation: createSetValueOperation({
          value: 60,
        }),
      },
      { type: "void" },
      { type: "restore" },
      {
        type: "correction",
        operation: createSetValueOperation({
          value: 90,
        }),
      },
    ]);

    const result =
      reconstructGoalMeasurementState({
        ...createInput(),
        records: [fixture.record],
        revisions: fixture.revisions,
      });

    expect(result).toMatchObject({
      status: "success",
      state: {
        currentValue: 90,
      },
    });
  });
});

/* =========================================================
   Reconstruction input boundaries
   ========================================================= */

describe("reconstruction input validation", () => {
  it.each([
    null,
    undefined,
    [],
    123,
    "invalid",
    true,
  ])("rejects malformed reconstruction input: %j", (input) => {
    expect(
      reconstructGoalMeasurementState(
        input as unknown as GoalStateReconstructionInput,
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_reconstruction_input",
    });
  });

  it.each([
    null,
    undefined,
    [],
    {},
    "invalid",
    123,
  ])("rejects malformed context: %j", (context) => {
    expect(
      reconstructGoalMeasurementState({
        ...createInput(),
        context,
      }),
    ).toEqual({
      status: "error",
      errorCode: "invalid_context",
    });
  });

  it.each([
    ["userId", ""],
    ["userId", " user-1"],
    ["userId", "user/1"],
    ["goalId", ""],
    ["goalId", "goal/1"],
    ["goalId", null],
    ["measurementRevision", 0],
    ["measurementRevision", -1],
    ["measurementRevision", 1.5],
    ["measurementRevision", "1"],
    ["historyVersion", 0],
    ["historyVersion", -1],
    ["historyVersion", 1.5],
    ["historyVersion", Number.MAX_SAFE_INTEGER + 1],
  ])("rejects invalid context field %s: %j", (field, value) => {
    const input = createInput();

    expect(
      reconstructGoalMeasurementState({
        ...input,
        context: {
          ...input.context,
          [String(field)]: value,
        },
      }),
    ).toEqual({
      status: "error",
      errorCode: "invalid_context",
    });
  });

  it("accepts maximum safe history version", () => {
    const input = createInput();

    const result =
      reconstructGoalMeasurementState({
        ...input,
        context: {
          ...input.context,
          historyVersion: Number.MAX_SAFE_INTEGER,
        },
      });

    expect(result.status).toBe("success");
  });
});

/* =========================================================
   Authoritative revision and version boundaries
   ========================================================= */

describe("reconstruction version boundaries", () => {
  it("rejects history missing the expected latest measurement revision", () => {
    const input = createInput();

    expect(
      reconstructGoalMeasurementState({
        ...input,
        context: {
          ...input.context,
          measurementRevision: 2,
        },
      }),
    ).toEqual({
      status: "error",
      errorCode: "measurement_revision_conflict",
    });
  });

  it("rejects unexpectedly newer measurement history", () => {
    const input = createInput();

    expect(
      reconstructGoalMeasurementState({
        ...input,
        measurementRevisions: [
          ...input.measurementRevisions,
          createMeasurementRevision({
            revision: 2,
          }),
        ],
      }),
    ).toEqual({
      status: "error",
      errorCode: "measurement_revision_conflict",
    });
  });

  it("rejects measurement history exceeding the authoritative history version", () => {
    const input = createInput();

    expect(
      reconstructGoalMeasurementState({
        ...input,
        measurementRevisions: [
          createMeasurementRevision({
            historyVersion: 11,
          }),
        ],
      }),
    ).toEqual({
      status: "error",
      errorCode: "history_version_conflict",
    });
  });

  it("accepts an exact history version boundary", () => {
    const input = createInput();

    const result =
      reconstructGoalMeasurementState({
        ...input,
        measurementRevisions: [
          createMeasurementRevision({
            historyVersion: 10,
          }),
        ],
      });

    expect(result.status).toBe("success");
  });

  it("accepts historical measurement versions preceding the current history version", () => {
    const result =
      reconstructGoalMeasurementState(createInput());

    expect(result.status).toBe("success");
  });
});

/* =========================================================
   Authoritative historical integrity
   ========================================================= */

describe("reconstruction historical integrity", () => {
  it("rejects malformed authoritative records", () => {
    const input = createInput();

    expect(
      reconstructGoalMeasurementState({
        ...input,
        records: null,
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "history_validation_failure",
      cause: {
        errorCode: "invalid_records",
      },
    });
  });

  it("rejects malformed immutable revision collections", () => {
    expect(
      reconstructGoalMeasurementState({
        ...createInput(),
        revisions: null,
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "history_validation_failure",
      cause: {
        errorCode: "invalid_revisions",
      },
    });
  });

  it("rejects malformed authoritative record documents", () => {
    expect(
      reconstructGoalMeasurementState({
        ...createInput(),
        records: [{}],
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "history_validation_failure",
      cause: {
        errorCode: "invalid_record",
      },
    });
  });

  it("rejects malformed immutable revision documents", () => {
    expect(
      reconstructGoalMeasurementState({
        ...createInput(),
        revisions: [{}],
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "history_validation_failure",
      cause: {
        errorCode: "invalid_revision",
      },
    });
  });

  it("rejects progress belonging to another user", () => {
    const input = createInput();

    expect(
      reconstructGoalMeasurementState({
        ...input,
        context: {
          ...input.context,
          userId: "another-user",
        },
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "history_validation_failure",
      cause: {
        errorCode: "record_ownership_mismatch",
      },
    });
  });

  it("rejects progress belonging to another goal", () => {
    const input = createInput();

    expect(
      reconstructGoalMeasurementState({
        ...input,
        context: {
          ...input.context,
          goalId: "another-goal",
        },
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "history_validation_failure",
      cause: {
        errorCode: "record_goal_mismatch",
      },
    });
  });

  it("rejects duplicate authoritative records", () => {
    const input = createInput();

    expect(
      reconstructGoalMeasurementState({
        ...input,
        records: [
          ...input.records,
          ...input.records,
        ],
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "history_validation_failure",
      cause: {
        errorCode: "duplicate_record_id",
      },
    });
  });

  it("rejects duplicate immutable revisions", () => {
    const input = createInput();

    expect(
      reconstructGoalMeasurementState({
        ...input,
        revisions: [
          ...input.revisions,
          ...input.revisions,
        ],
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "history_validation_failure",
      cause: {
        errorCode: "duplicate_revision_id",
      },
    });
  });

  it("rejects missing immutable record history", () => {
    expect(
      reconstructGoalMeasurementState({
        ...createInput(),
        revisions: [],
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "history_validation_failure",
      cause: {
        errorCode: "missing_record_history",
      },
    });
  });

  it("rejects orphaned immutable revisions", () => {
    expect(
      reconstructGoalMeasurementState({
        ...createInput(),
        records: [],
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "history_validation_failure",
      cause: {
        errorCode: "orphaned_revision",
      },
    });
  });

  it("rejects incomplete correction history", () => {
    const fixture = createProgressHistoryFixture([
      {
        type: "correction",
        operation: createSetValueOperation({
          value: 75,
        }),
      },
    ]);

    expect(
      reconstructGoalMeasurementState({
        ...createInput(),
        records: [fixture.record],
        revisions: fixture.revisions.slice(0, 1),
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "history_validation_failure",
      cause: {
        errorCode: "invalid_record_history",
      },
    });
  });

  it("rejects authoritative payload inconsistent with immutable history", () => {
    const input = createInput();

    expect(
      reconstructGoalMeasurementState({
        ...input,
        records: input.records.map((record) => ({
          ...record,
          operation: createSetValueOperation({
            value: 99,
          }),
        })),
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "history_validation_failure",
      cause: {
        errorCode: "invalid_record_history",
      },
    });
  });

  it("rejects absent measurement revision history", () => {
    expect(
      reconstructGoalMeasurementState({
        ...createInput(),
        measurementRevisions: [],
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "history_validation_failure",
    });
  });

  it("rejects measurement history belonging to another goal", () => {
    expect(
      reconstructGoalMeasurementState({
        ...createInput(),
        measurementRevisions: [
          createMeasurementRevision({
            goalId: "another-goal",
          }),
        ],
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "history_validation_failure",
    });
  });

  it("does not return reconstructed state when validation fails", () => {
    const result =
      reconstructGoalMeasurementState({
        ...createInput(),
        revisions: [],
      });

    expect(result.status).toBe("error");
    expect(result).not.toHaveProperty("state");
    expect(result).not.toHaveProperty("replay");
    expect(result).not.toHaveProperty("history");
    expect(result).not.toHaveProperty(
      "measurementRevision",
    );
  });
});

/* =========================================================
   Multi-revision authoritative reconstruction
   ========================================================= */

describe("reconstruction across measurement revisions", () => {
  function createMultiRevisionInput() {
    const input = createInput();

    return {
      ...input,

      context: {
        ...input.context,
        measurementRevision: 2,
      },

      measurementRevisions: [
        ...input.measurementRevisions,
        createMeasurementRevision({
          revision: 2,
        }),
      ],
    };
  }

  it("reconstructs multiple measurement revisions", () => {
    const result =
      reconstructGoalMeasurementState(
        createMultiRevisionInput(),
      );

    expect(result).toMatchObject({
      status: "success",
      measurementRevision: {
        revision: 2,
      },
      replay: {
        revisionCount: 2,
        finalMeasurementRevision: 2,
        appliedRecordCount: 1,
      },
    });
  });

  it("honors an explicit measurement reset", () => {
    const result =
      reconstructGoalMeasurementState(
        createMultiRevisionInput(),
      );

    expect(result).toMatchObject({
      status: "success",
      state: {
        type: "numerical",
        mode: "increase",
        currentValue: 0,
      },
    });
  });

  it("preserves progress through an inherited transition", () => {
    const input = createMultiRevisionInput();

    const result =
      reconstructGoalMeasurementState({
        ...input,
        measurementRevisions: [
          input.measurementRevisions[0],
          createMeasurementRevision({
            revision: 2,
            transition: {
              type: "inherited",
              sourceRevision: 1,
            },
          }),
        ],
      });

    expect(result).toMatchObject({
      status: "success",
      state: {
        currentValue: 50,
      },
    });
  });

  it("propagates corrected progress through an inherited transition", () => {
    const input = createMultiRevisionInput();

    const fixture = createProgressHistoryFixture([
      {
        type: "correction",
        operation: createSetValueOperation({
          value: 75,
        }),
      },
    ]);

    const result =
      reconstructGoalMeasurementState({
        ...input,
        records: [fixture.record],
        revisions: fixture.revisions,
        measurementRevisions: [
          input.measurementRevisions[0],
          createMeasurementRevision({
            revision: 2,
            transition: {
              type: "inherited",
              sourceRevision: 1,
            },
          }),
        ],
      });

    expect(result).toMatchObject({
      status: "success",
      state: {
        currentValue: 75,
      },
    });
  });

  it("reconstructs unordered measurement revision history", () => {
    const input = createMultiRevisionInput();

    const expected =
      reconstructGoalMeasurementState(input);

    const actual =
      reconstructGoalMeasurementState({
        ...input,
        measurementRevisions: [
          ...input.measurementRevisions,
        ].reverse(),
      });

    expect(expected.status).toBe("success");
    expect(actual).toEqual(expected);
  });

  it("rejects missing intermediate measurement revisions", () => {
    const input = createMultiRevisionInput();

    expect(
      reconstructGoalMeasurementState({
        ...input,
        context: {
          ...input.context,
          measurementRevision: 3,
        },
        measurementRevisions: [
          input.measurementRevisions[0],
          createMeasurementRevision({
            revision: 3,
          }),
        ],
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "history_validation_failure",
    });
  });

  it("rejects newer historical versions across revision boundaries", () => {
    const input = createMultiRevisionInput();

    expect(
      reconstructGoalMeasurementState({
        ...input,
        measurementRevisions: [
          input.measurementRevisions[0],
          createMeasurementRevision({
            revision: 2,
            historyVersion: 11,
          }),
        ],
      }),
    ).toEqual({
      status: "error",
      errorCode: "history_version_conflict",
    });
  });
});

/* =========================================================
   Historical replay failure propagation
   ========================================================= */

describe("reconstruction replay failure propagation", () => {
  it("rejects malformed derivation evidence", () => {
    expect(
      reconstructGoalMeasurementState({
        ...createInput(),
        derivationEvidence: null,
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "history_replay_failure",
      cause: {
        errorCode: "invalid_derivation_evidence",
      },
    });
  });

  it("does not expose a partial reconstructed result after replay failure", () => {
    const result =
      reconstructGoalMeasurementState({
        ...createInput(),
        derivationEvidence: {},
      });

    expect(result).toMatchObject({
      status: "error",
      errorCode: "history_replay_failure",
    });

    expect(result).not.toHaveProperty("state");
    expect(result).not.toHaveProperty("replay");
    expect(result).not.toHaveProperty("history");
  });

  it("accepts an empty derivation evidence collection when none is required", () => {
    const input = createInput();

    expect(
      reconstructGoalMeasurementState({
        ...input,
        derivationEvidence: [],
      }),
    ).toEqual(
      reconstructGoalMeasurementState(input),
    );
  });
});

/* =========================================================
   Reconstruction immutability helpers
   ========================================================= */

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
   Reconstruction immutability and determinism
   ========================================================= */

describe("reconstruction immutability and determinism", () => {
  it("reconstructs deeply frozen authoritative inputs", () => {
    const input = deepFreeze(createInput());

    expect(
      reconstructGoalMeasurementState(input),
    ).toMatchObject({
      status: "success",
      state: {
        currentValue: 50,
      },
    });
  });

  it("does not mutate successful reconstruction inputs", () => {
    const input = createInput();
    const snapshot = structuredClone(input);

    const result =
      reconstructGoalMeasurementState(input);

    expect(result.status).toBe("success");
    expect(input).toEqual(snapshot);
  });

  it("does not mutate inputs when reconstruction fails", () => {
    const input = {
      ...createInput(),
      revisions: [],
    };

    const snapshot = structuredClone(input);

    const result =
      reconstructGoalMeasurementState(input);

    expect(result.status).toBe("error");
    expect(input).toEqual(snapshot);
  });

  it("does not mutate frozen inputs when replay fails", () => {
    const input = deepFreeze({
      ...createInput(),
      derivationEvidence: {},
    });

    const snapshot = structuredClone(input);

    expect(
      reconstructGoalMeasurementState(input),
    ).toMatchObject({
      status: "error",
      errorCode: "history_replay_failure",
    });

    expect(input).toEqual(snapshot);
  });

  it("returns independent reconstructed state snapshots", () => {
    const result =
      reconstructGoalMeasurementState(createInput());

    if (result.status !== "success") {
      throw new Error("Expected successful reconstruction");
    }

    expect(result.state).toEqual(
      result.replay.finalState,
    );

    expect(result.state).not.toBe(
      result.replay.finalState,
    );
  });

  it("returns an independent governing measurement revision", () => {
    const input = createInput();

    const result =
      reconstructGoalMeasurementState(input);

    if (result.status !== "success") {
      throw new Error("Expected successful reconstruction");
    }

    expect(result.measurementRevision).not.toBe(
      input.measurementRevisions[0],
    );

    expect(result.measurementRevision).not.toBe(
      result.history.measurementRevisions[0],
    );

    expect(result.measurementRevision.configuration).not.toBe(
      result.history.measurementRevisions[0].configuration,
    );
  });

  it("returns independent authoritative progress documents", () => {
    const input = createInput();

    const result =
      reconstructGoalMeasurementState(input);

    if (result.status !== "success") {
      throw new Error("Expected successful reconstruction");
    }

    expect(result.history.records[0]).not.toBe(
      input.records[0],
    );

    expect(result.history.records[0].operation).not.toBe(
      input.records[0].operation,
    );

    expect(result.history.revisions[0]).not.toBe(
      input.revisions[0],
    );
  });

  it("returns deterministic results for identical inputs", () => {
    const input = createInput();

    const first =
      reconstructGoalMeasurementState(input);

    const second =
      reconstructGoalMeasurementState(input);

    expect(first.status).toBe("success");
    expect(second).toEqual(first);
    expect(second).not.toBe(first);
  });

  it("returns independent results across reconstruction calls", () => {
    const input = createInput();

    const first =
      reconstructGoalMeasurementState(input);

    const second =
      reconstructGoalMeasurementState(input);

    if (
      first.status !== "success" ||
      second.status !== "success"
    ) {
      throw new Error("Expected successful reconstruction");
    }

    expect(first.state).not.toBe(second.state);
    expect(first.history).not.toBe(second.history);
    expect(first.replay).not.toBe(second.replay);
  });

  it("does not depend on a caller-supplied stored projection", () => {
    const input = createInput();

    const withProjection = {
      ...input,
      projection: {
        state: {
          type: "numerical",
          mode: "increase",
          currentValue: 999,
        },
      },
    };

    expect(
      reconstructGoalMeasurementState(withProjection),
    ).toEqual(
      reconstructGoalMeasurementState(input),
    );
  });
});

/* =========================================================
   Converted historical reconstruction
   ========================================================= */

describe("reconstruction through converted transitions", () => {
  function createConversionInput() {
    const input = createInput();

    return {
      ...input,

      context: {
        ...input.context,
        measurementRevision: 2,
      },

      measurementRevisions: [
        input.measurementRevisions[0],
        createMeasurementRevision({
          revision: 2,
          transition: {
            type: "converted",
            sourceRevision: 1,
            numerator: 2,
            denominator: 1,
            roundingMode: "reject",
          },
        }),
      ],
    };
  }

  it("reconstructs converted numerical progress", () => {
    expect(
      reconstructGoalMeasurementState(
        createConversionInput(),
      ),
    ).toMatchObject({
      status: "success",
      state: {
        currentValue: 100,
      },
    });
  });

  it("propagates historical corrections through conversion", () => {
    const fixture = createProgressHistoryFixture([
      {
        type: "correction",
        operation: createSetValueOperation({
          value: 75,
        }),
      },
    ]);

    expect(
      reconstructGoalMeasurementState({
        ...createConversionInput(),
        records: [fixture.record],
        revisions: fixture.revisions,
      }),
    ).toMatchObject({
      status: "success",
      state: {
        currentValue: 150,
      },
    });
  });

  it("propagates historical voiding through conversion", () => {
    const fixture = createProgressHistoryFixture([
      { type: "void" },
    ]);

    expect(
      reconstructGoalMeasurementState({
        ...createConversionInput(),
        records: [fixture.record],
        revisions: fixture.revisions,
      }),
    ).toMatchObject({
      status: "success",
      state: {
        currentValue: 0,
      },
    });
  });

  it("rejects converted reconstruction exceeding arithmetic bounds", () => {
    const fixture = createProgressHistoryFixture([
      {
        type: "correction",
        operation: createSetValueOperation({
          value: 1000000000000,
        }),
      },
    ]);

    const result =
      reconstructGoalMeasurementState({
        ...createConversionInput(),
        records: [fixture.record],
        revisions: fixture.revisions,
      });

    expect(result).toMatchObject({
      status: "error",
      errorCode: "history_replay_failure",
      cause: {
        errorCode: "transition_failure",
        measurementRevision: 2,
      },
    });

    expect(result).not.toHaveProperty("state");
  });

  it("reconstructs frozen multi-revision conversion inputs", () => {
    const input = deepFreeze(
      createConversionInput(),
    );

    expect(
      reconstructGoalMeasurementState(input),
    ).toMatchObject({
      status: "success",
      state: {
        currentValue: 100,
      },
    });
  });
});

/* =========================================================
   Large authoritative history reconstruction
   ========================================================= */

describe("large authoritative history reconstruction", () => {
  function createLargeInput(count: number) {
    const input = createInput();

    const fixtures = Array.from(
      { length: count },
      (_, index) => {
        const recordId = "large-record-" + (index + 1);

        return createProgressHistoryFixture(
          [
            {
              type: "correction",
              operation: createSetValueOperation({
                value: 60,
              }),
            },
            { type: "void" },
            { type: "restore" },
          ],
          {
            id: recordId + "-revision-1",
            recordId,
            operationId:
              recordId + "-revision-operation-1",
          },
          {
            sequence: index + 1,
          },
        );
      },
    );

    return {
      ...input,

      context: {
        ...input.context,
        historyVersion: count * 4 + 10,
      },

      records: fixtures.map(
        (fixture) => fixture.record,
      ),

      revisions: fixtures.flatMap(
        (fixture) => fixture.revisions,
      ),
    };
  }

  it("reconstructs 1000 records and 4000 immutable revisions", () => {
    const input = createLargeInput(1000);

    const result =
      reconstructGoalMeasurementState(input);

    expect(result).toMatchObject({
      status: "success",
      state: {
        currentValue: 60,
      },
      replay: {
        appliedRecordCount: 1000,
        excludedRecordCount: 0,
      },
    });

    if (result.status !== "success") {
      throw new Error("Expected successful reconstruction");
    }

    expect(result.history.records).toHaveLength(1000);
    expect(result.history.revisions).toHaveLength(4000);
  }, 30000);

  it("reconstructs large deeply frozen historical collections", () => {
    const input = deepFreeze(
      createLargeInput(1000),
    );

    expect(
      reconstructGoalMeasurementState(input),
    ).toMatchObject({
      status: "success",
      state: {
        currentValue: 60,
      },
    });
  }, 30000);

  it("preserves canonical replay results for reversed historical inputs", () => {
    const input = createLargeInput(1000);

    const first =
      reconstructGoalMeasurementState(input);

    const second =
      reconstructGoalMeasurementState({
        ...input,
        records: [...input.records].reverse(),
        revisions: [...input.revisions].reverse(),
      });

    if (
      first.status !== "success" ||
      second.status !== "success"
    ) {
      throw new Error("Expected successful reconstruction");
    }

    expect(second.state).toEqual(first.state);
    expect(second.replay).toEqual(first.replay);
  }, 30000);

  it("rejects incomplete immutable history in a large collection", () => {
    const input = createLargeInput(1000);

    const result =
      reconstructGoalMeasurementState({
        ...input,
        revisions: input.revisions.slice(0, -1),
      });

    expect(result).toMatchObject({
      status: "error",
      errorCode: "history_validation_failure",
      cause: {
        errorCode: "invalid_record_history",
      },
    });

    expect(result).not.toHaveProperty("state");
  }, 30000);
});

