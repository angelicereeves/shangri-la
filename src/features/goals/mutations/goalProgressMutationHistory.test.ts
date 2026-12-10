import { describe, expect, it } from "vitest";

import {
  validateGoalProgressMutationHistory,
  type GoalProgressMutationHistoryInput,
} from "./goalProgressMutationHistory";

import {
  createProgressHistoryFixture,
  createMeasurementRevision,
  createSetValueOperation,
  createSetPercentageOperation,
} from "../testing/measurementCompatibilityFixtures";

function createValidHistory() {
  const first = createProgressHistoryFixture();

  const second = createProgressHistoryFixture(
    [
      {
        type: "correction",
        operation: createSetValueOperation({ value: 40 }),
      },
      { type: "void" },
      { type: "restore" },
    ],
    {
      recordId: "record-2",
      operationId: "original-operation-2",
    },
    { sequence: 2 },
  );

  return {
    userId: first.record.userId,
    goalId: first.record.goalId,
    records: [first.record, second.record],
    revisions: [
      ...first.revisions,
      ...second.revisions,
    ],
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

describe("validateGoalProgressMutationHistory", () => {
  describe("valid supplied histories", () => {
    it("accepts an empty progress history", () => {
      const input = createValidHistory();

      expect(
        validateGoalProgressMutationHistory({
          ...input,
          records: [],
          revisions: [],
        }),
      ).toMatchObject({
        status: "success",
        records: [],
        revisions: [],
      });
    });

    it("accepts a single original record", () => {
      const input = createValidHistory();

      expect(
        validateGoalProgressMutationHistory({
          ...input,
          records: input.records.slice(0, 1),
          revisions: input.revisions.slice(0, 1),
        }),
      ).toMatchObject({
        status: "success",
      });
    });

    it("accepts multiple complete record histories", () => {
      const input = createValidHistory();

      const result =
        validateGoalProgressMutationHistory(input);

      expect(result.status).toBe("success");

      if (result.status !== "success") {
        throw new Error("Expected valid history");
      }

      expect(result.records).toHaveLength(2);
      expect(result.revisions).toHaveLength(5);
      expect(result.measurementRevisions).toHaveLength(1);
    });

    it("accepts unordered records and revisions", () => {
      const input = createValidHistory();

      input.records.reverse();
      input.revisions.reverse();

      expect(
        validateGoalProgressMutationHistory(input),
      ).toMatchObject({
        status: "success",
      });
    });

    it("accepts a currently voided record", () => {
      const input = createValidHistory();

      const fixture = createProgressHistoryFixture([
        { type: "void" },
      ]);

      expect(
        validateGoalProgressMutationHistory({
          ...input,
          records: [fixture.record],
          revisions: fixture.revisions,
        }),
      ).toMatchObject({
        status: "success",
      });
    });
  });

  describe("malformed inputs", () => {
    it.each([null, undefined, [], 42, "history"])(
      "rejects malformed history input: %j",
      (input) => {
        expect(
          validateGoalProgressMutationHistory(
            input as unknown as GoalProgressMutationHistoryInput,
          ),
        ).toEqual({
          status: "error",
          errorCode: "invalid_history_input",
        });
      },
    );

    it.each(["", " ", null, 123])(
      "rejects invalid user identity: %j",
      (userId) => {
        expect(
          validateGoalProgressMutationHistory({
            ...createValidHistory(),
            userId: userId as string,
          }),
        ).toMatchObject({
          status: "error",
          errorCode: "invalid_history_context",
        });
      },
    );

    it.each(["", " ", null, 123])(
      "rejects invalid goal identity: %j",
      (goalId) => {
        expect(
          validateGoalProgressMutationHistory({
            ...createValidHistory(),
            goalId: goalId as string,
          }),
        ).toMatchObject({
          status: "error",
          errorCode: "invalid_history_context",
        });
      },
    );

    it.each([null, undefined, {}, "records"])(
      "rejects malformed record collections: %j",
      (records) => {
        expect(
          validateGoalProgressMutationHistory({
            ...createValidHistory(),
            records,
          }),
        ).toMatchObject({
          status: "error",
          errorCode: "invalid_records",
        });
      },
    );

    it.each([null, undefined, {}, "revisions"])(
      "rejects malformed revision collections: %j",
      (revisions) => {
        expect(
          validateGoalProgressMutationHistory({
            ...createValidHistory(),
            revisions,
          }),
        ).toMatchObject({
          status: "error",
          errorCode: "invalid_revisions",
        });
      },
    );

    it("rejects malformed record documents", () => {
      expect(
        validateGoalProgressMutationHistory({
          ...createValidHistory(),
          records: [{}],
        }),
      ).toMatchObject({
        status: "error",
        errorCode: "invalid_record",
      });
    });

    it("rejects malformed revision documents", () => {
      expect(
        validateGoalProgressMutationHistory({
          ...createValidHistory(),
          revisions: [{}],
        }),
      ).toMatchObject({
        status: "error",
        errorCode: "invalid_revision",
      });
    });
  });

  describe("ownership and goal isolation", () => {
    it("rejects records belonging to another user", () => {
      const input = createValidHistory();

      input.records[0].userId = "other-user";

      expect(
        validateGoalProgressMutationHistory(input),
      ).toMatchObject({
        status: "error",
        errorCode: "record_ownership_mismatch",
        recordId: input.records[0].id,
      });
    });

    it("rejects records belonging to another goal", () => {
      const input = createValidHistory();

      input.records[0].goalId = "other-goal";

      expect(
        validateGoalProgressMutationHistory(input),
      ).toMatchObject({
        status: "error",
        errorCode: "record_goal_mismatch",
        recordId: input.records[0].id,
      });
    });

    it("rejects revisions belonging to another user", () => {
      const input = createValidHistory();

      input.revisions[0].userId = "other-user";

      expect(
        validateGoalProgressMutationHistory(input),
      ).toMatchObject({
        status: "error",
        errorCode: "revision_ownership_mismatch",
        revisionId: input.revisions[0].id,
      });
    });

    it("rejects revisions belonging to another goal", () => {
      const input = createValidHistory();

      input.revisions[0].goalId = "other-goal";

      expect(
        validateGoalProgressMutationHistory(input),
      ).toMatchObject({
        status: "error",
        errorCode: "revision_goal_mismatch",
        revisionId: input.revisions[0].id,
      });
    });
  });

  describe("global history uniqueness", () => {
    it("rejects duplicate record identifiers", () => {
      const input = createValidHistory();

      input.records.push(
        structuredClone(input.records[0]),
      );

      expect(
        validateGoalProgressMutationHistory(input),
      ).toMatchObject({
        status: "error",
        errorCode: "duplicate_record_id",
      });
    });

    it("rejects duplicate record sequences", () => {
      const input = createValidHistory();

      input.records[1].sequence =
        input.records[0].sequence;

      expect(
        validateGoalProgressMutationHistory(input),
      ).toMatchObject({
        status: "error",
        errorCode: "duplicate_record_sequence",
      });
    });

    it("rejects duplicate revision identifiers", () => {
      const input = createValidHistory();

      input.revisions[1].id =
        input.revisions[0].id;

      expect(
        validateGoalProgressMutationHistory(input),
      ).toMatchObject({
        status: "error",
        errorCode: "duplicate_revision_id",
      });
    });

    it("rejects operation identifiers reused across records", () => {
      const input = createValidHistory();

      input.revisions[1].operationId =
        input.revisions[0].operationId;

      expect(
        validateGoalProgressMutationHistory(input),
      ).toMatchObject({
        status: "error",
        errorCode: "duplicate_operation_id",
      });
    });

    it("rejects operation identifiers reused within one record", () => {
      const input = createValidHistory();

      input.revisions[2].operationId =
        input.revisions[1].operationId;

      expect(
        validateGoalProgressMutationHistory(input),
      ).toMatchObject({
        status: "error",
        errorCode: "duplicate_operation_id",
      });
    });
  });

  describe("complete record revision integrity", () => {
    it("rejects orphaned revisions", () => {
      const input = createValidHistory();

      input.revisions[0].recordId =
        "missing-record";

      expect(
        validateGoalProgressMutationHistory(input),
      ).toMatchObject({
        status: "error",
        errorCode: "orphaned_revision",
      });
    });

    it("rejects records without revision histories", () => {
      const input = createValidHistory();

      input.revisions.shift();

      expect(
        validateGoalProgressMutationHistory(input),
      ).toMatchObject({
        status: "error",
        errorCode: "missing_record_history",
        recordId: input.records[0].id,
      });
    });

    it("rejects incomplete revision chains", () => {
      const input = createValidHistory();

      input.revisions.splice(2, 1);

      expect(
        validateGoalProgressMutationHistory(input),
      ).toMatchObject({
        status: "error",
        errorCode: "invalid_record_history",
      });
    });

    it("rejects inconsistent authoritative operations", () => {
      const input = createValidHistory();

      input.records[1].operation =
        createSetValueOperation({ value: 999 });

      expect(
        validateGoalProgressMutationHistory(input),
      ).toMatchObject({
        status: "error",
        errorCode: "invalid_record_history",
      });
    });

    it("accepts independent authoritative operation identifiers", () => {
      const input = createValidHistory();

      input.records[0].operationId =
        "independent-authoritative-operation";

      expect(
        validateGoalProgressMutationHistory(input),
      ).toMatchObject({
        status: "success",
      });
    });

    it("rejects inconsistent latest revision references", () => {
      const input = createValidHistory();

      input.records[1].currentRevision = 3;

      expect(
        validateGoalProgressMutationHistory(input),
      ).toMatchObject({
        status: "error",
        errorCode: "invalid_record_history",
      });
    });

    it("rejects changes to historical measurement references", () => {
      const input = createValidHistory();

      input.revisions[2].measurementRevision = 2;

      expect(
        validateGoalProgressMutationHistory(input),
      ).toMatchObject({
        status: "error",
        errorCode: "invalid_record_history",
      });
    });
  });

  describe("historical measurement compatibility", () => {
    it("rejects missing measurement history", () => {
      expect(
        validateGoalProgressMutationHistory({
          ...createValidHistory(),
          measurementRevisions: [],
        }),
      ).toMatchObject({
        status: "error",
        errorCode: "invalid_measurement_history",
      });
    });

    it("rejects measurement history belonging to another goal", () => {
      const input = createValidHistory();

      input.measurementRevisions[0].goalId =
        "other-goal";

      expect(
        validateGoalProgressMutationHistory(input),
      ).toMatchObject({
        status: "error",
        errorCode: "invalid_measurement_history",
      });
    });

    it("rejects missing historical measurement references", () => {
      const input = createValidHistory();

      const fixture = createProgressHistoryFixture(
        [],
        { measurementRevision: 2 },
      );

      expect(
        validateGoalProgressMutationHistory({
          ...input,
          records: [fixture.record],
          revisions: fixture.revisions,
        }),
      ).toMatchObject({
        status: "error",
        errorCode: "missing_measurement_revision",
      });
    });

    it.each([false, true])(
      "rejects incompatible authoritative operations; voided=%s",
      (voided) => {
        const input = createValidHistory();

        const fixture = createProgressHistoryFixture(
          voided ? [{ type: "void" }] : [],
          {
            operation:
              createSetPercentageOperation({ percentage: 5000 }),
          },
        );

        expect(
          validateGoalProgressMutationHistory({
            ...input,
            records: [fixture.record],
            revisions: fixture.revisions,
          }),
        ).toMatchObject({
          status: "error",
          errorCode: "incompatible_record_operation",
        });
      },
    );

    it("rejects incompatible superseded historical operations", () => {
      const input = createValidHistory();

      const fixture = createProgressHistoryFixture(
        [
          {
            type: "correction",
            operation: createSetValueOperation({ value: 50 }),
          },
        ],
        {
          operation:
            createSetPercentageOperation({ percentage: 5000 }),
        },
      );

      expect(
        validateGoalProgressMutationHistory({
          ...input,
          records: [fixture.record],
          revisions: fixture.revisions,
        }),
      ).toMatchObject({
        status: "error",
        errorCode: "incompatible_revision_operation",
        revisionId: fixture.revisions[0].id,
      });
    });
  });

  describe("immutability and deterministic validation", () => {
    it("accepts deeply frozen inputs without mutation", () => {
      const input = deepFreeze(createValidHistory());
      const snapshot = structuredClone(input);

      expect(
        validateGoalProgressMutationHistory(input),
      ).toMatchObject({
        status: "success",
      });

      expect(input).toEqual(snapshot);
    });

    it("returns independent validated documents", () => {
      const input = createValidHistory();
      const snapshot = structuredClone(input);

      const result =
        validateGoalProgressMutationHistory(input);

      if (result.status !== "success") {
        throw new Error("Expected valid history");
      }

      expect(result.records).not.toBe(input.records);
      expect(result.revisions).not.toBe(input.revisions);

      expect(result.records[0]).not.toBe(
        input.records[0],
      );

      expect(result.records[0].operation).not.toBe(
        input.records[0].operation,
      );

      expect(result.revisions[0]).not.toBe(
        input.revisions[0],
      );

      expect(result.measurementRevisions[0]).not.toBe(
        input.measurementRevisions[0],
      );

      result.records[0].operation =
        createSetValueOperation({ value: 999 });

      result.revisions[0].operation =
        createSetValueOperation({ value: 999 });

      expect(input).toEqual(snapshot);
    });

    it("returns deterministic results for repeated validation", () => {
      const input = createValidHistory();

      expect(
        validateGoalProgressMutationHistory(input),
      ).toEqual(
        validateGoalProgressMutationHistory(input),
      );
    });

    it("does not mutate invalid inputs", () => {
      const input = createValidHistory();

      input.revisions.splice(2, 1);

      const snapshot = structuredClone(input);

      deepFreeze(input);

      expect(
        validateGoalProgressMutationHistory(input),
      ).toMatchObject({
        status: "error",
      });

      expect(input).toEqual(snapshot);
    });
  });

  describe("large supplied histories", () => {
    it("validates 1000 records and 4000 immutable revisions", () => {
      const input = createValidHistory();

      const fixtures = Array.from(
        { length: 1000 },
        (_, index) =>
          createProgressHistoryFixture(
            [
              {
                type: "correction",
                operation: createSetValueOperation({ value: 50 }),
              },
              { type: "void" },
              { type: "restore" },
            ],
            {
              recordId: `large-record-${index + 1}`,
              operationId: `large-operation-${index + 1}`,
            },
            {
              sequence: index + 1,
            },
          ),
      );

      const result =
        validateGoalProgressMutationHistory({
          ...input,
          records: fixtures.map(
            (fixture) => fixture.record,
          ),
          revisions: fixtures.flatMap(
            (fixture) => fixture.revisions,
          ),
        });

      expect(result.status).toBe("success");

      if (result.status !== "success") {
        throw new Error("Expected valid large history");
      }

      expect(result.records).toHaveLength(1000);
      expect(result.revisions).toHaveLength(4000);
    }, 30000);
  });
});
