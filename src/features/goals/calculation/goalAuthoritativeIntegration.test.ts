import { describe, expect, it } from "vitest";

import type {
  GoalProgressRecord,
  GoalProgressRecordRevision,
} from "@/types/goalProgress";

import {
  executeGoalProgressMutation,
} from "../mutations/goalProgressMutation";

import {
  createProgressHistoryFixture,
  createMeasurementRevision,
  createSetValueOperation,
} from "../testing/measurementCompatibilityFixtures";

import {
  rebuildGoalProjection,
} from "./goalProjectionRebuilding";

import {
  validateGoalProjectionConsistency,
} from "./goalProjectionConsistency";

import type {
  GoalProgressRecalculationInput,
} from "./goalProgressRecalculation";

/* =========================================================
   Authoritative integration fixtures
   ========================================================= */

const CALCULATED_AT = "2026-12-09T12:00:00Z";

function createAuthoritativeHistory() {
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

type AuthoritativeHistory =
  ReturnType<typeof createAuthoritativeHistory>;

type MutationType =
  "correct" | "void" | "restore";

function createRecalculationInput(
  history: AuthoritativeHistory,
): GoalProgressRecalculationInput {
  return {
    reconstruction: history,
  };
}

function requireRebuiltProjection(
  history: AuthoritativeHistory,
) {
  const result = rebuildGoalProjection({
    recalculation:
      createRecalculationInput(history),

    calculatedAt: CALCULATED_AT,
  });

  expect(result.status).toBe("success");

  if (result.status !== "success") {
    throw new Error(
      "Projection rebuilding failed: " +
        result.errorCode,
    );
  }

  return result;
}

function requireVerifiedProjection(
  history: AuthoritativeHistory,
) {
  const rebuilt =
    requireRebuiltProjection(history);

  const verified =
    validateGoalProjectionConsistency({
      projection: rebuilt.projection,
      recalculation:
        createRecalculationInput(history),
    });

  expect(verified.status).toBe("success");

  if (verified.status !== "success") {
    throw new Error(
      "Projection verification failed: " +
        verified.errorCode,
    );
  }

  expect(verified.projection)
    .toEqual(rebuilt.projection);

  expect(verified.recalculation.state)
    .toEqual(rebuilt.recalculation.state);

  return rebuilt;
}

function createMutationInput(
  history: AuthoritativeHistory,
  type: MutationType,
  mutationNumber: number,
  correctedValue = 75,
) {
  const record = history.records[0];

  return {
    ...history,

    type,

    input: {
      goalId: history.context.goalId,
      recordId: record.id,

      operationId:
        "integration-operation-" +
        mutationNumber,

      expectation: {
        measurementRevision:
          history.context.measurementRevision,

        historyVersion:
          history.context.historyVersion,

        recordVersion: record.version,
      },

      ...(type === "correct"
        ? {
            correctedOperation:
              createSetValueOperation({
                value: correctedValue,
              }),
          }
        : {}),
    },

    metadata: {
      revisionId:
        "integration-revision-" +
        mutationNumber,

      timestamp:
        "2026-12-08T10:00:" +
        String(mutationNumber).padStart(2, "0") +
        "Z",
    },
  };
}

function applyAuthoritativeMutation(
  history: AuthoritativeHistory,
  type: MutationType,
  mutationNumber: number,
  correctedValue = 75,
) {
  const result = executeGoalProgressMutation(
    createMutationInput(
      history,
      type,
      mutationNumber,
      correctedValue,
    ),
  );

  expect(result.status).toBe("success");

  if (result.status !== "success") {
    throw new Error(
      "Mutation failed: " + result.errorCode,
    );
  }

  const records: GoalProgressRecord[] =
    history.records.map((record) =>
      record.id === result.record.id
        ? result.record
        : record,
    );

  const revisions: GoalProgressRecordRevision[] =
    [
      ...history.revisions,
      result.revision,
    ];

  const nextHistory: AuthoritativeHistory = {
    ...history,

    context: {
      ...history.context,
      historyVersion: result.historyVersion,
    },

    records,
    revisions,
  };

  return {
    mutation: result,
    history: nextHistory,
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
   Initial authoritative projection
   ========================================================= */

describe("initial authoritative integration", () => {
  it("rebuilds and verifies the initial projection", () => {
    const history =
      createAuthoritativeHistory();

    const result =
      requireVerifiedProjection(history);

    expect(result.projection).toMatchObject({
      status: "ready",
      goalId: history.context.goalId,
      measurementRevision: 1,
      historyVersion: 10,

      state: {
        type: "numerical",
        mode: "increase",
        currentValue: 50,
      },

      latestEffectiveRecordId:
        history.records[0].id,

      calculatedAt: CALCULATED_AT,
    });
  });

  it("rebuilds an empty authoritative history", () => {
    const history = {
      ...createAuthoritativeHistory(),
      records: [],
      revisions: [],
    };

    const result =
      requireVerifiedProjection(history);

    expect(result.projection).toMatchObject({
      state: {
        currentValue: 0,
      },
      latestEffectiveRecordId: null,
    });
  });
});

/* =========================================================
   Continuous authoritative mutation lifecycle
   ========================================================= */

describe("authoritative mutation lifecycle integration", () => {
  const stages = [
    {
      type: "correct",
      value: 75,
      expectedValue: 75,
      expectedStatus: "effective",
    },
    {
      type: "void",
      value: 75,
      expectedValue: 0,
      expectedStatus: "voided",
    },
    {
      type: "restore",
      value: 75,
      expectedValue: 75,
      expectedStatus: "effective",
    },
    {
      type: "correct",
      value: 90,
      expectedValue: 90,
      expectedStatus: "effective",
    },
  ] as const;

  it("rebuilds and verifies every mutation in a continuous lifecycle", () => {
    let history =
      createAuthoritativeHistory();

    let previous =
      requireVerifiedProjection(history);

    for (const [index, stage] of stages.entries()) {
      const result =
        applyAuthoritativeMutation(
          history,
          stage.type,
          index + 1,
          stage.value,
        );

      history = result.history;

      expect(result.mutation).toMatchObject({
        status: "success",
        previousHistoryVersion: 10 + index,
        historyVersion: 11 + index,

        record: {
          version: index + 2,
          currentRevision: index + 2,
          status: stage.expectedStatus,
        },

        replay: {
          finalState: {
            currentValue: stage.expectedValue,
          },
        },
      });

      const stale =
        validateGoalProjectionConsistency({
          projection: previous.projection,
          recalculation:
            createRecalculationInput(history),
        });

      expect(stale).toMatchObject({
        status: "error",
        errorCode: "history_version_mismatch",
      });

      expect(stale)
        .not.toHaveProperty("projection");

      const rebuilt =
        requireVerifiedProjection(history);

      expect(rebuilt.projection).toMatchObject({
        historyVersion: 11 + index,

        state: {
          currentValue: stage.expectedValue,
        },

        latestEffectiveRecordId:
          stage.expectedStatus === "voided"
            ? null
            : history.records[0].id,
      });

      expect(rebuilt.recalculation.state)
        .toEqual(result.mutation.replay.finalState);

      expect(history.revisions)
        .toHaveLength(index + 2);

      previous = rebuilt;
    }

    expect(history.context.historyVersion)
      .toBe(14);

    expect(history.records[0].version)
      .toBe(5);

    expect(
      history.revisions.map(
        (revision) => revision.revisionType,
      ),
    ).toEqual([
      "original",
      "correction",
      "void",
      "restore",
      "correction",
    ]);
  });

  it("preserves all earlier immutable revisions", () => {
    let history =
      createAuthoritativeHistory();

    for (const [index, stage] of stages.entries()) {
      const previousRevisions =
        structuredClone(history.revisions);

      const result =
        applyAuthoritativeMutation(
          history,
          stage.type,
          index + 1,
          stage.value,
        );

      expect(
        result.history.revisions.slice(0, -1),
      ).toEqual(previousRevisions);

      expect(history.revisions)
        .toEqual(previousRevisions);

      history = result.history;
    }
  });

  it("rejects a stale mutation after advancing authoritative history", () => {
    const history =
      createAuthoritativeHistory();

    const staleRequest =
      createMutationInput(
        history,
        "correct",
        1,
      );

    const corrected =
      applyAuthoritativeMutation(
        history,
        "correct",
        1,
      );

    const result =
      executeGoalProgressMutation({
        ...staleRequest,
        ...corrected.history,
      });

    expect(result).toMatchObject({
      status: "error",
      errorCode: "history_version_conflict",
    });

    expect(result)
      .not.toHaveProperty("record");

    expect(result)
      .not.toHaveProperty("revision");

    expect(result)
      .not.toHaveProperty("replay");

    expect(
      requireVerifiedProjection(
        corrected.history,
      ).projection.state,
    ).toMatchObject({
      currentValue: 75,
    });
  });
});

/* =========================================================
   Immutability and determinism
   ========================================================= */

describe("authoritative integration safeguards", () => {
  it("preserves frozen authoritative history across the complete pipeline", () => {
    const history =
      createAuthoritativeHistory();

    const snapshot =
      structuredClone(history);

    deepFreeze(history);

    const initial =
      requireVerifiedProjection(history);

    const corrected =
      applyAuthoritativeMutation(
        history,
        "correct",
        1,
      );

    deepFreeze(corrected.history);

    const rebuilt =
      requireVerifiedProjection(
        corrected.history,
      );

    expect(history).toEqual(snapshot);

    expect(initial.projection.state)
      .toMatchObject({
        currentValue: 50,
      });

    expect(rebuilt.projection.state)
      .toMatchObject({
        currentValue: 75,
      });
  });

  it("produces deterministic mutation and projection results", () => {
    const history =
      createAuthoritativeHistory();

    const first =
      applyAuthoritativeMutation(
        history,
        "correct",
        1,
      );

    const second =
      applyAuthoritativeMutation(
        history,
        "correct",
        1,
      );

    expect(first).toEqual(second);

    expect(
      requireVerifiedProjection(first.history),
    ).toEqual(
      requireVerifiedProjection(second.history),
    );
  });

  it("returns independent projection and replay states", () => {
    const history =
      createAuthoritativeHistory();

    const result =
      requireVerifiedProjection(history);

    expect(result.projection.state)
      .not.toBe(result.recalculation.state);

    expect(result.projection.state)
      .not.toBe(
        result.recalculation.reconstruction.state,
      );

    expect(result.projection.state)
      .not.toBe(
        result.recalculation.reconstruction.replay
          .finalState,
      );
  });
});

/* =========================================================
   Converted transition integration
   ========================================================= */

import {
  toPublicGoalProgress,
} from "./goalExactProgress";

function createConvertedHistory(
  numerator = 2,
  denominator = 1,
  roundingMode:
    "reject" | "half_up" | "toward_zero" = "reject",
): AuthoritativeHistory {
  const history =
    createAuthoritativeHistory();

  return {
    ...history,

    context: {
      ...history.context,
      measurementRevision: 2,
    },

    measurementRevisions: [
      ...history.measurementRevisions,

      createMeasurementRevision({
        revision: 2,

        transition: {
          type: "converted",
          sourceRevision: 1,
          numerator,
          denominator,
          roundingMode,
        },
      }),
    ],
  };
}

describe("Converted transition integration", () => {
  it.each([
    [1, 1, 50],
    [2, 1, 100],
    [3, 1, 150],
    [1, 2, 25],
    [3, 2, 75],
  ])(
    "rebuilds converted state using ratio %s / %s",
    (numerator, denominator, expectedValue) => {
      const history =
        createConvertedHistory(
          numerator,
          denominator,
        );

      const result =
        requireVerifiedProjection(history);

      expect(result.projection).toMatchObject({
        measurementRevision: 2,
        historyVersion: 10,

        state: {
          type: "numerical",
          mode: "increase",
          currentValue: expectedValue,
        },

        latestEffectiveRecordId:
          history.records[0].id,
      });

      expect(
        toPublicGoalProgress(
          result.recalculation.calculation.progress,
        ),
      ).toMatchObject({
        status: "available",
        rawPercentage: expectedValue,
      });
    },
  );

  it.each([
    [0, 0],
    [25, 50],
    [75, 150],
    [100, 200],
    [-25, -50],
  ])(
    "propagates historical correction %s through conversion",
    (correctedValue, expectedValue) => {
      const history =
        createConvertedHistory();

      const corrected =
        applyAuthoritativeMutation(
          history,
          "correct",
          1,
          correctedValue,
        );

      const rebuilt =
        requireVerifiedProjection(
          corrected.history,
        );

      expect(corrected.mutation.record)
        .toMatchObject({
          measurementRevision: 1,
          version: 2,
        });

      expect(rebuilt.projection)
        .toMatchObject({
          measurementRevision: 2,
          historyVersion: 11,

          state: {
            currentValue: expectedValue,
          },
        });

      expect(rebuilt.recalculation.state)
        .toEqual(
          corrected.mutation.replay.finalState,
        );
    },
  );

  it("propagates a complete mutation lifecycle through conversion", () => {
    let history =
      createConvertedHistory();

    const stages = [
      ["correct", 75, 150],
      ["void", 75, 0],
      ["restore", 75, 150],
      ["correct", 90, 180],
    ] as const;

    for (const [index, stage] of stages.entries()) {
      const [type, value, expectedValue] = stage;

      const previous =
        requireVerifiedProjection(history);

      const mutation =
        applyAuthoritativeMutation(
          history,
          type,
          index + 1,
          value,
        );

      history = mutation.history;

      const rebuilt =
        requireVerifiedProjection(history);

      expect(rebuilt.projection)
        .toMatchObject({
          measurementRevision: 2,
          historyVersion: 11 + index,

          state: {
            currentValue: expectedValue,
          },

          latestEffectiveRecordId:
            type === "void"
              ? null
              : history.records[0].id,
        });

      expect(
        validateGoalProjectionConsistency({
          projection: previous.projection,

          recalculation:
            createRecalculationInput(history),
        }),
      ).toMatchObject({
        status: "error",
        errorCode: "history_version_mismatch",
      });
    }
  });

  it.each([
    ["half_up", 38],
    ["toward_zero", 37],
  ] as const)(
    "rebuilds corrected fractional conversion using %s",
    (roundingMode, expectedValue) => {
      const history =
        createConvertedHistory(
          1,
          2,
          roundingMode,
        );

      const corrected =
        applyAuthoritativeMutation(
          history,
          "correct",
          1,
          75,
        );

      const rebuilt =
        requireVerifiedProjection(
          corrected.history,
        );

      expect(rebuilt.projection.state)
        .toMatchObject({
          currentValue: expectedValue,
        });

      expect(rebuilt.recalculation.state)
        .toEqual(
          corrected.mutation.replay.finalState,
        );
    },
  );

  it("preserves the verified projection after a rejected fractional correction", () => {
    const history =
      createConvertedHistory(1, 2);

    const original =
      structuredClone(history);

    const before =
      requireVerifiedProjection(history);

    deepFreeze(history);

    const rejected =
      executeGoalProgressMutation(
        createMutationInput(
          history,
          "correct",
          1,
          75,
        ),
      );

    expect(rejected).toMatchObject({
      status: "error",
      errorCode: "candidate_replay_failure",

      cause: {
        errorCode: "transition_failure",
        measurementRevision: 2,
        transitionErrorCode: "rounding_required",
      },
    });

    expect(rejected)
      .not.toHaveProperty("record");

    expect(rejected)
      .not.toHaveProperty("revision");

    expect(rejected)
      .not.toHaveProperty("replay");

    expect(history).toEqual(original);

    expect(
      requireVerifiedProjection(history)
        .projection,
    ).toEqual(before.projection);
  });

  it("preserves authoritative history after conversion overflow", () => {
    const history =
      createConvertedHistory();

    const before =
      requireVerifiedProjection(history);

    const original =
      structuredClone(history);

    const rejected =
      executeGoalProgressMutation(
        createMutationInput(
          history,
          "correct",
          1,
          1_000_000_000_000,
        ),
      );

    expect(rejected).toMatchObject({
      status: "error",
      errorCode: "candidate_replay_failure",

      cause: {
        errorCode: "transition_failure",
        measurementRevision: 2,
      },
    });

    expect(rejected)
      .not.toHaveProperty("record");

    expect(rejected)
      .not.toHaveProperty("revision");

    expect(history).toEqual(original);

    expect(
      requireVerifiedProjection(history)
        .projection,
    ).toEqual(before.projection);
  });

  it("reconstructs chained converted revisions", () => {
    const history =
      createConvertedHistory();

    const chained: AuthoritativeHistory = {
      ...history,

      context: {
        ...history.context,
        measurementRevision: 3,
      },

      measurementRevisions: [
        ...history.measurementRevisions,

        createMeasurementRevision({
          revision: 3,

          transition: {
            type: "converted",
            sourceRevision: 2,
            numerator: 3,
            denominator: 1,
            roundingMode: "reject",
          },
        }),
      ],
    };

    const before =
      requireVerifiedProjection(chained);

    expect(before.projection.state)
      .toMatchObject({
        currentValue: 300,
      });

    const corrected =
      applyAuthoritativeMutation(
        chained,
        "correct",
        1,
        75,
      );

    const rebuilt =
      requireVerifiedProjection(
        corrected.history,
      );

    expect(rebuilt.projection)
      .toMatchObject({
        measurementRevision: 3,
        historyVersion: 11,

        state: {
          currentValue: 450,
        },
      });
  });
});

/* =========================================================
   Derived transition integration
   ========================================================= */

import {
  createHybridIncreaseConfiguration,
  createMeasurementAllocation,
} from "../testing/measurementCompatibilityFixtures";

import {
  createStructuralRevision,
} from "../testing/revisionIntegrityFixtures";

function createDerivedHistory(
  firstComplete = true,
  secondComplete = false,
) {
  const history =
    createAuthoritativeHistory();

  const configuration =
    createHybridIncreaseConfiguration();

  const allocation =
    createMeasurementAllocation(configuration);

  if (allocation === undefined) {
    throw new Error(
      "Expected hybrid milestone allocation.",
    );
  }

  const structuralRevision =
    createStructuralRevision({
      structuralVersion: 1,

      milestones: [
        {
          milestoneId: "milestone-1",
          dependencyIds: [],
          isApplicable: true,
          isArchived: false,
        },
        {
          milestoneId: "milestone-2",
          dependencyIds: [],
          isApplicable: true,
          isArchived: false,
        },
      ],

      milestoneAllocation: allocation,
    });

  const completionEvidence = [
    {
      milestoneId: "milestone-1",
      isComplete: firstComplete,
    },
    {
      milestoneId: "milestone-2",
      isComplete: secondComplete,
    },
  ];

  return {
    ...history,

    context: {
      ...history.context,
      measurementRevision: 2,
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
        structuralRevision,
        completionEvidence,
      },
    ],
  };
}

type DerivedHistory =
  ReturnType<typeof createDerivedHistory>;

function createDerivedRecalculationInput(
  history: DerivedHistory,

  firstComplete = true,
  secondComplete = false,
): GoalProgressRecalculationInput {
  return {
    reconstruction: history,

    milestoneEvidence: {
      structuralRevision:
        history.derivationEvidence[0]
          .structuralRevision,

      completionEvidence: [
        {
          milestoneId: "milestone-1",
          isComplete: firstComplete,
        },
        {
          milestoneId: "milestone-2",
          isComplete: secondComplete,
        },
      ],
    },
  };
}

function requireDerivedProjection(
  history: DerivedHistory,

  firstComplete = true,
  secondComplete = false,
) {
  const recalculation =
    createDerivedRecalculationInput(
      history,
      firstComplete,
      secondComplete,
    );

  const rebuilt =
    rebuildGoalProjection({
      recalculation,
      calculatedAt: CALCULATED_AT,
    });

  expect(rebuilt.status).toBe("success");

  if (rebuilt.status !== "success") {
    throw new Error(
      "Derived rebuilding failed: " +
        rebuilt.errorCode,
    );
  }

  const verified =
    validateGoalProjectionConsistency({
      projection: rebuilt.projection,
      recalculation,
    });

  expect(verified.status).toBe("success");

  if (verified.status !== "success") {
    throw new Error(
      "Derived verification failed: " +
        verified.errorCode,
    );
  }

  expect(verified.projection)
    .toEqual(rebuilt.projection);

  return rebuilt;
}

function applyDerivedMutation(
  history: DerivedHistory,

  type: MutationType,

  mutationNumber: number,

  correctedValue = 75,
) {
  const result =
    applyAuthoritativeMutation(
      history,
      type,
      mutationNumber,
      correctedValue,
    );

  return {
    mutation: result.mutation,

    history: {
      ...result.history,

      derivationEvidence:
        history.derivationEvidence,
    },
  };
}

describe("Derived transition integration", () => {
  it("rebuilds a derived hybrid projection", () => {
    const history =
      createDerivedHistory();

    const result =
      requireDerivedProjection(history);

    expect(result.projection)
      .toMatchObject({
        measurementRevision: 2,
        historyVersion: 10,

        state: {
          type: "hybrid",

          milestoneComponent: {
            applicableMilestoneCount: 2,
            completedMilestoneCount: 1,
            completedWeight: null,
          },

          secondaryComponent: {
            type: "numerical",
            mode: "increase",
            currentValue: 50,
          },
        },

        latestEffectiveRecordId:
          history.records[0].id,
      });

    expect(
      toPublicGoalProgress(
        result.recalculation.calculation.progress,
      ),
    ).toMatchObject({
      status: "available",
      rawPercentage: 50,
    });
  });

  it.each([
    [false, false, 0, 25],
    [true, false, 1, 50],
    [false, true, 1, 50],
    [true, true, 2, 75],
  ] as const)(
    "uses current milestone completion %s / %s",
    (
      firstComplete,
      secondComplete,
      expectedCount,
      expectedPercentage,
    ) => {
      const history =
        createDerivedHistory();

      const result =
        requireDerivedProjection(
          history,
          firstComplete,
          secondComplete,
        );

      expect(result.projection.state)
        .toMatchObject({
          type: "hybrid",

          milestoneComponent: {
            completedMilestoneCount:
              expectedCount,
          },

          secondaryComponent: {
            currentValue: 50,
          },
        });

      expect(
        toPublicGoalProgress(
          result.recalculation.calculation.progress,
        ),
      ).toMatchObject({
        status: "available",
        rawPercentage: expectedPercentage,
      });

      expect(
        result.recalculation.reconstruction.state,
      ).toMatchObject({
        milestoneComponent: {
          completedMilestoneCount: 1,
        },
      });
    },
  );

  it.each([
    [0, 25],
    [25, 37.5],
    [50, 50],
    [75, 62.5],
    [100, 75],
  ])(
    "propagates corrected secondary value %s",
    (correctedValue, expectedPercentage) => {
      const history =
        createDerivedHistory();

      const corrected =
        applyDerivedMutation(
          history,
          "correct",
          1,
          correctedValue,
        );

      const result =
        requireDerivedProjection(
          corrected.history,
        );

      expect(result.projection)
        .toMatchObject({
          measurementRevision: 2,
          historyVersion: 11,

          state: {
            type: "hybrid",

            milestoneComponent: {
              completedMilestoneCount: 1,
            },

            secondaryComponent: {
              currentValue: correctedValue,
            },
          },
        });

      expect(
        toPublicGoalProgress(
          result.recalculation.calculation.progress,
        ),
      ).toMatchObject({
        status: "available",
        rawPercentage: expectedPercentage,
      });
    },
  );

  it("propagates voiding and restoration through derivation", () => {
    const initial =
      createDerivedHistory();

    const voided =
      applyDerivedMutation(
        initial,
        "void",
        1,
      );

    const voidedProjection =
      requireDerivedProjection(
        voided.history,
      );

    expect(voidedProjection.projection)
      .toMatchObject({
        latestEffectiveRecordId: null,

        state: {
          milestoneComponent: {
            completedMilestoneCount: 1,
          },

          secondaryComponent: {
            currentValue: 0,
          },
        },
      });

    const restored =
      applyDerivedMutation(
        voided.history,
        "restore",
        2,
      );

    const restoredProjection =
      requireDerivedProjection(
        restored.history,
      );

    expect(restoredProjection.projection)
      .toMatchObject({
        historyVersion: 12,

        latestEffectiveRecordId:
          initial.records[0].id,

        state: {
          milestoneComponent: {
            completedMilestoneCount: 1,
          },

          secondaryComponent: {
            currentValue: 50,
          },
        },
      });
  });

  it("keeps historical and current milestone evidence independent", () => {
    const history =
      createDerivedHistory(true, false);

    const corrected =
      applyDerivedMutation(
        history,
        "correct",
        1,
        75,
      );

    const result =
      requireDerivedProjection(
        corrected.history,
        true,
        true,
      );

    expect(corrected.mutation.replay.finalState)
      .toMatchObject({
        milestoneComponent: {
          completedMilestoneCount: 1,
        },

        secondaryComponent: {
          currentValue: 75,
        },
      });

    expect(result.projection.state)
      .toMatchObject({
        milestoneComponent: {
          completedMilestoneCount: 2,
        },

        secondaryComponent: {
          currentValue: 75,
        },
      });

    expect(
      toPublicGoalProgress(
        result.recalculation.calculation.progress,
      ),
    ).toMatchObject({
      status: "available",
      rawPercentage: 87.5,
    });
  });

  it("rejects missing historical derivation evidence", () => {
    const history =
      createDerivedHistory();

    const result =
      rebuildGoalProjection({
        calculatedAt: CALCULATED_AT,

        recalculation: {
          ...createDerivedRecalculationInput(history),

          reconstruction: {
            ...history,
            derivationEvidence: [],
          },
        },
      });

    expect(result).toMatchObject({
      status: "error",
      errorCode: "recalculation_failure",

      cause: {
        errorCode: "reconstruction_failure",

        cause: {
          errorCode: "history_replay_failure",

          cause: {
            errorCode: "missing_derivation_evidence",
          },
        },
      },
    });

    expect(result)
      .not.toHaveProperty("projection");
  });

  it("rejects missing current milestone evidence", () => {
    const history =
      createDerivedHistory();

    const result =
      rebuildGoalProjection({
        calculatedAt: CALCULATED_AT,

        recalculation: {
          reconstruction: history,
        },
      });

    expect(result).toMatchObject({
      status: "error",
      errorCode: "recalculation_failure",

      cause: {
        errorCode: "missing_milestone_evidence",
      },
    });

    expect(result)
      .not.toHaveProperty("projection");
  });

  it("detects changed milestone completion despite unchanged supplied versions", () => {
    const history =
      createDerivedHistory();

    const original =
      requireDerivedProjection(history);

    const result =
      validateGoalProjectionConsistency({
        projection: original.projection,

        recalculation:
          createDerivedRecalculationInput(
            history,
            true,
            true,
          ),
      });

    expect(result).toMatchObject({
      status: "error",
      errorCode: "measurement_state_mismatch",
    });
  });

  it("preserves frozen historical derivation evidence", () => {
    const history =
      createDerivedHistory();

    const original =
      structuredClone(history);

    deepFreeze(history);

    const corrected =
      applyDerivedMutation(
        history,
        "correct",
        1,
        75,
      );

    requireDerivedProjection(
      corrected.history,
      true,
      true,
    );

    expect(history).toEqual(original);
  });
});

/* =========================================================
   Cross-revision ordering integration
   ========================================================= */

function createCrossRevisionHistory(
  reverse = false,
): AuthoritativeHistory {
  const history =
    createConvertedHistory();

  const second =
    createProgressHistoryFixture(
      [],
      {
        id: "cross-revision-original",
        recordId: "cross-revision-record",
        operationId: "cross-revision-operation",

        measurementRevision: 2,
        effectiveDateKey: "2026-12-06",

        operation:
          createSetValueOperation({
            value: 80,
          }),
      },
      {
        sequence: 2,
      },
    );

  const records = [
    ...history.records,
    second.record,
  ];

  const revisions = [
    ...history.revisions,
    ...second.revisions,
  ];

  return {
    ...history,

    records:
      reverse
        ? records.reverse()
        : records,

    revisions:
      reverse
        ? revisions.reverse()
        : revisions,

    measurementRevisions:
      reverse
        ? [...history.measurementRevisions].reverse()
        : history.measurementRevisions,
  };
}

describe("Cross-revision ordering integration", () => {
  it("prioritizes measurement revision over effective date", () => {
    const history =
      createCrossRevisionHistory();

    const result =
      requireVerifiedProjection(history);

    expect(result.projection)
      .toMatchObject({
        measurementRevision: 2,

        state: {
          currentValue: 80,
        },

        latestEffectiveRecordId:
          "cross-revision-record",
      });
  });

  it("rebuilds independently of collection ordering", () => {
    const forward =
      requireVerifiedProjection(
        createCrossRevisionHistory(),
      );

    const reversed =
      requireVerifiedProjection(
        createCrossRevisionHistory(true),
      );

    expect(reversed.projection)
      .toEqual(forward.projection);
  });

  it("preserves later progress after correcting earlier progress", () => {
    const history =
      createCrossRevisionHistory();

    const corrected =
      applyAuthoritativeMutation(
        history,
        "correct",
        1,
        95,
      );

    const result =
      requireVerifiedProjection(
        corrected.history,
      );

    expect(corrected.mutation.record)
      .toMatchObject({
        measurementRevision: 1,

        operation: {
          type: "set_value",
          value: 95,
        },
      });

    expect(result.projection)
      .toMatchObject({
        historyVersion: 11,

        state: {
          currentValue: 80,
        },

        latestEffectiveRecordId:
          "cross-revision-record",
      });
  });

  it("preserves later progress after voiding earlier progress", () => {
    const history =
      createCrossRevisionHistory();

    const voided =
      applyAuthoritativeMutation(
        history,
        "void",
        1,
      );

    const result =
      requireVerifiedProjection(
        voided.history,
      );

    expect(result.projection)
      .toMatchObject({
        state: {
          currentValue: 80,
        },

        latestEffectiveRecordId:
          "cross-revision-record",
      });
  });

  it("reconstructs converted progress after voiding the later record", () => {
    const history =
      createCrossRevisionHistory(true);

    const voided =
      applyAuthoritativeMutation(
        history,
        "void",
        1,
      );

    const result =
      requireVerifiedProjection(
        voided.history,
      );

    expect(voided.mutation.record)
      .toMatchObject({
        id: "cross-revision-record",
        measurementRevision: 2,
        status: "voided",
      });

    expect(result.projection)
      .toMatchObject({
        state: {
          currentValue: 100,
        },

        latestEffectiveRecordId:
          "record-1",
      });
  });

  it("restores later progress after restoring its record", () => {
    const history =
      createCrossRevisionHistory(true);

    const voided =
      applyAuthoritativeMutation(
        history,
        "void",
        1,
      );

    const restored =
      applyAuthoritativeMutation(
        voided.history,
        "restore",
        2,
      );

    const result =
      requireVerifiedProjection(
        restored.history,
      );

    expect(result.projection)
      .toMatchObject({
        historyVersion: 12,

        state: {
          currentValue: 80,
        },

        latestEffectiveRecordId:
          "cross-revision-record",
      });
  });

  it("rejects a stale projection even when its measurement state remains unchanged", () => {
    const history =
      createCrossRevisionHistory();

    const before =
      requireVerifiedProjection(history);

    const corrected =
      applyAuthoritativeMutation(
        history,
        "correct",
        1,
        95,
      );

    const after =
      requireVerifiedProjection(
        corrected.history,
      );

    expect(after.projection.state)
      .toEqual(before.projection.state);

    expect(
      validateGoalProjectionConsistency({
        projection: before.projection,

        recalculation:
          createRecalculationInput(
            corrected.history,
          ),
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "history_version_mismatch",
    });
  });
});

/* =========================================================
   Stale projection recovery integration
   ========================================================= */

describe("Stale projection recovery integration", () => {
  it("rejects projections from previous measurement revisions", () => {
    const original =
      createAuthoritativeHistory();

    const projection =
      requireVerifiedProjection(original);

    const converted =
      createConvertedHistory();

    expect(
      validateGoalProjectionConsistency({
        projection: projection.projection,

        recalculation:
          createRecalculationInput(converted),
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "measurement_revision_mismatch",
    });

    expect(
      requireVerifiedProjection(converted)
        .projection.state,
    ).toMatchObject({
      currentValue: 100,
    });
  });

  it("recovers from a corrupted measurement aggregate", () => {
    const history =
      createAuthoritativeHistory();

    const original =
      requireVerifiedProjection(history);

    const corrupted = {
      ...original.projection,

      state: {
        type: "numerical",
        mode: "increase",
        currentValue: 999,
      },
    };

    expect(
      validateGoalProjectionConsistency({
        projection: corrupted,

        recalculation:
          createRecalculationInput(history),
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "measurement_state_mismatch",
    });

    expect(
      requireVerifiedProjection(history)
        .projection,
    ).toEqual(original.projection);
  });

  it("recovers from an incorrect latest effective record", () => {
    const history =
      createCrossRevisionHistory();

    const original =
      requireVerifiedProjection(history);

    expect(
      validateGoalProjectionConsistency({
        projection: {
          ...original.projection,
          latestEffectiveRecordId: "record-1",
        },

        recalculation:
          createRecalculationInput(history),
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "latest_effective_record_mismatch",
    });

    expect(
      requireVerifiedProjection(history)
        .projection,
    ).toEqual(original.projection);
  });

  it("recovers from a pending projection", () => {
    const history =
      createAuthoritativeHistory();

    const original =
      requireVerifiedProjection(history);

    const pending = {
      status: "pending",

      goalId: history.context.goalId,

      measurementRevision:
        history.context.measurementRevision,

      historyVersion:
        history.context.historyVersion,

      operationId: "pending-integration-operation",

      lastVerifiedProjection:
        original.projection,
    };

    expect(
      validateGoalProjectionConsistency({
        projection: pending,

        recalculation:
          createRecalculationInput(history),
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "projection_not_ready",
    });

    expect(
      requireVerifiedProjection(history)
        .projection,
    ).toEqual(original.projection);
  });

  it("recovers independently of an integrity-error projection", () => {
    const history =
      createAuthoritativeHistory();

    const original =
      requireVerifiedProjection(history);

    const invalid = {
      status: "integrity_error",

      goalId: history.context.goalId,

      measurementRevision:
        history.context.measurementRevision,

      historyVersion:
        history.context.historyVersion,

      errorCode: "measurement_state_mismatch",

      detectedAt: CALCULATED_AT,
    };

    expect(
      validateGoalProjectionConsistency({
        projection: invalid,

        recalculation:
          createRecalculationInput(history),
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "projection_not_ready",
    });

    expect(
      requireVerifiedProjection(history)
        .projection,
    ).toEqual(original.projection);
  });

  it("recovers after multiple successive historical mutations", () => {
    const history =
      createAuthoritativeHistory();

    const original =
      requireVerifiedProjection(history);

    const corrected =
      applyAuthoritativeMutation(
        history,
        "correct",
        1,
        75,
      );

    const voided =
      applyAuthoritativeMutation(
        corrected.history,
        "void",
        2,
      );

    const restored =
      applyAuthoritativeMutation(
        voided.history,
        "restore",
        3,
      );

    expect(
      validateGoalProjectionConsistency({
        projection: original.projection,

        recalculation:
          createRecalculationInput(
            restored.history,
          ),
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "history_version_mismatch",
    });

    expect(
      requireVerifiedProjection(restored.history)
        .projection,
    ).toMatchObject({
      historyVersion: 13,

      state: {
        currentValue: 75,
      },

      latestEffectiveRecordId: "record-1",
    });
  });
});

/* =========================================================
   End-to-end authoritative failure propagation
   ========================================================= */

describe("End-to-end authoritative failure propagation", () => {
  const invalidHistories: {
    name: string;
    create: (
      history: AuthoritativeHistory,
    ) => AuthoritativeHistory;
  }[] = [
    {
      name: "missing immutable progress revisions",

      create: (history) => ({
        ...history,
        revisions: [],
      }),
    },

    {
      name: "duplicate authoritative records",

      create: (history) => ({
        ...history,

        records: [
          ...history.records,
          ...history.records,
        ],
      }),
    },

    {
      name: "duplicate immutable revisions",

      create: (history) => ({
        ...history,

        revisions: [
          ...history.revisions,
          ...history.revisions,
        ],
      }),
    },

    {
      name: "foreign record ownership",

      create: (history) => ({
        ...history,

        records: history.records.map(
          (record) => ({
            ...record,
            userId: "foreign-user",
          }),
        ),
      }),
    },

    {
      name: "foreign goal association",

      create: (history) => ({
        ...history,

        records: history.records.map(
          (record) => ({
            ...record,
            goalId: "foreign-goal",
          }),
        ),
      }),
    },

    {
      name: "inconsistent authoritative operation",

      create: (history) => ({
        ...history,

        records: history.records.map(
          (record) => ({
            ...record,

            operation:
              createSetValueOperation({
                value: 999,
              }),
          }),
        ),
      }),
    },

    {
      name: "missing measurement revision history",

      create: (history) => ({
        ...history,
        measurementRevisions: [],
      }),
    },

    {
      name: "conflicting measurement revision context",

      create: (history) => ({
        ...history,

        context: {
          ...history.context,
          measurementRevision: 2,
        },
      }),
    },
  ];

  it.each(invalidHistories)(
    "rejects $name throughout the pipeline",
    ({ create }) => {
      const history =
        createAuthoritativeHistory();

      const original =
        requireVerifiedProjection(history);

      const invalid = create(history);

      const snapshot =
        structuredClone(invalid);

      deepFreeze(invalid);

      const mutation =
        executeGoalProgressMutation(
          createMutationInput(
            invalid,
            "correct",
            1,
          ),
        );

      expect(mutation.status)
        .toBe("error");

      expect(mutation)
        .not.toHaveProperty("record");

      expect(mutation)
        .not.toHaveProperty("revision");

      expect(mutation)
        .not.toHaveProperty("replay");

      const rebuilding =
        rebuildGoalProjection({
          calculatedAt: CALCULATED_AT,

          recalculation:
            createRecalculationInput(invalid),
        });

      expect(rebuilding).toMatchObject({
        status: "error",
        errorCode: "recalculation_failure",

        cause: {
          errorCode: "reconstruction_failure",
        },
      });

      expect(rebuilding)
        .not.toHaveProperty("projection");

      expect(rebuilding)
        .not.toHaveProperty("recalculation");

      const verification =
        validateGoalProjectionConsistency({
          projection: original.projection,

          recalculation:
            createRecalculationInput(invalid),
        });

      expect(verification).toMatchObject({
        status: "error",
        errorCode: "recalculation_failure",

        cause: {
          errorCode: "reconstruction_failure",
        },
      });

      expect(verification)
        .not.toHaveProperty("projection");

      expect(invalid).toEqual(snapshot);

      expect(
        requireVerifiedProjection(history)
          .projection,
      ).toEqual(original.projection);
    },
  );

  it("rejects reuse of a previously committed mutation operation ID", () => {
    const history =
      createAuthoritativeHistory();

    const corrected =
      applyAuthoritativeMutation(
        history,
        "correct",
        1,
      );

    const before =
      requireVerifiedProjection(
        corrected.history,
      );

    const request =
      createMutationInput(
        corrected.history,
        "correct",
        2,
        90,
      );

    const rejected =
      executeGoalProgressMutation({
        ...request,

        input: {
          ...request.input,

          operationId:
            "integration-operation-1",
        },
      });

    expect(rejected).toMatchObject({
      status: "error",
      errorCode: "duplicate_operation_id",
    });

    expect(rejected)
      .not.toHaveProperty("record");

    expect(rejected)
      .not.toHaveProperty("revision");

    expect(
      requireVerifiedProjection(corrected.history)
        .projection,
    ).toEqual(before.projection);
  });

  it("rejects stale record versions despite a current history version", () => {
    const history =
      createAuthoritativeHistory();

    const corrected =
      applyAuthoritativeMutation(
        history,
        "correct",
        1,
      );

    const request =
      createMutationInput(
        corrected.history,
        "correct",
        2,
        90,
      );

    const rejected =
      executeGoalProgressMutation({
        ...request,

        input: {
          ...request.input,

          expectation: {
            ...request.input.expectation,
            recordVersion: 1,
          },
        },
      });

    expect(rejected).toMatchObject({
      status: "error",
      errorCode: "mutation_preparation_failure",
      cause: "record_version_conflict",
    });

    expect(rejected)
      .not.toHaveProperty("record");

    expect(
      requireVerifiedProjection(corrected.history)
        .projection.state,
    ).toMatchObject({
      currentValue: 75,
    });
  });

  it("permits a valid mutation after rejecting an invalid candidate", () => {
    const history =
      createConvertedHistory(1, 2);

    const rejected =
      executeGoalProgressMutation(
        createMutationInput(
          history,
          "correct",
          1,
          75,
        ),
      );

    expect(rejected).toMatchObject({
      status: "error",
      errorCode: "candidate_replay_failure",
    });

    const accepted =
      applyAuthoritativeMutation(
        history,
        "correct",
        1,
        80,
      );

    expect(
      requireVerifiedProjection(accepted.history)
        .projection,
    ).toMatchObject({
      historyVersion: 11,

      state: {
        currentValue: 40,
      },
    });
  });
});

/* =========================================================
   Authoritative history version boundary integration
   ========================================================= */

describe("Authoritative history version boundary integration", () => {
  it.each([
    [11, 2],
    [2, 11],
    [11, 12],
    [100, 2],
  ])(
    "rejects revision history versions %s and %s",
    (firstVersion, secondVersion) => {
      const history =
        createConvertedHistory();

      const invalid: AuthoritativeHistory = {
        ...history,

        measurementRevisions:
          history.measurementRevisions.map(
            (revision) => ({
              ...revision,

              historyVersion:
                revision.revision === 1
                  ? firstVersion
                  : secondVersion,
            }),
          ),
      };

      const snapshot =
        structuredClone(invalid);

      deepFreeze(invalid);

      const mutation =
        executeGoalProgressMutation(
          createMutationInput(
            invalid,
            "correct",
            1,
          ),
        );

      expect(mutation).toMatchObject({
        status: "error",
        errorCode: "history_version_conflict",
      });

      expect(mutation)
        .not.toHaveProperty("record");

      expect(mutation)
        .not.toHaveProperty("revision");

      const rebuilding =
        rebuildGoalProjection({
          calculatedAt: CALCULATED_AT,

          recalculation:
            createRecalculationInput(invalid),
        });

      expect(rebuilding).toMatchObject({
        status: "error",
        errorCode: "recalculation_failure",

        cause: {
          errorCode: "reconstruction_failure",

          cause: {
            errorCode: "history_version_conflict",
          },
        },
      });

      expect(rebuilding)
        .not.toHaveProperty("projection");

      expect(invalid).toEqual(snapshot);
    },
  );

  it("accepts a measurement revision at the authoritative boundary", () => {
    const history =
      createConvertedHistory();

    const valid: AuthoritativeHistory = {
      ...history,

      measurementRevisions:
        history.measurementRevisions.map(
          (revision) => ({
            ...revision,

            historyVersion:
              revision.revision === 2
                ? history.context.historyVersion
                : revision.historyVersion,
          }),
        ),
    };

    const before =
      requireVerifiedProjection(valid);

    expect(before.projection)
      .toMatchObject({
        historyVersion: 10,

        state: {
          currentValue: 100,
        },
      });

    const corrected =
      applyAuthoritativeMutation(
        valid,
        "correct",
        1,
        75,
      );

    expect(
      requireVerifiedProjection(corrected.history)
        .projection,
    ).toMatchObject({
      historyVersion: 11,

      state: {
        currentValue: 150,
      },
    });
  });
});
