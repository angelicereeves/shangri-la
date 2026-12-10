import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  ReadyGoalMeasurementProjection,
} from "@/types/goalMeasurement";

import {
  validateGoalProjectionConsistency,
  type GoalProjectionConsistencyInput,
} from "./goalProjectionConsistency";

import {
  type GoalProgressRecalculationInput,
} from "./goalProgressRecalculation";

import {
  createProgressHistoryFixture,
  createInitialMeasurementRevision,
  createIncreaseConfiguration,
  createSetValueOperation,
} from "../testing/measurementCompatibilityFixtures";

/* =========================================================
   Test fixtures
   ========================================================= */

function createConsistencyInput() {
  const measurementRevision =
    createInitialMeasurementRevision(
      createIncreaseConfiguration(),
    );

  const fixture =
    createProgressHistoryFixture(
      [],
      {
        operation:
          createSetValueOperation({
            value: 50,
          }),
      },
    );

  const recalculation: GoalProgressRecalculationInput = {
    reconstruction: {
      context: {
        userId: measurementRevision.userId,
        goalId: measurementRevision.goalId,

        measurementRevision: 1,
        historyVersion: 10,
      },

      records: [fixture.record],
      revisions: fixture.revisions,

      measurementRevisions: [
        measurementRevision,
      ],
    },
  };

  const projection: ReadyGoalMeasurementProjection = {
    status: "ready",

    goalId: measurementRevision.goalId,

    measurementRevision: 1,
    historyVersion: 10,

    state: {
      type: "numerical",
      mode: "increase",
      currentValue: 50,
    },

    latestEffectiveRecordId:
      fixture.record.id,

    calculatedAt:
      "2026-12-09T12:00:00Z",
  };

  return {
    projection,
    recalculation,
  };
}

function requireConsistentProjection(
  input: GoalProjectionConsistencyInput,
) {
  const result =
    validateGoalProjectionConsistency(input);

  expect(result.status).toBe("success");

  if (result.status !== "success") {
    throw new Error(
      "Unexpected consistency failure: " +
        result.errorCode,
    );
  }

  return result;
}

function expectConsistencyError(
  input: GoalProjectionConsistencyInput,

  errorCode: string,
) {
  const result =
    validateGoalProjectionConsistency(input);

  expect(result).toMatchObject({
    status: "error",
    errorCode,
  });

  expect(result).not.toHaveProperty(
    "projection",
  );

  expect(result).not.toHaveProperty(
    "recalculation",
  );

  return result;
}

/* =========================================================
   Successful consistency verification
   ========================================================= */

describe("successful projection consistency", () => {
  it("verifies an accurate ready projection", () => {
    const input =
      createConsistencyInput();

    const result =
      requireConsistentProjection(input);

    expect(result.projection)
      .toEqual(input.projection);

    expect(result.recalculation.state)
      .toEqual(input.projection.state);
  });

  it("returns independently reconstructed state", () => {
    const input =
      createConsistencyInput();

    const result =
      requireConsistentProjection(input);

    expect(result.recalculation.state)
      .not.toBe(input.projection.state);

    expect(result.recalculation.state)
      .toMatchObject({
        currentValue: 50,
      });
  });

  it("returns an independent projection snapshot", () => {
    const input =
      createConsistencyInput();

    const result =
      requireConsistentProjection(input);

    expect(result.projection)
      .not.toBe(input.projection);

    expect(result.projection.state)
      .not.toBe(input.projection.state);
  });

  it("verifies a projection without progress records", () => {
    const input =
      createConsistencyInput();

    const result =
      requireConsistentProjection({
        projection: {
          ...input.projection,

          state: {
            type: "numerical",
            mode: "increase",
            currentValue: 0,
          },

          latestEffectiveRecordId: null,
        },

        recalculation: {
          ...input.recalculation,

          reconstruction: {
            ...input.recalculation.reconstruction,

            records: [],
            revisions: [],
          },
        },
      });

    expect(result.recalculation.state)
      .toMatchObject({
        currentValue: 0,
      });

    expect(result.projection.latestEffectiveRecordId)
      .toBeNull();
  });
});

/* =========================================================
   Invalid top-level inputs
   ========================================================= */

describe("invalid consistency inputs", () => {
  it.each([
    null,
    undefined,
    true,
    42,
    "",
    [],
  ])("rejects malformed input %j", (input) => {
    expectConsistencyError(
      input as unknown as GoalProjectionConsistencyInput,

      "invalid_consistency_input",
    );
  });

  it("rejects a missing projection", () => {
    const input =
      createConsistencyInput();

    expectConsistencyError(
      {
        recalculation: input.recalculation,
      } as GoalProjectionConsistencyInput,

      "invalid_projection",
    );
  });

  it("rejects missing recalculation evidence", () => {
    const input =
      createConsistencyInput();

    expectConsistencyError(
      {
        projection: input.projection,
      } as GoalProjectionConsistencyInput,

      "recalculation_failure",
    );
  });
});

/* =========================================================
   Projection schema validation
   ========================================================= */

describe("projection schema validation", () => {
  it.each([
    null,
    undefined,
    true,
    42,
    "",
    [],
    {},
  ])("rejects malformed projection %j", (projection) => {
    const input =
      createConsistencyInput();

    expectConsistencyError(
      {
        ...input,
        projection,
      },

      "invalid_projection",
    );
  });

  it.each([
    { status: "unknown" },
    { goalId: "" },
    { goalId: " goal-1 " },
    { measurementRevision: 0 },
    { measurementRevision: -1 },
    { measurementRevision: 1.5 },
    { historyVersion: 0 },
    { historyVersion: -1 },
    { historyVersion: 1.5 },
    { calculatedAt: "not-a-timestamp" },
    { latestEffectiveRecordId: "" },
    { latestEffectiveRecordId: 123 },
    { state: null },
    { state: {} },
    { state: { type: "unknown" } },
    { unexpectedProperty: true },
  ])("rejects invalid projection fields %j", (overrides) => {
    const input =
      createConsistencyInput();

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,
          ...overrides,
        },
      },

      "invalid_projection",
    );
  });

  it("rejects a missing latest effective record field", () => {
    const input =
      createConsistencyInput();

    const projection: Record<string, unknown> = {
      ...input.projection,
    };

    delete projection.latestEffectiveRecordId;

    expectConsistencyError(
      {
        ...input,
        projection,
      },

      "invalid_projection",
    );
  });

  it("rejects a missing calculation timestamp", () => {
    const input =
      createConsistencyInput();

    const projection: Record<string, unknown> = {
      ...input.projection,
    };

    delete projection.calculatedAt;

    expectConsistencyError(
      {
        ...input,
        projection,
      },

      "invalid_projection",
    );
  });
});

/* =========================================================
   Non-ready projections
   ========================================================= */

describe("non-ready projection consistency", () => {
  it.each([
    "pending",
    "recalculating",
    "interrupted",
  ])("rejects %s without a previous projection", (status) => {
    const input =
      createConsistencyInput();

    expectConsistencyError(
      {
        ...input,

        projection: {
          status,

          goalId: input.projection.goalId,

          measurementRevision: 1,
          historyVersion: 10,

          operationId: "recalculation-1",

          lastVerifiedProjection: null,
        },
      },

      "projection_not_ready",
    );
  });

  it.each([
    "pending",
    "recalculating",
    "interrupted",
  ])("rejects %s even with an accurate previous projection", (status) => {
    const input =
      createConsistencyInput();

    expectConsistencyError(
      {
        ...input,

        projection: {
          status,

          goalId: input.projection.goalId,

          measurementRevision: 1,
          historyVersion: 10,

          operationId: "recalculation-1",

          lastVerifiedProjection:
            input.projection,
        },
      },

      "projection_not_ready",
    );
  });

  it.each([
    "pending",
    "recalculating",
    "interrupted",
  ])("rejects %s with an older verified projection", (status) => {
    const input =
      createConsistencyInput();

    expectConsistencyError(
      {
        ...input,

        projection: {
          status,

          goalId: input.projection.goalId,

          measurementRevision: 1,
          historyVersion: 10,

          operationId: "recalculation-1",

          lastVerifiedProjection: {
            ...input.projection,

            historyVersion: 9,
          },
        },
      },

      "projection_not_ready",
    );
  });

  it("rejects a stored integrity-error projection", () => {
    const input =
      createConsistencyInput();

    expectConsistencyError(
      {
        ...input,

        projection: {
          status: "integrity_error",

          goalId: input.projection.goalId,

          measurementRevision: 1,
          historyVersion: 10,

          errorCode: "history_integrity_failure",

          detectedAt:
            "2026-12-09T12:00:00Z",
        },
      },

      "projection_not_ready",
    );
  });

  it.each([
    { goalId: "foreign-goal" },
    { measurementRevision: 2 },
    { historyVersion: 11 },
  ])("rejects invalid previous projection identity or versions %j", (overrides) => {
    const input =
      createConsistencyInput();

    expectConsistencyError(
      {
        ...input,

        projection: {
          status: "pending",

          goalId: input.projection.goalId,

          measurementRevision: 1,
          historyVersion: 10,

          operationId: "recalculation-1",

          lastVerifiedProjection: {
            ...input.projection,
            ...overrides,
          },
        },
      },

      "invalid_projection",
    );
  });
});

/* =========================================================
   Identity and version consistency
   ========================================================= */

describe("projection identity and version consistency", () => {
  it("rejects a projection belonging to another goal", () => {
    const input =
      createConsistencyInput();

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,

          goalId: "foreign-goal",
        },
      },

      "goal_identity_mismatch",
    );
  });

  it("rejects a projection referencing a future measurement revision", () => {
    const input =
      createConsistencyInput();

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,

          measurementRevision: 2,
        },
      },

      "measurement_revision_mismatch",
    );
  });

  it("rejects a stale history version", () => {
    const input =
      createConsistencyInput();

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,

          historyVersion: 9,
        },
      },

      "history_version_mismatch",
    );
  });

  it("rejects a future history version", () => {
    const input =
      createConsistencyInput();

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,

          historyVersion: 11,
        },
      },

      "history_version_mismatch",
    );
  });

  it("prioritizes goal identity over version mismatches", () => {
    const input =
      createConsistencyInput();

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,

          goalId: "foreign-goal",

          measurementRevision: 2,
          historyVersion: 11,
        },
      },

      "goal_identity_mismatch",
    );
  });

  it("prioritizes measurement revision over history version mismatches", () => {
    const input =
      createConsistencyInput();

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,

          measurementRevision: 2,
          historyVersion: 11,
        },
      },

      "measurement_revision_mismatch",
    );
  });

  it("prioritizes history version over state mismatches", () => {
    const input =
      createConsistencyInput();

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,

          historyVersion: 9,

          state: {
            type: "numerical",
            mode: "increase",
            currentValue: 75,
          },
        },
      },

      "history_version_mismatch",
    );
  });
});

/* =========================================================
   Measurement state consistency
   ========================================================= */

describe("basic measurement state consistency", () => {
  it.each([
    0,
    49,
    51,
    100,
    -50,
  ])("rejects an incorrect numerical state %j", (currentValue) => {
    const input =
      createConsistencyInput();

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,

          state: {
            type: "numerical",
            mode: "increase",
            currentValue,
          },
        },
      },

      "measurement_state_mismatch",
    );
  });

  it("rejects a different numerical measurement mode", () => {
    const input =
      createConsistencyInput();

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,

          state: {
            type: "numerical",
            mode: "decrease",
            currentValue: 50,
          },
        },
      },

      "measurement_state_mismatch",
    );
  });

  it("rejects a different measurement type", () => {
    const input =
      createConsistencyInput();

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,

          state: {
            type: "completion",
            isComplete: false,
          },
        },
      },

      "measurement_state_mismatch",
    );
  });

  it("accepts equivalent state with reordered properties", () => {
    const input =
      createConsistencyInput();

    requireConsistentProjection({
      ...input,

      projection: {
        ...input.projection,

        state: {
          currentValue: 50,
          mode: "increase",
          type: "numerical",
        },
      },
    });
  });
});

/* =========================================================
   Latest effective record consistency
   ========================================================= */

describe("basic latest effective record consistency", () => {
  it("rejects an incorrect effective record reference", () => {
    const input =
      createConsistencyInput();

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,

          latestEffectiveRecordId:
            "incorrect-record",
        },
      },

      "latest_effective_record_mismatch",
    );
  });

  it("rejects a null reference when effective history exists", () => {
    const input =
      createConsistencyInput();

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,

          latestEffectiveRecordId: null,
        },
      },

      "latest_effective_record_mismatch",
    );
  });

  it("rejects a record reference when no effective history exists", () => {
    const input =
      createConsistencyInput();

    expectConsistencyError(
      {
        projection: {
          ...input.projection,

          state: {
            type: "numerical",
            mode: "increase",
            currentValue: 0,
          },
        },

        recalculation: {
          ...input.recalculation,

          reconstruction: {
            ...input.recalculation.reconstruction,

            records: [],
            revisions: [],
          },
        },
      },

      "latest_effective_record_mismatch",
    );
  });

  it("prioritizes state mismatches over record reference mismatches", () => {
    const input =
      createConsistencyInput();

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,

          latestEffectiveRecordId: null,

          state: {
            type: "numerical",
            mode: "increase",
            currentValue: 75,
          },
        },
      },

      "measurement_state_mismatch",
    );
  });
});

/* =========================================================
   Authoritative recalculation failure propagation
   ========================================================= */

describe("projection recalculation failure propagation", () => {
  it("rejects malformed reconstruction context", () => {
    const input =
      createConsistencyInput();

    const result =
      expectConsistencyError(
        {
          ...input,

          recalculation: {
            ...input.recalculation,

            reconstruction: {
              ...input.recalculation.reconstruction,

              context: null,
            },
          },
        },

        "recalculation_failure",
      );

    expect(result).toMatchObject({
      cause: {
        errorCode: "reconstruction_failure",

        cause: {
          errorCode: "invalid_context",
        },
      },
    });
  });

  it("rejects incomplete immutable progress history", () => {
    const input =
      createConsistencyInput();

    const result =
      expectConsistencyError(
        {
          ...input,

          recalculation: {
            ...input.recalculation,

            reconstruction: {
              ...input.recalculation.reconstruction,

              revisions: [],
            },
          },
        },

        "recalculation_failure",
      );

    expect(result).toMatchObject({
      cause: {
        errorCode: "reconstruction_failure",

        cause: {
          errorCode: "history_validation_failure",
        },
      },
    });
  });

  it("rejects missing measurement revision history", () => {
    const input =
      createConsistencyInput();

    expectConsistencyError(
      {
        ...input,

        recalculation: {
          ...input.recalculation,

          reconstruction: {
            ...input.recalculation.reconstruction,

            measurementRevisions: [],
          },
        },
      },

      "recalculation_failure",
    );
  });

  it("rejects conflicting authoritative measurement revision", () => {
    const input =
      createConsistencyInput();

    const result =
      expectConsistencyError(
        {
          ...input,

          recalculation: {
            ...input.recalculation,

            reconstruction: {
              ...input.recalculation.reconstruction,

              context: {
                userId: "user-1",
                goalId: "goal-1",

                measurementRevision: 2,
                historyVersion: 10,
              },
            },
          },
        },

        "recalculation_failure",
      );

    expect(result).toMatchObject({
      cause: {
        errorCode: "reconstruction_failure",

        cause: {
          errorCode: "measurement_revision_conflict",
        },
      },
    });
  });

  it("rejects foreign authoritative history", () => {
    const input =
      createConsistencyInput();

    expectConsistencyError(
      {
        ...input,

        recalculation: {
          ...input.recalculation,

          reconstruction: {
            ...input.recalculation.reconstruction,

            context: {
              userId: "foreign-user",
              goalId: "goal-1",

              measurementRevision: 1,
              historyVersion: 10,
            },
          },
        },
      },

      "recalculation_failure",
    );
  });

  it("does not trust a ready projection when history is invalid", () => {
    const input =
      createConsistencyInput();

    expectConsistencyError(
      {
        ...input,

        recalculation: {
          ...input.recalculation,

          reconstruction: {
            ...input.recalculation.reconstruction,

            records: null,
          },
        },
      },

      "recalculation_failure",
    );
  });
});

/* =========================================================
   All measurement configuration consistency
   ========================================================= */

import {
  createAllMeasurementConfigurations,
  createMeasurementAllocation,
} from "../testing/measurementCompatibilityFixtures";

import {
  createStructuralRevision,
} from "../testing/revisionIntegrityFixtures";

import {
  recalculateGoalProgress,
} from "./goalProgressRecalculation";

import type {
  GoalMeasurementConfig,
} from "@/types/goals";

function createConfigurationRecalculation(
  configuration: GoalMeasurementConfig,
): GoalProgressRecalculationInput {
  const revision =
    createInitialMeasurementRevision(configuration);

  const allocation =
    createMeasurementAllocation(configuration);

  const base: GoalProgressRecalculationInput = {
    reconstruction: {
      context: {
        userId: revision.userId,
        goalId: revision.goalId,

        measurementRevision: 1,
        historyVersion: 10,
      },

      records: [],
      revisions: [],
      measurementRevisions: [revision],
    },
  };

  if (configuration.type === "completion") {
    return {
      ...base,
      lifecycleStatus: "completed",
    };
  }

  if (
    configuration.type === "numerical" &&
    configuration.mode === "maintain_range"
  ) {
    return {
      ...base,

      assessmentEvidence: {
        period: {
          startDateKey: "2026-12-01",
          endDateKey: "2026-12-10",
          asOfDateKey: "2026-12-10",
        },

        expectedProgressRecordCount: 0,
      },
    };
  }

  if (
    configuration.type === "milestone" ||
    configuration.type === "hybrid"
  ) {
    if (allocation === undefined) {
      throw new Error(
        "Expected milestone allocation.",
      );
    }

    return {
      ...base,

      milestoneEvidence: {
        structuralRevision:
          createStructuralRevision({
            userId: revision.userId,
            goalId: revision.goalId,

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
    };
  }

  return base;
}

function createProjectionFromRecalculation(
  recalculation: GoalProgressRecalculationInput,
) {
  const result =
    recalculateGoalProgress(recalculation);

  if (result.status !== "success") {
    throw new Error(
      "Unable to prepare projection fixture: " +
        result.errorCode,
    );
  }

  const context =
    result.reconstruction.context;

  const projection: ReadyGoalMeasurementProjection = {
    status: "ready",

    goalId: context.goalId,

    measurementRevision:
      context.measurementRevision,

    historyVersion:
      context.historyVersion,

    state: structuredClone(result.state),

    latestEffectiveRecordId: null,

    calculatedAt:
      "2026-12-09T12:00:00Z",
  };

  return {
    projection,
    recalculation,
  };
}

function reverseStateProperties(
  value: unknown,
): unknown {
  if (
    value === null ||
    typeof value !== "object"
  ) {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value)
      .reverse()
      .map(([key, child]) => [
        key,
        reverseStateProperties(child),
      ]),
  );
}

describe("all measurement configuration consistency", () => {
  const configurations =
    createAllMeasurementConfigurations();

  it("covers all thirteen measurement configurations", () => {
    expect(configurations).toHaveLength(13);
  });

  configurations.forEach((configuration, index) => {
    describe(
      "configuration " +
        (index + 1) +
        ": " +
        configuration.type,
      () => {
        it("verifies the authoritative measurement state", () => {
          const input =
            createProjectionFromRecalculation(
              createConfigurationRecalculation(
                configuration,
              ),
            );

          const result =
            requireConsistentProjection(input);

          expect(result.projection.state)
            .toEqual(result.recalculation.state);
        });

        it("accepts reordered nested state properties", () => {
          const input =
            createProjectionFromRecalculation(
              createConfigurationRecalculation(
                configuration,
              ),
            );

          requireConsistentProjection({
            ...input,

            projection: {
              ...input.projection,

              state: reverseStateProperties(
                input.projection.state,
              ),
            },
          });
        });

        it("rejects unexpected measurement state properties", () => {
          const input =
            createProjectionFromRecalculation(
              createConfigurationRecalculation(
                configuration,
              ),
            );

          expectConsistencyError(
            {
              ...input,

              projection: {
                ...input.projection,

                state: {
                  ...input.projection.state,

                  unexpectedProperty: true,
                },
              },
            },

            "invalid_projection",
          );
        });

        it("rejects an incorrect history version", () => {
          const input =
            createProjectionFromRecalculation(
              createConfigurationRecalculation(
                configuration,
              ),
            );

          expectConsistencyError(
            {
              ...input,

              projection: {
                ...input.projection,

                historyVersion: 9,
              },
            },

            "history_version_mismatch",
          );
        });

        it("rejects an invented effective record reference", () => {
          const input =
            createProjectionFromRecalculation(
              createConfigurationRecalculation(
                configuration,
              ),
            );

          expectConsistencyError(
            {
              ...input,

              projection: {
                ...input.projection,

                latestEffectiveRecordId:
                  "invented-record",
              },
            },

            "latest_effective_record_mismatch",
          );
        });
      },
    );
  });
});

/* =========================================================
   Measurement-specific state discrepancies
   ========================================================= */

import {
  createCompletionConfiguration,
  createDecreaseConfiguration,
  createAccumulationConfiguration,
  createPercentageConfiguration,
  createQualitativeConfiguration,
  createMaintainRangeConfiguration,
  createEqualMilestoneConfiguration,
  createCustomMilestoneConfiguration,
  createHybridIncreaseConfiguration,
  createHybridDecreaseConfiguration,
  createHybridAccumulationConfiguration,
  createHybridPercentageConfiguration,
} from "../testing/measurementCompatibilityFixtures";

describe("measurement-specific state discrepancies", () => {
  it("rejects incorrect binary completion state", () => {
    const input =
      createProjectionFromRecalculation(
        createConfigurationRecalculation(
          createCompletionConfiguration(),
        ),
      );

    expect(input.projection.state)
      .toEqual({
        type: "completion",
        isComplete: true,
      });

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,

          state: {
            type: "completion",
            isComplete: false,
          },
        },
      },

      "measurement_state_mismatch",
    );
  });

  it.each([
    createIncreaseConfiguration(),
    createDecreaseConfiguration(),
    createAccumulationConfiguration(),
  ])("rejects incorrect directional numerical state", (configuration) => {
    const input =
      createProjectionFromRecalculation(
        createConfigurationRecalculation(
          configuration,
        ),
      );

    const state = input.projection.state;

    if (
      state.type !== "numerical" ||
      state.mode === "maintain_range"
    ) {
      throw new Error(
        "Expected directional numerical state.",
      );
    }

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,

          state: {
            ...state,

            currentValue:
              state.currentValue + 1,
          },
        },
      },

      "measurement_state_mismatch",
    );
  });

  it("rejects an incorrect percentage state", () => {
    const input =
      createProjectionFromRecalculation(
        createConfigurationRecalculation(
          createPercentageConfiguration(),
        ),
      );

    const state = input.projection.state;

    if (state.type !== "percentage") {
      throw new Error(
        "Expected percentage state.",
      );
    }

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,

          state: {
            ...state,

            currentPercentage: 5000,
          },
        },
      },

      "measurement_state_mismatch",
    );
  });

  it("rejects invented qualitative assessment state", () => {
    const input =
      createProjectionFromRecalculation(
        createConfigurationRecalculation(
          createQualitativeConfiguration(),
        ),
      );

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,

          state: {
            type: "qualitative",

            currentAssessment: 3,

            latestAssessmentDateKey:
              "2026-12-09",
          },
        },
      },

      "measurement_state_mismatch",
    );
  });

  it("rejects invented maintain-range observation state", () => {
    const input =
      createProjectionFromRecalculation(
        createConfigurationRecalculation(
          createMaintainRangeConfiguration(),
        ),
      );

    const state = input.projection.state;

    if (
      state.type !== "numerical" ||
      state.mode !== "maintain_range"
    ) {
      throw new Error(
        "Expected maintain-range state.",
      );
    }

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,

          state: {
            ...state,

            latestObservation: 15,

            latestObservationDateKey:
              "2026-12-09",
          },
        },
      },

      "measurement_state_mismatch",
    );
  });

  it("rejects incorrect equal milestone completion count", () => {
    const input =
      createProjectionFromRecalculation(
        createConfigurationRecalculation(
          createEqualMilestoneConfiguration(),
        ),
      );

    const state = input.projection.state;

    if (state.type !== "milestone") {
      throw new Error(
        "Expected milestone state.",
      );
    }

    expect(state.completedMilestoneCount)
      .toBe(1);

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,

          state: {
            ...state,

            completedMilestoneCount: 0,
          },
        },
      },

      "measurement_state_mismatch",
    );
  });

  it("rejects a different valid custom milestone state", () => {
    const configuration =
      createCustomMilestoneConfiguration();

    const recalculation =
      createConfigurationRecalculation(
        configuration,
      );

    const input =
      createProjectionFromRecalculation(
        recalculation,
      );

    const evidence =
      recalculation.milestoneEvidence as {
        structuralRevision: unknown;
        completionEvidence: unknown;
      };

    const alternative =
      createProjectionFromRecalculation({
        ...recalculation,

        milestoneEvidence: {
          ...evidence,

          completionEvidence: [
            {
              milestoneId: "milestone-1",
              isComplete: false,
            },
            {
              milestoneId: "milestone-2",
              isComplete: true,
            },
          ],
        },
      });

    expect(alternative.projection.state)
      .not.toEqual(input.projection.state);

    expectConsistencyError(
      {
        ...input,

        projection: alternative.projection,
      },

      "measurement_state_mismatch",
    );
  });

  it.each([
    createHybridIncreaseConfiguration(),
    createHybridDecreaseConfiguration(),
    createHybridAccumulationConfiguration(),
    createHybridPercentageConfiguration(),
  ])("rejects incorrect hybrid milestone component", (configuration) => {
    const input =
      createProjectionFromRecalculation(
        createConfigurationRecalculation(
          configuration,
        ),
      );

    const state = input.projection.state;

    if (state.type !== "hybrid") {
      throw new Error(
        "Expected hybrid state.",
      );
    }

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,

          state: {
            ...state,

            milestoneComponent: {
              ...state.milestoneComponent,

              completedMilestoneCount: 0,
            },
          },
        },
      },

      "measurement_state_mismatch",
    );
  });

  it.each([
    createHybridIncreaseConfiguration(),
    createHybridDecreaseConfiguration(),
    createHybridAccumulationConfiguration(),
    createHybridPercentageConfiguration(),
  ])("rejects incorrect hybrid secondary component", (configuration) => {
    const input =
      createProjectionFromRecalculation(
        createConfigurationRecalculation(
          configuration,
        ),
      );

    const state = input.projection.state;

    if (state.type !== "hybrid") {
      throw new Error(
        "Expected hybrid state.",
      );
    }

    const secondary = state.secondaryComponent;

    const alteredSecondary =
      secondary.type === "percentage"
        ? {
            ...secondary,

            currentPercentage: 5000,
          }
        : {
            ...secondary,

            currentValue:
              secondary.currentValue + 1,
          };

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,

          state: {
            ...state,

            secondaryComponent:
              alteredSecondary,
          },
        },
      },

      "measurement_state_mismatch",
    );
  });
});

/* =========================================================
   Projection authoritative evidence requirements
   ========================================================= */

describe("projection authoritative evidence requirements", () => {
  it("rejects missing completion lifecycle evidence", () => {
    const input =
      createProjectionFromRecalculation(
        createConfigurationRecalculation(
          createCompletionConfiguration(),
        ),
      );

    const result =
      expectConsistencyError(
        {
          ...input,

          recalculation: {
            reconstruction:
              input.recalculation.reconstruction,
          },
        },

        "recalculation_failure",
      );

    expect(result).toMatchObject({
      cause: {
        errorCode: "missing_lifecycle_status",
      },
    });
  });

  it("rejects invalid completion lifecycle evidence", () => {
    const input =
      createProjectionFromRecalculation(
        createConfigurationRecalculation(
          createCompletionConfiguration(),
        ),
      );

    const result =
      expectConsistencyError(
        {
          ...input,

          recalculation: {
            ...input.recalculation,

            lifecycleStatus: "unknown",
          },
        },

        "recalculation_failure",
      );

    expect(result).toMatchObject({
      cause: {
        errorCode: "invalid_lifecycle_status",
      },
    });
  });

  it("rejects a projection inconsistent with current lifecycle status", () => {
    const input =
      createProjectionFromRecalculation(
        createConfigurationRecalculation(
          createCompletionConfiguration(),
        ),
      );

    expectConsistencyError(
      {
        ...input,

        recalculation: {
          ...input.recalculation,

          lifecycleStatus: "active",
        },
      },

      "measurement_state_mismatch",
    );
  });

  it.each([
    createEqualMilestoneConfiguration(),
    createCustomMilestoneConfiguration(),
    createHybridIncreaseConfiguration(),
    createHybridDecreaseConfiguration(),
    createHybridAccumulationConfiguration(),
    createHybridPercentageConfiguration(),
  ])("rejects missing milestone evidence", (configuration) => {
    const input =
      createProjectionFromRecalculation(
        createConfigurationRecalculation(
          configuration,
        ),
      );

    const result =
      expectConsistencyError(
        {
          ...input,

          recalculation: {
            reconstruction:
              input.recalculation.reconstruction,
          },
        },

        "recalculation_failure",
      );

    expect(result).toMatchObject({
      cause: {
        errorCode: "missing_milestone_evidence",
      },
    });
  });

  it.each([
    null,
    true,
    [],
    {},
  ])("rejects malformed milestone evidence %j", (milestoneEvidence) => {
    const input =
      createProjectionFromRecalculation(
        createConfigurationRecalculation(
          createEqualMilestoneConfiguration(),
        ),
      );

    const result =
      expectConsistencyError(
        {
          ...input,

          recalculation: {
            ...input.recalculation,

            milestoneEvidence,
          },
        },

        "recalculation_failure",
      );

    expect(result).toMatchObject({
      cause: {
        errorCode: "invalid_milestone_evidence",
      },
    });
  });

  it("rejects missing maintain-range assessment evidence", () => {
    const input =
      createProjectionFromRecalculation(
        createConfigurationRecalculation(
          createMaintainRangeConfiguration(),
        ),
      );

    const result =
      expectConsistencyError(
        {
          ...input,

          recalculation: {
            reconstruction:
              input.recalculation.reconstruction,
          },
        },

        "recalculation_failure",
      );

    expect(result).toMatchObject({
      cause: {
        errorCode: "missing_assessment_evidence",
      },
    });
  });

  it.each([
    null,
    true,
    [],
    {},
  ])("rejects malformed assessment evidence %j", (assessmentEvidence) => {
    const input =
      createProjectionFromRecalculation(
        createConfigurationRecalculation(
          createMaintainRangeConfiguration(),
        ),
      );

    const result =
      expectConsistencyError(
        {
          ...input,

          recalculation: {
            ...input.recalculation,

            assessmentEvidence,
          },
        },

        "recalculation_failure",
      );

    expect(result).toMatchObject({
      cause: {
        errorCode: "invalid_assessment_evidence",
      },
    });
  });

  it("rejects conflicting assessment history completeness", () => {
    const input =
      createProjectionFromRecalculation(
        createConfigurationRecalculation(
          createMaintainRangeConfiguration(),
        ),
      );

    const result =
      expectConsistencyError(
        {
          ...input,

          recalculation: {
            ...input.recalculation,

            assessmentEvidence: {
              period: {
                startDateKey: "2026-12-01",
                endDateKey: "2026-12-10",
                asOfDateKey: "2026-12-10",
              },

              expectedProgressRecordCount: 1,
            },
          },
        },

        "recalculation_failure",
      );

    expect(result).toMatchObject({
      cause: {
        errorCode: "calculation_failure",
      },
    });
  });

  it("rejects unexpected milestone evidence for numerical progress", () => {
    const input =
      createConsistencyInput();

    const result =
      expectConsistencyError(
        {
          ...input,

          recalculation: {
            ...input.recalculation,

            milestoneEvidence: {},
          },
        },

        "recalculation_failure",
      );

    expect(result).toMatchObject({
      cause: {
        errorCode: "unexpected_milestone_evidence",
      },
    });
  });

  it("rejects unexpected assessment evidence for numerical progress", () => {
    const input =
      createConsistencyInput();

    const result =
      expectConsistencyError(
        {
          ...input,

          recalculation: {
            ...input.recalculation,

            assessmentEvidence: {},
          },
        },

        "recalculation_failure",
      );

    expect(result).toMatchObject({
      cause: {
        errorCode: "unexpected_assessment_evidence",
      },
    });
  });
});

/* =========================================================
   Historical projection consistency
   ========================================================= */

import {
  createMeasurementRevision,
  createAddContributionOperation,
} from "../testing/measurementCompatibilityFixtures";

import {
  resolveLatestEffectiveGoalRecordId,
} from "./goalProjectionConsistency";

import type {
  GoalProgressRecord,
} from "@/types/goalProgress";

type ProjectionHistoryMutations =
  NonNullable<
    Parameters<typeof createProgressHistoryFixture>[0]
  >;

function createHistoricalConsistencyInput(
  mutations: ProjectionHistoryMutations = [],
  expectedValue = 50,
  expectedEffectiveRecord = true,
) {
  const input = createConsistencyInput();

  const fixture =
    createProgressHistoryFixture(
      mutations,
      {
        operation:
          createSetValueOperation({
            value: 50,
          }),
      },
    );

  return {
    projection: {
      ...input.projection,

      state: {
        type: "numerical" as const,
        mode: "increase" as const,
        currentValue: expectedValue,
      },

      latestEffectiveRecordId:
        expectedEffectiveRecord
          ? fixture.record.id
          : null,
    },

    recalculation: {
      ...input.recalculation,

      reconstruction: {
        ...input.recalculation.reconstruction,

        records: [fixture.record],
        revisions: fixture.revisions,
      },
    },
  };
}

describe("historical projection consistency", () => {
  it("verifies original effective history", () => {
    requireConsistentProjection(
      createHistoricalConsistencyInput(),
    );
  });

  it.each([
    0,
    25,
    75,
    100,
    150,
    -25,
  ])("verifies corrected progress value %j", (value) => {
    requireConsistentProjection(
      createHistoricalConsistencyInput(
        [
          {
            type: "correction",

            operation:
              createSetValueOperation({ value }),
          },
        ],

        value,
      ),
    );
  });

  it("rejects a stale state after correction", () => {
    const input =
      createHistoricalConsistencyInput(
        [
          {
            type: "correction",

            operation:
              createSetValueOperation({
                value: 75,
              }),
          },
        ],

        75,
      );

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,

          state: {
            type: "numerical",
            mode: "increase",
            currentValue: 50,
          },
        },
      },

      "measurement_state_mismatch",
    );
  });

  it("verifies an entirely voided history", () => {
    requireConsistentProjection(
      createHistoricalConsistencyInput(
        [{ type: "void" }],
        0,
        false,
      ),
    );
  });

  it("rejects a voided record as the latest effective record", () => {
    const input =
      createHistoricalConsistencyInput(
        [{ type: "void" }],
        0,
        false,
      );

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,

          latestEffectiveRecordId: "record-1",
        },
      },

      "latest_effective_record_mismatch",
    );
  });

  it("rejects stale measurement state after voiding", () => {
    const input =
      createHistoricalConsistencyInput(
        [{ type: "void" }],
        0,
        false,
      );

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,

          state: {
            type: "numerical",
            mode: "increase",
            currentValue: 50,
          },
        },
      },

      "measurement_state_mismatch",
    );
  });

  it("verifies restored progress", () => {
    requireConsistentProjection(
      createHistoricalConsistencyInput(
        [
          { type: "void" },
          { type: "restore" },
        ],
        50,
      ),
    );
  });

  it("rejects a stale null record reference after restoration", () => {
    const input =
      createHistoricalConsistencyInput(
        [
          { type: "void" },
          { type: "restore" },
        ],
        50,
      );

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,

          latestEffectiveRecordId: null,
        },
      },

      "latest_effective_record_mismatch",
    );
  });

  it("verifies correction followed by void and restore", () => {
    requireConsistentProjection(
      createHistoricalConsistencyInput(
        [
          {
            type: "correction",

            operation:
              createSetValueOperation({
                value: 80,
              }),
          },
          { type: "void" },
          { type: "restore" },
        ],

        80,
      ),
    );
  });

  it("verifies correction after restoration", () => {
    requireConsistentProjection(
      createHistoricalConsistencyInput(
        [
          { type: "void" },
          { type: "restore" },
          {
            type: "correction",

            operation:
              createSetValueOperation({
                value: 90,
              }),
          },
        ],

        90,
      ),
    );
  });

  it("verifies repeated void and restore cycles", () => {
    requireConsistentProjection(
      createHistoricalConsistencyInput(
        [
          { type: "void" },
          { type: "restore" },
          { type: "void" },
          { type: "restore" },
        ],

        50,
      ),
    );
  });

  it("verifies corrected history that ends voided", () => {
    requireConsistentProjection(
      createHistoricalConsistencyInput(
        [
          {
            type: "correction",

            operation:
              createSetValueOperation({
                value: 90,
              }),
          },
          { type: "void" },
        ],

        0,
        false,
      ),
    );
  });
});

/* =========================================================
   Measurement revision transitions
   ========================================================= */

type ProjectionMeasurementTransition =
  ReturnType<typeof createMeasurementRevision>["transition"];

function createTransitionConsistencyInput(
  transition: ProjectionMeasurementTransition,

  expectedValue: number,

  mutations: ProjectionHistoryMutations = [],
) {
  const input =
    createHistoricalConsistencyInput(mutations);

  const first =
    createInitialMeasurementRevision(
      createIncreaseConfiguration(),
    );

  const second =
    createMeasurementRevision({
      revision: 2,

      configuration:
        createIncreaseConfiguration(),

      transition,
    });

  return {
    projection: {
      ...input.projection,

      measurementRevision: 2,

      state: {
        type: "numerical" as const,
        mode: "increase" as const,
        currentValue: expectedValue,
      },
    },

    recalculation: {
      ...input.recalculation,

      reconstruction: {
        ...input.recalculation.reconstruction,

        context: {
          userId: first.userId,
          goalId: first.goalId,

          measurementRevision: 2,
          historyVersion: 10,
        },

        measurementRevisions: [
          first,
          second,
        ],
      },
    },
  };
}

describe("projection measurement revision transitions", () => {
  it("verifies inherited measurement state", () => {
    requireConsistentProjection(
      createTransitionConsistencyInput(
        {
          type: "inherited",
          sourceRevision: 1,
        },

        50,
      ),
    );
  });

  it("verifies inherited state after historical correction", () => {
    requireConsistentProjection(
      createTransitionConsistencyInput(
        {
          type: "inherited",
          sourceRevision: 1,
        },

        75,

        [
          {
            type: "correction",

            operation:
              createSetValueOperation({
                value: 75,
              }),
          },
        ],
      ),
    );
  });

  it("verifies converted measurement state", () => {
    requireConsistentProjection(
      createTransitionConsistencyInput(
        {
          type: "converted",
          sourceRevision: 1,

          numerator: 2,
          denominator: 1,

          roundingMode: "reject",
        },

        100,
      ),
    );
  });

  it("rejects unconverted state after a conversion", () => {
    const input =
      createTransitionConsistencyInput(
        {
          type: "converted",
          sourceRevision: 1,

          numerator: 2,
          denominator: 1,

          roundingMode: "reject",
        },

        100,
      );

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,

          state: {
            type: "numerical",
            mode: "increase",
            currentValue: 50,
          },
        },
      },

      "measurement_state_mismatch",
    );
  });

  it("verifies an explicit measurement reset", () => {
    requireConsistentProjection(
      createTransitionConsistencyInput(
        {
          type: "explicit_reset",

          initialState: {
            type: "numerical",
            mode: "increase",
            currentValue: 20,
          },
        },

        20,
      ),
    );
  });

  it("preserves historical record identity after a reset", () => {
    const result =
      requireConsistentProjection(
        createTransitionConsistencyInput(
          {
            type: "explicit_reset",

            initialState: {
              type: "numerical",
              mode: "increase",
              currentValue: 20,
            },
          },

          20,
        ),
      );

    expect(
      result.projection.latestEffectiveRecordId,
    ).toBe("record-1");
  });

  it("rejects a stale measurement revision", () => {
    const input =
      createTransitionConsistencyInput(
        {
          type: "inherited",
          sourceRevision: 1,
        },

        50,
      );

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,

          measurementRevision: 1,
        },
      },

      "measurement_revision_mismatch",
    );
  });

  it("verifies converted state after historical correction", () => {
    requireConsistentProjection(
      createTransitionConsistencyInput(
        {
          type: "converted",
          sourceRevision: 1,

          numerator: 2,
          denominator: 1,

          roundingMode: "reject",
        },

        150,

        [
          {
            type: "correction",

            operation:
              createSetValueOperation({
                value: 75,
              }),
          },
        ],
      ),
    );
  });
});

/* =========================================================
   Deterministic effective record selection
   ========================================================= */

function createSelectionRecord(
  overrides: Partial<GoalProgressRecord> = {},
): GoalProgressRecord {
  return {
    ...createProgressHistoryFixture().record,
    ...overrides,
  };
}

describe("deterministic effective record selection", () => {
  it("returns null for empty history", () => {
    expect(
      resolveLatestEffectiveGoalRecordId([]),
    ).toBeNull();
  });

  it("returns null for exclusively voided history", () => {
    expect(
      resolveLatestEffectiveGoalRecordId([
        createSelectionRecord({
          id: "record-1",
          status: "voided",
        }),
        createSelectionRecord({
          id: "record-2",
          sequence: 2,
          status: "voided",
        }),
      ]),
    ).toBeNull();
  });

  it("selects the only effective record", () => {
    expect(
      resolveLatestEffectiveGoalRecordId([
        createSelectionRecord(),
      ]),
    ).toBe("record-1");
  });

  it("excludes later voided records", () => {
    expect(
      resolveLatestEffectiveGoalRecordId([
        createSelectionRecord({
          id: "effective-record",
          sequence: 1,
        }),
        createSelectionRecord({
          id: "voided-record",
          sequence: 2,
          status: "voided",
        }),
      ]),
    ).toBe("effective-record");
  });

  it("prioritizes effective date over sequence", () => {
    expect(
      resolveLatestEffectiveGoalRecordId([
        createSelectionRecord({
          id: "earlier-record",
          effectiveDateKey: "2026-12-07",
          sequence: 100,
        }),
        createSelectionRecord({
          id: "later-record",
          effectiveDateKey: "2026-12-08",
          sequence: 1,
        }),
      ]),
    ).toBe("later-record");
  });

  it("uses sequence to break effective date ties", () => {
    expect(
      resolveLatestEffectiveGoalRecordId([
        createSelectionRecord({
          id: "first-record",
          sequence: 1,
        }),
        createSelectionRecord({
          id: "second-record",
          sequence: 2,
        }),
      ]),
    ).toBe("second-record");
  });

  it("prioritizes measurement revision over effective date", () => {
    expect(
      resolveLatestEffectiveGoalRecordId([
        createSelectionRecord({
          id: "older-revision-record",
          measurementRevision: 1,
          effectiveDateKey: "2026-12-09",
          sequence: 100,
        }),
        createSelectionRecord({
          id: "newer-revision-record",
          measurementRevision: 2,
          effectiveDateKey: "2026-12-07",
          sequence: 1,
        }),
      ]),
    ).toBe("newer-revision-record");
  });

  it("falls back to older revisions when newer records are voided", () => {
    expect(
      resolveLatestEffectiveGoalRecordId([
        createSelectionRecord({
          id: "older-record",
          measurementRevision: 1,
        }),
        createSelectionRecord({
          id: "newer-record",
          measurementRevision: 2,
          sequence: 2,
          status: "voided",
        }),
      ]),
    ).toBe("older-record");
  });

  it("produces the same result for every ordering of three records", () => {
    const first = createSelectionRecord({
      id: "first",
      sequence: 1,
    });

    const second = createSelectionRecord({
      id: "second",
      sequence: 2,
    });

    const third = createSelectionRecord({
      id: "third",
      sequence: 3,
    });

    const permutations = [
      [first, second, third],
      [first, third, second],
      [second, first, third],
      [second, third, first],
      [third, first, second],
      [third, second, first],
    ];

    for (const records of permutations) {
      expect(
        resolveLatestEffectiveGoalRecordId(records),
      ).toBe("third");
    }
  });

  it("does not reorder or mutate records", () => {
    const records = [
      createSelectionRecord({
        id: "second",
        sequence: 2,
      }),
      createSelectionRecord({
        id: "first",
        sequence: 1,
      }),
    ];

    const original = structuredClone(records);

    resolveLatestEffectiveGoalRecordId(records);

    expect(records).toEqual(original);
  });

  it("supports frozen record collections", () => {
    const records = Object.freeze([
      Object.freeze(
        createSelectionRecord({
          id: "first",
          sequence: 1,
        }),
      ),
      Object.freeze(
        createSelectionRecord({
          id: "second",
          sequence: 2,
        }),
      ),
    ]);

    expect(
      resolveLatestEffectiveGoalRecordId(records),
    ).toBe("second");
  });
});

/* =========================================================
   Integrated effective record ordering
   ========================================================= */

function createOrderedHistoryInput(
  correctionDate?: string,
  voidSecond = false,
) {
  const input = createConsistencyInput();

  const first =
    createProgressHistoryFixture(
      correctionDate === undefined
        ? []
        : [
            {
              type: "correction",
              effectiveDateKey: correctionDate,
            },
          ],
      {
        id: "first-revision-1",
        recordId: "first-record",
        operationId: "first-operation-1",
        effectiveDateKey: "2026-12-07",

        operation:
          createSetValueOperation({
            value: 25,
          }),
      },
      {
        sequence: 1,
      },
    );

  const second =
    createProgressHistoryFixture(
      voidSecond ? [{ type: "void" }] : [],
      {
        id: "second-revision-1",
        recordId: "second-record",
        operationId: "second-operation-1",
        effectiveDateKey: "2026-12-08",

        operation:
          createSetValueOperation({
            value: 75,
          }),
      },
      {
        sequence: 2,
      },
    );

  const firstIsLatest =
    voidSecond ||
    (
      correctionDate !== undefined &&
      correctionDate > "2026-12-08"
    );

  return {
    projection: {
      ...input.projection,

      state: {
        type: "numerical" as const,
        mode: "increase" as const,

        currentValue:
          firstIsLatest ? 25 : 75,
      },

      latestEffectiveRecordId:
        firstIsLatest
          ? first.record.id
          : second.record.id,
    },

    recalculation: {
      ...input.recalculation,

      reconstruction: {
        ...input.recalculation.reconstruction,

        records: [
          first.record,
          second.record,
        ],

        revisions: [
          ...first.revisions,
          ...second.revisions,
        ],
      },
    },
  };
}

describe("integrated effective record ordering", () => {
  it("verifies the latest effective date", () => {
    requireConsistentProjection(
      createOrderedHistoryInput(),
    );
  });

  it("updates record identity after an effective date correction", () => {
    const result =
      requireConsistentProjection(
        createOrderedHistoryInput(
          "2026-12-09",
        ),
      );

    expect(
      result.projection.latestEffectiveRecordId,
    ).toBe("first-record");
  });

  it("uses sequence when corrected effective dates tie", () => {
    const result =
      requireConsistentProjection(
        createOrderedHistoryInput(
          "2026-12-08",
        ),
      );

    expect(
      result.projection.latestEffectiveRecordId,
    ).toBe("second-record");
  });

  it("falls back to the preceding record after voiding", () => {
    const result =
      requireConsistentProjection(
        createOrderedHistoryInput(
          undefined,
          true,
        ),
      );

    expect(
      result.projection.latestEffectiveRecordId,
    ).toBe("first-record");
  });

  it("rejects a stale reference after effective date correction", () => {
    const input =
      createOrderedHistoryInput(
        "2026-12-09",
      );

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,

          latestEffectiveRecordId:
            "second-record",
        },
      },

      "latest_effective_record_mismatch",
    );
  });

  it("verifies reversed authoritative history collections", () => {
    const input =
      createOrderedHistoryInput();

    requireConsistentProjection({
      ...input,

      recalculation: {
        ...input.recalculation,

        reconstruction: {
          ...input.recalculation.reconstruction,

          records: [
            ...(input.recalculation.reconstruction.records as GoalProgressRecord[]),
          ].reverse(),

          revisions: [
            ...(input.recalculation.reconstruction.revisions as unknown[]),
          ].reverse(),
        },
      },
    });
  });
});

/* =========================================================
   Projection consistency defensive verification
   ========================================================= */

function freezeProjectionInput<T>(value: T): T {
  if (
    value !== null &&
    typeof value === "object" &&
    !Object.isFrozen(value)
  ) {
    for (const child of Object.values(value)) {
      freezeProjectionInput(child);
    }

    Object.freeze(value);
  }

  return value;
}

describe("projection consistency defensive verification", () => {
  it("does not mutate successful consistency input", () => {
    const input =
      createConsistencyInput();

    const original =
      structuredClone(input);

    requireConsistentProjection(input);

    expect(input).toEqual(original);
  });

  it("does not mutate rejected consistency input", () => {
    const input = {
      ...createConsistencyInput(),

      projection: {
        ...createConsistencyInput().projection,

        historyVersion: 9,
      },
    };

    const original =
      structuredClone(input);

    expectConsistencyError(
      input,
      "history_version_mismatch",
    );

    expect(input).toEqual(original);
  });

  it("supports deeply frozen authoritative input", () => {
    const input =
      freezeProjectionInput(
        createConsistencyInput(),
      );

    requireConsistentProjection(input);
  });

  it("supports frozen historical mutations", () => {
    const input =
      freezeProjectionInput(
        createHistoricalConsistencyInput(
          [
            { type: "void" },
            { type: "restore" },
          ],

          50,
        ),
      );

    requireConsistentProjection(input);
  });

  it("supports frozen hybrid evidence", () => {
    const input =
      freezeProjectionInput(
        createProjectionFromRecalculation(
          createConfigurationRecalculation(
            createHybridIncreaseConfiguration(),
          ),
        ),
      );

    requireConsistentProjection(input);
  });

  it("supports frozen assessment evidence", () => {
    const input =
      freezeProjectionInput(
        createProjectionFromRecalculation(
          createConfigurationRecalculation(
            createMaintainRangeConfiguration(),
          ),
        ),
      );

    requireConsistentProjection(input);
  });

  it("returns independent results on repeated verification", () => {
    const input =
      createConsistencyInput();

    const first =
      requireConsistentProjection(input);

    const second =
      requireConsistentProjection(input);

    expect(first).toEqual(second);

    expect(first).not.toBe(second);

    expect(first.projection)
      .not.toBe(second.projection);

    expect(first.projection.state)
      .not.toBe(second.projection.state);

    expect(first.recalculation.state)
      .not.toBe(second.recalculation.state);
  });

  it("isolates returned projection state from input state", () => {
    const input =
      createConsistencyInput();

    const result =
      requireConsistentProjection(input);

    const state = result.projection.state;

    if (
      state.type !== "numerical" ||
      state.mode === "maintain_range"
    ) {
      throw new Error(
        "Expected directional numerical state.",
      );
    }

    state.currentValue = 999;

    expect(input.projection.state)
      .toMatchObject({
        currentValue: 50,
      });

    expect(result.recalculation.state)
      .toMatchObject({
        currentValue: 50,
      });
  });

  it("isolates nested hybrid projection components", () => {
    const input =
      createProjectionFromRecalculation(
        createConfigurationRecalculation(
          createHybridIncreaseConfiguration(),
        ),
      );

    const result =
      requireConsistentProjection(input);

    const state = result.projection.state;

    if (state.type !== "hybrid") {
      throw new Error("Expected hybrid state.");
    }

    state.milestoneComponent
      .completedMilestoneCount = 0;

    expect(input.projection.state)
      .toMatchObject({
        milestoneComponent: {
          completedMilestoneCount: 1,
        },
      });

    expect(result.recalculation.state)
      .toMatchObject({
        milestoneComponent: {
          completedMilestoneCount: 1,
        },
      });
  });

  it("produces deterministic historical results", () => {
    const input =
      createHistoricalConsistencyInput(
        [
          {
            type: "correction",

            operation:
              createSetValueOperation({
                value: 80,
              }),
          },
          { type: "void" },
          { type: "restore" },
        ],

        80,
      );

    expect(
      requireConsistentProjection(input),
    ).toEqual(
      requireConsistentProjection(input),
    );
  });
});

/* =========================================================
   Large authoritative projection histories
   ========================================================= */

function createLargeConsistencyInput(
  recordCount: number,
) {
  const configuration =
    createAccumulationConfiguration();

  const measurementRevision =
    createInitialMeasurementRevision(
      configuration,
    );

  const fixtures = Array.from(
    { length: recordCount },
    (_, index) => {
      const recordId =
        "large-record-" + (index + 1);

      return createProgressHistoryFixture(
        [
          {
            type: "correction",

            operation:
              createAddContributionOperation({
                amount: 2,
              }),
          },
          { type: "void" },
          { type: "restore" },
        ],
        {
          id: recordId + "-revision-1",

          recordId,

          operationId:
            recordId + "-operation-1",

          operation:
            createAddContributionOperation({
              amount: 1,
            }),
        },
        {
          sequence: index + 1,
        },
      );
    },
  );

  const recalculation: GoalProgressRecalculationInput = {
    reconstruction: {
      context: {
        userId: measurementRevision.userId,
        goalId: measurementRevision.goalId,

        measurementRevision: 1,

        historyVersion:
          recordCount * 4 + 10,
      },

      records: fixtures.map(
        (fixture) => fixture.record,
      ),

      revisions: fixtures.flatMap(
        (fixture) => fixture.revisions,
      ),

      measurementRevisions: [
        measurementRevision,
      ],
    },
  };

  const projection: ReadyGoalMeasurementProjection = {
    status: "ready",

    goalId: measurementRevision.goalId,

    measurementRevision: 1,

    historyVersion:
      recordCount * 4 + 10,

    state: {
      type: "numerical",
      mode: "accumulate",

      currentValue:
        recordCount * 2,
    },

    latestEffectiveRecordId:
      recordCount === 0
        ? null
        : "large-record-" + recordCount,

    calculatedAt:
      "2026-12-09T12:00:00Z",
  };

  return {
    projection,
    recalculation,
  };
}

describe("large authoritative projection histories", () => {
  it.each([
    10,
    100,
    1000,
  ])("verifies %i records with four immutable revisions each", (count) => {
    const input =
      createLargeConsistencyInput(count);

    const result =
      requireConsistentProjection(input);

    expect(result.recalculation.state)
      .toMatchObject({
        currentValue: count * 2,
      });

    expect(
      result.recalculation.reconstruction.history.records,
    ).toHaveLength(count);

    expect(
      result.recalculation.reconstruction.history.revisions,
    ).toHaveLength(count * 4);
  });

  it("verifies reversed large history collections", () => {
    const input =
      createLargeConsistencyInput(1000);

    const reconstruction =
      input.recalculation.reconstruction;

    requireConsistentProjection({
      ...input,

      recalculation: {
        ...input.recalculation,

        reconstruction: {
          ...reconstruction,

          records: (
            reconstruction.records as GoalProgressRecord[]
          ).slice().reverse(),

          revisions: (
            reconstruction.revisions as unknown[]
          ).slice().reverse(),
        },
      },
    });
  });

  it("rejects an incorrect aggregate in large history", () => {
    const input =
      createLargeConsistencyInput(1000);

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,

          state: {
            type: "numerical",
            mode: "accumulate",
            currentValue: 1999,
          },
        },
      },

      "measurement_state_mismatch",
    );
  });

  it("rejects an incorrect latest record in large history", () => {
    const input =
      createLargeConsistencyInput(1000);

    expectConsistencyError(
      {
        ...input,

        projection: {
          ...input.projection,

          latestEffectiveRecordId:
            "large-record-999",
        },
      },

      "latest_effective_record_mismatch",
    );
  });

  it("selects the latest record from 10000 records", () => {
    const records = Array.from(
      { length: 10000 },
      (_, index) =>
        createSelectionRecord({
          id: "record-" + (index + 1),
          sequence: index + 1,
        }),
    );

    expect(
      resolveLatestEffectiveGoalRecordId(records),
    ).toBe("record-10000");
  });

  it("selects the latest record from reversed large collections", () => {
    const records = Array.from(
      { length: 10000 },
      (_, index) =>
        createSelectionRecord({
          id: "record-" + (index + 1),
          sequence: index + 1,
        }),
    ).reverse();

    expect(
      resolveLatestEffectiveGoalRecordId(records),
    ).toBe("record-10000");
  });
});
