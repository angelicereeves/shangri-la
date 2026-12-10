import type {
  GoalMeasurementRevision,
} from "@/types/goalRevision";

import type {
  GoalProgressReplayRecord,
} from "@/types/goalProgress";

import {
  createMeasurementRevision,
} from "../testing/revisionIntegrityFixtures";

import type {
  GoalMaintainRangeCalculationInput,
} from "./goalMaintainRangeProgress";

import {
  shiftGoalAssessmentSlot,
} from "./goalAssessmentSlots";

import { describe, expect, it } from "vitest";

import {
  calculateGoalMeasurementExactProgress,
  calculateGoalMeasurementProgress,
  type GoalMeasurementCalculationInput,
} from "./goalMeasurementCalculation";

import {
  toPublicGoalProgress,
} from "./goalExactProgress";

interface CalculationCase {
  name: string;
  input: GoalMeasurementCalculationInput;
  rawPercentage: number | null;
  displayPercentage: number | null;
  targetReached: boolean | null;
  targetExceeded: boolean | null;
}

const completionConfiguration = {
  type: "completion",
} as const;

const increaseConfiguration = {
  type: "numerical",
  mode: "increase",
  unit: "units",
  decimalPlaces: 0,
  baseline: 20,
  target: 100,
} as const;

const decreaseConfiguration = {
  type: "numerical",
  mode: "decrease",
  unit: "units",
  decimalPlaces: 0,
  baseline: 100,
  target: 20,
} as const;

const accumulateConfiguration = {
  type: "numerical",
  mode: "accumulate",
  unit: "units",
  decimalPlaces: 0,
  startingValue: 25,
  target: 100,
} as const;

const percentageConfiguration = {
  type: "percentage",
  startingPercentage: 0,
} as const;

const equalMilestoneConfiguration = {
  type: "milestone",
  weightingMode: "equal",
} as const;

const customMilestoneConfiguration = {
  type: "milestone",
  weightingMode: "custom",
} as const;

const qualitativeConfiguration = {
  type: "qualitative",
  initialAssessment: 1,
  targetAssessment: 5,
} as const;

function numericalState(
  mode: "increase" | "decrease" | "accumulate",
  currentValue: number,
) {
  return {
    type: "numerical",
    mode,
    currentValue,
  } as const;
}

function percentageState(currentPercentage: number) {
  return {
    type: "percentage",
    currentPercentage,
  } as const;
}

function milestoneState(
  applicableMilestoneCount: number,
  completedMilestoneCount: number,
  completedWeight: number | null = null,
) {
  return {
    type: "milestone",
    applicableMilestoneCount,
    completedMilestoneCount,
    completedWeight,
  } as const;
}

function qualitativeState(
  currentAssessment: number | null,
) {
  return {
    type: "qualitative",
    currentAssessment,
    latestAssessmentDateKey:
      currentAssessment === null
        ? null
        : "2026-12-08",
  } as const;
}

function createCase(
  name: string,
  configuration: unknown,
  state: unknown,
  rawPercentage: number | null,
  targetReached: boolean | null = false,
  targetExceeded: boolean | null = false,
): CalculationCase {
  return {
    name,

    input: {
      configuration,
      state,
    },

    rawPercentage,

    displayPercentage:
      rawPercentage === null
        ? null
        : Math.min(
            100,
            Math.max(0, rawPercentage),
          ),

    targetReached,
    targetExceeded,
  };
}

/* =========================================================
   Standard measurement integration cases
   ========================================================= */

const calculationCases: CalculationCase[] = [
  createCase(
    "incomplete completion measurement",
    completionConfiguration,
    {
      type: "completion",
      isComplete: false,
    },
    0,
  ),

  createCase(
    "completed completion measurement",
    completionConfiguration,
    {
      type: "completion",
      isComplete: true,
    },
    100,
    true,
  ),

  createCase(
    "increase at baseline",
    increaseConfiguration,
    numericalState("increase", 20),
    0,
  ),

  createCase(
    "increase at halfway point",
    increaseConfiguration,
    numericalState("increase", 60),
    50,
  ),

  createCase(
    "increase below baseline",
    increaseConfiguration,
    numericalState("increase", 0),
    -25,
  ),

  createCase(
    "increase at target",
    increaseConfiguration,
    numericalState("increase", 100),
    100,
    true,
  ),

  createCase(
    "increase beyond target",
    increaseConfiguration,
    numericalState("increase", 120),
    125,
    true,
    true,
  ),

  createCase(
    "decrease at baseline",
    decreaseConfiguration,
    numericalState("decrease", 100),
    0,
  ),

  createCase(
    "decrease at halfway point",
    decreaseConfiguration,
    numericalState("decrease", 60),
    50,
  ),

  createCase(
    "decrease above baseline",
    decreaseConfiguration,
    numericalState("decrease", 120),
    -25,
  ),

  createCase(
    "decrease at target",
    decreaseConfiguration,
    numericalState("decrease", 20),
    100,
    true,
  ),

  createCase(
    "decrease beyond target",
    decreaseConfiguration,
    numericalState("decrease", 0),
    125,
    true,
    true,
  ),

  createCase(
    "accumulation includes starting value",
    accumulateConfiguration,
    numericalState("accumulate", 25),
    25,
  ),

  createCase(
    "accumulation at halfway point",
    accumulateConfiguration,
    numericalState("accumulate", 50),
    50,
  ),

  createCase(
    "accumulation at target",
    accumulateConfiguration,
    numericalState("accumulate", 100),
    100,
    true,
  ),

  createCase(
    "accumulation beyond target",
    accumulateConfiguration,
    numericalState("accumulate", 150),
    150,
    true,
    true,
  ),

  createCase(
    "zero percentage",
    percentageConfiguration,
    percentageState(0),
    0,
  ),

  createCase(
    "fractional percentage",
    percentageConfiguration,
    percentageState(1234),
    12.34,
  ),

  createCase(
    "complete percentage",
    percentageConfiguration,
    percentageState(10000),
    100,
    true,
  ),

  createCase(
    "equal-weight milestone progress",
    equalMilestoneConfiguration,
    milestoneState(4, 1),
    25,
  ),

  createCase(
    "completed equal-weight milestones",
    equalMilestoneConfiguration,
    milestoneState(4, 4),
    100,
    true,
  ),

  createCase(
    "custom-weight milestone progress",
    customMilestoneConfiguration,
    milestoneState(4, 1, 6000),
    60,
  ),

  createCase(
    "completed custom-weight milestones",
    customMilestoneConfiguration,
    milestoneState(4, 4, 10000),
    100,
    true,
  ),

  createCase(
    "qualitative progress at baseline",
    qualitativeConfiguration,
    qualitativeState(1),
    0,
  ),

  createCase(
    "qualitative progress at halfway point",
    qualitativeConfiguration,
    qualitativeState(3),
    50,
  ),

  createCase(
    "qualitative progress at target",
    qualitativeConfiguration,
    qualitativeState(5),
    100,
    true,
  ),

  createCase(
    "descending qualitative progress",
    {
      type: "qualitative",
      initialAssessment: 5,
      targetAssessment: 1,
    },
    qualitativeState(3),
    50,
  ),

  createCase(
    "qualitative measurement without target",
    {
      type: "qualitative",
    },
    qualitativeState(3),
    null,
    null,
    null,
  ),

  createCase(
    "qualitative target without baseline",
    {
      type: "qualitative",
      targetAssessment: 3,
    },
    qualitativeState(3),
    null,
    true,
    false,
  ),

  createCase(
    "qualitative equal baseline and target",
    {
      type: "qualitative",
      initialAssessment: 3,
      targetAssessment: 3,
    },
    qualitativeState(3),
    null,
    true,
    false,
  ),
];

/* =========================================================
   Hybrid measurement integration cases
   ========================================================= */

const hybridConfiguration = {
  type: "hybrid",

  milestoneComponent: equalMilestoneConfiguration,

  secondaryComponent: percentageConfiguration,

  milestoneWeight: 6000,
  secondaryWeight: 4000,
} as const;

calculationCases.push(
  createCase(
    "weighted hybrid progress",
    hybridConfiguration,
    {
      type: "hybrid",
      milestoneComponent: milestoneState(4, 2),
      secondaryComponent: percentageState(2500),
    },
    40,
  ),

  createCase(
    "completed hybrid measurement",
    hybridConfiguration,
    {
      type: "hybrid",
      milestoneComponent: milestoneState(4, 4),
      secondaryComponent: percentageState(10000),
    },
    100,
    true,
  ),

  createCase(
    "hybrid with only milestones completed",
    hybridConfiguration,
    {
      type: "hybrid",
      milestoneComponent: milestoneState(4, 4),
      secondaryComponent: percentageState(0),
    },
    60,
  ),

  createCase(
    "hybrid with only secondary component completed",
    hybridConfiguration,
    {
      type: "hybrid",
      milestoneComponent: milestoneState(4, 0),
      secondaryComponent: percentageState(10000),
    },
    40,
  ),

  createCase(
    "hybrid with custom-weight milestones",
    {
      ...hybridConfiguration,
      milestoneComponent: customMilestoneConfiguration,
    },
    {
      type: "hybrid",
      milestoneComponent: milestoneState(4, 1, 6000),
      secondaryComponent: percentageState(2500),
    },
    46,
  ),

  createCase(
    "hybrid clamps numerical overachievement",
    {
      ...hybridConfiguration,
      secondaryComponent: increaseConfiguration,
    },
    {
      type: "hybrid",
      milestoneComponent: milestoneState(4, 2),
      secondaryComponent: numericalState("increase", 180),
    },
    70,
  ),

  createCase(
    "hybrid clamps numerical regression",
    {
      ...hybridConfiguration,
      secondaryComponent: increaseConfiguration,
    },
    {
      type: "hybrid",
      milestoneComponent: milestoneState(4, 2),
      secondaryComponent: numericalState("increase", 0),
    },
    30,
  ),
);

/* =========================================================
   Public calculation integration
   ========================================================= */

describe("unified public measurement calculation", () => {
  it.each(calculationCases)(
    "$name",
    ({
      input,
      rawPercentage,
      displayPercentage,
      targetReached,
      targetExceeded,
    }) => {
      expect(
        calculateGoalMeasurementProgress(input),
      ).toEqual({
        progress: {
          status: "available",
          rawPercentage,
          displayPercentage,
          targetReached,
          targetExceeded,
        },

        assessment: null,
        diagnostic: null,
      });
    },
  );
});

/* =========================================================
   Exact calculation integration
   ========================================================= */

describe("unified exact measurement calculation", () => {
  it.each(calculationCases)(
    "$name preserves exact/public consistency",
    ({ input }) => {
      const exact =
        calculateGoalMeasurementExactProgress(input);

      const publicResult =
        calculateGoalMeasurementProgress(input);

      expect(exact.progress.status).toBe("available");

      expect(exact.assessment).toBeNull();
      expect(exact.diagnostic).toBeNull();

      expect(publicResult.progress).toEqual(
        toPublicGoalProgress(exact.progress),
      );

      expect(publicResult.assessment).toEqual(
        exact.assessment,
      );

      expect(publicResult.diagnostic).toEqual(
        exact.diagnostic,
      );
    },
  );
});

/* =========================================================
   Unavailable measurement integration
   ========================================================= */

describe("unified unavailable measurement calculation", () => {
  it.each([
    {
      name: "no applicable equal-weight milestones",

      input: {
        configuration: equalMilestoneConfiguration,
        state: milestoneState(0, 0),
      },

      reason: "no_applicable_milestones",
    },

    {
      name: "no qualitative assessment",

      input: {
        configuration: qualitativeConfiguration,
        state: qualitativeState(null),
      },

      reason: "no_assessment",
    },

    {
      name: "hybrid missing milestone component progress",

      input: {
        configuration: hybridConfiguration,

        state: {
          type: "hybrid",
          milestoneComponent: milestoneState(0, 0),
          secondaryComponent: percentageState(5000),
        },
      },

      reason: "missing_component",
    },
  ])("$name", ({ input, reason }) => {
    const exact =
      calculateGoalMeasurementExactProgress(input);

    const publicResult =
      calculateGoalMeasurementProgress(input);

    expect(exact).toEqual({
      progress: {
        status: "unavailable",
        reason,
      },

      assessment: null,
      diagnostic: null,
    });

    expect(publicResult).toEqual({
      progress: {
        status: "unavailable",
        reason,
        rawPercentage: null,
        displayPercentage: null,
        targetReached: null,
        targetExceeded: null,
      },

      assessment: null,
      diagnostic: null,
    });
  });
});


/* =========================================================
   Historical measurement integration fixtures
   ========================================================= */

const historicalConfiguration = {
  type: "numerical",
  mode: "maintain_range",
  unit: "kg",
  decimalPlaces: 2,
  minimum: 6000,
  maximum: 7000,
  assessmentFrequency: "daily",
} as const;

const historicalState = {
  type: "numerical",
  mode: "maintain_range",
  latestObservation: null,
  latestObservationDateKey: null,
} as const;

function createHistoricalRevision(
  overrides: Partial<GoalMeasurementRevision> = {},
): GoalMeasurementRevision {
  return createMeasurementRevision({
    id: "measurement-1",
    userId: "user-1",
    goalId: "goal-1",
    revision: 1,
    previousRevision: null,
    effectiveDateKey: "2026-12-01",
    configuration: historicalConfiguration,
    ...overrides,
  });
}

function createHistoricalRecords(
  values: readonly number[],
): GoalProgressReplayRecord[] {
  return values.map((value, index) => {
    const dateKey = shiftGoalAssessmentSlot(
      "2026-12-01",
      "daily",
      index,
    );

    return {
      id: "record-" + (index + 1),
      sequence: index + 1,
      measurementRevision: 1,
      effectiveDateKey: dateKey,

      operation: {
        type: "record_observation",
        value,
        assessmentSlotKey: dateKey,
      },

      status: "effective",
    };
  });
}

function createHistoricalInput(
  values: readonly number[] = [],
  overrides: Partial<GoalMaintainRangeCalculationInput> = {},
): GoalMaintainRangeCalculationInput {
  return {
    period: {
      startDateKey: "2026-12-01",
      endDateKey: "2026-12-10",
      asOfDateKey: "2026-12-10",
    },

    revisions: [
      createHistoricalRevision(),
    ],

    records: createHistoricalRecords(values),

    expectation: {
      userId: "user-1",
      goalId: "goal-1",
      measurementRevision: 1,
      progressRecordCount: values.length,
    },

    ...overrides,
  };
}

function createHistoricalCalculation(
  history?: GoalMaintainRangeCalculationInput,
): GoalMeasurementCalculationInput {
  return {
    configuration: historicalConfiguration,
    state: historicalState,
    maintainRange: history,
  };
}

/* =========================================================
   Historical calculation integration
   ========================================================= */

describe("unified historical measurement calculation", () => {
  it("preserves consistency, coverage and assessment counts", () => {
    const result = calculateGoalMeasurementProgress(
      createHistoricalCalculation(
        createHistoricalInput([
          6500, 6500, 6000, 7000,
          6500, 6500, 5999, 7001,
        ]),
      ),
    );

    expect(result).toEqual({
      progress: {
        status: "available",
        rawPercentage: 75,
        displayPercentage: 75,
        targetReached: false,
        targetExceeded: false,
      },

      assessment: {
        periodStartDateKey: "2026-12-01",
        periodEndDateKey: "2026-12-10",
        expectedObservationCount: 10,
        validObservationCount: 8,
        missingObservationCount: 2,
        withinRangeCount: 6,
        belowRangeCount: 1,
        aboveRangeCount: 1,
        consistencyPercentage: 75,
        coveragePercentage: 80,
        hasSufficientObservations: true,
        hasSufficientCoverage: true,
        targetReached: false,
      },

      diagnostic: null,
    });
  });

  it("reaches the target with perfect consistency and sufficient coverage", () => {
    const result = calculateGoalMeasurementProgress(
      createHistoricalCalculation(
        createHistoricalInput(Array(8).fill(6500)),
      ),
    );

    expect(result.progress).toEqual({
      status: "available",
      rawPercentage: 100,
      displayPercentage: 100,
      targetReached: true,
      targetExceeded: false,
    });

    expect(result.assessment?.coveragePercentage).toBe(80);
    expect(result.diagnostic).toBeNull();
  });

  it("supports zero consistency with complete coverage", () => {
    const result = calculateGoalMeasurementProgress(
      createHistoricalCalculation(
        createHistoricalInput(Array(10).fill(5000)),
      ),
    );

    expect(result.progress).toEqual({
      status: "available",
      rawPercentage: 0,
      displayPercentage: 0,
      targetReached: false,
      targetExceeded: false,
    });

    expect(result.assessment?.coveragePercentage).toBe(100);
  });

  it("preserves exact and public historical results", () => {
    const input = createHistoricalCalculation(
      createHistoricalInput([
        6500, 6500, 6500, 6500, 6500, 6500,
        5000, 5000, 5000,
      ]),
    );

    const exact =
      calculateGoalMeasurementExactProgress(input);

    const result =
      calculateGoalMeasurementProgress(input);

    expect(exact.progress.status).toBe("available");

    expect(result.progress).toEqual(
      toPublicGoalProgress(exact.progress),
    );

    expect(result.assessment).toEqual(exact.assessment);
    expect(result.diagnostic).toEqual(exact.diagnostic);

    expect(
      result.assessment?.consistencyPercentage,
    ).toBeCloseTo(200 / 3, 10);
  });

  it("uses historical thresholds instead of applying current thresholds retroactively", () => {
    const revisedConfiguration = {
      ...historicalConfiguration,
      minimum: 8000,
      maximum: 9000,
    };

    const records = createHistoricalRecords(
      Array(10).fill(6500),
    ).map((record, index) => ({
      ...record,
      measurementRevision: index < 5 ? 1 : 2,
    }));

    const history = createHistoricalInput([], {
      revisions: [
        createHistoricalRevision(),

        createHistoricalRevision({
          id: "measurement-2",
          revision: 2,
          previousRevision: 1,
          effectiveDateKey: "2026-12-06",
          configuration: revisedConfiguration,
        }),
      ],

      records,

      expectation: {
        userId: "user-1",
        goalId: "goal-1",
        measurementRevision: 2,
        progressRecordCount: 10,
      },
    });

    const result = calculateGoalMeasurementProgress({
      configuration: revisedConfiguration,
      state: historicalState,
      maintainRange: history,
    });

    expect(result.progress).toEqual({
      status: "available",
      rawPercentage: 50,
      displayPercentage: 50,
      targetReached: false,
      targetExceeded: false,
    });

    expect(result.assessment).toMatchObject({
      expectedObservationCount: 10,
      validObservationCount: 10,
      withinRangeCount: 5,
      belowRangeCount: 5,
      aboveRangeCount: 0,
      coveragePercentage: 100,
    });

    expect(result.diagnostic).toBeNull();
  });

  it("excludes future assessment slots", () => {
    const result = calculateGoalMeasurementProgress(
      createHistoricalCalculation(
        createHistoricalInput(Array(10).fill(6500), {
          period: {
            startDateKey: "2026-12-01",
            endDateKey: "2026-12-10",
            asOfDateKey: "2026-12-05",
          },
        }),
      ),
    );

    expect(result.assessment).toMatchObject({
      expectedObservationCount: 5,
      validObservationCount: 5,
      missingObservationCount: 0,
      coveragePercentage: 100,
    });

    expect(result.progress.status).toBe("available");
  });

  it("excludes voided observations without reducing expected coverage", () => {
    const records = createHistoricalRecords(
      Array(10).fill(6500),
    ).map((record, index) => ({
      ...record,
      status: index === 0
        ? "voided" as const
        : "effective" as const,
    }));

    const result = calculateGoalMeasurementProgress(
      createHistoricalCalculation(
        createHistoricalInput([], {
          records,

          expectation: {
            userId: "user-1",
            goalId: "goal-1",
            measurementRevision: 1,
            progressRecordCount: 10,
          },
        }),
      ),
    );

    expect(result.assessment).toMatchObject({
      expectedObservationCount: 10,
      validObservationCount: 9,
      missingObservationCount: 1,
      consistencyPercentage: 100,
      coveragePercentage: 90,
    });

    expect(result.diagnostic).toBeNull();
  });

  it("supports custom assessment policies", () => {
    const result = calculateGoalMeasurementProgress(
      createHistoricalCalculation(
        createHistoricalInput(
          [6500, 6500, 6500, 6500, 5000],
          {
            policy: {
              minimumObservations: 5,
              minimumCoverage: 5000,
              targetConsistency: 8000,
            },
          },
        ),
      ),
    );

    expect(result.progress).toEqual({
      status: "available",
      rawPercentage: 80,
      displayPercentage: 80,
      targetReached: true,
      targetExceeded: false,
    });

    expect(result.assessment).toMatchObject({
      consistencyPercentage: 80,
      coveragePercentage: 50,
      hasSufficientObservations: true,
      hasSufficientCoverage: true,
    });
  });
});

/* =========================================================
   Historical availability integration
   ========================================================= */

describe("unified historical progress availability", () => {
  it("reports missing historical data explicitly", () => {
    const result = calculateGoalMeasurementProgress(
      createHistoricalCalculation(),
    );

    expect(result).toEqual({
      progress: {
        status: "unavailable",
        reason: "data_unavailable",
        rawPercentage: null,
        displayPercentage: null,
        targetReached: null,
        targetExceeded: null,
      },

      assessment: null,

      diagnostic: {
        source: "dispatcher",
        errorCode: "missing_assessment_history",
      },
    });
  });

  it("preserves assessment information when no observations exist", () => {
    const result = calculateGoalMeasurementProgress(
      createHistoricalCalculation(
        createHistoricalInput(),
      ),
    );

    expect(result.progress).toMatchObject({
      status: "unavailable",
      reason: "no_observations",
    });

    expect(result.assessment).toMatchObject({
      expectedObservationCount: 10,
      validObservationCount: 0,
      missingObservationCount: 10,
      coveragePercentage: 0,
      consistencyPercentage: null,
    });

    expect(result.diagnostic).toBeNull();
  });

  it("preserves insufficient coverage results", () => {
    const result = calculateGoalMeasurementProgress(
      createHistoricalCalculation(
        createHistoricalInput(Array(7).fill(6500)),
      ),
    );

    expect(result.progress).toMatchObject({
      status: "unavailable",
      reason: "insufficient_coverage",
    });

    expect(result.assessment).toMatchObject({
      consistencyPercentage: 100,
      coveragePercentage: 70,
      hasSufficientCoverage: false,
      targetReached: null,
    });

    expect(result.diagnostic).toBeNull();
  });

  it("preserves insufficient observation results", () => {
    const result = calculateGoalMeasurementProgress(
      createHistoricalCalculation(
        createHistoricalInput(Array(8).fill(6500), {
          policy: {
            minimumObservations: 9,
            minimumCoverage: 8000,
            targetConsistency: 10000,
          },
        }),
      ),
    );

    expect(result.progress).toMatchObject({
      status: "unavailable",
      reason: "insufficient_observations",
    });

    expect(result.assessment).toMatchObject({
      hasSufficientObservations: false,
      hasSufficientCoverage: true,
      targetReached: null,
    });

    expect(result.diagnostic).toBeNull();
  });

  it("preserves assessment information for a future period", () => {
    const result = calculateGoalMeasurementProgress(
      createHistoricalCalculation(
        createHistoricalInput([], {
          period: {
            startDateKey: "2026-12-11",
            endDateKey: "2026-12-20",
            asOfDateKey: "2026-12-10",
          },
        }),
      ),
    );

    expect(result.progress).toMatchObject({
      status: "unavailable",
      reason: "data_unavailable",
    });

    expect(result.assessment).toMatchObject({
      expectedObservationCount: 0,
      validObservationCount: 0,
      coveragePercentage: null,
      consistencyPercentage: null,
    });

    expect(result.diagnostic).toBeNull();
  });
});

/* =========================================================
   Historical diagnostic integration
   ========================================================= */

describe("unified historical calculation diagnostics", () => {
  it("preserves incomplete revision history diagnostics", () => {
    const result = calculateGoalMeasurementProgress(
      createHistoricalCalculation(
        createHistoricalInput([], {
          expectation: {
            userId: "user-1",
            goalId: "goal-1",
            measurementRevision: 2,
            progressRecordCount: 0,
          },
        }),
      ),
    );

    expect(result.progress).toMatchObject({
      status: "invalid",
      errorCode: "integrity_error",
    });

    expect(result.assessment).toBeNull();

    expect(result.diagnostic).toEqual({
      source: "maintain_range",
      detail: {
        errorCode: "incomplete_revision_history",
      },
    });
  });

  it("preserves incomplete progress history diagnostics", () => {
    const result = calculateGoalMeasurementProgress(
      createHistoricalCalculation(
        createHistoricalInput([6500], {
          expectation: {
            userId: "user-1",
            goalId: "goal-1",
            measurementRevision: 1,
            progressRecordCount: 2,
          },
        }),
      ),
    );

    expect(result.progress).toMatchObject({
      status: "invalid",
      errorCode: "integrity_error",
    });

    expect(result.assessment).toBeNull();

    expect(result.diagnostic).toEqual({
      source: "maintain_range",
      detail: {
        errorCode: "incomplete_progress_history",
      },
    });
  });

  it("preserves record identifiers for duplicate assessment slots", () => {
    const records = createHistoricalRecords([6500, 6500]);

    records[1] = {
      ...records[1],
      effectiveDateKey: "2026-12-01",

      operation: {
        type: "record_observation",
        value: 6500,
        assessmentSlotKey: "2026-12-01",
      },
    };

    const input = createHistoricalCalculation(
      createHistoricalInput([], {
        records,

        expectation: {
          userId: "user-1",
          goalId: "goal-1",
          measurementRevision: 1,
          progressRecordCount: 2,
        },
      }),
    );

    const exact =
      calculateGoalMeasurementExactProgress(input);

    const result =
      calculateGoalMeasurementProgress(input);

    expect(result.progress).toMatchObject({
      status: "invalid",
      errorCode: "integrity_error",
    });

    expect(result.assessment).toBeNull();

    expect(result.diagnostic).toEqual({
      source: "maintain_range",
      detail: {
        errorCode: "duplicate_assessment_slot",
        recordId: "record-2",
      },
    });

    expect(result.diagnostic).toEqual(exact.diagnostic);
  });

  it("preserves invalid assessment policy diagnostics", () => {
    const result = calculateGoalMeasurementProgress(
      createHistoricalCalculation(
        createHistoricalInput([], {
          policy: {
            minimumObservations: 0,
            minimumCoverage: 8000,
            targetConsistency: 10000,
          },
        }),
      ),
    );

    expect(result.progress.status).toBe("invalid");
    expect(result.assessment).toBeNull();

    expect(result.diagnostic).toEqual({
      source: "maintain_range",
      detail: {
        errorCode: "invalid_assessment_policy",
      },
    });
  });

  it("rejects a configuration inconsistent with the authoritative revision", () => {
    const result = calculateGoalMeasurementProgress({
      configuration: {
        ...historicalConfiguration,
        maximum: 7500,
      },

      state: historicalState,

      maintainRange: createHistoricalInput(
        Array(10).fill(6500),
      ),
    });

    expect(result.progress).toMatchObject({
      status: "invalid",
      errorCode: "integrity_error",
    });

    expect(result.assessment).toBeNull();

    expect(result.diagnostic).toEqual({
      source: "dispatcher",
      errorCode: "historical_configuration_mismatch",
    });
  });

  it("rejects unexpected history for a nonhistorical measurement", () => {
    const result = calculateGoalMeasurementProgress({
      configuration: completionConfiguration,

      state: {
        type: "completion",
        isComplete: true,
      },

      maintainRange: createHistoricalInput(),
    });

    expect(result.progress).toMatchObject({
      status: "invalid",
      errorCode: "integrity_error",
    });

    expect(result.assessment).toBeNull();

    expect(result.diagnostic).toEqual({
      source: "dispatcher",
      errorCode: "unexpected_assessment_history",
    });
  });
});

/* =========================================================
   Invalid input assertions
   ========================================================= */

function expectInvalidCalculation(
  input: unknown,
  progressErrorCode: string,
  diagnosticErrorCode: string,
): void {
  const calculationInput =
    input as GoalMeasurementCalculationInput;

  const exact =
    calculateGoalMeasurementExactProgress(
      calculationInput,
    );

  const publicResult =
    calculateGoalMeasurementProgress(
      calculationInput,
    );

  expect(exact).toEqual({
    progress: {
      status: "invalid",
      errorCode: progressErrorCode,
    },

    assessment: null,

    diagnostic: {
      source: "dispatcher",
      errorCode: diagnosticErrorCode,
    },
  });

  expect(publicResult).toEqual({
    progress: {
      status: "invalid",
      errorCode: progressErrorCode,
      rawPercentage: null,
      displayPercentage: null,
      targetReached: null,
      targetExceeded: null,
    },

    assessment: null,

    diagnostic: {
      source: "dispatcher",
      errorCode: diagnosticErrorCode,
    },
  });
}

/* =========================================================
   Top-level input validation
   ========================================================= */

describe("unified calculation input validation", () => {
  it.each([
    null,
    undefined,
    [],
    123,
    "invalid",
    true,
  ])("rejects malformed top-level input: %j", (input) => {
    expectInvalidCalculation(
      input,
      "integrity_error",
      "invalid_input",
    );
  });

  it.each([
    null,
    undefined,
    {},
    [],
    { type: "unsupported" },
    { type: "numerical", mode: "unsupported" },
    { type: "completion", unexpected: true },
  ])("rejects invalid configuration: %j", (configuration) => {
    expectInvalidCalculation(
      {
        configuration,

        state: {
          type: "completion",
          isComplete: false,
        },
      },

      "invalid_configuration",
      "invalid_configuration",
    );
  });

  it.each([
    null,
    undefined,
    {},
    [],
    { type: "unsupported" },
    { type: "completion", isComplete: "true" },
    { type: "completion", isComplete: 1 },
  ])("rejects invalid measurement state: %j", (state) => {
    expectInvalidCalculation(
      {
        configuration: completionConfiguration,
        state,
      },

      "invalid_measurement_state",
      "invalid_measurement_state",
    );
  });

  it("prioritizes configuration validation over state validation", () => {
    expectInvalidCalculation(
      {
        configuration: null,
        state: null,
      },

      "invalid_configuration",
      "invalid_configuration",
    );
  });
});

/* =========================================================
   Measurement compatibility
   ========================================================= */

describe("unified measurement compatibility validation", () => {
  it.each([
    {
      name: "different measurement types",
      configuration: completionConfiguration,
      state: percentageState(5000),
    },

    {
      name: "increase configuration with decrease state",
      configuration: increaseConfiguration,
      state: numericalState("decrease", 50),
    },

    {
      name: "decrease configuration with accumulate state",
      configuration: decreaseConfiguration,
      state: numericalState("accumulate", 50),
    },

    {
      name: "equal milestones with custom weights",
      configuration: equalMilestoneConfiguration,
      state: milestoneState(4, 1, 2500),
    },

    {
      name: "custom milestones without completed weight",
      configuration: customMilestoneConfiguration,
      state: milestoneState(4, 1),
    },

    {
      name: "hybrid milestone weighting mismatch",
      configuration: hybridConfiguration,

      state: {
        type: "hybrid",
        milestoneComponent: milestoneState(4, 1, 2500),
        secondaryComponent: percentageState(5000),
      },
    },

    {
      name: "hybrid secondary measurement mismatch",
      configuration: hybridConfiguration,

      state: {
        type: "hybrid",
        milestoneComponent: milestoneState(4, 1),
        secondaryComponent: numericalState("increase", 50),
      },
    },

    {
      name: "hybrid secondary numerical mode mismatch",

      configuration: {
        ...hybridConfiguration,
        secondaryComponent: increaseConfiguration,
      },

      state: {
        type: "hybrid",
        milestoneComponent: milestoneState(4, 1),
        secondaryComponent: numericalState("decrease", 50),
      },
    },
  ])("rejects $name", ({ configuration, state }) => {
    expectInvalidCalculation(
      {
        configuration,
        state,
      },

      "incompatible_measurement",
      "incompatible_measurement",
    );
  });
});

/* =========================================================
   Historical runtime boundary validation
   ========================================================= */

describe("unified historical input validation", () => {
  const validHistory = createHistoricalInput([6500]);

  it.each([
    {
      name: "null history",
      history: null,
    },

    {
      name: "array history",
      history: [],
    },

    {
      name: "empty history object",
      history: {},
    },

    {
      name: "null period",
      history: {
        ...validHistory,
        period: null,
      },
    },

    {
      name: "array period",
      history: {
        ...validHistory,
        period: [],
      },
    },

    {
      name: "null expectation",
      history: {
        ...validHistory,
        expectation: null,
      },
    },

    {
      name: "array expectation",
      history: {
        ...validHistory,
        expectation: [],
      },
    },

    {
      name: "null revision collection",
      history: {
        ...validHistory,
        revisions: null,
      },
    },

    {
      name: "null progress record collection",
      history: {
        ...validHistory,
        records: null,
      },
    },

    {
      name: "null revision entry",
      history: {
        ...validHistory,
        revisions: [null],
      },
    },

    {
      name: "null progress record entry",
      history: {
        ...validHistory,
        records: [null],
      },
    },

    {
      name: "array revision entry",
      history: {
        ...validHistory,
        revisions: [[]],
      },
    },

    {
      name: "array progress record entry",
      history: {
        ...validHistory,
        records: [[]],
      },
    },

    {
      name: "sparse revision collection",
      history: {
        ...validHistory,
        revisions: new Array(1),
      },
    },

    {
      name: "sparse progress record collection",
      history: {
        ...validHistory,
        records: new Array(1),
      },
    },

    {
      name: "missing revision configuration",
      history: {
        ...validHistory,

        revisions: [
          {
            ...createHistoricalRevision(),
            configuration: undefined,
          },
        ],
      },
    },

    {
      name: "null revision configuration",
      history: {
        ...validHistory,

        revisions: [
          {
            ...createHistoricalRevision(),
            configuration: null,
          },
        ],
      },
    },

    {
      name: "missing record operation",
      history: {
        ...validHistory,

        records: [
          {
            ...validHistory.records[0],
            operation: undefined,
          },
        ],
      },
    },

    {
      name: "null record operation",
      history: {
        ...validHistory,

        records: [
          {
            ...validHistory.records[0],
            operation: null,
          },
        ],
      },
    },

    {
      name: "array record operation",
      history: {
        ...validHistory,

        records: [
          {
            ...validHistory.records[0],
            operation: [],
          },
        ],
      },
    },
  ])("rejects $name", ({ history }) => {
    expectInvalidCalculation(
      {
        configuration: historicalConfiguration,
        state: historicalState,
        maintainRange: history,
      },

      "integrity_error",
      "invalid_assessment_history",
    );
  });
});

/* =========================================================
   Authoritative historical configuration consistency
   ========================================================= */

describe("unified historical configuration consistency", () => {
  it.each([
    {
      unit: "lb",
    },

    {
      decimalPlaces: 3,
    },

    {
      minimum: 5500,
    },

    {
      maximum: 7500,
    },

    {
      assessmentFrequency: "weekly",
    },

    {
      assessmentFrequency: "monthly",
    },
  ])("rejects authoritative configuration mismatch: %j", (override) => {
    expectInvalidCalculation(
      {
        configuration: {
          ...historicalConfiguration,
          ...override,
        },

        state: historicalState,

        maintainRange: createHistoricalInput(
          Array(10).fill(6500),
        ),
      },

      "integrity_error",
      "historical_configuration_mismatch",
    );
  });

  it("checks configuration consistency even when progress is unavailable", () => {
    expectInvalidCalculation(
      {
        configuration: {
          ...historicalConfiguration,
          maximum: 7500,
        },

        state: historicalState,

        maintainRange: createHistoricalInput(),
      },

      "integrity_error",
      "historical_configuration_mismatch",
    );
  });

  it("preserves historical integrity diagnostic precedence", () => {
    const result = calculateGoalMeasurementProgress({
      configuration: {
        ...historicalConfiguration,
        maximum: 7500,
      },

      state: historicalState,

      maintainRange: createHistoricalInput([], {
        expectation: {
          userId: "user-1",
          goalId: "goal-1",
          measurementRevision: 2,
          progressRecordCount: 0,
        },
      }),
    });

    expect(result.diagnostic).toEqual({
      source: "maintain_range",

      detail: {
        errorCode: "incomplete_revision_history",
      },
    });
  });
});

/* =========================================================
   Exact arithmetic preservation
   ========================================================= */

describe("unified exact arithmetic preservation", () => {
  it("preserves an exact one-third numerical ratio", () => {
    const result =
      calculateGoalMeasurementExactProgress({
        configuration: {
          ...increaseConfiguration,
          baseline: 0,
          target: 3,
        },

        state: numericalState("increase", 1),
      });

    expect(result.progress).toEqual({
      status: "available",

      ratio: {
        numerator: BigInt(1),
        denominator: BigInt(3),
      },

      targetReached: false,
      targetExceeded: false,
    });
  });

  it("preserves an exact two-thirds historical ratio", () => {
    const result =
      calculateGoalMeasurementExactProgress(
        createHistoricalCalculation(
          createHistoricalInput([
            6500,
            6500,
            6500,
            6500,
            6500,
            6500,
            5000,
            5000,
            5000,
          ]),
        ),
      );

    expect(result.progress).toEqual({
      status: "available",

      ratio: {
        numerator: BigInt(2),
        denominator: BigInt(3),
      },

      targetReached: false,
      targetExceeded: false,
    });
  });

  it("preserves an exact weighted hybrid ratio", () => {
    const result =
      calculateGoalMeasurementExactProgress({
        configuration: hybridConfiguration,

        state: {
          type: "hybrid",
          milestoneComponent: milestoneState(4, 2),
          secondaryComponent: percentageState(2500),
        },
      });

    expect(result.progress).toEqual({
      status: "available",

      ratio: {
        numerator: BigInt(2),
        denominator: BigInt(5),
      },

      targetReached: false,
      targetExceeded: false,
    });
  });

  it("preserves nondirectional qualitative progress", () => {
    const result =
      calculateGoalMeasurementExactProgress({
        configuration: {
          type: "qualitative",
        },

        state: qualitativeState(3),
      });

    expect(result.progress).toEqual({
      status: "available",
      ratio: null,
      targetReached: null,
      targetExceeded: null,
    });
  });
});

/* =========================================================
   Immutability helpers
   ========================================================= */

function freezeCalculationInput<T>(value: T): T {
  if (
    typeof value === "object" &&
    value !== null
  ) {
    for (const child of Object.values(value)) {
      freezeCalculationInput(child);
    }

    Object.freeze(value);
  }

  return value;
}

/* =========================================================
   Calculation immutability
   ========================================================= */

describe("unified calculation immutability", () => {
  it.each(calculationCases)(
    "$name accepts deeply frozen input",
    ({ input }) => {
      const frozen = freezeCalculationInput(
        structuredClone(input),
      );

      const before = structuredClone(frozen);

      const exact =
        calculateGoalMeasurementExactProgress(frozen);

      const result =
        calculateGoalMeasurementProgress(frozen);

      expect(frozen).toEqual(before);

      expect(result.progress).toEqual(
        toPublicGoalProgress(exact.progress),
      );
    },
  );

  it("does not mutate frozen historical inputs", () => {
    const input = freezeCalculationInput(
      createHistoricalCalculation(
        createHistoricalInput(
          Array(10).fill(6500),
        ),
      ),
    );

    const before = structuredClone(input);

    const exact =
      calculateGoalMeasurementExactProgress(input);

    const result =
      calculateGoalMeasurementProgress(input);

    expect(input).toEqual(before);

    expect(result.progress).toEqual(
      toPublicGoalProgress(exact.progress),
    );

    expect(result.assessment).toEqual(
      exact.assessment,
    );
  });

  it("returns independent public result objects", () => {
    const input = createHistoricalCalculation(
      createHistoricalInput(
        Array(10).fill(6500),
      ),
    );

    const first =
      calculateGoalMeasurementProgress(input);

    const second =
      calculateGoalMeasurementProgress(input);

    expect(first).toEqual(second);

    expect(first).not.toBe(second);

    expect(first.progress).not.toBe(
      second.progress,
    );

    expect(first.assessment).not.toBe(
      second.assessment,
    );
  });

  it("returns independent historical diagnostic objects", () => {
    const input = createHistoricalCalculation(
      createHistoricalInput([], {
        expectation: {
          userId: "user-1",
          goalId: "goal-1",
          measurementRevision: 2,
          progressRecordCount: 0,
        },
      }),
    );

    const first =
      calculateGoalMeasurementProgress(input);

    const second =
      calculateGoalMeasurementProgress(input);

    expect(first).toEqual(second);

    expect(first.diagnostic).not.toBe(
      second.diagnostic,
    );
  });
});

/* =========================================================
   Determinism and scalability
   ========================================================= */

describe("unified calculation determinism and scalability", () => {
  it("returns identical results across repeated calculations", () => {
    const input = createHistoricalCalculation(
      createHistoricalInput([
        6500,
        6500,
        6500,
        6500,
        6500,
        6500,
        5000,
        5000,
        5000,
        5000,
      ]),
    );

    const expected =
      calculateGoalMeasurementProgress(input);

    for (let index = 0; index < 25; index++) {
      expect(
        calculateGoalMeasurementProgress(input),
      ).toEqual(expected);
    }
  });

  it("returns identical results for reversed record ordering", () => {
    const history = createHistoricalInput([
      6500,
      6500,
      6500,
      6500,
      6500,
      6500,
      5000,
      5000,
      5000,
      5000,
    ]);

    const ordered =
      calculateGoalMeasurementProgress(
        createHistoricalCalculation(history),
      );

    const reversed =
      calculateGoalMeasurementProgress(
        createHistoricalCalculation({
          ...history,
          records: [...history.records].reverse(),
        }),
      );

    expect(reversed).toEqual(ordered);
  });

  it("supports unsorted measurement revisions", () => {
    const history = createHistoricalInput(
      Array(10).fill(6500),
    );

    const revisions = [
      createHistoricalRevision(),

      createHistoricalRevision({
        id: "measurement-2",
        revision: 2,
        previousRevision: 1,
        effectiveDateKey: "2026-12-06",
      }),
    ];

    const records = history.records.map(
      (record, index) => ({
        ...record,
        measurementRevision: index < 5 ? 1 : 2,
      }),
    );

    const orderedHistory = {
      ...history,
      revisions,
      records,

      expectation: {
        ...history.expectation,
        measurementRevision: 2,
      },
    };

    const ordered =
      calculateGoalMeasurementProgress(
        createHistoricalCalculation(
          orderedHistory,
        ),
      );

    const reversed =
      calculateGoalMeasurementProgress(
        createHistoricalCalculation({
          ...orderedHistory,
          revisions: [...revisions].reverse(),
          records: [...records].reverse(),
        }),
      );

    expect(ordered.progress.status).toBe(
      "available",
    );

    expect(reversed).toEqual(ordered);
  });

  it("calculates ten thousand historical observations", () => {
    const count = 10000;

    const values = Array.from(
      { length: count },

      (_, index) =>
        index % 5 === 0 ? 5000 : 6500,
    );

    const endDateKey = shiftGoalAssessmentSlot(
      "2026-12-01",
      "daily",
      count - 1,
    );

    const input = createHistoricalCalculation(
      createHistoricalInput(values, {
        period: {
          startDateKey: "2026-12-01",
          endDateKey,
          asOfDateKey: endDateKey,
        },
      }),
    );

    const result =
      calculateGoalMeasurementProgress(input);

    expect(result.progress).toEqual({
      status: "available",
      rawPercentage: 80,
      displayPercentage: 80,
      targetReached: false,
      targetExceeded: false,
    });

    expect(result.assessment).toMatchObject({
      expectedObservationCount: 10000,
      validObservationCount: 10000,
      missingObservationCount: 0,

      withinRangeCount: 8000,
      belowRangeCount: 2000,
      aboveRangeCount: 0,

      consistencyPercentage: 80,
      coveragePercentage: 100,
    });

    expect(result.diagnostic).toBeNull();
  }, 15000);
});
