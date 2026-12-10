import { toPublicGoalProgress } from "./goalExactProgress";

import { describe, expect, it } from "vitest";

import type {
  GoalMeasurementConfig,
} from "@/types/goals";

import type {
  GoalProgressOperation,
} from "@/types/goalProgress";

import type {
  GoalMeasurementState,
} from "@/types/goalMeasurement";

import {
  readyGoalMeasurementProjectionSchema,
} from "@/lib/validation/goalMeasurementState";

import {
  rebuildGoalProjection,
  type GoalProjectionRebuildingInput,
} from "./goalProjectionRebuilding";

import {
  validateGoalProjectionConsistency,
} from "./goalProjectionConsistency";

import {
  createInitialMeasurementRevision,
  createProgressHistoryFixture,
  createIncreaseConfiguration,
  createDecreaseConfiguration,
  createAccumulationConfiguration,
  createPercentageConfiguration,
  createQualitativeConfiguration,
  createSetValueOperation,
  createAddContributionOperation,
  createSetPercentageOperation,
  createRecordAssessmentOperation,
} from "../testing/measurementCompatibilityFixtures";

/* =========================================================
   Shared rebuilding fixtures
   ========================================================= */

const CALCULATED_AT = "2026-12-09T12:00:00Z";

function createInput(
  configuration: GoalMeasurementConfig =
    createIncreaseConfiguration(),

  operation?: GoalProgressOperation,
): GoalProjectionRebuildingInput {
  const measurementRevision =
    createInitialMeasurementRevision(configuration);

  const fixture =
    operation === undefined
      ? undefined
      : createProgressHistoryFixture([], {
          operation,
        });

  return {
    calculatedAt: CALCULATED_AT,

    recalculation: {
      reconstruction: {
        context: {
          userId: measurementRevision.userId,
          goalId: measurementRevision.goalId,
          measurementRevision: 1,
          historyVersion: 10,
        },

        records:
          fixture === undefined
            ? []
            : [fixture.record],

        revisions:
          fixture === undefined
            ? []
            : fixture.revisions,

        measurementRevisions: [
          measurementRevision,
        ],
      },
    },
  };
}

function requireSuccessfulRebuilding(
  input: GoalProjectionRebuildingInput,
) {
  const result = rebuildGoalProjection(input);

  if (result.status !== "success") {
    throw new Error(
      `Unexpected rebuilding failure: ${JSON.stringify(result)}`,
    );
  }

  expect(result.status).toBe("success");

  return result;
}

function expectRebuiltState(
  input: GoalProjectionRebuildingInput,

  expectedState: GoalMeasurementState,
) {
  const result =
    requireSuccessfulRebuilding(input);

  expect(result.projection.state)
    .toEqual(expectedState);

  expect(result.recalculation.state)
    .toEqual(expectedState);

  expect(
    readyGoalMeasurementProjectionSchema
      .safeParse(result.projection).success,
  ).toBe(true);

  return result;
}

/* =========================================================
   Rebuilding request validation
   ========================================================= */

describe("projection rebuilding request validation", () => {
  it.each([
    null,
    undefined,
    [],
    "invalid",
    42,
    true,
  ])("rejects malformed request %j", (input) => {
    expect(
      rebuildGoalProjection(
        input as unknown as GoalProjectionRebuildingInput,
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_rebuilding_input",
    });
  });

  it("rejects an empty request", () => {
    expect(
      rebuildGoalProjection(
        {} as GoalProjectionRebuildingInput,
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_calculation_timestamp",
    });
  });

  it("rejects missing recalculation input", () => {
    expect(
      rebuildGoalProjection({
        calculatedAt: CALCULATED_AT,
      } as GoalProjectionRebuildingInput),
    ).toEqual({
      status: "error",
      errorCode: "recalculation_failure",
      cause: {
        status: "error",
        errorCode: "invalid_recalculation_input",
      },
    });
  });

  it.each([
    null,
    undefined,
    [],
    "invalid",
    42,
    false,
  ])("rejects malformed recalculation %j", (value) => {
    const input = {
      ...createInput(),
      recalculation: value,
    } as unknown as GoalProjectionRebuildingInput;

    expect(rebuildGoalProjection(input)).toEqual({
      status: "error",
      errorCode: "recalculation_failure",
      cause: {
        status: "error",
        errorCode: "invalid_recalculation_input",
      },
    });
  });
});

describe("incomplete recalculation requests", () => {
  it("preserves nested reconstruction failure for empty recalculation input", () => {
    const input = {
      ...createInput(),
      recalculation: {},
    } as unknown as GoalProjectionRebuildingInput;

    const result = rebuildGoalProjection(input);

    expect(result).toEqual({
      status: "error",
      errorCode: "recalculation_failure",
      cause: {
        status: "error",
        errorCode: "reconstruction_failure",
        cause: {
          status: "error",
          errorCode: "invalid_reconstruction_input",
        },
      },
    });

    expect(result).not.toHaveProperty("projection");
    expect(result).not.toHaveProperty("recalculation");
  });
});

/* =========================================================
   Explicit calculation timestamps
   ========================================================= */

describe("projection rebuilding timestamps", () => {
  it.each([
    undefined,
    null,
    "",
    "invalid",
    "2026-12-09",
    "2026-12-09T12:00:00",
    "2026-13-09T12:00:00Z",
    "2026-02-30T12:00:00Z",
    "2026-12-09T25:00:00Z",
    123,
    true,
    {},
    [],
    new Date(CALCULATED_AT),
  ])("rejects invalid timestamp %j", (calculatedAt) => {
    expect(
      rebuildGoalProjection({
        ...createInput(),
        calculatedAt,
      }),
    ).toEqual({
      status: "error",
      errorCode: "invalid_calculation_timestamp",
    });
  });

  it.each([
    "2026-12-09T12:00:00Z",
    "2026-12-09T12:00:00.123Z",
    "2026-12-09T13:00:00+01:00",
    "2026-12-09T07:00:00-05:00",
    "2024-02-29T12:00:00Z",
  ])("preserves valid timestamp %s", (calculatedAt) => {
    const result = requireSuccessfulRebuilding({
      ...createInput(),
      calculatedAt,
    });

    expect(result.projection.calculatedAt)
      .toBe(calculatedAt);
  });

  it("does not generate an implicit timestamp", () => {
    expect(
      rebuildGoalProjection({
        ...createInput(),
        calculatedAt: undefined,
      }),
    ).toEqual({
      status: "error",
      errorCode: "invalid_calculation_timestamp",
    });
  });

  it("validates the timestamp before recalculation", () => {
    expect(
      rebuildGoalProjection({
        calculatedAt: "invalid",
        recalculation: null,
      } as unknown as GoalProjectionRebuildingInput),
    ).toEqual({
      status: "error",
      errorCode: "invalid_calculation_timestamp",
    });
  });
});

/* =========================================================
   Authoritative projection identity
   ========================================================= */

describe("authoritative rebuilt projection identity", () => {
  it("constructs the complete ready projection", () => {
    const result =
      requireSuccessfulRebuilding(createInput());

    expect(result.projection).toEqual({
      status: "ready",
      goalId: "goal-1",
      measurementRevision: 1,
      historyVersion: 10,

      state: {
        type: "numerical",
        mode: "increase",
        currentValue: 0,
      },

      latestEffectiveRecordId: null,
      calculatedAt: CALCULATED_AT,
    });
  });

  it("derives identity and versions from validated context", () => {
    const result =
      requireSuccessfulRebuilding(createInput());

    const context =
      result.recalculation.reconstruction.context;

    expect(result.projection.goalId)
      .toBe(context.goalId);

    expect(result.projection.measurementRevision)
      .toBe(context.measurementRevision);

    expect(result.projection.historyVersion)
      .toBe(context.historyVersion);
  });

  it("ignores externally supplied projection fields", () => {
    const input = {
      ...createInput(),

      goalId: "incorrect-goal",
      measurementRevision: 999,
      historyVersion: 999,

      projection: {
        status: "integrity_error",
      },

      state: {
        type: "completion",
        isComplete: true,
      },

      latestEffectiveRecordId: "incorrect-record",
    };

    const result =
      requireSuccessfulRebuilding(input);

    expect(result.projection).toEqual({
      status: "ready",
      goalId: "goal-1",
      measurementRevision: 1,
      historyVersion: 10,

      state: {
        type: "numerical",
        mode: "increase",
        currentValue: 0,
      },

      latestEffectiveRecordId: null,
      calculatedAt: CALCULATED_AT,
    });
  });

  it("does not include unrelated projection fields", () => {
    const result =
      requireSuccessfulRebuilding(createInput());

    expect(
      Object.keys(result.projection).sort(),
    ).toEqual([
      "calculatedAt",
      "goalId",
      "historyVersion",
      "latestEffectiveRecordId",
      "measurementRevision",
      "state",
      "status",
    ]);
  });
});

/* =========================================================
   Directional numerical rebuilding
   ========================================================= */

describe("numerical projection rebuilding", () => {
  it.each([0, 25, 50, 100, 150, -25])(
    "rebuilds increase measurement at %s",
    (value) => {
      const result = expectRebuiltState(
        createInput(
          createIncreaseConfiguration(),
          createSetValueOperation({ value }),
        ),
        {
          type: "numerical",
          mode: "increase",
          currentValue: value,
        },
      );

      expect(result.projection.latestEffectiveRecordId)
        .toBe("record-1");
    },
  );

  it.each([100, 75, 50, 0, -25, 150])(
    "rebuilds decrease measurement at %s",
    (value) => {
      expectRebuiltState(
        createInput(
          createDecreaseConfiguration(),
          createSetValueOperation({ value }),
        ),
        {
          type: "numerical",
          mode: "decrease",
          currentValue: value,
        },
      );
    },
  );

  it.each([1, 25, 50, 100, 150])(
    "rebuilds accumulated measurement at %s",
    (amount) => {
      expectRebuiltState(
        createInput(
          createAccumulationConfiguration(),
          createAddContributionOperation({ amount }),
        ),
        {
          type: "numerical",
          mode: "accumulate",
          currentValue: amount,
        },
      );
    },
  );

  it("rebuilds empty increase history", () => {
    expectRebuiltState(
      createInput(createIncreaseConfiguration()),
      {
        type: "numerical",
        mode: "increase",
        currentValue: 0,
      },
    );
  });

  it("rebuilds empty decrease history", () => {
    expectRebuiltState(
      createInput(createDecreaseConfiguration()),
      {
        type: "numerical",
        mode: "decrease",
        currentValue: 100,
      },
    );
  });

  it("rebuilds empty accumulation history", () => {
    expectRebuiltState(
      createInput(createAccumulationConfiguration()),
      {
        type: "numerical",
        mode: "accumulate",
        currentValue: 0,
      },
    );
  });
});

/* =========================================================
   Percentage rebuilding
   ========================================================= */

describe("percentage projection rebuilding", () => {
  it.each([0, 1, 2500, 5000, 9999, 10000])(
    "rebuilds percentage at %s basis points",
    (percentage) => {
      expectRebuiltState(
        createInput(
          createPercentageConfiguration(),
          createSetPercentageOperation({
            percentage,
          }),
        ),
        {
          type: "percentage",
          currentPercentage: percentage,
        },
      );
    },
  );

  it("rebuilds empty percentage history", () => {
    expectRebuiltState(
      createInput(createPercentageConfiguration()),
      {
        type: "percentage",
        currentPercentage: 0,
      },
    );
  });
});

/* =========================================================
   Qualitative rebuilding
   ========================================================= */

describe("qualitative projection rebuilding", () => {
  it.each([1, 2, 3, 4, 5] as const)(
    "rebuilds qualitative assessment %s",
    (assessment) => {
      expectRebuiltState(
        createInput(
          createQualitativeConfiguration(),
          createRecordAssessmentOperation({
            assessment,
          }),
        ),
        {
          type: "qualitative",
          currentAssessment: assessment,
          latestAssessmentDateKey: "2026-12-07",
        },
      );
    },
  );

  it("rebuilds an unassessed qualitative goal", () => {
    const configuration = {
      ...createQualitativeConfiguration(),
    };

    delete configuration.initialAssessment;

    const result = expectRebuiltState(
      createInput(configuration),
      {
        type: "qualitative",
        currentAssessment: null,
        latestAssessmentDateKey: null,
      },
    );

    expect(result.projection.status)
      .toBe("ready");

    expect(result.recalculation.calculation.progress.status)
      .toBe("unavailable");
  });
});

/* =========================================================
   Initial rebuilding-to-consistency integration
   ========================================================= */

describe("basic rebuilding consistency round trips", () => {
  it.each([
    createInput(createIncreaseConfiguration()),
    createInput(createDecreaseConfiguration()),
    createInput(createAccumulationConfiguration()),
    createInput(createPercentageConfiguration()),

    createInput(
      createIncreaseConfiguration(),
      createSetValueOperation({ value: 75 }),
    ),

    createInput(
      createAccumulationConfiguration(),
      createAddContributionOperation({ amount: 25 }),
    ),

    createInput(
      createPercentageConfiguration(),
      createSetPercentageOperation({
        percentage: 7500,
      }),
    ),

    createInput(
      createQualitativeConfiguration(),
      createRecordAssessmentOperation({
        assessment: 4,
      }),
    ),
  ])("rebuilds an independently consistent projection %#", (input) => {
    const rebuilt =
      requireSuccessfulRebuilding(input);

    const verified =
      validateGoalProjectionConsistency({
        projection: rebuilt.projection,
        recalculation: input.recalculation,
      });

    expect(verified.status).toBe("success");

    if (verified.status === "success") {
      expect(verified.projection)
        .toEqual(rebuilt.projection);

      expect(verified.recalculation.state)
        .toEqual(rebuilt.recalculation.state);
    }
  });
});

/* =========================================================
   Lifecycle projection rebuilding
   ========================================================= */

import {
  createCompletionConfiguration,
  createEqualMilestoneConfiguration,
  createCustomMilestoneConfiguration,
  createHybridIncreaseConfiguration,
  createHybridDecreaseConfiguration,
  createHybridAccumulationConfiguration,
  createHybridPercentageConfiguration,
  createMeasurementAllocation,
} from "../testing/measurementCompatibilityFixtures";

import {
  createStructuralRevision,
} from "../testing/revisionIntegrityFixtures";

describe("Lifecycle projection rebuilding", () => {
  it.each([
    ["not_started", false],
    ["active", false],
    ["paused", false],
    ["completed", true],
    ["abandoned", false],
  ] as const)(
    "rebuilds lifecycle status %s",
    (lifecycleStatus, isComplete) => {
      const input =
        createInput(createCompletionConfiguration());

      const result = expectRebuiltState(
        {
          ...input,

          recalculation: {
            ...input.recalculation,
            lifecycleStatus,
          },
        },
        {
          type: "completion",
          isComplete,
        },
      );

      expect(result.projection.latestEffectiveRecordId)
        .toBeNull();
    },
  );

  it("rejects missing lifecycle evidence", () => {
    const result = rebuildGoalProjection(
      createInput(createCompletionConfiguration()),
    );

    expect(result).toEqual({
      status: "error",
      errorCode: "recalculation_failure",
      cause: {
        status: "error",
        errorCode: "missing_lifecycle_status",
      },
    });

    expect(result).not.toHaveProperty("projection");
  });

  it.each([
    null,
    "",
    "invalid",
    "complete",
    42,
    true,
    {},
    [],
  ])("rejects invalid lifecycle evidence %j", (lifecycleStatus) => {
    const input =
      createInput(createCompletionConfiguration());

    expect(
      rebuildGoalProjection({
        ...input,

        recalculation: {
          ...input.recalculation,
          lifecycleStatus,
        },
      }),
    ).toEqual({
      status: "error",
      errorCode: "recalculation_failure",
      cause: {
        status: "error",
        errorCode: "invalid_lifecycle_status",
      },
    });
  });

  it("rebuilds completion after lifecycle changes", () => {
    const input =
      createInput(createCompletionConfiguration());

    const completed = requireSuccessfulRebuilding({
      ...input,

      recalculation: {
        ...input.recalculation,
        lifecycleStatus: "completed",
      },
    });

    const reopened = requireSuccessfulRebuilding({
      ...input,

      recalculation: {
        ...input.recalculation,
        lifecycleStatus: "active",
      },
    });

    expect(completed.projection.state).toEqual({
      type: "completion",
      isComplete: true,
    });

    expect(reopened.projection.state).toEqual({
      type: "completion",
      isComplete: false,
    });
  });
});

/* =========================================================
   Authoritative milestone rebuilding fixtures
   ========================================================= */

function createMilestoneRebuildingInput(
  configuration: GoalMeasurementConfig =
    createEqualMilestoneConfiguration(),

  firstComplete = false,

  secondComplete = false,

  operation?: GoalProgressOperation,
): GoalProjectionRebuildingInput {
  const input =
    createInput(configuration, operation);

  const allocation =
    createMeasurementAllocation(configuration);

  if (allocation === undefined) {
    throw new Error(
      "Expected milestone allocation.",
    );
  }

  return {
    ...input,

    recalculation: {
      ...input.recalculation,

      milestoneEvidence: {
        structuralRevision:
          createStructuralRevision({
            userId: "user-1",
            goalId: "goal-1",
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
            isComplete: firstComplete,
          },
          {
            milestoneId: "milestone-2",
            isComplete: secondComplete,
          },
        ],
      },
    },
  };
}

function requireConsistentRebuilding(
  input: GoalProjectionRebuildingInput,
) {
  const rebuilt =
    requireSuccessfulRebuilding(input);

  const verified =
    validateGoalProjectionConsistency({
      projection: rebuilt.projection,
      recalculation: input.recalculation,
    });

  if (verified.status !== "success") {
    throw new Error(
      `Rebuilt projection failed verification: ${JSON.stringify(verified)}`,
    );
  }

  expect(verified.projection)
    .toEqual(rebuilt.projection);

  expect(verified.recalculation.state)
    .toEqual(rebuilt.recalculation.state);

  return rebuilt;
}

/* =========================================================
   Equal and custom milestone projection rebuilding
   ========================================================= */

describe("milestone projection rebuilding", () => {
  const completionCases = [
    [false, false, 0],
    [true, false, 1],
    [false, true, 1],
    [true, true, 2],
  ] as const;

  it.each(completionCases)(
    "rebuilds equal milestones %s / %s",
    (firstComplete, secondComplete, count) => {
      const result =
        requireConsistentRebuilding(
          createMilestoneRebuildingInput(
            createEqualMilestoneConfiguration(),
            firstComplete,
            secondComplete,
          ),
        );

      expect(result.projection.state)
        .toMatchObject({
          type: "milestone",
          completedMilestoneCount: count,
        });

      expect(result.projection.latestEffectiveRecordId)
        .toBeNull();
    },
  );

  it.each([
    [false, false, 0, 0],
    [true, false, 1, 6000],
    [false, true, 1, 4000],
    [true, true, 2, 10000],
  ] as const)(
    "rebuilds custom milestones %s / %s",
    (
      firstComplete,
      secondComplete,
      count,
      completedWeight,
    ) => {
      const result =
        requireConsistentRebuilding(
          createMilestoneRebuildingInput(
            createCustomMilestoneConfiguration(),
            firstComplete,
            secondComplete,
          ),
        );

      expect(result.projection.state)
        .toMatchObject({
          type: "milestone",
          completedMilestoneCount: count,
        });

      expect(result.recalculation.calculation.progress.status)
        .toBe("available");

      const progress = toPublicGoalProgress(
        result.recalculation.calculation.progress,
      );

      expect(progress).toMatchObject({
        status: "available",
        rawPercentage: completedWeight / 100,
      });
    },
  );

  it.each([
    createEqualMilestoneConfiguration(),
    createCustomMilestoneConfiguration(),
  ])("rejects missing milestone evidence %#", (configuration) => {
    expect(
      rebuildGoalProjection(
        createInput(configuration),
      ),
    ).toEqual({
      status: "error",
      errorCode: "recalculation_failure",
      cause: {
        status: "error",
        errorCode: "missing_milestone_evidence",
      },
    });
  });

  it.each([
    null,
    [],
    {},
    "",
    42,
    true,
  ])("rejects malformed milestone evidence %j", (milestoneEvidence) => {
    const input =
      createMilestoneRebuildingInput();

    expect(
      rebuildGoalProjection({
        ...input,

        recalculation: {
          ...input.recalculation,
          milestoneEvidence,
        },
      }),
    ).toEqual({
      status: "error",
      errorCode: "recalculation_failure",
      cause: {
        status: "error",
        errorCode: "invalid_milestone_evidence",
      },
    });
  });

  it("rebuilds changed milestone completion evidence", () => {
    const first =
      requireSuccessfulRebuilding(
        createMilestoneRebuildingInput(
          createEqualMilestoneConfiguration(),
          false,
          false,
        ),
      );

    const second =
      requireSuccessfulRebuilding(
        createMilestoneRebuildingInput(
          createEqualMilestoneConfiguration(),
          true,
          true,
        ),
      );

    expect(first.projection.state)
      .toMatchObject({
        completedMilestoneCount: 0,
      });

    expect(second.projection.state)
      .toMatchObject({
        completedMilestoneCount: 2,
      });
  });
});

/* =========================================================
   Hybrid projection rebuilding
   ========================================================= */

describe("hybrid projection rebuilding", () => {
  const configurations = [
    {
      configuration:
        createHybridIncreaseConfiguration(),

      operation:
        createSetValueOperation({ value: 75 }),

      expectedSecondary: {
        type: "numerical",
        mode: "increase",
        currentValue: 75,
      },
    },
    {
      configuration:
        createHybridDecreaseConfiguration(),

      operation:
        createSetValueOperation({ value: 25 }),

      expectedSecondary: {
        type: "numerical",
        mode: "decrease",
        currentValue: 25,
      },
    },
    {
      configuration:
        createHybridAccumulationConfiguration(),

      operation:
        createAddContributionOperation({
          amount: 75,
        }),

      expectedSecondary: {
        type: "numerical",
        mode: "accumulate",
        currentValue: 75,
      },
    },
    {
      configuration:
        createHybridPercentageConfiguration(),

      operation:
        createSetPercentageOperation({
          percentage: 7500,
        }),

      expectedSecondary: {
        type: "percentage",
        currentPercentage: 7500,
      },
    },
  ];

  const completionCases = [
    [false, false, 0],
    [true, false, 1],
    [false, true, 1],
    [true, true, 2],
  ] as const;

  describe.each(configurations)(
    "hybrid configuration %#",
    ({
      configuration,
      operation,
      expectedSecondary,
    }) => {
      it.each(completionCases)(
        "rebuilds milestone completion %s / %s",
        (firstComplete, secondComplete, count) => {
          const result =
            requireConsistentRebuilding(
              createMilestoneRebuildingInput(
                configuration,
                firstComplete,
                secondComplete,
                operation,
              ),
            );

          expect(result.projection.state)
            .toMatchObject({
              type: "hybrid",

              milestoneComponent: {
                completedMilestoneCount: count,
              },

              secondaryComponent:
                expectedSecondary,
            });

          expect(
            result.projection.latestEffectiveRecordId,
          ).toBe("record-1");
        },
      );

      it("rebuilds without secondary progress history", () => {
        const result =
          requireConsistentRebuilding(
            createMilestoneRebuildingInput(
              configuration,
              true,
              false,
            ),
          );

        expect(result.projection.state)
          .toMatchObject({
            type: "hybrid",

            milestoneComponent: {
              completedMilestoneCount: 1,
            },
          });

        expect(
          result.projection.latestEffectiveRecordId,
        ).toBeNull();
      });

      it("rejects missing milestone evidence", () => {
        expect(
          rebuildGoalProjection(
            createInput(configuration, operation),
          ),
        ).toEqual({
          status: "error",
          errorCode: "recalculation_failure",
          cause: {
            status: "error",
            errorCode: "missing_milestone_evidence",
          },
        });
      });
    },
  );
});

/* =========================================================
   Maintain-range projection rebuilding
   ========================================================= */

import {
  createMaintainRangeConfiguration,
  createRecordObservationOperation,
} from "../testing/measurementCompatibilityFixtures";

import {
  shiftGoalAssessmentSlot,
} from "./goalAssessmentSlots";

type ObservationHistoryMutations =
  NonNullable<
    Parameters<typeof createProgressHistoryFixture>[0]
  >;

function createMaintainRangeRebuildingInput(
  values: readonly number[] = [],

  mutations: ObservationHistoryMutations = [],
): GoalProjectionRebuildingInput {
  const configuration =
    createMaintainRangeConfiguration();

  const measurementRevision =
    createInitialMeasurementRevision(
      configuration,
      {
        effectiveDateKey: "2026-12-01",
      },
    );

  const fixtures = values.map(
    (value, index) => {
      const recordId =
        "observation-" + (index + 1);

      const dateKey =
        shiftGoalAssessmentSlot(
          "2026-12-01",
          "daily",
          index,
        );

      return createProgressHistoryFixture(
        index === values.length - 1
          ? mutations
          : [],
        {
          id: recordId + "-revision-1",

          recordId,

          operationId:
            recordId + "-operation-1",

          effectiveDateKey: dateKey,

          operation:
            createRecordObservationOperation({
              value,
              assessmentSlotKey: dateKey,
            }),
        },
        {
          sequence: index + 1,
        },
      );
    },
  );

  return {
    calculatedAt: CALCULATED_AT,

    recalculation: {
      reconstruction: {
        context: {
          userId: measurementRevision.userId,
          goalId: measurementRevision.goalId,

          measurementRevision: 1,

          historyVersion:
            values.length + mutations.length + 10,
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

      assessmentEvidence: {
        period: {
          startDateKey: "2026-12-01",
          endDateKey: "2026-12-10",
          asOfDateKey: "2026-12-10",
        },

        expectedProgressRecordCount:
          values.length,
      },
    },
  };
}

describe("Maintain-range projection rebuilding", () => {
  it("rebuilds empty observation history", () => {
    const result =
      requireConsistentRebuilding(
        createMaintainRangeRebuildingInput(),
      );

    expect(result.projection.state)
      .toMatchObject({
        type: "numerical",
        mode: "maintain_range",

        latestObservation: null,
        latestObservationDateKey: null,
      });

    expect(result.projection.latestEffectiveRecordId)
      .toBeNull();

    expect(result.recalculation.calculation.progress.status)
      .toBe("unavailable");
  });

  it.each([
    0,
    5,
    10,
    15,
    20,
    25,
    100,
  ])("rebuilds observation value %s", (value) => {
    const result =
      requireConsistentRebuilding(
        createMaintainRangeRebuildingInput([
          value,
        ]),
      );

    expect(result.projection.state)
      .toMatchObject({
        type: "numerical",
        mode: "maintain_range",

        latestObservation: value,
        latestObservationDateKey: "2026-12-01",
      });

    expect(result.projection.latestEffectiveRecordId)
      .toBe("observation-1");
  });

  it.each([
    {
      values: Array(10).fill(15),
      expectedPercentage: 100,
    },
    {
      values: Array(10).fill(5),
      expectedPercentage: 0,
    },
    {
      values: Array(10).fill(25),
      expectedPercentage: 0,
    },
    {
      values: [
        15, 5, 15, 5, 15,
        5, 15, 5, 15, 5,
      ],
      expectedPercentage: 50,
    },
    {
      values: Array(10).fill(10),
      expectedPercentage: 100,
    },
    {
      values: Array(10).fill(20),
      expectedPercentage: 100,
    },
  ])(
    "rebuilds assessment consistency %#",
    ({ values, expectedPercentage }) => {
      const result =
        requireConsistentRebuilding(
          createMaintainRangeRebuildingInput(
            values,
          ),
        );

      expect(
        toPublicGoalProgress(
          result.recalculation.calculation.progress,
        ),
      ).toMatchObject({
        status: "available",
        rawPercentage: expectedPercentage,
      });

      expect(result.projection.state)
        .toMatchObject({
          latestObservation:
            values[values.length - 1],

          latestObservationDateKey:
            "2026-12-10",
        });

      expect(result.projection.latestEffectiveRecordId)
        .toBe("observation-10");
    },
  );

  it("preserves corrected observation state", () => {
    const result =
      requireConsistentRebuilding(
        createMaintainRangeRebuildingInput(
          Array(10).fill(15),
          [
            {
              type: "correction",

              operation:
                createRecordObservationOperation({
                  value: 25,
                  assessmentSlotKey: "2026-12-10",
                }),
            },
          ],
        ),
      );

    expect(result.projection.state)
      .toMatchObject({
        latestObservation: 25,
        latestObservationDateKey: "2026-12-10",
      });

    expect(
      toPublicGoalProgress(
        result.recalculation.calculation.progress,
      ),
    ).toMatchObject({
      status: "available",
      rawPercentage: 90,
    });

    expect(result.projection.latestEffectiveRecordId)
      .toBe("observation-10");
  });

  it("excludes the latest voided observation", () => {
    const result =
      requireConsistentRebuilding(
        createMaintainRangeRebuildingInput(
          [10, 15, 25],
          [{ type: "void" }],
        ),
      );

    expect(result.projection.state)
      .toMatchObject({
        latestObservation: 15,
        latestObservationDateKey: "2026-12-02",
      });

    expect(result.projection.latestEffectiveRecordId)
      .toBe("observation-2");
  });

  it("rebuilds an entirely voided observation history", () => {
    const result =
      requireConsistentRebuilding(
        createMaintainRangeRebuildingInput(
          [15],
          [{ type: "void" }],
        ),
      );

    expect(result.projection.state)
      .toMatchObject({
        latestObservation: null,
        latestObservationDateKey: null,
      });

    expect(result.projection.latestEffectiveRecordId)
      .toBeNull();

    expect(result.recalculation.calculation.progress.status)
      .toBe("unavailable");
  });

  it("restores the latest effective observation", () => {
    const result =
      requireConsistentRebuilding(
        createMaintainRangeRebuildingInput(
          [10, 15, 25],
          [
            { type: "void" },
            { type: "restore" },
          ],
        ),
      );

    expect(result.projection.state)
      .toMatchObject({
        latestObservation: 25,
        latestObservationDateKey: "2026-12-03",
      });

    expect(result.projection.latestEffectiveRecordId)
      .toBe("observation-3");
  });

  it("restores complete assessment history", () => {
    const result =
      requireConsistentRebuilding(
        createMaintainRangeRebuildingInput(
          Array(10).fill(15),
          [
            { type: "void" },
            { type: "restore" },
          ],
        ),
      );

    expect(
      toPublicGoalProgress(
        result.recalculation.calculation.progress,
      ),
    ).toMatchObject({
      status: "available",
      rawPercentage: 100,
    });
  });
});

/* =========================================================
   Assessment evidence failure propagation
   ========================================================= */

describe("maintain-range rebuilding evidence validation", () => {
  it("rejects missing assessment evidence", () => {
    expect(
      rebuildGoalProjection(
        createInput(
          createMaintainRangeConfiguration(),
        ),
      ),
    ).toEqual({
      status: "error",
      errorCode: "recalculation_failure",
      cause: {
        status: "error",
        errorCode: "missing_assessment_evidence",
      },
    });
  });

  it.each([
    null,
    [],
    {},
    "",
    42,
    true,
  ])("rejects malformed assessment evidence %j", (assessmentEvidence) => {
    const input =
      createMaintainRangeRebuildingInput();

    const result =
      rebuildGoalProjection({
        ...input,

        recalculation: {
          ...input.recalculation,
          assessmentEvidence,
        },
      });

    expect(result).toEqual({
      status: "error",
      errorCode: "recalculation_failure",
      cause: {
        status: "error",
        errorCode: "invalid_assessment_evidence",
      },
    });

    expect(result).not.toHaveProperty("projection");
    expect(result).not.toHaveProperty("recalculation");
  });

  it.each([
    -1,
    1.5,
    null,
    "10",
    Number.MAX_SAFE_INTEGER + 1,
  ])("rejects invalid expected record count %j", (count) => {
    const input =
      createMaintainRangeRebuildingInput();

    const result =
      rebuildGoalProjection({
        ...input,

        recalculation: {
          ...input.recalculation,

          assessmentEvidence: {
            period: {
              startDateKey: "2026-12-01",
              endDateKey: "2026-12-10",
              asOfDateKey: "2026-12-10",
            },

            expectedProgressRecordCount: count,
          },
        },
      });

    expect(result).toEqual({
      status: "error",
      errorCode: "recalculation_failure",
      cause: {
        status: "error",
        errorCode: "invalid_assessment_evidence",
      },
    });
  });

  it("rejects assessment history count conflicts", () => {
    const input =
      createMaintainRangeRebuildingInput(
        Array(10).fill(15),
      );

    const result =
      rebuildGoalProjection({
        ...input,

        recalculation: {
          ...input.recalculation,

          assessmentEvidence: {
            period: {
              startDateKey: "2026-12-01",
              endDateKey: "2026-12-10",
              asOfDateKey: "2026-12-10",
            },

            expectedProgressRecordCount: 11,
          },
        },
      });

    expect(result).toMatchObject({
      status: "error",
      errorCode: "recalculation_failure",
      cause: {
        status: "error",
        errorCode: "calculation_failure",
      },
    });

    expect(result).not.toHaveProperty("projection");
    expect(result).not.toHaveProperty("recalculation");
  });

  it("rejects assessment evidence for non-assessment measurements", () => {
    const input = createInput();

    const result =
      rebuildGoalProjection({
        ...input,

        recalculation: {
          ...input.recalculation,

          assessmentEvidence: {
            period: {
              startDateKey: "2026-12-01",
              endDateKey: "2026-12-10",
              asOfDateKey: "2026-12-10",
            },

            expectedProgressRecordCount: 0,
          },
        },
      });

    expect(result).toEqual({
      status: "error",
      errorCode: "recalculation_failure",
      cause: {
        status: "error",
        errorCode: "unexpected_assessment_evidence",
      },
    });
  });
});

/* =========================================================
   Historical mutation projection rebuilding
   ========================================================= */

import {
  createMeasurementRevision,
} from "../testing/measurementCompatibilityFixtures";

type RebuildingHistoryMutations =
  NonNullable<
    Parameters<typeof createProgressHistoryFixture>[0]
  >;

function createHistoricalRebuildingInput(
  mutations: RebuildingHistoryMutations = [],

  configuration: GoalMeasurementConfig =
    createIncreaseConfiguration(),

  operation: GoalProgressOperation =
    createSetValueOperation({ value: 50 }),
): GoalProjectionRebuildingInput {
  const input = createInput(configuration);

  const fixture =
    createProgressHistoryFixture(
      mutations,
      { operation },
    );

  return {
    ...input,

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

describe("Historical mutation projection rebuilding", () => {
  it.each([0, 25, 75, 100, 150, -25])(
    "rebuilds corrected numerical value %s",
    (value) => {
      const result =
        requireConsistentRebuilding(
          createHistoricalRebuildingInput([
            {
              type: "correction",
              operation:
                createSetValueOperation({ value }),
            },
          ]),
        );

      expect(result.projection.state).toEqual({
        type: "numerical",
        mode: "increase",
        currentValue: value,
      });

      expect(result.projection.latestEffectiveRecordId)
        .toBe("record-1");
    },
  );

  it("rebuilds multiple historical corrections", () => {
    const result =
      requireConsistentRebuilding(
        createHistoricalRebuildingInput([
          {
            type: "correction",
            operation:
              createSetValueOperation({ value: 75 }),
          },
          {
            type: "correction",
            operation:
              createSetValueOperation({ value: 90 }),
          },
        ]),
      );

    expect(result.projection.state).toEqual({
      type: "numerical",
      mode: "increase",
      currentValue: 90,
    });
  });

  it("excludes voided progress", () => {
    const result =
      requireConsistentRebuilding(
        createHistoricalRebuildingInput([
          { type: "void" },
        ]),
      );

    expect(result.projection.state).toEqual({
      type: "numerical",
      mode: "increase",
      currentValue: 0,
    });

    expect(result.projection.latestEffectiveRecordId)
      .toBeNull();
  });

  it("restores voided progress", () => {
    const result =
      requireConsistentRebuilding(
        createHistoricalRebuildingInput([
          { type: "void" },
          { type: "restore" },
        ]),
      );

    expect(result.projection.state).toEqual({
      type: "numerical",
      mode: "increase",
      currentValue: 50,
    });

    expect(result.projection.latestEffectiveRecordId)
      .toBe("record-1");
  });

  it("restores corrected progress", () => {
    const result =
      requireConsistentRebuilding(
        createHistoricalRebuildingInput([
          {
            type: "correction",
            operation:
              createSetValueOperation({ value: 80 }),
          },
          { type: "void" },
          { type: "restore" },
        ]),
      );

    expect(result.projection.state).toEqual({
      type: "numerical",
      mode: "increase",
      currentValue: 80,
    });
  });

  it("rebuilds a correction after restoration", () => {
    const result =
      requireConsistentRebuilding(
        createHistoricalRebuildingInput([
          { type: "void" },
          { type: "restore" },
          {
            type: "correction",
            operation:
              createSetValueOperation({ value: 95 }),
          },
        ]),
      );

    expect(result.projection.state).toEqual({
      type: "numerical",
      mode: "increase",
      currentValue: 95,
    });
  });

  it("excludes progress after repeated voiding", () => {
    const result =
      requireConsistentRebuilding(
        createHistoricalRebuildingInput([
          { type: "void" },
          { type: "restore" },
          { type: "void" },
        ]),
      );

    expect(result.projection.state).toEqual({
      type: "numerical",
      mode: "increase",
      currentValue: 0,
    });

    expect(result.projection.latestEffectiveRecordId)
      .toBeNull();
  });

  it("rebuilds corrected accumulation", () => {
    const result =
      requireConsistentRebuilding(
        createHistoricalRebuildingInput(
          [
            {
              type: "correction",
              operation:
                createAddContributionOperation({
                  amount: 75,
                }),
            },
          ],
          createAccumulationConfiguration(),
          createAddContributionOperation({
            amount: 25,
          }),
        ),
      );

    expect(result.projection.state).toEqual({
      type: "numerical",
      mode: "accumulate",
      currentValue: 75,
    });
  });

  it("excludes voided accumulation", () => {
    const result =
      requireConsistentRebuilding(
        createHistoricalRebuildingInput(
          [{ type: "void" }],
          createAccumulationConfiguration(),
          createAddContributionOperation({
            amount: 25,
          }),
        ),
      );

    expect(result.projection.state).toEqual({
      type: "numerical",
      mode: "accumulate",
      currentValue: 0,
    });
  });

  it("rebuilds corrected percentage progress", () => {
    const result =
      requireConsistentRebuilding(
        createHistoricalRebuildingInput(
          [
            {
              type: "correction",
              operation:
                createSetPercentageOperation({
                  percentage: 8500,
                }),
            },
          ],
          createPercentageConfiguration(),
          createSetPercentageOperation({
            percentage: 2500,
          }),
        ),
      );

    expect(result.projection.state).toEqual({
      type: "percentage",
      currentPercentage: 8500,
    });
  });

  it("rebuilds corrected qualitative assessment", () => {
    const result =
      requireConsistentRebuilding(
        createHistoricalRebuildingInput(
          [
            {
              type: "correction",
              effectiveDateKey: "2026-12-08",
              operation:
                createRecordAssessmentOperation({
                  assessment: 5,
                }),
            },
          ],
          createQualitativeConfiguration(),
          createRecordAssessmentOperation({
            assessment: 2,
          }),
        ),
      );

    expect(result.projection.state).toEqual({
      type: "qualitative",
      currentAssessment: 5,
      latestAssessmentDateKey: "2026-12-08",
    });
  });

  it("preserves historical revision collections", () => {
    const input =
      createHistoricalRebuildingInput([
        {
          type: "correction",
          operation:
            createSetValueOperation({ value: 75 }),
        },
        { type: "void" },
        { type: "restore" },
      ]);

    const result =
      requireSuccessfulRebuilding(input);

    expect(
      result.recalculation.reconstruction.history.records,
    ).toHaveLength(1);

    expect(
      result.recalculation.reconstruction.history.revisions,
    ).toHaveLength(4);

    expect(result.projection.state).toEqual({
      type: "numerical",
      mode: "increase",
      currentValue: 75,
    });
  });
});

/* =========================================================
   Measurement revision projection rebuilding
   ========================================================= */

type RebuildingMeasurementTransition =
  ReturnType<typeof createMeasurementRevision>["transition"];

function createMultiRevisionRebuildingInput(
  transition: RebuildingMeasurementTransition,

  mutations: RebuildingHistoryMutations = [],

  configuration: GoalMeasurementConfig =
    createIncreaseConfiguration(),
): GoalProjectionRebuildingInput {
  const input =
    createHistoricalRebuildingInput(mutations);

  const first =
    createInitialMeasurementRevision(
      createIncreaseConfiguration(),
    );

  const second =
    createMeasurementRevision({
      revision: 2,
      configuration,
      transition,
    });

  return {
    ...input,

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

describe("Measurement revision projection rebuilding", () => {
  it("rebuilds inherited measurement state", () => {
    const result =
      requireConsistentRebuilding(
        createMultiRevisionRebuildingInput({
          type: "inherited",
          sourceRevision: 1,
        }),
      );

    expect(result.projection.measurementRevision)
      .toBe(2);

    expect(result.projection.state).toEqual({
      type: "numerical",
      mode: "increase",
      currentValue: 50,
    });

    expect(result.projection.latestEffectiveRecordId)
      .toBe("record-1");
  });

  it("rebuilds inherited corrected measurement state", () => {
    const result =
      requireConsistentRebuilding(
        createMultiRevisionRebuildingInput(
          {
            type: "inherited",
            sourceRevision: 1,
          },
          [
            {
              type: "correction",
              operation:
                createSetValueOperation({
                  value: 80,
                }),
            },
          ],
        ),
      );

    expect(result.projection.state).toEqual({
      type: "numerical",
      mode: "increase",
      currentValue: 80,
    });
  });

  it("rebuilds inherited voided measurement state", () => {
    const result =
      requireConsistentRebuilding(
        createMultiRevisionRebuildingInput(
          {
            type: "inherited",
            sourceRevision: 1,
          },
          [{ type: "void" }],
        ),
      );

    expect(result.projection.state).toEqual({
      type: "numerical",
      mode: "increase",
      currentValue: 0,
    });

    expect(result.projection.latestEffectiveRecordId)
      .toBeNull();
  });

  it("rebuilds inherited restored measurement state", () => {
    const result =
      requireConsistentRebuilding(
        createMultiRevisionRebuildingInput(
          {
            type: "inherited",
            sourceRevision: 1,
          },
          [
            { type: "void" },
            { type: "restore" },
          ],
        ),
      );

    expect(result.projection.state).toEqual({
      type: "numerical",
      mode: "increase",
      currentValue: 50,
    });
  });

  it("rebuilds explicitly reset measurement state", () => {
    const result =
      requireConsistentRebuilding(
        createMultiRevisionRebuildingInput({
          type: "explicit_reset",

          initialState: {
            type: "numerical",
            mode: "increase",
            currentValue: 20,
          },
        }),
      );

    expect(result.projection.measurementRevision)
      .toBe(2);

    expect(result.projection.state).toEqual({
      type: "numerical",
      mode: "increase",
      currentValue: 20,
    });

    expect(result.projection.latestEffectiveRecordId)
      .toBe("record-1");
  });

  it("preserves explicit reset after historical correction", () => {
    const result =
      requireConsistentRebuilding(
        createMultiRevisionRebuildingInput(
          {
            type: "explicit_reset",

            initialState: {
              type: "numerical",
              mode: "increase",
              currentValue: 20,
            },
          },
          [
            {
              type: "correction",
              operation:
                createSetValueOperation({
                  value: 95,
                }),
            },
          ],
        ),
      );

    expect(result.projection.state).toEqual({
      type: "numerical",
      mode: "increase",
      currentValue: 20,
    });
  });

  it("preserves explicit reset after historical voiding", () => {
    const result =
      requireConsistentRebuilding(
        createMultiRevisionRebuildingInput(
          {
            type: "explicit_reset",

            initialState: {
              type: "numerical",
              mode: "increase",
              currentValue: 20,
            },
          },
          [{ type: "void" }],
        ),
      );

    expect(result.projection.state).toEqual({
      type: "numerical",
      mode: "increase",
      currentValue: 20,
    });

    expect(result.projection.latestEffectiveRecordId)
      .toBeNull();
  });
});

/* =========================================================
   Deterministic historical projection ordering
   ========================================================= */

function createOrderingRebuildingInput(
  reverse = false,

  secondMutations: RebuildingHistoryMutations = [],

  secondDateKey = "2026-12-08",
): GoalProjectionRebuildingInput {
  const input = createInput();

  const first =
    createProgressHistoryFixture(
      [],
      {
        id: "ordering-1-revision-1",
        recordId: "ordering-1",
        operationId: "ordering-1-operation-1",

        effectiveDateKey: "2026-12-07",

        operation:
          createSetValueOperation({ value: 25 }),
      },
      {
        sequence: 1,
      },
    );

  const second =
    createProgressHistoryFixture(
      secondMutations,
      {
        id: "ordering-2-revision-1",
        recordId: "ordering-2",
        operationId: "ordering-2-operation-1",

        effectiveDateKey: secondDateKey,

        operation:
          createSetValueOperation({ value: 75 }),
      },
      {
        sequence: 2,
      },
    );

  const records = [
    first.record,
    second.record,
  ];

  const revisions = [
    ...first.revisions,
    ...second.revisions,
  ];

  return {
    ...input,

    recalculation: {
      ...input.recalculation,

      reconstruction: {
        ...input.recalculation.reconstruction,

        records:
          reverse
            ? records.reverse()
            : records,

        revisions:
          reverse
            ? revisions.reverse()
            : revisions,
      },
    },
  };
}

describe("Deterministic historical projection ordering", () => {
  it("selects the latest effective record", () => {
    const result =
      requireConsistentRebuilding(
        createOrderingRebuildingInput(),
      );

    expect(result.projection.latestEffectiveRecordId)
      .toBe("ordering-2");

    expect(result.projection.state).toEqual({
      type: "numerical",
      mode: "increase",
      currentValue: 75,
    });
  });

  it("produces identical projections for reversed history", () => {
    const forward =
      requireSuccessfulRebuilding(
        createOrderingRebuildingInput(),
      );

    const reversed =
      requireSuccessfulRebuilding(
        createOrderingRebuildingInput(true),
      );

    expect(reversed.projection)
      .toEqual(forward.projection);
  });

  it("resolves equal effective dates by sequence", () => {
    const result =
      requireConsistentRebuilding(
        createOrderingRebuildingInput(
          true,
          [],
          "2026-12-07",
        ),
      );

    expect(result.projection.latestEffectiveRecordId)
      .toBe("ordering-2");

    expect(result.projection.state).toEqual({
      type: "numerical",
      mode: "increase",
      currentValue: 75,
    });
  });

  it("prioritizes effective date over sequence", () => {
    const result =
      requireConsistentRebuilding(
        createOrderingRebuildingInput(
          true,
          [],
          "2026-12-06",
        ),
      );

    expect(result.projection.latestEffectiveRecordId)
      .toBe("ordering-1");

    expect(result.projection.state).toEqual({
      type: "numerical",
      mode: "increase",
      currentValue: 25,
    });
  });

  it("reorders corrected effective dates", () => {
    const result =
      requireConsistentRebuilding(
        createOrderingRebuildingInput(
          false,
          [
            {
              type: "correction",
              effectiveDateKey: "2026-12-06",
            },
          ],
        ),
      );

    expect(result.projection.latestEffectiveRecordId)
      .toBe("ordering-1");

    expect(result.projection.state).toEqual({
      type: "numerical",
      mode: "increase",
      currentValue: 25,
    });
  });

  it("excludes the latest voided record", () => {
    const result =
      requireConsistentRebuilding(
        createOrderingRebuildingInput(
          true,
          [{ type: "void" }],
        ),
      );

    expect(result.projection.latestEffectiveRecordId)
      .toBe("ordering-1");

    expect(result.projection.state).toEqual({
      type: "numerical",
      mode: "increase",
      currentValue: 25,
    });
  });

  it("restores the latest effective record", () => {
    const result =
      requireConsistentRebuilding(
        createOrderingRebuildingInput(
          true,
          [
            { type: "void" },
            { type: "restore" },
          ],
        ),
      );

    expect(result.projection.latestEffectiveRecordId)
      .toBe("ordering-2");

    expect(result.projection.state).toEqual({
      type: "numerical",
      mode: "increase",
      currentValue: 75,
    });
  });
});

/* =========================================================
   Defensive projection rebuilding
   ========================================================= */

function expectRebuildingFailure(
  input: GoalProjectionRebuildingInput,
  causeCode: string,
) {
  const result = rebuildGoalProjection(input);

  expect(result).toMatchObject({
    status: "error",
    errorCode: "recalculation_failure",
    cause: {
      status: "error",
      errorCode: causeCode,
    },
  });

  expect(result).not.toHaveProperty("projection");
  expect(result).not.toHaveProperty("recalculation");

  return result;
}

describe("Defensive projection rebuilding", () => {
  it.each([
    null,
    undefined,
    [],
    {},
    "",
    42,
    true,
  ])("rejects malformed reconstruction context %j", (context) => {
    const input = createInput();

    expectRebuildingFailure(
      {
        ...input,

        recalculation: {
          ...input.recalculation,

          reconstruction: {
            ...input.recalculation.reconstruction,
            context,
          },
        },
      },
      "reconstruction_failure",
    );
  });

  it.each([
    "records",
    "revisions",
    "measurementRevisions",
  ] as const)(
    "rejects missing authoritative collection %s",
    (collection) => {
      const input =
        createHistoricalRebuildingInput();

      expectRebuildingFailure(
        {
          ...input,

          recalculation: {
            ...input.recalculation,

            reconstruction: {
              ...input.recalculation.reconstruction,

              [collection]: undefined,
            },
          },
        },
        "reconstruction_failure",
      );
    },
  );

  it("rejects conflicting measurement revision context", () => {
    const input = createInput();

    expectRebuildingFailure(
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
      "reconstruction_failure",
    );
  });

  it("rejects foreign goal history", () => {
    const input =
      createHistoricalRebuildingInput();

    expectRebuildingFailure(
      {
        ...input,

        recalculation: {
          ...input.recalculation,

          reconstruction: {
            ...input.recalculation.reconstruction,

            context: {
              userId: "user-1",
              goalId: "foreign-goal",
              measurementRevision: 1,
              historyVersion: 10,
            },
          },
        },
      },
      "reconstruction_failure",
    );
  });

  it("rejects foreign user history", () => {
    const input =
      createHistoricalRebuildingInput();

    expectRebuildingFailure(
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
      "reconstruction_failure",
    );
  });

  it("rejects incomplete immutable progress history", () => {
    const input =
      createHistoricalRebuildingInput([
        {
          type: "correction",
          operation:
            createSetValueOperation({ value: 80 }),
        },
      ]);

    expectRebuildingFailure(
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
      "reconstruction_failure",
    );
  });

  it("rejects missing measurement revision history", () => {
    const input =
      createHistoricalRebuildingInput();

    expectRebuildingFailure(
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
      "reconstruction_failure",
    );
  });

  it("rejects unexpected milestone evidence", () => {
    const input = createInput();

    expectRebuildingFailure(
      {
        ...input,

        recalculation: {
          ...input.recalculation,

          milestoneEvidence: {
            structuralRevision: {},
            completionEvidence: [],
          },
        },
      },
      "unexpected_milestone_evidence",
    );
  });

  it("never returns a supplied stale projection after failure", () => {
    const valid =
      requireSuccessfulRebuilding(createInput());

    const input = {
      ...createInput(),

      projection: valid.projection,

      recalculation: {
        reconstruction: {
          context: null,
          records: [],
          revisions: [],
          measurementRevisions: [],
        },
      },
    };

    expectRebuildingFailure(
      input,
      "reconstruction_failure",
    );
  });

  it("recovers independently after a failed rebuilding request", () => {
    const input =
      createHistoricalRebuildingInput();

    expect(
      rebuildGoalProjection({
        ...input,
        calculatedAt: "invalid",
      }),
    ).toEqual({
      status: "error",
      errorCode: "invalid_calculation_timestamp",
    });

    const result =
      requireConsistentRebuilding(input);

    expect(result.projection.state).toEqual({
      type: "numerical",
      mode: "increase",
      currentValue: 50,
    });
  });
});

/* =========================================================
   Rebuilding immutability and output isolation
   ========================================================= */

function freezeRebuildingInput<T>(value: T): T {
  if (
    value !== null &&
    typeof value === "object" &&
    !Object.isFrozen(value)
  ) {
    for (const child of Object.values(value)) {
      freezeRebuildingInput(child);
    }

    Object.freeze(value);
  }

  return value;
}

describe("Projection rebuilding immutability", () => {
  const inputFactories = [
    () => createInput(),

    () => createHistoricalRebuildingInput([
      {
        type: "correction",
        operation:
          createSetValueOperation({ value: 75 }),
      },
      { type: "void" },
      { type: "restore" },
    ]),

    () => createOrderingRebuildingInput(true),

    () => createMilestoneRebuildingInput(
      createCustomMilestoneConfiguration(),
      true,
      false,
    ),

    () => createMilestoneRebuildingInput(
      createHybridIncreaseConfiguration(),
      true,
      false,
      createSetValueOperation({ value: 75 }),
    ),

    () => createMaintainRangeRebuildingInput(
      Array(10).fill(15),
    ),

    () => createMultiRevisionRebuildingInput({
      type: "inherited",
      sourceRevision: 1,
    }),
  ];

  it.each(inputFactories)(
    "preserves frozen authoritative input %#",
    (createFixture) => {
      const input = createFixture();

      const original =
        structuredClone(input);

      freezeRebuildingInput(input);

      requireConsistentRebuilding(input);

      expect(input).toEqual(original);
    },
  );

  it("isolates projection state from recalculation state", () => {
    const result =
      requireSuccessfulRebuilding(
        createHistoricalRebuildingInput(),
      );

    expect(result.projection.state)
      .not.toBe(result.recalculation.state);

    const original =
      structuredClone(result.recalculation.state);

    Object.assign(
      result.projection.state,
      { currentValue: 999 },
    );

    expect(result.recalculation.state)
      .toEqual(original);
  });

  it("isolates recalculation state from projection state", () => {
    const result =
      requireSuccessfulRebuilding(
        createHistoricalRebuildingInput(),
      );

    const original =
      structuredClone(result.projection.state);

    Object.assign(
      result.recalculation.state,
      { currentValue: 999 },
    );

    expect(result.projection.state)
      .toEqual(original);
  });

  it("isolates nested hybrid state components", () => {
    const result =
      requireSuccessfulRebuilding(
        createMilestoneRebuildingInput(
          createHybridIncreaseConfiguration(),
          true,
          false,
          createSetValueOperation({ value: 75 }),
        ),
      );

    const projectionState =
      result.projection.state;

    const recalculatedState =
      result.recalculation.state;

    if (
      projectionState.type !== "hybrid" ||
      recalculatedState.type !== "hybrid"
    ) {
      throw new Error("Expected hybrid states.");
    }

    expect(projectionState.milestoneComponent)
      .not.toBe(recalculatedState.milestoneComponent);

    expect(projectionState.secondaryComponent)
      .not.toBe(recalculatedState.secondaryComponent);

    const original =
      structuredClone(recalculatedState);

    Object.assign(
      projectionState.milestoneComponent,
      { completedMilestoneCount: 0 },
    );

    Object.assign(
      projectionState.secondaryComponent,
      { currentValue: 999 },
    );

    expect(recalculatedState).toEqual(original);
  });

  it("returns independent projections across repeated calls", () => {
    const input =
      createHistoricalRebuildingInput();

    const first =
      requireSuccessfulRebuilding(input);

    const second =
      requireSuccessfulRebuilding(input);

    expect(first.projection)
      .toEqual(second.projection);

    expect(first.projection)
      .not.toBe(second.projection);

    expect(first.projection.state)
      .not.toBe(second.projection.state);

    Object.assign(
      first.projection.state,
      { currentValue: 999 },
    );

    expect(second.projection.state).toEqual({
      type: "numerical",
      mode: "increase",
      currentValue: 50,
    });
  });

  it("does not mutate authoritative input on failure", () => {
    const input = {
      ...createHistoricalRebuildingInput(),
      calculatedAt: "invalid",
    };

    const original =
      structuredClone(input);

    freezeRebuildingInput(input);

    expect(rebuildGoalProjection(input).status)
      .toBe("error");

    expect(input).toEqual(original);
  });
});

/* =========================================================
   Deterministic projection rebuilding
   ========================================================= */

describe("Projection rebuilding determinism", () => {
  it("returns identical projections for identical inputs", () => {
    const input =
      createHistoricalRebuildingInput();

    const results = Array.from(
      { length: 10 },
      () =>
        requireSuccessfulRebuilding(input).projection,
    );

    for (const projection of results) {
      expect(projection).toEqual(results[0]);
    }
  });

  it("preserves state when only calculation timestamp changes", () => {
    const input =
      createHistoricalRebuildingInput();

    const first =
      requireSuccessfulRebuilding(input);

    const second =
      requireSuccessfulRebuilding({
        ...input,
        calculatedAt: "2026-12-10T12:00:00Z",
      });

    expect(second.projection).toEqual({
      ...first.projection,
      calculatedAt: "2026-12-10T12:00:00Z",
    });
  });

  it("does not depend on authoritative collection order", () => {
    const first =
      requireSuccessfulRebuilding(
        createOrderingRebuildingInput(false),
      );

    const second =
      requireSuccessfulRebuilding(
        createOrderingRebuildingInput(true),
      );

    expect(first.projection)
      .toEqual(second.projection);
  });

  it("rejects a rebuilt projection after authoritative state changes", () => {
    const original =
      createHistoricalRebuildingInput();

    const rebuilt =
      requireSuccessfulRebuilding(original);

    const changed =
      createHistoricalRebuildingInput([
        {
          type: "correction",
          operation:
            createSetValueOperation({ value: 90 }),
        },
      ]);

    expect(
      validateGoalProjectionConsistency({
        projection: rebuilt.projection,
        recalculation: changed.recalculation,
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "measurement_state_mismatch",
    });
  });
});

/* =========================================================
   Large authoritative projection rebuilding fixtures
   ========================================================= */

function createLargeRebuildingInput(
  count: number,

  reverse = false,
): GoalProjectionRebuildingInput {
  const input =
    createInput(createAccumulationConfiguration());

  const fixtures = Array.from(
    { length: count },
    (_, index) => {
      const recordId =
        "large-rebuilding-" + (index + 1);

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

  const records = fixtures.map(
    (fixture) => fixture.record,
  );

  const revisions = fixtures.flatMap(
    (fixture) => fixture.revisions,
  );

  return {
    ...input,

    recalculation: {
      ...input.recalculation,

      reconstruction: {
        ...input.recalculation.reconstruction,

        context: {
          userId: "user-1",
          goalId: "goal-1",
          measurementRevision: 1,
          historyVersion: count * 4 + 10,
        },

        records:
          reverse
            ? records.reverse()
            : records,

        revisions:
          reverse
            ? revisions.reverse()
            : revisions,
      },
    },
  };
}

describe("Large authoritative projection rebuilding", () => {
  it.each([10, 100, 1000])(
    "rebuilds %s records and their immutable revisions",
    (count) => {
      const result =
        requireConsistentRebuilding(
          createLargeRebuildingInput(count),
        );

      expect(result.projection.state).toEqual({
        type: "numerical",
        mode: "accumulate",
        currentValue: count * 2,
      });

      expect(result.projection.latestEffectiveRecordId)
        .toBe("large-rebuilding-" + count);

      expect(result.projection.historyVersion)
        .toBe(count * 4 + 10);

      expect(
        result.recalculation.reconstruction.history.records,
      ).toHaveLength(count);

      expect(
        result.recalculation.reconstruction.history.revisions,
      ).toHaveLength(count * 4);
    },
  );

  it("rebuilds 1000 records independently of collection order", () => {
    const forward =
      requireSuccessfulRebuilding(
        createLargeRebuildingInput(1000),
      );

    const reversed =
      requireSuccessfulRebuilding(
        createLargeRebuildingInput(1000, true),
      );

    expect(reversed.projection)
      .toEqual(forward.projection);
  });

  it("preserves large frozen authoritative histories", () => {
    const input =
      createLargeRebuildingInput(1000);

    const original =
      structuredClone(input);

    freezeRebuildingInput(input);

    const result =
      requireSuccessfulRebuilding(input);

    expect(result.projection.state).toEqual({
      type: "numerical",
      mode: "accumulate",
      currentValue: 2000,
    });

    expect(input).toEqual(original);
  });

  it("rejects an incorrect aggregate after large rebuilding", () => {
    const input =
      createLargeRebuildingInput(1000);

    const rebuilt =
      requireSuccessfulRebuilding(input);

    const incorrect = {
      ...rebuilt.projection,

      state: {
        type: "numerical",
        mode: "accumulate",
        currentValue: 1999,
      },
    };

    expect(
      validateGoalProjectionConsistency({
        projection: incorrect,
        recalculation: input.recalculation,
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "measurement_state_mismatch",
    });
  });

  it("rejects an incorrect latest record after large rebuilding", () => {
    const input =
      createLargeRebuildingInput(1000);

    const rebuilt =
      requireSuccessfulRebuilding(input);

    expect(
      validateGoalProjectionConsistency({
        projection: {
          ...rebuilt.projection,

          latestEffectiveRecordId:
            "large-rebuilding-999",
        },

        recalculation: input.recalculation,
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "latest_effective_record_mismatch",
    });
  });
});
