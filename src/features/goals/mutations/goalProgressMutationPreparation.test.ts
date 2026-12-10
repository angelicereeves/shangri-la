import { describe, expect, it } from "vitest";

import {
  createProgressHistoryFixture,
  createAllProgressOperations,
} from "../testing/measurementCompatibilityFixtures";

import {
  goalProgressRecordSchema,
} from "@/lib/validation/goalProgressRecord";

import {
  goalProgressRecordRevisionSchema,
} from "@/lib/validation/goalProgressRevision";

import {
  validateGoalProgressRecordRevisionConsistency,
} from "../utils/goalProgressIntegrity";

import {
  prepareGoalProgressMutation,
} from "./goalProgressMutationPreparation";

import type {
  GoalProgressMutationPreparationResult,
  GoalProgressMutationPreparationErrorCode,
} from "./goalProgressMutationPreparation";

import type {
  GoalProgressMutationType,
} from "./goalProgressMutationEligibility";

import type {
  GoalProgressOperation,
  GoalProgressRecord,
  GoalProgressRecordRevision,
} from "@/types/goalProgress";

/* =========================================================
   Test infrastructure
   ========================================================= */

const mutationTypes = [
  "correct",
  "void",
  "restore",
] as const;

const mutationTimestamp =
  "2026-12-08T12:00:00Z";

function createFixture(
  type: GoalProgressMutationType = "correct",
  overrides: Partial<GoalProgressRecord> = {},
) {
  const history = createProgressHistoryFixture(
    type === "restore"
      ? [{ type: "void" }]
      : [],
    {},
    overrides,
  );

  const record = history.record;

  const currentRevision =
    history.revisions[history.revisions.length - 1]!;

  const context = {
    userId: record.userId,
    goalId: record.goalId,
    measurementRevision: record.measurementRevision,
    historyVersion: 10,
  };

  const input = {
    goalId: record.goalId,
    recordId: record.id,
    operationId: "mutation-operation-1",

    expectation: {
      measurementRevision:
        context.measurementRevision,
      historyVersion:
        context.historyVersion,
      recordVersion: record.version,
    },

    ...(type === "correct"
      ? {
          correctedOperation: {
            type: "set_value",
            value: 75,
          } as GoalProgressOperation,
        }
      : {}),
  };

  return {
    type,
    input,
    context,
    record,
    currentRevision,

    metadata: {
      revisionId: "new-revision-1",
      timestamp: mutationTimestamp,
    },
  };
}

function requireSuccess(
  result: GoalProgressMutationPreparationResult,
) {
  expect(result.status).toBe("success");

  if (result.status !== "success") {
    throw new Error(
      `Unexpected mutation failure: ${result.errorCode}`,
    );
  }

  return result;
}

function expectError(
  result: GoalProgressMutationPreparationResult,
  errorCode: GoalProgressMutationPreparationErrorCode,
) {
  expect(result).toEqual({
    status: "error",
    errorCode,
  });
}

function deepFreeze<T>(value: T): T {
  if (
    typeof value === "object" &&
    value !== null &&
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
   Shared successful mutation behavior
   ========================================================= */

describe("successful mutation preparation", () => {
  it.each(mutationTypes)(
    "prepares a valid %s mutation",
    (type) => {
      const fixture = createFixture(type);

      const result = requireSuccess(
        prepareGoalProgressMutation(fixture),
      );

      expect(result.record.version).toBe(
        fixture.record.version + 1,
      );

      expect(result.record.currentRevision).toBe(
        fixture.record.currentRevision + 1,
      );

      expect(result.previousHistoryVersion).toBe(10);
      expect(result.historyVersion).toBe(11);

      expect(result.record.updatedAt).toBe(
        mutationTimestamp,
      );

      expect(result.revision.createdAt).toBe(
        mutationTimestamp,
      );
    },
  );

  it.each(mutationTypes)(
    "preserves original record identity during %s",
    (type) => {
      const fixture = createFixture(type);

      const result = requireSuccess(
        prepareGoalProgressMutation(fixture),
      );

      for (const field of [
        "id",
        "userId",
        "goalId",
        "operationId",
        "sequence",
        "measurementRevision",
        "recordedAt",
        "createdAt",
      ] as const) {
        expect(result.record[field]).toBe(
          fixture.record[field],
        );
      }
    },
  );

  it.each(mutationTypes)(
    "generates correct revision identity for %s",
    (type) => {
      const fixture = createFixture(type);

      const result = requireSuccess(
        prepareGoalProgressMutation(fixture),
      );

      expect(result.revision).toMatchObject({
        id: fixture.metadata.revisionId,

        userId: fixture.record.userId,
        goalId: fixture.record.goalId,
        recordId: fixture.record.id,

        operationId: fixture.input.operationId,

        revision:
          fixture.record.currentRevision + 1,

        revisionType:
          type === "correct"
            ? "correction"
            : type,

        measurementRevision:
          fixture.record.measurementRevision,
      });
    },
  );

  it.each(mutationTypes)(
    "produces schema-valid documents for %s",
    (type) => {
      const fixture = createFixture(type);

      const result = requireSuccess(
        prepareGoalProgressMutation(fixture),
      );

      expect(
        goalProgressRecordSchema.safeParse(
          result.record,
        ).success,
      ).toBe(true);

      expect(
        goalProgressRecordRevisionSchema.safeParse(
          result.revision,
        ).success,
      ).toBe(true);

      expect(
        validateGoalProgressRecordRevisionConsistency(
          result.record,
          result.revision,
          {
            userId: fixture.context.userId,
            goalId: fixture.context.goalId,
            recordId: fixture.record.id,
          },
        ),
      ).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  it.each(mutationTypes)(
    "preserves historical measurement references for %s",
    (type) => {
      const fixture = createFixture(type);

      fixture.context.measurementRevision = 8;

      fixture.input.expectation.measurementRevision = 8;

      const result = requireSuccess(
        prepareGoalProgressMutation(fixture),
      );

      expect(result.record.measurementRevision).toBe(1);

      expect(result.revision.measurementRevision).toBe(1);
    },
  );

  it.each(mutationTypes)(
    "increments independent record counters for %s",
    (type) => {
      const fixture = createFixture(type, {
        version: 20,
      });

      const result = requireSuccess(
        prepareGoalProgressMutation(fixture),
      );

      expect(result.record.version).toBe(21);

      expect(result.record.currentRevision).toBe(
        fixture.record.currentRevision + 1,
      );
    },
  );
});

/* =========================================================
   Corrections
   ========================================================= */

describe("progress corrections", () => {
  it("replaces the progress operation", () => {
    const fixture = createFixture();

    const result = requireSuccess(
      prepareGoalProgressMutation(fixture),
    );

    expect(result.record.operation).toEqual({
      type: "set_value",
      value: 75,
    });

    expect(result.revision.operation).toEqual(
      result.record.operation,
    );

    expect(result.record.status).toBe("effective");

    expect(result.record.voidedAt).toBeUndefined();
  });

  it.each(createAllProgressOperations())(
    "preserves the corrected $type payload",
    (operation) => {
      const fixture = createFixture();

      fixture.input.correctedOperation = operation;

      const result = requireSuccess(
        prepareGoalProgressMutation(fixture),
      );

      expect(result.record.operation).toEqual(operation);

      expect(result.revision.operation).toEqual(operation);
    },
  );

  it("updates the effective date when supplied", () => {
    const fixture = createFixture();

    const result = requireSuccess(
      prepareGoalProgressMutation({
        ...fixture,

        input: {
          ...fixture.input,
          correctedEffectiveDateKey: "2026-12-01",
        },
      }),
    );

    expect(result.record.effectiveDateKey).toBe(
      "2026-12-01",
    );

    expect(result.revision.effectiveDateKey).toBe(
      "2026-12-01",
    );

    expect(result.record.recordedAt).toBe(
      fixture.record.recordedAt,
    );
  });

  it("preserves the effective date when omitted", () => {
    const fixture = createFixture();

    const result = requireSuccess(
      prepareGoalProgressMutation(fixture),
    );

    expect(result.record.effectiveDateKey).toBe(
      fixture.record.effectiveDateKey,
    );
  });

  it("preserves existing notes when omitted", () => {
    const fixture = createFixture();

    fixture.record.notesId = "original-notes";

    fixture.currentRevision.notesId = "original-notes";

    const result = requireSuccess(
      prepareGoalProgressMutation(fixture),
    );

    expect(result.record.notesId).toBe("original-notes");

    expect(result.revision.notesId).toBe("original-notes");
  });

  it("replaces notes when a new reference is supplied", () => {
    const fixture = createFixture();

    fixture.record.notesId = "original-notes";

    fixture.currentRevision.notesId = "original-notes";

    const result = requireSuccess(
      prepareGoalProgressMutation({
        ...fixture,

        input: {
          ...fixture.input,
          notes: "Updated progress notes",
        },

        metadata: {
          ...fixture.metadata,
          notesId: "replacement-notes",
        },
      }),
    );

    expect(result.record.notesId).toBe(
      "replacement-notes",
    );

    expect(result.revision.notesId).toBe(
      "replacement-notes",
    );

    expect(fixture.record.notesId).toBe(
      "original-notes",
    );
  });
});

/* =========================================================
   Void and restore behavior
   ========================================================= */

describe("voiding and restoration", () => {
  it("voids an effective record", () => {
    const fixture = createFixture("void");

    const result = requireSuccess(
      prepareGoalProgressMutation(fixture),
    );

    expect(result.record.status).toBe("voided");

    expect(result.record.voidedAt).toBe(
      mutationTimestamp,
    );

    expect(result.revision.status).toBe("voided");

    expect(result.revision.revisionType).toBe("void");
  });

  it("restores a voided record", () => {
    const fixture = createFixture("restore");

    const result = requireSuccess(
      prepareGoalProgressMutation(fixture),
    );

    expect(result.record.status).toBe("effective");

    expect(result.record).not.toHaveProperty("voidedAt");

    expect(result.revision.status).toBe("effective");

    expect(result.revision.revisionType).toBe("restore");
  });

  it.each(["void", "restore"] as const)(
    "preserves the historical payload during %s",
    (type) => {
      const fixture = createFixture(type);

      fixture.record.notesId = "existing-notes";

      fixture.currentRevision.notesId = "existing-notes";

      const result = requireSuccess(
        prepareGoalProgressMutation(fixture),
      );

      for (const field of [
        "operation",
        "effectiveDateKey",
        "measurementRevision",
        "notesId",
      ] as const) {
        expect(result.record[field]).toEqual(
          fixture.record[field],
        );

        expect(result.revision[field]).toEqual(
          fixture.record[field],
        );
      }
    },
  );
});

/* =========================================================
   Notes and mutation reasons
   ========================================================= */

describe("mutation text references", () => {
  it.each(mutationTypes)(
    "stores the reason reference for %s",
    (type) => {
      const fixture = createFixture(type);

      const result = requireSuccess(
        prepareGoalProgressMutation({
          ...fixture,

          input: {
            ...fixture.input,
            reason: "Historical progress adjustment",
          },

          metadata: {
            ...fixture.metadata,
            reasonId: "mutation-reason",
          },
        }),
      );

      expect(result.revision.reasonId).toBe(
        "mutation-reason",
      );

      expect(result.record).not.toHaveProperty("reasonId");
    },
  );

  it.each(mutationTypes)(
    "rejects a missing reason reference for %s",
    (type) => {
      const fixture = createFixture(type);

      expectError(
        prepareGoalProgressMutation({
          ...fixture,

          input: {
            ...fixture.input,
            reason: "Adjustment reason",
          },
        }),
        "missing_reason_reference",
      );
    },
  );

  it.each(mutationTypes)(
    "rejects an unexpected reason reference for %s",
    (type) => {
      const fixture = createFixture(type);

      expectError(
        prepareGoalProgressMutation({
          ...fixture,

          metadata: {
            ...fixture.metadata,
            reasonId: "unexpected-reason",
          },
        }),
        "unexpected_reason_reference",
      );
    },
  );

  it("rejects notes without a corresponding reference", () => {
    const fixture = createFixture();

    expectError(
      prepareGoalProgressMutation({
        ...fixture,

        input: {
          ...fixture.input,
          notes: "Replacement notes",
        },
      }),
      "missing_notes_reference",
    );
  });

  it.each(mutationTypes)(
    "rejects an unexpected notes reference for %s",
    (type) => {
      const fixture = createFixture(type);

      expectError(
        prepareGoalProgressMutation({
          ...fixture,

          metadata: {
            ...fixture.metadata,
            notesId: "unexpected-notes",
          },
        }),
        "unexpected_notes_reference",
      );
    },
  );

  it("does not copy a previous mutation reason", () => {
    const fixture = createFixture("restore");

    fixture.currentRevision.reasonId =
      "previous-void-reason";

    const result = requireSuccess(
      prepareGoalProgressMutation(fixture),
    );

    expect(result.revision.reasonId).toBeUndefined();
  });
});

/* =========================================================
   Runtime and metadata validation
   ========================================================= */

describe("mutation preparation validation", () => {
  it.each([
    null,
    undefined,
    [],
    "",
    42,
  ])("rejects malformed preparation input %#", (input) => {
    expectError(
      prepareGoalProgressMutation(
        input as unknown as Parameters<
          typeof prepareGoalProgressMutation
        >[0],
      ),
      "invalid_preparation_input",
    );
  });

  it.each([
    null,
    undefined,
    [],
    "",
    {},
    { revisionId: "revision-only" },
    { timestamp: mutationTimestamp },
    {
      revisionId: "",
      timestamp: mutationTimestamp,
    },
    {
      revisionId: "revision-2",
      timestamp: "invalid-date",
    },
    {
      revisionId: "revision-2",
      timestamp: mutationTimestamp,
      notesId: 42,
    },
    {
      revisionId: "revision-2",
      timestamp: mutationTimestamp,
      reasonId: null,
    },
  ])("rejects malformed metadata %#", (metadata) => {
    expectError(
      prepareGoalProgressMutation({
        ...createFixture(),
        metadata,
      }),
      "invalid_mutation_metadata",
    );
  });

  it.each(mutationTypes)(
    "rejects duplicate current revision IDs for %s",
    (type) => {
      const fixture = createFixture(type);

      fixture.metadata.revisionId =
        fixture.currentRevision.id;

      expectError(
        prepareGoalProgressMutation(fixture),
        "duplicate_revision_id",
      );
    },
  );

  it.each(mutationTypes)(
    "rejects reused original operation IDs for %s",
    (type) => {
      const fixture = createFixture(type);

      fixture.input.operationId =
        fixture.record.operationId;

      expectError(
        prepareGoalProgressMutation(fixture),
        "duplicate_operation_id",
      );
    },
  );

  it("rejects reuse of the current revision operation ID", () => {
    const fixture = createFixture("restore");

    fixture.input.operationId =
      fixture.currentRevision.operationId;

    expectError(
      prepareGoalProgressMutation(fixture),
      "duplicate_operation_id",
    );
  });

  it.each(mutationTypes)(
    "rejects backwards timestamps for %s",
    (type) => {
      const fixture = createFixture(type);

      fixture.metadata.timestamp =
        "2026-12-06T10:00:00Z";

      expectError(
        prepareGoalProgressMutation(fixture),
        "invalid_mutation_timestamp",
      );
    },
  );

  it.each(mutationTypes)(
    "accepts equal update timestamps for %s",
    (type) => {
      const fixture = createFixture(type);

      fixture.metadata.timestamp =
        fixture.record.updatedAt;

      requireSuccess(
        prepareGoalProgressMutation(fixture),
      );
    },
  );
});

/* =========================================================
   Current revision integrity
   ========================================================= */

describe("current revision integrity", () => {
  it.each(mutationTypes)(
    "rejects invalid current revisions for %s",
    (type) => {
      expectError(
        prepareGoalProgressMutation({
          ...createFixture(type),
          currentRevision: {},
        }),
        "invalid_current_revision",
      );
    },
  );

  const inconsistentOverrides:
    Partial<GoalProgressRecordRevision>[] = [
      { userId: "different-user" },
      { goalId: "different-goal" },
      { recordId: "different-record" },
      { measurementRevision: 2 },
      { effectiveDateKey: "2026-12-01" },
      { notesId: "different-notes" },
      {
        operation: {
          type: "set_value",
          value: 99,
        },
      },
      {
        revision: 2,
        revisionType: "correction",
      },
      {
        createdAt: "2026-12-06T10:00:00Z",
      },
      {
        createdAt: "2026-12-09T10:00:00Z",
      },
    ];

  it.each(inconsistentOverrides)(
    "rejects inconsistent current revision %#",
    (overrides) => {
      const fixture = createFixture();

      expectError(
        prepareGoalProgressMutation({
          ...fixture,

          currentRevision: {
            ...fixture.currentRevision,
            ...overrides,
          },
        }),
        "inconsistent_current_revision",
      );
    },
  );

  it("rejects inconsistent void timestamps", () => {
    const fixture = createFixture("restore");

    fixture.record.voidedAt =
      fixture.record.createdAt;

    expectError(
      prepareGoalProgressMutation(fixture),
      "inconsistent_current_revision",
    );
  });
});

/* =========================================================
   Eligibility integration
   ========================================================= */

describe("preparation eligibility integration", () => {
  it.each(mutationTypes)(
    "propagates stale history conflicts for %s",
    (type) => {
      const fixture = createFixture(type);

      fixture.input.expectation.historyVersion -= 1;

      expectError(
        prepareGoalProgressMutation(fixture),
        "history_version_conflict",
      );
    },
  );

  it.each(mutationTypes)(
    "propagates stale record conflicts for %s",
    (type) => {
      const fixture = createFixture(type);

      fixture.input.expectation.recordVersion += 1;

      expectError(
        prepareGoalProgressMutation(fixture),
        "record_version_conflict",
      );
    },
  );

  it.each(mutationTypes)(
    "accepts the final incrementable versions for %s",
    (type) => {
      const fixture = createFixture(type, {
        version: Number.MAX_SAFE_INTEGER - 1,
      });

      fixture.context.historyVersion =
        Number.MAX_SAFE_INTEGER - 1;

      fixture.input.expectation.historyVersion =
        fixture.context.historyVersion;

      const result = requireSuccess(
        prepareGoalProgressMutation(fixture),
      );

      expect(result.record.version).toBe(
        Number.MAX_SAFE_INTEGER,
      );

      expect(result.historyVersion).toBe(
        Number.MAX_SAFE_INTEGER,
      );
    },
  );
});

/* =========================================================
   Continuous mutation lifecycle
   ========================================================= */

describe("continuous mutation lifecycle", () => {
  it("supports correction, void, restore and correction", () => {
    const fixture = createFixture();

    let record = fixture.record;

    let currentRevision = fixture.currentRevision;

    let historyVersion = 10;

    const revisions = [
      structuredClone(currentRevision),
    ];

    const sequence = [
      "correct",
      "void",
      "restore",
      "correct",
    ] as const;

    for (const [index, type] of sequence.entries()) {
      const result = requireSuccess(
        prepareGoalProgressMutation({
          type,

          record,
          currentRevision,

          context: {
            ...fixture.context,
            historyVersion,
          },

          input: {
            goalId: record.goalId,
            recordId: record.id,

            operationId:
              `lifecycle-operation-${index + 1}`,

            expectation: {
              measurementRevision:
                fixture.context.measurementRevision,
              historyVersion,
              recordVersion: record.version,
            },

            ...(type === "correct"
              ? {
                  correctedOperation: {
                    type: "set_value",
                    value: 60 + index * 10,
                  },
                }
              : {}),
          },

          metadata: {
            revisionId:
              `lifecycle-revision-${index + 1}`,

            timestamp: new Date(
              Date.parse(mutationTimestamp) +
                index * 1000,
            ).toISOString(),
          },
        }),
      );

      record = result.record;

      currentRevision = result.revision;

      historyVersion = result.historyVersion;

      revisions.push(currentRevision);
    }

    expect(record.version).toBe(5);

    expect(record.currentRevision).toBe(5);

    expect(historyVersion).toBe(14);

    expect(record.status).toBe("effective");

    expect(record.operation).toEqual({
      type: "set_value",
      value: 90,
    });

    expect(record.voidedAt).toBeUndefined();

    expect(
      revisions.map((revision) => revision.revisionType),
    ).toEqual([
      "original",
      "correction",
      "void",
      "restore",
      "correction",
    ]);

    expect(
      revisions.map((revision) => revision.revision),
    ).toEqual([1, 2, 3, 4, 5]);

    expect(revisions[0]).toEqual(
      fixture.currentRevision,
    );

    expect(revisions[1]!.operation).toEqual({
      type: "set_value",
      value: 60,
    });

    expect(revisions[2]!.status).toBe("voided");

    expect(revisions[3]!.status).toBe("effective");
  });
});

/* =========================================================
   Immutability and determinism
   ========================================================= */

describe("mutation preparation immutability", () => {
  it.each(mutationTypes)(
    "accepts deeply frozen inputs for %s",
    (type) => {
      const fixture = createFixture(type);

      const original = structuredClone(fixture);

      deepFreeze(fixture);

      requireSuccess(
        prepareGoalProgressMutation(fixture),
      );

      expect(fixture).toEqual(original);
    },
  );

  it.each(mutationTypes)(
    "returns independent documents for %s",
    (type) => {
      const fixture = createFixture(type);

      const result = requireSuccess(
        prepareGoalProgressMutation(fixture),
      );

      expect(result.record).not.toBe(fixture.record);

      expect(result.revision).not.toBe(
        fixture.currentRevision,
      );

      expect(result.record.operation).not.toBe(
        fixture.record.operation,
      );

      expect(result.revision.operation).not.toBe(
        result.record.operation,
      );

      expect(result.revision.operation).not.toBe(
        fixture.currentRevision.operation,
      );
    },
  );

  it.each(mutationTypes)(
    "produces deterministic results for %s",
    (type) => {
      const fixture = createFixture(type);

      const first = requireSuccess(
        prepareGoalProgressMutation(fixture),
      );

      const second = requireSuccess(
        prepareGoalProgressMutation(fixture),
      );

      expect(first).toEqual(second);

      expect(first.record).not.toBe(second.record);

      expect(first.revision).not.toBe(second.revision);
    },
  );

  it.each(mutationTypes)(
    "preserves inputs following failed %s mutations",
    (type) => {
      const fixture = createFixture(type);

      fixture.metadata.revisionId =
        fixture.currentRevision.id;

      const original = structuredClone(fixture);

      deepFreeze(fixture);

      expectError(
        prepareGoalProgressMutation(fixture),
        "duplicate_revision_id",
      );

      expect(fixture).toEqual(original);
    },
  );
});
