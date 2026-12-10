import { describe, expect, it } from "vitest";

import {
  createHybridIncreaseConfiguration,
} from "../testing/measurementCompatibilityFixtures";

import {
  createStructuralRevision,
} from "../testing/revisionIntegrityFixtures";

import {
  executeGoalProgressMutation,
  type GoalProgressMutationInput,
} from "./goalProgressMutation";

import {
  createProgressHistoryFixture,
  createMeasurementRevision,
  createSetValueOperation,
  createSetPercentageOperation,
  createAccumulationConfiguration,
  createAddContributionOperation,
  createSubtractContributionOperation,
} from "../testing/measurementCompatibilityFixtures";

/* =========================================================
   Test fixtures
   ========================================================= */

function createInput() {
  const fixture = createProgressHistoryFixture();

  return {
    type: "correct",
    input: {
      goalId: fixture.record.goalId,
      recordId: fixture.record.id,
      operationId: "mutation-operation-1",
      correctedOperation: createSetValueOperation({
        value: 75,
      }),
      expectation: {
        measurementRevision: 1,
        historyVersion: 10,
        recordVersion: fixture.record.version,
      },
    },
    context: {
      userId: fixture.record.userId,
      goalId: fixture.record.goalId,
      measurementRevision: 1,
      historyVersion: 10,
    },
    metadata: {
      revisionId: "mutation-revision-1",
      timestamp: "2026-12-08T10:00:00Z",
    },
    records: [fixture.record],
    revisions: fixture.revisions,
    measurementRevisions: [
      createMeasurementRevision(),
    ],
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
   Successful integrated mutations
   ========================================================= */

describe("executeGoalProgressMutation", () => {
  describe("successful corrections", () => {
    it("recalculates progress after a correction", () => {
      const result =
        executeGoalProgressMutation(createInput());

      expect(result).toMatchObject({
        status: "success",
        previousHistoryVersion: 10,
        historyVersion: 11,
        record: {
          version: 2,
          currentRevision: 2,
          status: "effective",
          operation: {
            type: "set_value",
            value: 75,
          },
        },
        revision: {
          revision: 2,
          revisionType: "correction",
        },
        previousReplay: {
          finalState: {
            currentValue: 50,
          },
          appliedRecordCount: 1,
        },
        replay: {
          finalState: {
            currentValue: 75,
          },
          appliedRecordCount: 1,
        },
      });
    });

    it("preserves immutable record identity", () => {
      const input = createInput();
      const original = input.records[0];

      const result =
        executeGoalProgressMutation(input);

      expect(result).toMatchObject({
        status: "success",
        record: {
          id: original.id,
          userId: original.userId,
          goalId: original.goalId,
          operationId: original.operationId,
          sequence: original.sequence,
          measurementRevision:
            original.measurementRevision,
          createdAt: original.createdAt,
          recordedAt: original.recordedAt,
        },
      });
    });

    it("replays a corrected effective date", () => {
      const input = createInput();

      const result =
        executeGoalProgressMutation({
          ...input,
          input: {
            ...input.input,
            correctedEffectiveDateKey:
              "2026-12-06",
          },
        });

      expect(result).toMatchObject({
        status: "success",
        record: {
          effectiveDateKey: "2026-12-06",
        },
        revision: {
          effectiveDateKey: "2026-12-06",
        },
      });
    });

    it("preserves supplied notes and reason references", () => {
      const input = createInput();

      const result =
        executeGoalProgressMutation({
          ...input,
          input: {
            ...input.input,
            notes: "Updated measurement",
            reason: "Correcting an entry",
          },
          metadata: {
            ...input.metadata,
            notesId: "notes-1",
            reasonId: "reason-1",
          },
        });

      expect(result).toMatchObject({
        status: "success",
        record: {
          notesId: "notes-1",
        },
        revision: {
          notesId: "notes-1",
          reasonId: "reason-1",
        },
      });
    });
  });

  describe("successful voiding and restoration", () => {
    it("excludes a voided record from recalculation", () => {
      const input = createInput();

      const result =
        executeGoalProgressMutation({
          ...input,
          type: "void",
          input: {
            goalId: input.input.goalId,
            recordId: input.input.recordId,
            operationId: input.input.operationId,
            expectation: input.input.expectation,
          },
        });

      expect(result).toMatchObject({
        status: "success",
        record: {
          status: "voided",
          voidedAt: input.metadata.timestamp,
        },
        revision: {
          revisionType: "void",
          status: "voided",
        },
        previousReplay: {
          finalState: {
            currentValue: 50,
          },
        },
        replay: {
          finalState: {
            currentValue: 0,
          },
          appliedRecordCount: 0,
          excludedRecordCount: 1,
        },
      });
    });

    it("restores a previously voided record", () => {
      const input = createInput();

      const fixture =
        createProgressHistoryFixture([
          { type: "void" },
        ]);

      const result =
        executeGoalProgressMutation({
          ...input,
          type: "restore",
          records: [fixture.record],
          revisions: fixture.revisions,
          input: {
            goalId: input.input.goalId,
            recordId: fixture.record.id,
            operationId: input.input.operationId,
            expectation: {
              ...input.input.expectation,
              recordVersion: fixture.record.version,
            },
          },
        });

      expect(result).toMatchObject({
        status: "success",
        record: {
          status: "effective",
          version: 3,
          currentRevision: 3,
        },
        revision: {
          revisionType: "restore",
        },
        previousReplay: {
          finalState: {
            currentValue: 0,
          },
        },
        replay: {
          finalState: {
            currentValue: 50,
          },
          appliedRecordCount: 1,
          excludedRecordCount: 0,
        },
      });

      if (result.status === "success") {
        expect(result.record)
          .not.toHaveProperty("voidedAt");
      }
    });
  });

  /* =======================================================
     Runtime validation
     ======================================================= */

  describe("runtime input validation", () => {
    it.each([
      null,
      undefined,
      [],
      42,
      "invalid",
    ])("rejects malformed engine input: %j", (value) => {
      expect(
        executeGoalProgressMutation(
          value as unknown as GoalProgressMutationInput,
        ),
      ).toMatchObject({
        status: "error",
        errorCode: "invalid_mutation_engine_input",
      });
    });

    it.each([
      null,
      undefined,
      {},
      [],
      { userId: "invalid/user" },
    ])("rejects malformed context: %j", (context) => {
      expect(
        executeGoalProgressMutation({
          ...createInput(),
          context,
        }),
      ).toMatchObject({
        status: "error",
        errorCode: "invalid_context",
      });
    });

    it.each([
      null,
      undefined,
      "create",
      "delete",
      "unknown",
    ])("rejects unsupported mutation type: %j", (type) => {
      expect(
        executeGoalProgressMutation({
          ...createInput(),
          type,
        }),
      ).toMatchObject({
        status: "error",
        errorCode: "invalid_mutation_type",
      });
    });

    it.each([
      null,
      undefined,
      {},
      [],
      "invalid",
    ])("rejects malformed mutation request: %j", (input) => {
      expect(
        executeGoalProgressMutation({
          ...createInput(),
          input,
        }),
      ).toMatchObject({
        status: "error",
        errorCode: "invalid_mutation_input",
      });
    });

    it("rejects a request for another goal", () => {
      const input = createInput();

      expect(
        executeGoalProgressMutation({
          ...input,
          input: {
            ...input.input,
            goalId: "another-goal",
          },
        }),
      ).toMatchObject({
        status: "error",
        errorCode: "goal_identity_mismatch",
      });
    });
  });

  /* =======================================================
     Optimistic concurrency
     ======================================================= */

  describe("optimistic concurrency", () => {
    it.each([
      ["measurementRevision", 2, "measurement_revision_conflict"],
      ["historyVersion", 9, "history_version_conflict"],
    ] as const)(
      "rejects a stale or incorrect %s",
      (field, value, errorCode) => {
        const input = createInput();

        expect(
          executeGoalProgressMutation({
            ...input,
            input: {
              ...input.input,
              expectation: {
                ...input.input.expectation,
                [field]: value,
              },
            },
          }),
        ).toMatchObject({
          status: "error",
          errorCode,
        });
      },
    );

    it("rejects a stale record version", () => {
      const input = createInput();

      expect(
        executeGoalProgressMutation({
          ...input,
          input: {
            ...input.input,
            expectation: {
              ...input.input.expectation,
              recordVersion: 2,
            },
          },
        }),
      ).toMatchObject({
        status: "error",
        errorCode: "mutation_preparation_failure",
        cause: "record_version_conflict",
      });
    });

    it("rejects a context inconsistent with supplied measurement history", () => {
      const input = createInput();

      expect(
        executeGoalProgressMutation({
          ...input,
          context: {
            ...input.context,
            measurementRevision: 2,
          },
          input: {
            ...input.input,
            expectation: {
              ...input.input.expectation,
              measurementRevision: 2,
            },
          },
        }),
      ).toMatchObject({
        status: "error",
        errorCode: "measurement_revision_conflict",
      });
    });

    it("rejects a history version older than the measurement revision", () => {
      const input = createInput();

      expect(
        executeGoalProgressMutation({
          ...input,
          measurementRevisions: [
            createMeasurementRevision({
              historyVersion: 11,
            }),
          ],
        }),
      ).toMatchObject({
        status: "error",
        errorCode: "history_version_conflict",
      });
    });
  });

  /* =======================================================
     Historical integrity
     ======================================================= */

  describe("historical integrity", () => {
    it("rejects a missing mutation target", () => {
      const input = createInput();

      expect(
        executeGoalProgressMutation({
          ...input,
          input: {
            ...input.input,
            recordId: "missing-record",
          },
        }),
      ).toMatchObject({
        status: "error",
        errorCode: "record_not_found",
      });
    });

    it("rejects incomplete existing revision history", () => {
      expect(
        executeGoalProgressMutation({
          ...createInput(),
          revisions: [],
        }),
      ).toMatchObject({
        status: "error",
        errorCode: "existing_history_failure",
        cause: {
          errorCode: "missing_record_history",
        },
      });
    });

    it("rejects duplicate existing records", () => {
      const input = createInput();

      expect(
        executeGoalProgressMutation({
          ...input,
          records: [
            ...input.records,
            ...input.records,
          ],
        }),
      ).toMatchObject({
        status: "error",
        errorCode: "existing_history_failure",
        cause: {
          errorCode: "duplicate_record_id",
        },
      });
    });

    it("rejects records owned by another user", () => {
      const input = createInput();

      expect(
        executeGoalProgressMutation({
          ...input,
          records: [
            {
              ...input.records[0],
              userId: "another-user",
            },
          ],
        }),
      ).toMatchObject({
        status: "error",
        errorCode: "existing_history_failure",
        cause: {
          errorCode: "record_ownership_mismatch",
        },
      });
    });

    it("rejects an already-used operation identifier", () => {
      const input = createInput();

      expect(
        executeGoalProgressMutation({
          ...input,
          input: {
            ...input.input,
            operationId:
              input.records[0].operationId,
          },
        }),
      ).toMatchObject({
        status: "error",
        errorCode: "duplicate_operation_id",
      });
    });

    it("rejects an operation identifier used by another record", () => {
      const input = createInput();

      const second =
        createProgressHistoryFixture(
          [],
          {
            recordId: "record-2",
            operationId: "original-operation-2",
          },
          { sequence: 2 },
        );

      expect(
        executeGoalProgressMutation({
          ...input,
          records: [
            ...input.records,
            second.record,
          ],
          revisions: [
            ...input.revisions,
            ...second.revisions,
          ],
          input: {
            ...input.input,
            operationId:
              second.record.operationId,
          },
        }),
      ).toMatchObject({
        status: "error",
        errorCode: "duplicate_operation_id",
      });
    });

    it("rejects an incompatible corrected operation", () => {
      const input = createInput();

      expect(
        executeGoalProgressMutation({
          ...input,
          input: {
            ...input.input,
            correctedOperation:
              createSetPercentageOperation(),
          },
        }),
      ).toMatchObject({
        status: "error",
        errorCode: "candidate_history_failure",
        cause: {
          errorCode: "incompatible_record_operation",
        },
      });
    });

    it("rejects an incompatible existing operation", () => {
      const input = createInput();

      const fixture =
        createProgressHistoryFixture(
          [],
          {
            operation:
              createSetPercentageOperation(),
          },
        );

      expect(
        executeGoalProgressMutation({
          ...input,
          records: [fixture.record],
          revisions: fixture.revisions,
        }),
      ).toMatchObject({
        status: "error",
        errorCode: "existing_history_failure",
      });
    });
  });

  /* =======================================================
     Replay integrity
     ======================================================= */

  describe("replay integrity", () => {
    function createAccumulationInput() {
      const input = createInput();

      const contribution =
        createProgressHistoryFixture(
          [],
          {
            operation:
              createAddContributionOperation({
                amount: 50,
              }),
          },
        );

      const subtraction =
        createProgressHistoryFixture(
          [],
          {
            recordId: "record-2",
            operationId: "original-operation-2",
            operation:
              createSubtractContributionOperation({
                amount: 30,
              }),
          },
          { sequence: 2 },
        );

      return {
        ...input,
        records: [
          contribution.record,
          subtraction.record,
        ],
        revisions: [
          ...contribution.revisions,
          ...subtraction.revisions,
        ],
        measurementRevisions: [
          createMeasurementRevision({
            configuration:
              createAccumulationConfiguration(),
          }),
        ],
        input: {
          ...input.input,
          correctedOperation:
            createAddContributionOperation({
              amount: 40,
            }),
        },
      };
    }

    it("recalculates downstream accumulation", () => {
      const result =
        executeGoalProgressMutation(
          createAccumulationInput(),
        );

      expect(result).toMatchObject({
        status: "success",
        previousReplay: {
          finalState: {
            currentValue: 20,
          },
        },
        replay: {
          finalState: {
            currentValue: 10,
          },
        },
      });
    });

    it("rejects a correction that causes downstream underflow", () => {
      const input = createAccumulationInput();

      const result =
        executeGoalProgressMutation({
          ...input,
          input: {
            ...input.input,
            correctedOperation:
              createAddContributionOperation({
                amount: 10,
              }),
          },
        });

      expect(result).toMatchObject({
        status: "error",
        errorCode: "candidate_replay_failure",
      });

      expect(result).not.toHaveProperty("record");
      expect(result).not.toHaveProperty("revision");
      expect(result).not.toHaveProperty("replay");
    });

    it("rejects voiding a contribution required by a later subtraction", () => {
      const input = createAccumulationInput();

      expect(
        executeGoalProgressMutation({
          ...input,
          type: "void",
          input: {
            goalId: input.input.goalId,
            recordId: input.input.recordId,
            operationId: input.input.operationId,
            expectation: input.input.expectation,
          },
        }),
      ).toMatchObject({
        status: "error",
        errorCode: "candidate_replay_failure",
      });
    });

    it("rejects existing history that cannot be replayed", () => {
      const input = createAccumulationInput();

      const fixture =
        createProgressHistoryFixture(
          [],
          {
            operation:
              createSubtractContributionOperation({
                amount: 30,
              }),
          },
        );

      expect(
        executeGoalProgressMutation({
          ...input,
          records: [fixture.record],
          revisions: fixture.revisions,
        }),
      ).toMatchObject({
        status: "error",
        errorCode: "existing_replay_failure",
      });
    });
  });

  /* =======================================================
     Immutability and determinism
     ======================================================= */

  describe("immutability and determinism", () => {
    it("accepts deeply frozen inputs without mutation", () => {
      const input = createInput();
      const snapshot = structuredClone(input);

      deepFreeze(input);

      expect(
        executeGoalProgressMutation(input),
      ).toMatchObject({
        status: "success",
      });

      expect(input).toEqual(snapshot);
    });

    it("produces deterministic results", () => {
      const input = createInput();

      expect(
        executeGoalProgressMutation(input),
      ).toEqual(
        executeGoalProgressMutation(input),
      );
    });

    it("returns independent record and revision operations", () => {
      const input = createInput();

      const result =
        executeGoalProgressMutation(input);

      expect(result.status).toBe("success");

      if (result.status === "success") {
        expect(result.record.operation)
          .not.toBe(result.revision.operation);

        expect(result.record.operation)
          .not.toBe(input.input.correctedOperation);

        expect(result.record)
          .not.toBe(input.records[0]);
      }
    });

    it("returns independent previous and proposed replay states", () => {
      const result =
        executeGoalProgressMutation(createInput());

      expect(result.status).toBe("success");

      if (result.status === "success") {
        expect(result.previousReplay.finalState)
          .not.toBe(result.replay.finalState);

        expect(result.previousReplay.initialState)
          .not.toBe(result.replay.initialState);
      }
    });

    it("does not mutate inputs when validation fails", () => {
      const input = createInput();

      input.input.expectation.recordVersion = 2;

      const snapshot = structuredClone(input);

      deepFreeze(input);

      expect(
        executeGoalProgressMutation(input),
      ).toMatchObject({
        status: "error",
      });

      expect(input).toEqual(snapshot);
    });
  });
});

/* =========================================================
   Multi-revision mutation integration
   ========================================================= */

describe("multi-revision progress mutations", () => {
  function createHistoricalInput() {
    const input = createInput();

    return {
      ...input,
      context: {
        ...input.context,
        measurementRevision: 2,
      },
      input: {
        ...input.input,
        expectation: {
          ...input.input.expectation,
          measurementRevision: 2,
        },
      },
      measurementRevisions: [
        createMeasurementRevision(),
        createMeasurementRevision({
          revision: 2,
          transition: {
            type: "inherited",
            sourceRevision: 1,
          },
        }),
      ],
    };
  }

  it("corrects a record belonging to an earlier measurement revision", () => {
    const result =
      executeGoalProgressMutation(
        createHistoricalInput(),
      );

    expect(result).toMatchObject({
      status: "success",
      record: {
        measurementRevision: 1,
      },
      revision: {
        measurementRevision: 1,
        revisionType: "correction",
      },
      previousReplay: {
        finalMeasurementRevision: 2,
        revisionCount: 2,
        finalState: {
          currentValue: 50,
        },
      },
      replay: {
        finalMeasurementRevision: 2,
        revisionCount: 2,
        finalState: {
          currentValue: 75,
        },
      },
    });
  });

  it("propagates corrections through consecutive inherited revisions", () => {
    const input = createHistoricalInput();

    const result =
      executeGoalProgressMutation({
        ...input,
        context: {
          ...input.context,
          measurementRevision: 3,
        },
        input: {
          ...input.input,
          expectation: {
            ...input.input.expectation,
            measurementRevision: 3,
          },
        },
        measurementRevisions: [
          ...input.measurementRevisions,
          createMeasurementRevision({
            revision: 3,
            transition: {
              type: "inherited",
              sourceRevision: 2,
            },
          }),
        ],
      });

    expect(result).toMatchObject({
      status: "success",
      previousReplay: {
        revisionCount: 3,
        finalState: {
          currentValue: 50,
        },
      },
      replay: {
        revisionCount: 3,
        finalMeasurementRevision: 3,
        finalState: {
          currentValue: 75,
        },
      },
    });
  });

  it("recalculates a converted measurement state", () => {
    const input = createHistoricalInput();

    const result =
      executeGoalProgressMutation({
        ...input,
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
      });

    expect(result).toMatchObject({
      status: "success",
      previousReplay: {
        finalState: {
          currentValue: 100,
        },
      },
      replay: {
        finalState: {
          currentValue: 150,
        },
      },
    });
  });

  it("rejects a correction that invalidates a later conversion", () => {
    const input = createHistoricalInput();

    const result =
      executeGoalProgressMutation({
        ...input,
        measurementRevisions: [
          input.measurementRevisions[0],
          createMeasurementRevision({
            revision: 2,
            transition: {
              type: "converted",
              sourceRevision: 1,
              numerator: 1,
              denominator: 2,
              roundingMode: "reject",
            },
          }),
        ],
      });

    expect(result).toMatchObject({
      status: "error",
      errorCode: "candidate_replay_failure",
      cause: {
        errorCode: "transition_failure",
        measurementRevision: 2,
        transitionErrorCode: "rounding_required",
      },
    });

    expect(result).not.toHaveProperty("record");
    expect(result).not.toHaveProperty("revision");
    expect(result).not.toHaveProperty("replay");
  });

  it("preserves an explicit reset after correcting earlier progress", () => {
    const input = createHistoricalInput();

    const result =
      executeGoalProgressMutation({
        ...input,
        measurementRevisions: [
          input.measurementRevisions[0],
          createMeasurementRevision({
            revision: 2,
            transition: {
              type: "explicit_reset",
              initialState: {
                type: "numerical",
                mode: "increase",
                currentValue: 15,
              },
            },
          }),
        ],
      });

    expect(result).toMatchObject({
      status: "success",
      record: {
        operation: {
          type: "set_value",
          value: 75,
        },
      },
      previousReplay: {
        finalState: {
          currentValue: 15,
        },
      },
      replay: {
        finalState: {
          currentValue: 15,
        },
      },
    });
  });

  it("propagates historical voiding through inheritance", () => {
    const input = createHistoricalInput();

    const result =
      executeGoalProgressMutation({
        ...input,
        type: "void",
        input: {
          goalId: input.input.goalId,
          recordId: input.input.recordId,
          operationId: input.input.operationId,
          expectation: input.input.expectation,
        },
      });

    expect(result).toMatchObject({
      status: "success",
      record: {
        status: "voided",
        measurementRevision: 1,
      },
      previousReplay: {
        finalState: {
          currentValue: 50,
        },
      },
      replay: {
        finalMeasurementRevision: 2,
        finalState: {
          currentValue: 0,
        },
        excludedRecordCount: 1,
      },
    });
  });

  it("propagates historical restoration through inheritance", () => {
    const input = createHistoricalInput();

    const fixture =
      createProgressHistoryFixture([
        { type: "void" },
      ]);

    const result =
      executeGoalProgressMutation({
        ...input,
        type: "restore",
        records: [fixture.record],
        revisions: fixture.revisions,
        input: {
          goalId: input.input.goalId,
          recordId: fixture.record.id,
          operationId: input.input.operationId,
          expectation: {
            ...input.input.expectation,
            recordVersion: fixture.record.version,
          },
        },
      });

    expect(result).toMatchObject({
      status: "success",
      record: {
        status: "effective",
        measurementRevision: 1,
      },
      previousReplay: {
        finalState: {
          currentValue: 0,
        },
      },
      replay: {
        finalMeasurementRevision: 2,
        finalState: {
          currentValue: 50,
        },
      },
    });
  });

  it("preserves later authoritative progress operations", () => {
    const input = createHistoricalInput();

    const later =
      createProgressHistoryFixture(
        [],
        {
          recordId: "record-2",
          operationId: "original-operation-2",
          measurementRevision: 2,
          operation: createSetValueOperation({
            value: 90,
          }),
        },
        {
          sequence: 2,
        },
      );

    const result =
      executeGoalProgressMutation({
        ...input,
        records: [
          ...input.records,
          later.record,
        ],
        revisions: [
          ...input.revisions,
          ...later.revisions,
        ],
      });

    expect(result).toMatchObject({
      status: "success",
      previousReplay: {
        finalState: {
          currentValue: 90,
        },
        appliedRecordCount: 2,
      },
      replay: {
        finalState: {
          currentValue: 90,
        },
        appliedRecordCount: 2,
      },
    });
  });

  it("produces identical results for unordered measurement revisions", () => {
    const input = createHistoricalInput();

    expect(
      executeGoalProgressMutation({
        ...input,
        measurementRevisions: [
          ...input.measurementRevisions,
        ].reverse(),
      }),
    ).toEqual(
      executeGoalProgressMutation(input),
    );
  });

  it("preserves frozen multi-revision history", () => {
    const input = createHistoricalInput();
    const snapshot = structuredClone(input);

    deepFreeze(input);

    expect(
      executeGoalProgressMutation(input),
    ).toMatchObject({
      status: "success",
    });

    expect(input).toEqual(snapshot);
  });
});

/* =========================================================
   Continuous mutation lifecycle integration
   ========================================================= */

describe("continuous progress mutation lifecycle", () => {
  it("executes correction, void, restoration and correction sequentially", () => {
    const input = createInput();

    const originalRecord =
      structuredClone(input.records[0]);

    const originalRevisions =
      structuredClone(input.revisions);

    /* First correction */

    const corrected =
      executeGoalProgressMutation(input);

    expect(corrected).toMatchObject({
      status: "success",
      historyVersion: 11,
      record: {
        version: 2,
        currentRevision: 2,
      },
      replay: {
        finalState: {
          currentValue: 75,
        },
      },
    });

    if (corrected.status !== "success") {
      throw new Error("First correction failed.");
    }

    /* Void */

    const voided =
      executeGoalProgressMutation({
        ...input,
        type: "void",
        context: {
          ...input.context,
          historyVersion: corrected.historyVersion,
        },
        input: {
          goalId: input.input.goalId,
          recordId: corrected.record.id,
          operationId: "mutation-operation-2",
          expectation: {
            measurementRevision: 1,
            historyVersion: corrected.historyVersion,
            recordVersion: corrected.record.version,
          },
        },
        metadata: {
          revisionId: "mutation-revision-2",
          timestamp: "2026-12-08T10:01:00Z",
        },
        records: [corrected.record],
        revisions: [
          ...input.revisions,
          corrected.revision,
        ],
      });

    expect(voided).toMatchObject({
      status: "success",
      historyVersion: 12,
      record: {
        version: 3,
        currentRevision: 3,
        status: "voided",
      },
      replay: {
        finalState: {
          currentValue: 0,
        },
      },
    });

    if (voided.status !== "success") {
      throw new Error("Void failed.");
    }

    /* Restore */

    const restored =
      executeGoalProgressMutation({
        ...input,
        type: "restore",
        context: {
          ...input.context,
          historyVersion: voided.historyVersion,
        },
        input: {
          goalId: input.input.goalId,
          recordId: voided.record.id,
          operationId: "mutation-operation-3",
          expectation: {
            measurementRevision: 1,
            historyVersion: voided.historyVersion,
            recordVersion: voided.record.version,
          },
        },
        metadata: {
          revisionId: "mutation-revision-3",
          timestamp: "2026-12-08T10:02:00Z",
        },
        records: [voided.record],
        revisions: [
          ...input.revisions,
          corrected.revision,
          voided.revision,
        ],
      });

    expect(restored).toMatchObject({
      status: "success",
      historyVersion: 13,
      record: {
        version: 4,
        currentRevision: 4,
        status: "effective",
      },
      replay: {
        finalState: {
          currentValue: 75,
        },
      },
    });

    if (restored.status !== "success") {
      throw new Error("Restoration failed.");
    }

    /* Second correction */

    const final =
      executeGoalProgressMutation({
        ...input,
        context: {
          ...input.context,
          historyVersion: restored.historyVersion,
        },
        input: {
          ...input.input,
          operationId: "mutation-operation-4",
          correctedOperation: createSetValueOperation({
            value: 95,
          }),
          expectation: {
            measurementRevision: 1,
            historyVersion: restored.historyVersion,
            recordVersion: restored.record.version,
          },
        },
        metadata: {
          revisionId: "mutation-revision-4",
          timestamp: "2026-12-08T10:03:00Z",
        },
        records: [restored.record],
        revisions: [
          ...input.revisions,
          corrected.revision,
          voided.revision,
          restored.revision,
        ],
      });

    expect(final).toMatchObject({
      status: "success",
      previousHistoryVersion: 13,
      historyVersion: 14,
      record: {
        id: originalRecord.id,
        sequence: originalRecord.sequence,
        operationId: originalRecord.operationId,
        createdAt: originalRecord.createdAt,
        recordedAt: originalRecord.recordedAt,
        version: 5,
        currentRevision: 5,
        status: "effective",
      },
      revision: {
        revision: 5,
        revisionType: "correction",
      },
      previousReplay: {
        finalState: {
          currentValue: 75,
        },
      },
      replay: {
        finalState: {
          currentValue: 95,
        },
      },
    });

    if (final.status !== "success") {
      throw new Error("Final correction failed.");
    }

    const completeHistory = [
      ...input.revisions,
      corrected.revision,
      voided.revision,
      restored.revision,
      final.revision,
    ];

    expect(
      completeHistory.map(
        (revision) => revision.revision,
      ),
    ).toEqual([1, 2, 3, 4, 5]);

    expect(
      completeHistory.map(
        (revision) => revision.revisionType,
      ),
    ).toEqual([
      "original",
      "correction",
      "void",
      "restore",
      "correction",
    ]);

    expect(
      completeHistory.map(
        (revision) => revision.status,
      ),
    ).toEqual([
      "effective",
      "effective",
      "voided",
      "effective",
      "effective",
    ]);

    expect(
      new Set(
        completeHistory.map(
          (revision) => revision.id,
        ),
      ).size,
    ).toBe(5);

    expect(
      new Set(
        completeHistory.map(
          (revision) => revision.operationId,
        ),
      ).size,
    ).toBe(5);

    expect(input.records[0]).toEqual(originalRecord);
    expect(input.revisions).toEqual(originalRevisions);

    expect(corrected.record.operation).toEqual(
      createSetValueOperation({ value: 75 }),
    );

    expect(voided.record.status).toBe("voided");
    expect(restored.record.status).toBe("effective");

    expect(final.record)
      .not.toHaveProperty("voidedAt");
  });

  it("rejects stale history expectations after a successful mutation", () => {
    const input = createInput();

    const first =
      executeGoalProgressMutation(input);

    if (first.status !== "success") {
      throw new Error("Initial mutation failed.");
    }

    expect(
      executeGoalProgressMutation({
        ...input,
        context: {
          ...input.context,
          historyVersion: first.historyVersion,
        },
        records: [first.record],
        revisions: [
          ...input.revisions,
          first.revision,
        ],
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "history_version_conflict",
    });
  });

  it("rejects stale record expectations after a successful mutation", () => {
    const input = createInput();

    const first =
      executeGoalProgressMutation(input);

    if (first.status !== "success") {
      throw new Error("Initial mutation failed.");
    }

    expect(
      executeGoalProgressMutation({
        ...input,
        context: {
          ...input.context,
          historyVersion: first.historyVersion,
        },
        input: {
          ...input.input,
          operationId: "mutation-operation-2",
          expectation: {
            ...input.input.expectation,
            historyVersion: first.historyVersion,
          },
        },
        metadata: {
          revisionId: "mutation-revision-2",
          timestamp: "2026-12-08T10:01:00Z",
        },
        records: [first.record],
        revisions: [
          ...input.revisions,
          first.revision,
        ],
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "mutation_preparation_failure",
      cause: "record_version_conflict",
    });
  });

  it("rejects reusing a successful mutation operation identifier", () => {
    const input = createInput();

    const first =
      executeGoalProgressMutation(input);

    if (first.status !== "success") {
      throw new Error("Initial mutation failed.");
    }

    expect(
      executeGoalProgressMutation({
        ...input,
        context: {
          ...input.context,
          historyVersion: first.historyVersion,
        },
        input: {
          ...input.input,
          expectation: {
            ...input.input.expectation,
            historyVersion: first.historyVersion,
            recordVersion: first.record.version,
          },
        },
        metadata: {
          revisionId: "mutation-revision-2",
          timestamp: "2026-12-08T10:01:00Z",
        },
        records: [first.record],
        revisions: [
          ...input.revisions,
          first.revision,
        ],
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "duplicate_operation_id",
    });
  });
});

/* =========================================================
   Final mutation defensive verification
   ========================================================= */

describe("derived hybrid mutation verification", () => {
  function createDerivedInput() {
    const input = createInput();

    const configuration =
      createHybridIncreaseConfiguration();

    const allocation = {
      type: "equal" as const,
      applicableMilestoneIds: [
        "milestone-1",
        "milestone-2",
      ],
    };

    return {
      ...input,

      context: {
        ...input.context,
        measurementRevision: 2,
      },

      input: {
        ...input.input,
        expectation: {
          ...input.input.expectation,
          measurementRevision: 2,
        },
      },

      measurementRevisions: [
        createMeasurementRevision({
          configuration,
          milestoneAllocation: allocation,
        }),
        createMeasurementRevision({
          revision: 2,
          configuration,
          milestoneAllocation: allocation,
          transition: {
            type: "derived",
            structuralVersion: 1,
          },
        }),
      ],

      derivationEvidence: [
        {
          measurementRevision: 2,
          structuralRevision:
            createStructuralRevision({
              structuralVersion: 1,
              milestones:
                allocation.applicableMilestoneIds.map(
                  (milestoneId) => ({
                    milestoneId,
                    dependencyIds: [],
                    isApplicable: true,
                    isArchived: false,
                  }),
                ),
              milestoneAllocation: allocation,
            }),

          completionEvidence: [
            {
              milestoneId: "milestone-1",
              isComplete: true,
            },
            {
              milestoneId: "milestone-2",
              isComplete: false,
            },
          ],
        },
      ],
    };
  }

  it("propagates corrections through derived hybrid transitions", () => {
    const result =
      executeGoalProgressMutation(createDerivedInput());

    expect(result).toMatchObject({
      status: "success",
      previousReplay: {
        finalState: {
          type: "hybrid",
          milestoneComponent: {
            completedMilestoneCount: 1,
          },
          secondaryComponent: {
            currentValue: 50,
          },
        },
      },
      replay: {
        finalMeasurementRevision: 2,
        finalState: {
          type: "hybrid",
          milestoneComponent: {
            applicableMilestoneCount: 2,
            completedMilestoneCount: 1,
          },
          secondaryComponent: {
            currentValue: 75,
          },
        },
      },
    });
  });

  it("propagates voiding through derived hybrid transitions", () => {
    const input = createDerivedInput();

    const result = executeGoalProgressMutation({
      ...input,
      type: "void",
      input: {
        goalId: input.input.goalId,
        recordId: input.input.recordId,
        operationId: input.input.operationId,
        expectation: input.input.expectation,
      },
    });

    expect(result).toMatchObject({
      status: "success",
      record: {
        status: "voided",
      },
      replay: {
        excludedRecordCount: 1,
        finalState: {
          milestoneComponent: {
            completedMilestoneCount: 1,
          },
          secondaryComponent: {
            currentValue: 0,
          },
        },
      },
    });
  });

  it("propagates restoration through derived hybrid transitions", () => {
    const input = createDerivedInput();

    const fixture = createProgressHistoryFixture([
      { type: "void" },
    ]);

    const result = executeGoalProgressMutation({
      ...input,
      type: "restore",
      records: [fixture.record],
      revisions: fixture.revisions,
      input: {
        goalId: input.input.goalId,
        recordId: fixture.record.id,
        operationId: input.input.operationId,
        expectation: {
          ...input.input.expectation,
          recordVersion: fixture.record.version,
        },
      },
    });

    expect(result).toMatchObject({
      status: "success",
      record: {
        status: "effective",
      },
      previousReplay: {
        finalState: {
          secondaryComponent: {
            currentValue: 0,
          },
        },
      },
      replay: {
        finalState: {
          milestoneComponent: {
            completedMilestoneCount: 1,
          },
          secondaryComponent: {
            currentValue: 50,
          },
        },
      },
    });
  });

  it("rejects missing derivation evidence", () => {
    const result = executeGoalProgressMutation({
      ...createDerivedInput(),
      derivationEvidence: [],
    });

    expect(result).toMatchObject({
      status: "error",
      errorCode: "existing_replay_failure",
      cause: {
        errorCode: "missing_derivation_evidence",
      },
    });

    expect(result).not.toHaveProperty("record");
    expect(result).not.toHaveProperty("revision");
  });

  it("rejects incomplete milestone completion evidence", () => {
    const input = createDerivedInput();

    const result = executeGoalProgressMutation({
      ...input,
      derivationEvidence: [
        {
          ...input.derivationEvidence[0],
          completionEvidence: [],
        },
      ],
    });

    expect(result).toMatchObject({
      status: "error",
      errorCode: "existing_replay_failure",
      cause: {
        errorCode: "transition_failure",
        measurementRevision: 2,
        transitionErrorCode: "missing_completion_evidence",
      },
    });
  });

  it("rejects structural evidence belonging to another goal", () => {
    const input = createDerivedInput();
    const evidence = input.derivationEvidence[0];

    const result = executeGoalProgressMutation({
      ...input,
      derivationEvidence: [
        {
          ...evidence,
          structuralRevision: {
            ...evidence.structuralRevision,
            goalId: "another-goal",
          },
        },
      ],
    });

    expect(result).toMatchObject({
      status: "error",
      errorCode: "existing_replay_failure",
      cause: {
        errorCode: "transition_failure",
        transitionErrorCode: "structural_goal_mismatch",
      },
    });
  });

  it("preserves frozen derivation evidence", () => {
    const input = createDerivedInput();
    const snapshot = structuredClone(input);

    deepFreeze(input);

    expect(
      executeGoalProgressMutation(input),
    ).toMatchObject({
      status: "success",
    });

    expect(input).toEqual(snapshot);
  });
});

describe("downstream mutation arithmetic safety", () => {
  it("rejects a correction that overflows a later conversion", () => {
    const input = createInput();

    const result = executeGoalProgressMutation({
      ...input,
      context: {
        ...input.context,
        measurementRevision: 2,
      },
      input: {
        ...input.input,
        correctedOperation: createSetValueOperation({
          value: 1_000_000_000_000,
        }),
        expectation: {
          ...input.input.expectation,
          measurementRevision: 2,
        },
      },
      measurementRevisions: [
        createMeasurementRevision(),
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
    });

    expect(result).toMatchObject({
      status: "error",
      errorCode: "candidate_replay_failure",
      cause: {
        errorCode: "transition_failure",
        measurementRevision: 2,
      },
    });

    expect(result).not.toHaveProperty("record");
    expect(result).not.toHaveProperty("revision");
    expect(result).not.toHaveProperty("replay");
  });
});

describe("large authoritative mutation histories", () => {
  function createLargeInput() {
    const input = createInput();

    const fixtures = Array.from(
      { length: 1000 },
      (_, index) =>
        createProgressHistoryFixture(
          [
            {
              type: "correction",
              operation: createSetValueOperation({
                value: 20,
              }),
            },
            { type: "void" },
            { type: "restore" },
          ],
          {
            id: "large-original-" + index,
            recordId: "large-record-" + index,
            operationId: "large-operation-" + index,
          },
          {
            sequence: index + 1,
          },
        ),
    );

    const target = fixtures[fixtures.length - 1];

    return {
      ...input,
      records: fixtures.map(
        (fixture) => fixture.record,
      ),
      revisions: fixtures.flatMap(
        (fixture) => fixture.revisions,
      ),
      input: {
        ...input.input,
        recordId: target.record.id,
        expectation: {
          ...input.input.expectation,
          recordVersion: target.record.version,
        },
      },
    };
  }

  it("recalculates 1000 records and 4000 immutable revisions", () => {
    const input = createLargeInput();

    expect(input.records).toHaveLength(1000);
    expect(input.revisions).toHaveLength(4000);

    const result = executeGoalProgressMutation(input);

    expect(result).toMatchObject({
      status: "success",
      record: {
        version: 5,
        currentRevision: 5,
      },
      previousReplay: {
        appliedRecordCount: 1000,
        finalState: {
          currentValue: 20,
        },
      },
      replay: {
        appliedRecordCount: 1000,
        finalState: {
          currentValue: 75,
        },
      },
    });
  }, 30000);

  it("preserves large frozen authoritative histories", () => {
    const input = createLargeInput();
    const snapshot = structuredClone(input);

    deepFreeze(input);

    expect(
      executeGoalProgressMutation(input),
    ).toMatchObject({
      status: "success",
    });

    expect(input).toEqual(snapshot);
  }, 30000);

  it("reconstructs identical states from unordered large histories", () => {
    const input = createLargeInput();

    const expected = executeGoalProgressMutation(input);

    expect(expected.status).toBe("success");

    const actual = executeGoalProgressMutation({
      ...input,
      records: [...input.records].reverse(),
      revisions: [...input.revisions].reverse(),
    });

    expect(actual).toEqual(expected);
  }, 30000);
});
