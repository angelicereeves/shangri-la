import { describe, expect, it } from "vitest";

import type { GoalMeasurementConfig } from "@/types/goals";
import type { GoalProgressOperation } from "@/types/goalProgress";

import {
  recalculateGoalProgress,
  type GoalProgressRecalculationInput,
} from "./goalProgressRecalculation";

import { toPublicGoalProgress } from "./goalExactProgress";

import {
  createMeasurementRevision,
} from "../testing/measurementCompatibilityFixtures";

import {
  createMaintainRangeConfiguration,
  createRecordObservationOperation,
} from "../testing/measurementCompatibilityFixtures";

import {
  shiftGoalAssessmentSlot,
} from "./goalAssessmentSlots";

import {
  DEFAULT_GOAL_ASSESSMENT_POLICY,
} from "./goalAssessmentPolicy";

import {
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

import {
  createProgressHistoryFixture,
  createInitialMeasurementRevision,
  createIncreaseConfiguration,
  createDecreaseConfiguration,
  createAccumulationConfiguration,
  createPercentageConfiguration,
  createQualitativeConfiguration,
  createCompletionConfiguration,
  createSetValueOperation,
  createAddContributionOperation,
  createSetPercentageOperation,
  createRecordAssessmentOperation,
} from "../testing/measurementCompatibilityFixtures";

/* =========================================================
   Recalculation test fixtures
   ========================================================= */

function createInput(
  configuration: GoalMeasurementConfig =
    createIncreaseConfiguration(),

  operation?: GoalProgressOperation,
): GoalProgressRecalculationInput {
  const measurementRevision =
    createInitialMeasurementRevision(configuration);

  const fixture =
    operation === undefined
      ? undefined
      : createProgressHistoryFixture([], {
          operation,
        });

  return {
    reconstruction: {
      context: {
        userId: measurementRevision.userId,
        goalId: measurementRevision.goalId,
        measurementRevision: 1,
        historyVersion: 10,
      },

      records: fixture ? [fixture.record] : [],
      revisions: fixture ? fixture.revisions : [],
      measurementRevisions: [measurementRevision],
    },
  };
}

function requireSuccess(
  input: GoalProgressRecalculationInput,
) {
  const result = recalculateGoalProgress(input);

  expect(result.status).toBe("success");

  if (result.status !== "success") {
    throw new Error(
      `Unexpected recalculation failure: ${result.errorCode}`,
    );
  }

  return result;
}

function expectProgress(
  input: GoalProgressRecalculationInput,
  expectedPercentage: number,
) {
  const result = requireSuccess(input);

  expect(result.calculation.diagnostic).toBeNull();

  const progress = toPublicGoalProgress(
    result.calculation.progress,
  );

  expect(progress).toMatchObject({
    status: "available",
    rawPercentage: expectedPercentage,
  });

  return result;
}

/* =========================================================
   Numerical recalculation
   ========================================================= */

describe("numerical progress recalculation", () => {
  it.each([
    [0, 0],
    [25, 25],
    [50, 50],
    [75, 75],
    [100, 100],
    [125, 125],
  ])(
    "recalculates increase value %s as %s percent",
    (value, percentage) => {
      expectProgress(
        createInput(
          createIncreaseConfiguration(),
          createSetValueOperation({ value }),
        ),
        percentage,
      );
    },
  );

  it.each([
    [100, 0],
    [75, 25],
    [50, 50],
    [25, 75],
    [0, 100],
  ])(
    "recalculates decrease value %s as %s percent",
    (value, percentage) => {
      expectProgress(
        createInput(
          createDecreaseConfiguration(),
          createSetValueOperation({ value }),
        ),
        percentage,
      );
    },
  );

  it.each([
    [1, 1],
    [25, 25],
    [50, 50],
    [100, 100],
    [150, 150],
  ])(
    "recalculates contribution %s as %s percent",
    (amount, percentage) => {
      expectProgress(
        createInput(
          createAccumulationConfiguration(),
          createAddContributionOperation({ amount }),
        ),
        percentage,
      );
    },
  );

  it("recalculates an empty increase history", () => {
    expectProgress(
      createInput(createIncreaseConfiguration()),
      0,
    );
  });

  it("recalculates an empty decrease history", () => {
    expectProgress(
      createInput(createDecreaseConfiguration()),
      0,
    );
  });

  it("recalculates an empty accumulation history", () => {
    expectProgress(
      createInput(createAccumulationConfiguration()),
      0,
    );
  });

  it("returns the reconstructed numerical state", () => {
    const result = expectProgress(
      createInput(
        createIncreaseConfiguration(),
        createSetValueOperation({ value: 75 }),
      ),
      75,
    );

    expect(result.state).toMatchObject({
      currentValue: 75,
    });

    expect(result.state).toEqual(
      result.reconstruction.state,
    );
  });
});

/* =========================================================
   Percentage recalculation
   ========================================================= */

describe("percentage progress recalculation", () => {
  it.each([
    [0, 0],
    [1250, 12.5],
    [2500, 25],
    [5000, 50],
    [7500, 75],
    [10000, 100],
  ])(
    "recalculates %s basis points as %s percent",
    (percentage, expectedPercentage) => {
      expectProgress(
        createInput(
          createPercentageConfiguration(),
          createSetPercentageOperation({ percentage }),
        ),
        expectedPercentage,
      );
    },
  );

  it("recalculates an empty percentage history", () => {
    expectProgress(
      createInput(createPercentageConfiguration()),
      0,
    );
  });

  it("preserves the reconstructed percentage state", () => {
    const result = expectProgress(
      createInput(
        createPercentageConfiguration(),
        createSetPercentageOperation({
          percentage: 3750,
        }),
      ),
      37.5,
    );

    expect(result.state).toMatchObject({
      type: "percentage",
      currentPercentage: 3750,
    });
  });
});

/* =========================================================
   Qualitative recalculation
   ========================================================= */

describe("qualitative progress recalculation", () => {
  it.each([
    [1, 0],
    [2, 25],
    [3, 50],
    [4, 75],
    [5, 100],
  ] as const)(
    "recalculates assessment %s as %s percent",
    (assessment, percentage) => {
      expectProgress(
        createInput(
          createQualitativeConfiguration({
            initialAssessment: 1,
            targetAssessment: 5,
          }),
          createRecordAssessmentOperation({
            assessment,
          }),
        ),
        percentage,
      );
    },
  );

  it("preserves the reconstructed assessment state", () => {
    const result = expectProgress(
      createInput(
        createQualitativeConfiguration({
          initialAssessment: 1,
          targetAssessment: 5,
        }),
        createRecordAssessmentOperation({
          assessment: 3,
        }),
      ),
      50,
    );

    expect(result.state).toMatchObject({
      type: "qualitative",
      currentAssessment: 3,
      latestAssessmentDateKey: "2026-12-07",
    });
  });
});

/* =========================================================
   Authoritative lifecycle completion
   ========================================================= */

describe("lifecycle completion recalculation", () => {
  it.each([
    ["not_started", false, 0],
    ["active", false, 0],
    ["paused", false, 0],
    ["completed", true, 100],
    ["abandoned", false, 0],
  ] as const)(
    "resolves lifecycle status %s",
    (lifecycleStatus, isComplete, percentage) => {
      const result = expectProgress(
        {
          ...createInput(
            createCompletionConfiguration(),
          ),
          lifecycleStatus,
        },
        percentage,
      );

      expect(result.state).toEqual({
        type: "completion",
        isComplete,
      });
    },
  );

  it("requires authoritative lifecycle status", () => {
    expect(
      recalculateGoalProgress(
        createInput(createCompletionConfiguration()),
      ),
    ).toEqual({
      status: "error",
      errorCode: "missing_lifecycle_status",
    });
  });

  it.each([
    null,
    true,
    false,
    1,
    "",
    "complete",
    "deleted",
    "COMPLETED",
    {},
    [],
  ])("rejects invalid lifecycle status %j", (status) => {
    expect(
      recalculateGoalProgress({
        ...createInput(
          createCompletionConfiguration(),
        ),
        lifecycleStatus: status,
      }),
    ).toEqual({
      status: "error",
      errorCode: "invalid_lifecycle_status",
    });
  });

  it("does not overwrite historical replay state", () => {
    const result = expectProgress(
      {
        ...createInput(
          createCompletionConfiguration(),
        ),
        lifecycleStatus: "completed",
      },
      100,
    );

    expect(result.state).toEqual({
      type: "completion",
      isComplete: true,
    });

    expect(result.reconstruction.state).toEqual({
      type: "completion",
      isComplete: false,
    });

    expect(result.reconstruction.replay.finalState)
      .toEqual(result.reconstruction.state);
  });

  it("does not force numerical progress to 100 percent", () => {
    expectProgress(
      {
        ...createInput(
          createIncreaseConfiguration(),
          createSetValueOperation({ value: 50 }),
        ),
        lifecycleStatus: "completed",
      },
      50,
    );
  });

  it("rejects invalid lifecycle status for numerical goals", () => {
    expect(
      recalculateGoalProgress({
        ...createInput(),
        lifecycleStatus: "invalid",
      }),
    ).toEqual({
      status: "error",
      errorCode: "invalid_lifecycle_status",
    });
  });
});


/* =========================================================
   Current milestone evidence fixtures
   ========================================================= */

function createMilestoneInput(
  configuration: GoalMeasurementConfig =
    createEqualMilestoneConfiguration(),

  firstComplete = false,

  secondComplete = false,

  operation?: GoalProgressOperation,
) {
  const input = createInput(
    configuration,
    operation,
  );

  const allocation =
    createMeasurementAllocation(configuration);

  if (allocation === undefined) {
    throw new Error(
      "Milestone allocation is required.",
    );
  }

  const structuralRevision =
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
    });

  return {
    ...input,

    milestoneEvidence: {
      structuralRevision,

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

/* =========================================================
   Equal milestone recalculation
   ========================================================= */

describe("equal milestone recalculation", () => {
  it.each([
    [false, false, 0],
    [true, false, 50],
    [false, true, 50],
    [true, true, 100],
  ] as const)(
    "recalculates completion evidence %s / %s",
    (first, second, percentage) => {
      expectProgress(
        createMilestoneInput(
          createEqualMilestoneConfiguration(),
          first,
          second,
        ),
        percentage,
      );
    },
  );

  it("derives the completed milestone count", () => {
    const result = expectProgress(
      createMilestoneInput(
        createEqualMilestoneConfiguration(),
        true,
        false,
      ),
      50,
    );

    expect(result.state).toMatchObject({
      type: "milestone",
      completedMilestoneCount: 1,
    });
  });

  it("preserves the original historical replay state", () => {
    const result = expectProgress(
      createMilestoneInput(
        createEqualMilestoneConfiguration(),
        true,
        true,
      ),
      100,
    );

    expect(result.state).toMatchObject({
      completedMilestoneCount: 2,
    });

    expect(result.reconstruction.state).toMatchObject({
      completedMilestoneCount: 0,
    });

    expect(result.reconstruction.replay.finalState)
      .toEqual(result.reconstruction.state);
  });

  it("accepts completion evidence in reverse order", () => {
    const input = createMilestoneInput(
      createEqualMilestoneConfiguration(),
      true,
      false,
    );

    expectProgress(
      {
        ...input,

        milestoneEvidence: {
          ...input.milestoneEvidence,

          completionEvidence: [
            ...input.milestoneEvidence.completionEvidence,
          ].reverse(),
        },
      },
      50,
    );
  });

  it("requires current milestone evidence", () => {
    expect(
      recalculateGoalProgress(
        createInput(
          createEqualMilestoneConfiguration(),
        ),
      ),
    ).toEqual({
      status: "error",
      errorCode: "missing_milestone_evidence",
    });
  });
});

/* =========================================================
   Custom milestone recalculation
   ========================================================= */

describe("custom milestone recalculation", () => {
  it.each([
    [false, false, 0],
    [true, false, 60],
    [false, true, 40],
    [true, true, 100],
  ] as const)(
    "recalculates weighted evidence %s / %s",
    (first, second, percentage) => {
      expectProgress(
        createMilestoneInput(
          createCustomMilestoneConfiguration(),
          first,
          second,
        ),
        percentage,
      );
    },
  );

  it("distinguishes different completed milestone identities", () => {
    const first = expectProgress(
      createMilestoneInput(
        createCustomMilestoneConfiguration(),
        true,
        false,
      ),
      60,
    );

    const second = expectProgress(
      createMilestoneInput(
        createCustomMilestoneConfiguration(),
        false,
        true,
      ),
      40,
    );

    expect(first.state).toMatchObject({
      completedMilestoneCount: 1,
    });

    expect(second.state).toMatchObject({
      completedMilestoneCount: 1,
    });

    expect(first.state).not.toEqual(second.state);
  });

  it("preserves historical state during weighted recalculation", () => {
    const result = expectProgress(
      createMilestoneInput(
        createCustomMilestoneConfiguration(),
        true,
        true,
      ),
      100,
    );

    expect(result.state).toMatchObject({
      completedMilestoneCount: 2,
    });

    expect(result.reconstruction.state).toMatchObject({
      completedMilestoneCount: 0,
    });
  });

  it("requires evidence for custom milestone goals", () => {
    expect(
      recalculateGoalProgress(
        createInput(
          createCustomMilestoneConfiguration(),
        ),
      ),
    ).toEqual({
      status: "error",
      errorCode: "missing_milestone_evidence",
    });
  });
});

/* =========================================================
   Hybrid recalculation
   ========================================================= */

describe("hybrid progress recalculation", () => {
  it("recalculates hybrid numerical increase", () => {
    expectProgress(
      createMilestoneInput(
        createHybridIncreaseConfiguration(),
        true,
        false,
        createSetValueOperation({ value: 80 }),
      ),
      65,
    );
  });

  it("recalculates hybrid numerical decrease", () => {
    expectProgress(
      createMilestoneInput(
        createHybridDecreaseConfiguration(),
        true,
        false,
        createSetValueOperation({ value: 20 }),
      ),
      65,
    );
  });

  it("recalculates hybrid accumulation", () => {
    expectProgress(
      createMilestoneInput(
        createHybridAccumulationConfiguration(),
        true,
        false,
        createAddContributionOperation({ amount: 80 }),
      ),
      65,
    );
  });

  it("recalculates hybrid percentage", () => {
    expectProgress(
      createMilestoneInput(
        createHybridPercentageConfiguration(),
        true,
        false,
        createSetPercentageOperation({
          percentage: 8000,
        }),
      ),
      65,
    );
  });

  it("supports unequal component weights", () => {
    expectProgress(
      createMilestoneInput(
        createHybridIncreaseConfiguration({
          milestoneWeight: 3000,
          secondaryWeight: 7000,
        }),
        true,
        false,
        createSetValueOperation({ value: 80 }),
      ),
      71,
    );
  });

  it("supports custom milestone weighting", () => {
    expectProgress(
      createMilestoneInput(
        createHybridIncreaseConfiguration({
          milestoneComponent: {
            weightingMode: "custom",
          },
        }),
        true,
        false,
        createSetValueOperation({ value: 80 }),
      ),
      70,
    );
  });

  it("recalculates empty hybrid progress", () => {
    expectProgress(
      createMilestoneInput(
        createHybridIncreaseConfiguration(),
      ),
      0,
    );
  });

  it("recalculates completed milestones without secondary progress", () => {
    expectProgress(
      createMilestoneInput(
        createHybridIncreaseConfiguration(),
        true,
        true,
      ),
      50,
    );
  });

  it("recalculates secondary progress without completed milestones", () => {
    expectProgress(
      createMilestoneInput(
        createHybridIncreaseConfiguration(),
        false,
        false,
        createSetValueOperation({ value: 100 }),
      ),
      50,
    );
  });

  it("recalculates fully completed hybrid progress", () => {
    expectProgress(
      createMilestoneInput(
        createHybridIncreaseConfiguration(),
        true,
        true,
        createSetValueOperation({ value: 100 }),
      ),
      100,
    );
  });

  it("preserves secondary progress and historical milestone state", () => {
    const result = expectProgress(
      createMilestoneInput(
        createHybridIncreaseConfiguration(),
        true,
        true,
        createSetValueOperation({ value: 80 }),
      ),
      90,
    );

    expect(result.state).toMatchObject({
      type: "hybrid",

      milestoneComponent: {
        completedMilestoneCount: 2,
      },

      secondaryComponent: {
        currentValue: 80,
      },
    });

    expect(result.reconstruction.state).toMatchObject({
      type: "hybrid",

      milestoneComponent: {
        completedMilestoneCount: 0,
      },

      secondaryComponent: {
        currentValue: 80,
      },
    });
  });

  it("requires current evidence for hybrid goals", () => {
    expect(
      recalculateGoalProgress(
        createInput(
          createHybridIncreaseConfiguration(),
        ),
      ),
    ).toEqual({
      status: "error",
      errorCode: "missing_milestone_evidence",
    });
  });
});

/* =========================================================
   Milestone evidence integrity
   ========================================================= */

describe("milestone recalculation evidence integrity", () => {
  it.each([
    null,
    true,
    42,
    "",
    [],
    {},
    { structuralRevision: {} },
    { completionEvidence: [] },
  ])("rejects malformed evidence %j", (evidence) => {
    expect(
      recalculateGoalProgress({
        ...createInput(
          createEqualMilestoneConfiguration(),
        ),
        milestoneEvidence: evidence,
      }),
    ).toEqual({
      status: "error",
      errorCode: "invalid_milestone_evidence",
    });
  });

  it("rejects unexpected evidence for numerical goals", () => {
    const input = createMilestoneInput();

    expect(
      recalculateGoalProgress({
        ...createInput(),

        milestoneEvidence:
          input.milestoneEvidence,
      }),
    ).toEqual({
      status: "error",
      errorCode: "unexpected_milestone_evidence",
    });
  });

  it.each([
    { userId: "another-user" },
    { goalId: "another-goal" },
    { structuralVersion: 2 },
  ])("rejects incompatible structural evidence %j", (overrides) => {
    const input = createMilestoneInput();

    expect(
      recalculateGoalProgress({
        ...input,

        milestoneEvidence: {
          ...input.milestoneEvidence,

          structuralRevision: {
            ...input.milestoneEvidence.structuralRevision,
            ...overrides,
          },
        },
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "structural_evidence_failure",
    });
  });

  it("rejects an incompatible allocation snapshot", () => {
    const input = createMilestoneInput();

    expect(
      recalculateGoalProgress({
        ...input,

        milestoneEvidence: {
          ...input.milestoneEvidence,

          structuralRevision: {
            ...input.milestoneEvidence.structuralRevision,

            milestoneAllocation:
              createMeasurementAllocation(
                createCustomMilestoneConfiguration(),
              ),
          },
        },
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "structural_evidence_failure",
    });
  });

  it("rejects missing completion identities", () => {
    const input = createMilestoneInput();

    expect(
      recalculateGoalProgress({
        ...input,

        milestoneEvidence: {
          ...input.milestoneEvidence,

          completionEvidence: [
            input.milestoneEvidence.completionEvidence[0],
          ],
        },
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "milestone_derivation_failure",
    });
  });

  it("rejects duplicate completion identities", () => {
    const input = createMilestoneInput();

    const first =
      input.milestoneEvidence.completionEvidence[0];

    expect(
      recalculateGoalProgress({
        ...input,

        milestoneEvidence: {
          ...input.milestoneEvidence,
          completionEvidence: [first, first],
        },
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "milestone_derivation_failure",
    });
  });

  it("rejects unexpected completion identities", () => {
    const input = createMilestoneInput();

    expect(
      recalculateGoalProgress({
        ...input,

        milestoneEvidence: {
          ...input.milestoneEvidence,

          completionEvidence: [
            ...input.milestoneEvidence.completionEvidence,
            {
              milestoneId: "unknown-milestone",
              isComplete: true,
            },
          ],
        },
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "milestone_derivation_failure",
    });
  });

  it("rejects malformed completion values", () => {
    const input = createMilestoneInput();

    expect(
      recalculateGoalProgress({
        ...input,

        milestoneEvidence: {
          ...input.milestoneEvidence,

          completionEvidence: [
            {
              milestoneId: "milestone-1",
              isComplete: "true",
            },

            input.milestoneEvidence.completionEvidence[1],
          ],
        },
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "milestone_derivation_failure",
    });
  });
});


/* =========================================================
   Authoritative maintain-range fixtures
   ========================================================= */

function createMaintainRangeInput(
  values: readonly number[] = [],
) {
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
        [],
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
    reconstruction: {
      context: {
        userId: measurementRevision.userId,
        goalId: measurementRevision.goalId,
        measurementRevision: 1,
        historyVersion: values.length + 10,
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
  };
}

/* =========================================================
   Maintain-range consistency and coverage
   ========================================================= */

describe("maintain-range progress recalculation", () => {
  it("calculates consistency independently from coverage", () => {
    const result = expectProgress(
      createMaintainRangeInput([
        15, 15, 10, 20,
        15, 15, 9, 21,
      ]),
      75,
    );

    expect(result.calculation.assessment)
      .toMatchObject({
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
      });
  });

  it("recalculates perfect consistency with sufficient coverage", () => {
    const result = expectProgress(
      createMaintainRangeInput(
        Array(8).fill(15),
      ),
      100,
    );

    expect(result.calculation.assessment)
      .toMatchObject({
        consistencyPercentage: 100,
        coveragePercentage: 80,
        targetReached: true,
      });
  });

  it("recalculates complete observation coverage", () => {
    const result = expectProgress(
      createMaintainRangeInput(
        Array(10).fill(15),
      ),
      100,
    );

    expect(result.calculation.assessment)
      .toMatchObject({
        expectedObservationCount: 10,
        validObservationCount: 10,
        missingObservationCount: 0,
        coveragePercentage: 100,
      });
  });

  it.each([9, 21])(
    "recalculates zero consistency for value %s",
    (value) => {
      expectProgress(
        createMaintainRangeInput(
          Array(10).fill(value),
        ),
        0,
      );
    },
  );

  it.each([10, 20])(
    "includes the range boundary %s",
    (value) => {
      expectProgress(
        createMaintainRangeInput(
          Array(10).fill(value),
        ),
        100,
      );
    },
  );

  it("preserves the latest reconstructed observation", () => {
    const result = expectProgress(
      createMaintainRangeInput([
        15, 15, 15, 15,
        15, 15, 15, 25,
      ]),
      87.5,
    );

    expect(result.state).toMatchObject({
      type: "numerical",
      mode: "maintain_range",

      latestObservation: 25,

      latestObservationDateKey:
        "2026-12-08",
    });

    expect(result.state).toEqual(
      result.reconstruction.state,
    );
  });

  it("preserves the exact consistency ratio", () => {
    const result = requireSuccess(
      createMaintainRangeInput([
        15, 15, 15, 15,
        15, 15, 25, 25,
      ]),
    );

    expect(result.calculation.progress)
      .toMatchObject({
        status: "available",

        ratio: {
          numerator: BigInt(3),
          denominator: BigInt(4),
        },
      });
  });

  it("does not depend on collection ordering", () => {
    const input = createMaintainRangeInput([
      15, 15, 10, 20,
      15, 15, 9, 21,
    ]);

    const first = requireSuccess(input);

    const second = requireSuccess({
      ...input,

      reconstruction: {
        ...input.reconstruction,

        records: [
          ...input.reconstruction.records,
        ].reverse(),

        revisions: [
          ...input.reconstruction.revisions,
        ].reverse(),
      },
    });

    expect(second.state).toEqual(first.state);

    expect(second.calculation)
      .toEqual(first.calculation);
  });
});

/* =========================================================
   Legitimate progress unavailability
   ========================================================= */

describe("maintain-range recalculation availability", () => {
  it("returns unavailable progress without observations", () => {
    const result = requireSuccess(
      createMaintainRangeInput(),
    );

    expect(result.calculation.diagnostic)
      .toBeNull();

    expect(result.calculation.progress)
      .toMatchObject({
        status: "unavailable",
        reason: "no_observations",
      });

    expect(result.calculation.assessment)
      .toMatchObject({
        validObservationCount: 0,
        missingObservationCount: 10,
        consistencyPercentage: null,
        coveragePercentage: 0,
        targetReached: null,
      });
  });

  it("does not mistake sparse observations for achieved progress", () => {
    const result = requireSuccess(
      createMaintainRangeInput([15]),
    );

    expect(result.calculation.diagnostic)
      .toBeNull();

    expect(result.calculation.progress)
      .toMatchObject({
        status: "unavailable",
        reason: "insufficient_coverage",
      });

    expect(result.calculation.assessment)
      .toMatchObject({
        consistencyPercentage: 100,
        coveragePercentage: 10,
        targetReached: null,
      });
  });

  it("honors the minimum observation requirement", () => {
    const input = createMaintainRangeInput(
      Array(8).fill(15),
    );

    const result = requireSuccess({
      ...input,

      assessmentEvidence: {
        ...input.assessmentEvidence,

        policy: {
          ...DEFAULT_GOAL_ASSESSMENT_POLICY,
          minimumObservations: 9,
        },
      },
    });

    expect(result.calculation.progress)
      .toMatchObject({
        status: "unavailable",
        reason: "insufficient_observations",
      });

    expect(result.calculation.assessment)
      .toMatchObject({
        hasSufficientObservations: false,
      });
  });

  it("does not invent future assessment expectations", () => {
    const input = createMaintainRangeInput();

    const result = requireSuccess({
      ...input,

      assessmentEvidence: {
        ...input.assessmentEvidence,

        period: {
          startDateKey: "2026-12-15",
          endDateKey: "2026-12-31",
          asOfDateKey: "2026-12-10",
        },
      },
    });

    expect(result.calculation.progress)
      .toMatchObject({
        status: "unavailable",
        reason: "data_unavailable",
      });

    expect(result.calculation.assessment)
      .toMatchObject({
        expectedObservationCount: 0,
        coveragePercentage: null,
      });
  });
});

/* =========================================================
   Assessment periods and policies
   ========================================================= */

describe("maintain-range recalculation policies", () => {
  it("respects the assessment as-of date", () => {
    const input = createMaintainRangeInput(
      Array(5).fill(15),
    );

    const result = expectProgress(
      {
        ...input,

        assessmentEvidence: {
          ...input.assessmentEvidence,

          period: {
            ...input.assessmentEvidence.period,

            asOfDateKey: "2026-12-05",
          },
        },
      },
      100,
    );

    expect(result.calculation.assessment)
      .toMatchObject({
        expectedObservationCount: 5,
        validObservationCount: 5,
        coveragePercentage: 100,
      });
  });

  it("supports a lower coverage threshold", () => {
    const input = createMaintainRangeInput([
      15, 15, 15, 15, 15,
    ]);

    const result = expectProgress(
      {
        ...input,

        assessmentEvidence: {
          ...input.assessmentEvidence,

          policy: {
            minimumObservations: 1,
            minimumCoverage: 5000,
            targetConsistency: 10000,
          },
        },
      },
      100,
    );

    expect(result.calculation.assessment)
      .toMatchObject({
        coveragePercentage: 50,
        hasSufficientCoverage: true,
      });
  });

  it("supports a stricter coverage threshold", () => {
    const input = createMaintainRangeInput(
      Array(8).fill(15),
    );

    const result = requireSuccess({
      ...input,

      assessmentEvidence: {
        ...input.assessmentEvidence,

        policy: {
          ...DEFAULT_GOAL_ASSESSMENT_POLICY,
          minimumCoverage: 9000,
        },
      },
    });

    expect(result.calculation.progress)
      .toMatchObject({
        status: "unavailable",
        reason: "insufficient_coverage",
      });
  });

  it("honors a custom consistency target", () => {
    const input = createMaintainRangeInput([
      15, 15, 15, 15,
      15, 15, 25, 25,
    ]);

    const result = expectProgress(
      {
        ...input,

        assessmentEvidence: {
          ...input.assessmentEvidence,

          policy: {
            ...DEFAULT_GOAL_ASSESSMENT_POLICY,
            targetConsistency: 7500,
          },
        },
      },
      75,
    );

    expect(result.calculation.assessment)
      .toMatchObject({
        targetReached: true,
      });
  });
});

/* =========================================================
   Authoritative assessment evidence integrity
   ========================================================= */

describe("maintain-range recalculation evidence integrity", () => {
  it("requires assessment evidence", () => {
    expect(
      recalculateGoalProgress(
        createInput(
          createMaintainRangeConfiguration(),
        ),
      ),
    ).toEqual({
      status: "error",
      errorCode: "missing_assessment_evidence",
    });
  });

  it.each([
    null,
    true,
    42,
    "",
    [],
    {},
    { period: {} },
    { expectedProgressRecordCount: 0 },
  ])("rejects malformed assessment evidence %j", (evidence) => {
    expect(
      recalculateGoalProgress({
        ...createMaintainRangeInput(),

        assessmentEvidence: evidence,
      }),
    ).toEqual({
      status: "error",
      errorCode: "invalid_assessment_evidence",
    });
  });

  it.each([
    -1,
    0.5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
    "8",
    null,
    undefined,
  ])("rejects invalid expected record count %j", (count) => {
    const input = createMaintainRangeInput();

    expect(
      recalculateGoalProgress({
        ...input,

        assessmentEvidence: {
          ...input.assessmentEvidence,

          expectedProgressRecordCount: count,
        },
      }),
    ).toEqual({
      status: "error",
      errorCode: "invalid_assessment_evidence",
    });
  });

  it.each([7, 9])(
    "rejects an inconsistent expected record count of %s",
    (count) => {
      const input = createMaintainRangeInput(
        Array(8).fill(15),
      );

      expect(
        recalculateGoalProgress({
          ...input,

          assessmentEvidence: {
            ...input.assessmentEvidence,

            expectedProgressRecordCount: count,
          },
        }),
      ).toMatchObject({
        status: "error",
        errorCode: "calculation_failure",
      });
    },
  );

  it("rejects an invalid assessment period", () => {
    const input = createMaintainRangeInput();

    expect(
      recalculateGoalProgress({
        ...input,

        assessmentEvidence: {
          ...input.assessmentEvidence,

          period: {
            startDateKey: "2026-12-10",
            endDateKey: "2026-12-01",
            asOfDateKey: "2026-12-10",
          },
        },
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "calculation_failure",
    });
  });

  it("rejects an invalid assessment policy", () => {
    const input = createMaintainRangeInput();

    expect(
      recalculateGoalProgress({
        ...input,

        assessmentEvidence: {
          ...input.assessmentEvidence,

          policy: {
            ...DEFAULT_GOAL_ASSESSMENT_POLICY,
            minimumCoverage: 10001,
          },
        },
      }),
    ).toMatchObject({
      status: "error",
      errorCode: "calculation_failure",
    });
  });

  it("rejects assessment evidence for unrelated measurement types", () => {
    const input = createMaintainRangeInput();

    expect(
      recalculateGoalProgress({
        ...createInput(),

        assessmentEvidence:
          input.assessmentEvidence,
      }),
    ).toEqual({
      status: "error",
      errorCode: "unexpected_assessment_evidence",
    });
  });

  it("does not allow assessment evidence to replace authoritative history", () => {
    const input = createMaintainRangeInput(
      Array(8).fill(15),
    );

    expectProgress(
      {
        ...input,

        assessmentEvidence: {
          ...input.assessmentEvidence,

          records: [],

          revisions: [],

          expectation: {
            userId: "another-user",
            goalId: "another-goal",
            measurementRevision: 999,
            progressRecordCount: 0,
          },
        },
      },
      100,
    );
  });
});


/* =========================================================
   Historical mutation fixtures
   ========================================================= */

type RecalculationHistoryMutations =
  NonNullable<
    Parameters<typeof createProgressHistoryFixture>[0]
  >;

function createHistoricalInput(
  mutations: RecalculationHistoryMutations = [],

  configuration: GoalMeasurementConfig =
    createIncreaseConfiguration(),

  operation: GoalProgressOperation =
    createSetValueOperation({ value: 50 }),
) {
  const input = createInput(configuration);

  const fixture = createProgressHistoryFixture(
    mutations,
    { operation },
  );

  return {
    ...input,

    reconstruction: {
      ...input.reconstruction,

      records: [fixture.record],

      revisions: fixture.revisions,
    },
  };
}

/* =========================================================
   Historical progress recalculation
   ========================================================= */

describe("historical progress recalculation", () => {
  it("recalculates the original effective progress", () => {
    expectProgress(
      createHistoricalInput(),
      50,
    );
  });

  it.each([0, 25, 75, 100, 125])(
    "recalculates corrected progress value %s",
    (value) => {
      expectProgress(
        createHistoricalInput([
          {
            type: "correction",

            operation:
              createSetValueOperation({ value }),
          },
        ]),
        value,
      );
    },
  );

  it("excludes voided progress", () => {
    const result = expectProgress(
      createHistoricalInput([
        { type: "void" },
      ]),
      0,
    );

    expect(result.reconstruction.replay)
      .toMatchObject({
        appliedRecordCount: 0,
        excludedRecordCount: 1,
      });
  });

  it("restores previously voided progress", () => {
    const result = expectProgress(
      createHistoricalInput([
        { type: "void" },
        { type: "restore" },
      ]),
      50,
    );

    expect(result.reconstruction.replay)
      .toMatchObject({
        appliedRecordCount: 1,
        excludedRecordCount: 0,
      });
  });

  it("restores the corrected value rather than the original value", () => {
    expectProgress(
      createHistoricalInput([
        {
          type: "correction",

          operation:
            createSetValueOperation({
              value: 75,
            }),
        },

        { type: "void" },

        { type: "restore" },
      ]),
      75,
    );
  });

  it("supports continuous historical mutations", () => {
    expectProgress(
      createHistoricalInput([
        {
          type: "correction",

          operation:
            createSetValueOperation({
              value: 60,
            }),
        },

        { type: "void" },

        { type: "restore" },

        {
          type: "correction",

          operation:
            createSetValueOperation({
              value: 90,
            }),
        },
      ]),
      90,
    );
  });

  it("recalculates corrected accumulation progress", () => {
    expectProgress(
      createHistoricalInput(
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
      75,
    );
  });

  it("recalculates voided accumulation progress", () => {
    expectProgress(
      createHistoricalInput(
        [{ type: "void" }],

        createAccumulationConfiguration(),

        createAddContributionOperation({
          amount: 50,
        }),
      ),
      0,
    );
  });

  it("recalculates corrected percentage progress", () => {
    expectProgress(
      createHistoricalInput(
        [
          {
            type: "correction",

            operation:
              createSetPercentageOperation({
                percentage: 8750,
              }),
          },
        ],

        createPercentageConfiguration(),

        createSetPercentageOperation({
          percentage: 2500,
        }),
      ),
      87.5,
    );
  });

  it("recalculates corrected qualitative progress", () => {
    expectProgress(
      createHistoricalInput(
        [
          {
            type: "correction",

            operation:
              createRecordAssessmentOperation({
                assessment: 4,
              }),
          },
        ],

        createQualitativeConfiguration({
          initialAssessment: 1,
          targetAssessment: 5,
        }),

        createRecordAssessmentOperation({
          assessment: 2,
        }),
      ),
      75,
    );
  });

  it("preserves corrected effective dates", () => {
    const result = expectProgress(
      createHistoricalInput([
        {
          type: "correction",

          effectiveDateKey: "2026-12-08",
        },
      ]),
      50,
    );

    expect(
      result.reconstruction.history.records[0],
    ).toMatchObject({
      effectiveDateKey: "2026-12-08",
    });
  });
});

/* =========================================================
   Multi-revision recalculation fixtures
   ========================================================= */

type RecalculationMeasurementTransition =
  ReturnType<
    typeof createMeasurementRevision
  >["transition"];

function createMultiRevisionInput(
  transition: RecalculationMeasurementTransition,

  mutations: RecalculationHistoryMutations = [],

  destinationConfiguration: GoalMeasurementConfig =
    createIncreaseConfiguration(),
) {
  const input = createHistoricalInput(mutations);

  const first =
    createInitialMeasurementRevision(
      createIncreaseConfiguration(),
    );

  const second =
    createMeasurementRevision({
      revision: 2,

      configuration:
        destinationConfiguration,

      transition,
    });

  return {
    ...input,

    reconstruction: {
      ...input.reconstruction,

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
  };
}

/* =========================================================
   Inherited measurement revisions
   ========================================================= */

describe("inherited measurement recalculation", () => {
  const transition = {
    type: "inherited",
    sourceRevision: 1,
  } as const;

  it("inherits historical progress", () => {
    const result = expectProgress(
      createMultiRevisionInput(
        transition,
      ),
      50,
    );

    expect(result.reconstruction.replay)
      .toMatchObject({
        finalMeasurementRevision: 2,
        revisionCount: 2,
      });
  });

  it("inherits corrected historical progress", () => {
    expectProgress(
      createMultiRevisionInput(
        transition,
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
      75,
    );
  });

  it("inherits the baseline after historical voiding", () => {
    expectProgress(
      createMultiRevisionInput(
        transition,
        [{ type: "void" }],
      ),
      0,
    );
  });

  it("inherits restored historical progress", () => {
    expectProgress(
      createMultiRevisionInput(
        transition,
        [
          { type: "void" },
          { type: "restore" },
        ],
      ),
      50,
    );
  });

  it("recalculates against the destination target", () => {
    expectProgress(
      createMultiRevisionInput(
        transition,
        [],

        createIncreaseConfiguration({
          target: 200,
        }),
      ),
      25,
    );
  });
});

/* =========================================================
   Converted measurement revisions
   ========================================================= */

describe("converted measurement recalculation", () => {
  const transition = {
    type: "converted",

    sourceRevision: 1,

    numerator: 2,
    denominator: 1,

    roundingMode: "reject",
  } as const;

  it("recalculates converted historical progress", () => {
    expectProgress(
      createMultiRevisionInput(
        transition,
      ),
      100,
    );
  });

  it("converts corrected historical progress", () => {
    expectProgress(
      createMultiRevisionInput(
        transition,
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
      150,
    );
  });

  it("converts the baseline after historical voiding", () => {
    expectProgress(
      createMultiRevisionInput(
        transition,
        [{ type: "void" }],
      ),
      0,
    );
  });

  it("converts restored historical progress", () => {
    expectProgress(
      createMultiRevisionInput(
        transition,
        [
          { type: "void" },
          { type: "restore" },
        ],
      ),
      100,
    );
  });

  it("propagates downstream conversion overflow", () => {
    const result = recalculateGoalProgress(
      createMultiRevisionInput(
        transition,
        [
          {
            type: "correction",

            operation:
              createSetValueOperation({
                value: 1000000000000,
              }),
          },
        ],
      ),
    );

    expect(result).toMatchObject({
      status: "error",

      errorCode: "reconstruction_failure",

      cause: {
        status: "error",

        errorCode: "history_replay_failure",

        cause: {
          status: "error",

          errorCode: "transition_failure",

          measurementRevision: 2,
        },
      },
    });

    expect(result).not.toHaveProperty("state");
    expect(result).not.toHaveProperty("calculation");
  });
});

/* =========================================================
   Explicit measurement resets
   ========================================================= */

describe("explicit reset recalculation", () => {
  const transition = {
    type: "explicit_reset",

    initialState: {
      type: "numerical",
      mode: "increase",
      currentValue: 20,
    },
  } as const;

  it("uses the explicitly reset state", () => {
    expectProgress(
      createMultiRevisionInput(
        transition,
      ),
      20,
    );
  });

  it("does not propagate earlier corrections through a reset", () => {
    expectProgress(
      createMultiRevisionInput(
        transition,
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
      20,
    );
  });

  it("does not propagate earlier voiding through a reset", () => {
    expectProgress(
      createMultiRevisionInput(
        transition,
        [{ type: "void" }],
      ),
      20,
    );
  });

  it("does not propagate earlier restoration through a reset", () => {
    expectProgress(
      createMultiRevisionInput(
        transition,
        [
          { type: "void" },
          { type: "restore" },
        ],
      ),
      20,
    );
  });
});

/* =========================================================
   Historical hybrid recalculation
   ========================================================= */

describe("historical hybrid recalculation", () => {
  function createHistoricalHybridInput(
    mutations: RecalculationHistoryMutations,
  ) {
    const configuration =
      createHybridIncreaseConfiguration();

    const input = createMilestoneInput(
      configuration,
      true,
      false,
    );

    const historical =
      createHistoricalInput(
        mutations,
        configuration,
      );

    return {
      ...input,

      reconstruction:
        historical.reconstruction,
    };
  }

  it("combines current milestones with corrected secondary progress", () => {
    expectProgress(
      createHistoricalHybridInput([
        {
          type: "correction",

          operation:
            createSetValueOperation({
              value: 80,
            }),
        },
      ]),
      65,
    );
  });

  it("preserves milestone progress after voiding secondary progress", () => {
    expectProgress(
      createHistoricalHybridInput([
        { type: "void" },
      ]),
      25,
    );
  });

  it("combines milestones with restored secondary progress", () => {
    expectProgress(
      createHistoricalHybridInput([
        { type: "void" },
        { type: "restore" },
      ]),
      50,
    );
  });

  it("restores corrected secondary progress without changing milestones", () => {
    const result = expectProgress(
      createHistoricalHybridInput([
        {
          type: "correction",

          operation:
            createSetValueOperation({
              value: 80,
            }),
        },

        { type: "void" },

        { type: "restore" },
      ]),
      65,
    );

    expect(result.state).toMatchObject({
      type: "hybrid",

      milestoneComponent: {
        completedMilestoneCount: 1,
      },

      secondaryComponent: {
        currentValue: 80,
      },
    });
  });
});


/* =========================================================
   Historical assessment mutation fixtures
   ========================================================= */

function createHistoricalAssessmentInput(
  mutations: RecalculationHistoryMutations = [],
) {
  const input = createMaintainRangeInput(
    Array(8).fill(15),
  );

  const fixture = createProgressHistoryFixture(
    mutations,
    {
      id: "observation-8-revision-1",

      recordId: "observation-8",

      operationId: "observation-8-operation-1",

      effectiveDateKey: "2026-12-08",

      operation:
        createRecordObservationOperation({
          value: 15,

          assessmentSlotKey:
            "2026-12-08",
        }),
    },
    {
      sequence: 8,
    },
  );

  return {
    ...input,

    reconstruction: {
      ...input.reconstruction,

      records: [
        ...input.reconstruction.records.slice(0, 7),

        fixture.record,
      ],

      revisions: [
        ...input.reconstruction.revisions.slice(0, 7),

        ...fixture.revisions,
      ],
    },
  };
}

/* =========================================================
   Historical maintain-range recalculation
   ========================================================= */

describe("historical maintain-range recalculation", () => {
  it("recalculates the original observation history", () => {
    expectProgress(
      createHistoricalAssessmentInput(),
      100,
    );
  });

  it("recalculates a corrected below-range observation", () => {
    const result = expectProgress(
      createHistoricalAssessmentInput([
        {
          type: "correction",

          operation:
            createRecordObservationOperation({
              value: 9,

              assessmentSlotKey:
                "2026-12-08",
            }),
        },
      ]),
      87.5,
    );

    expect(result.calculation.assessment)
      .toMatchObject({
        validObservationCount: 8,
        withinRangeCount: 7,
        belowRangeCount: 1,
        aboveRangeCount: 0,
        coveragePercentage: 80,
      });
  });

  it("recalculates a corrected above-range observation", () => {
    const result = expectProgress(
      createHistoricalAssessmentInput([
        {
          type: "correction",

          operation:
            createRecordObservationOperation({
              value: 21,

              assessmentSlotKey:
                "2026-12-08",
            }),
        },
      ]),
      87.5,
    );

    expect(result.calculation.assessment)
      .toMatchObject({
        validObservationCount: 8,
        withinRangeCount: 7,
        belowRangeCount: 0,
        aboveRangeCount: 1,
      });
  });

  it("excludes voided observations without removing historical records", () => {
    const result = requireSuccess(
      createHistoricalAssessmentInput([
        { type: "void" },
      ]),
    );

    expect(result.reconstruction.history.records)
      .toHaveLength(8);

    expect(result.reconstruction.replay)
      .toMatchObject({
        appliedRecordCount: 7,
        excludedRecordCount: 1,
      });

    expect(result.calculation.assessment)
      .toMatchObject({
        validObservationCount: 7,
        missingObservationCount: 3,
        coveragePercentage: 70,
        consistencyPercentage: 100,
      });
  });

  it("restores observation coverage after restoration", () => {
    const result = expectProgress(
      createHistoricalAssessmentInput([
        { type: "void" },
        { type: "restore" },
      ]),
      100,
    );

    expect(result.calculation.assessment)
      .toMatchObject({
        validObservationCount: 8,
        missingObservationCount: 2,
        coveragePercentage: 80,
      });
  });

  it("restores corrected observation values", () => {
    const result = expectProgress(
      createHistoricalAssessmentInput([
        {
          type: "correction",

          operation:
            createRecordObservationOperation({
              value: 25,

              assessmentSlotKey:
                "2026-12-08",
            }),
        },

        { type: "void" },

        { type: "restore" },
      ]),
      87.5,
    );

    expect(result.state).toMatchObject({
      latestObservation: 25,

      latestObservationDateKey:
        "2026-12-08",
    });

    expect(result.calculation.assessment)
      .toMatchObject({
        aboveRangeCount: 1,
        withinRangeCount: 7,
      });
  });

  it("supports continuous observation corrections", () => {
    expectProgress(
      createHistoricalAssessmentInput([
        {
          type: "correction",

          operation:
            createRecordObservationOperation({
              value: 25,

              assessmentSlotKey:
                "2026-12-08",
            }),
        },

        { type: "void" },

        { type: "restore" },

        {
          type: "correction",

          operation:
            createRecordObservationOperation({
              value: 20,

              assessmentSlotKey:
                "2026-12-08",
            }),
        },
      ]),
      100,
    );
  });

  it("requires the authoritative count to include voided observations", () => {
    const input =
      createHistoricalAssessmentInput([
        { type: "void" },
      ]);

    expect(
      recalculateGoalProgress({
        ...input,

        assessmentEvidence: {
          ...input.assessmentEvidence,

          expectedProgressRecordCount: 7,
        },
      }),
    ).toMatchObject({
      status: "error",

      errorCode: "calculation_failure",
    });
  });

  it("does not count immutable corrections as additional observations", () => {
    const result = expectProgress(
      createHistoricalAssessmentInput([
        {
          type: "correction",

          operation:
            createRecordObservationOperation({
              value: 10,

              assessmentSlotKey:
                "2026-12-08",
            }),
        },

        {
          type: "correction",

          operation:
            createRecordObservationOperation({
              value: 20,

              assessmentSlotKey:
                "2026-12-08",
            }),
        },
      ]),
      100,
    );

    expect(result.reconstruction.history.revisions)
      .toHaveLength(10);

    expect(result.calculation.assessment)
      .toMatchObject({
        validObservationCount: 8,
      });
  });

  it("reconstructs the preceding observation when the latest is voided", () => {
    const result = requireSuccess(
      createHistoricalAssessmentInput([
        { type: "void" },
      ]),
    );

    expect(result.state).toMatchObject({
      latestObservation: 15,

      latestObservationDateKey:
        "2026-12-07",
    });
  });
});

/* =========================================================
   Historical derivation fixtures
   ========================================================= */

function createDerivedRecalculationInput(
  configuration: GoalMeasurementConfig =
    createEqualMilestoneConfiguration(),

  mutations: RecalculationHistoryMutations = [],
) {
  const current = createMilestoneInput(
    configuration,
    true,
    true,
  );

  const first =
    createInitialMeasurementRevision(
      configuration,
    );

  const second =
    createMeasurementRevision({
      revision: 2,

      configuration,

      structuralVersion: 2,

      transition: {
        type: "derived",
        structuralVersion: 2,
      },
    });

  const structuralRevision =
    createStructuralRevision({
      ...current.milestoneEvidence.structuralRevision,

      id: "structure-2",

      operationId: "structure-operation-2",

      revision: 2,

      previousRevision: 1,

      structuralVersion: 2,
    });

  const historicalCompletionEvidence = [
    {
      milestoneId: "milestone-1",
      isComplete: true,
    },
    {
      milestoneId: "milestone-2",
      isComplete: false,
    },
  ];

  const historical =
    configuration.type === "hybrid"
      ? createHistoricalInput(
          mutations,
          configuration,
        )
      : createInput(configuration);

  return {
    ...current,

    reconstruction: {
      ...historical.reconstruction,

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

      derivationEvidence: [
        {
          measurementRevision: 2,

          structuralRevision,

          completionEvidence:
            historicalCompletionEvidence,
        },
      ],
    },

    milestoneEvidence: {
      structuralRevision,

      completionEvidence:
        current.milestoneEvidence.completionEvidence,
    },
  };
}

/* =========================================================
   Derived milestone recalculation
   ========================================================= */

describe("derived milestone recalculation", () => {
  it("recalculates current milestones after a historical derived transition", () => {
    const result = expectProgress(
      createDerivedRecalculationInput(),
      100,
    );

    expect(result.reconstruction.state)
      .toMatchObject({
        type: "milestone",
        completedMilestoneCount: 1,
      });

    expect(result.state).toMatchObject({
      type: "milestone",
      completedMilestoneCount: 2,
    });
  });

  it("preserves historical weighted milestone progress", () => {
    const result = expectProgress(
      createDerivedRecalculationInput(
        createCustomMilestoneConfiguration(),
      ),
      100,
    );

    expect(result.reconstruction.state)
      .toMatchObject({
        completedMilestoneCount: 1,
      });

    expect(result.state).toMatchObject({
      completedMilestoneCount: 2,
    });
  });

  it("allows current milestone completion to decrease independently", () => {
    const input =
      createDerivedRecalculationInput();

    const result = expectProgress(
      {
        ...input,

        milestoneEvidence: {
          ...input.milestoneEvidence,

          completionEvidence: [
            {
              milestoneId: "milestone-1",
              isComplete: false,
            },
            {
              milestoneId: "milestone-2",
              isComplete: false,
            },
          ],
        },
      },
      0,
    );

    expect(result.reconstruction.state)
      .toMatchObject({
        completedMilestoneCount: 1,
      });

    expect(result.state).toMatchObject({
      completedMilestoneCount: 0,
    });
  });

  it("requires historical evidence even when current evidence is available", () => {
    const input =
      createDerivedRecalculationInput();

    expect(
      recalculateGoalProgress({
        ...input,

        reconstruction: {
          ...input.reconstruction,

          derivationEvidence: [],
        },
      }),
    ).toMatchObject({
      status: "error",

      errorCode: "reconstruction_failure",

      cause: {
        errorCode: "history_replay_failure",

        cause: {
          errorCode: "missing_derivation_evidence",

          measurementRevision: 2,
        },
      },
    });
  });

  it("requires current evidence even when historical evidence is available", () => {
    const input =
      createDerivedRecalculationInput();

    expect(
      recalculateGoalProgress({
        ...input,

        milestoneEvidence: undefined,
      }),
    ).toEqual({
      status: "error",

      errorCode: "missing_milestone_evidence",
    });
  });

  it("rejects incompatible historical structural evidence", () => {
    const input =
      createDerivedRecalculationInput();

    const evidence =
      input.reconstruction.derivationEvidence[0];

    expect(
      recalculateGoalProgress({
        ...input,

        reconstruction: {
          ...input.reconstruction,

          derivationEvidence: [
            {
              ...evidence,

              structuralRevision: {
                ...evidence.structuralRevision,

                goalId: "another-goal",
              },
            },
          ],
        },
      }),
    ).toMatchObject({
      status: "error",

      errorCode: "reconstruction_failure",

      cause: {
        errorCode: "history_replay_failure",

        cause: {
          errorCode: "transition_failure",

          measurementRevision: 2,
        },
      },
    });
  });

  it("rejects incomplete historical completion evidence", () => {
    const input =
      createDerivedRecalculationInput();

    const evidence =
      input.reconstruction.derivationEvidence[0];

    expect(
      recalculateGoalProgress({
        ...input,

        reconstruction: {
          ...input.reconstruction,

          derivationEvidence: [
            {
              ...evidence,

              completionEvidence: [],
            },
          ],
        },
      }),
    ).toMatchObject({
      status: "error",

      errorCode: "reconstruction_failure",
    });
  });

  it("rejects a stale current structural snapshot", () => {
    const input =
      createDerivedRecalculationInput();

    expect(
      recalculateGoalProgress({
        ...input,

        milestoneEvidence:
          createMilestoneInput().milestoneEvidence,
      }),
    ).toMatchObject({
      status: "error",

      errorCode: "structural_evidence_failure",
    });
  });
});

/* =========================================================
   Derived hybrid recalculation
   ========================================================= */

describe("derived hybrid recalculation", () => {
  it("combines derived milestones with inherited secondary progress", () => {
    const result = expectProgress(
      createDerivedRecalculationInput(
        createHybridIncreaseConfiguration(),
      ),
      75,
    );

    expect(result.reconstruction.state)
      .toMatchObject({
        type: "hybrid",

        milestoneComponent: {
          completedMilestoneCount: 1,
        },

        secondaryComponent: {
          currentValue: 50,
        },
      });

    expect(result.state).toMatchObject({
      type: "hybrid",

      milestoneComponent: {
        completedMilestoneCount: 2,
      },

      secondaryComponent: {
        currentValue: 50,
      },
    });
  });

  it("propagates corrected secondary progress through derivation", () => {
    expectProgress(
      createDerivedRecalculationInput(
        createHybridIncreaseConfiguration(),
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
      90,
    );
  });

  it("propagates voided secondary progress through derivation", () => {
    expectProgress(
      createDerivedRecalculationInput(
        createHybridIncreaseConfiguration(),
        [{ type: "void" }],
      ),
      50,
    );
  });

  it("propagates restored secondary progress through derivation", () => {
    expectProgress(
      createDerivedRecalculationInput(
        createHybridIncreaseConfiguration(),
        [
          { type: "void" },
          { type: "restore" },
        ],
      ),
      75,
    );
  });

  it("propagates corrected and restored secondary progress", () => {
    const result = expectProgress(
      createDerivedRecalculationInput(
        createHybridIncreaseConfiguration(),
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
      ),
      90,
    );

    expect(result.state).toMatchObject({
      type: "hybrid",

      milestoneComponent: {
        completedMilestoneCount: 2,
      },

      secondaryComponent: {
        currentValue: 80,
      },
    });

    expect(result.reconstruction.state)
      .toMatchObject({
        type: "hybrid",

        milestoneComponent: {
          completedMilestoneCount: 1,
        },

        secondaryComponent: {
          currentValue: 80,
        },
      });
  });
});


/* =========================================================
   Defensive recalculation validation
   ========================================================= */

describe("recalculation defensive validation", () => {
  it.each([
    null,
    undefined,
    true,
    42,
    "",
    [],
  ])("rejects malformed recalculation input %j", (input) => {
    expect(
      recalculateGoalProgress(
        input as unknown as GoalProgressRecalculationInput,
      ),
    ).toEqual({
      status: "error",

      errorCode: "invalid_recalculation_input",
    });
  });

  it("rejects a missing reconstruction input", () => {
    expect(
      recalculateGoalProgress(
        {} as GoalProgressRecalculationInput,
      ),
    ).toMatchObject({
      status: "error",

      errorCode: "reconstruction_failure",
    });
  });

  it("propagates malformed reconstruction context", () => {
    const input = createInput();

    expect(
      recalculateGoalProgress({
        ...input,

        reconstruction: {
          ...input.reconstruction,

          context: null,
        },
      }),
    ).toMatchObject({
      status: "error",

      errorCode: "reconstruction_failure",

      cause: {
        errorCode: "invalid_context",
      },
    });
  });

  it("rejects missing immutable progress history", () => {
    const input = createHistoricalInput();

    expect(
      recalculateGoalProgress({
        ...input,

        reconstruction: {
          ...input.reconstruction,

          revisions: [],
        },
      }),
    ).toMatchObject({
      status: "error",

      errorCode: "reconstruction_failure",

      cause: {
        errorCode: "history_validation_failure",
      },
    });
  });

  it("rejects missing measurement revision history", () => {
    const input = createHistoricalInput();

    expect(
      recalculateGoalProgress({
        ...input,

        reconstruction: {
          ...input.reconstruction,

          measurementRevisions: [],
        },
      }),
    ).toMatchObject({
      status: "error",

      errorCode: "reconstruction_failure",
    });
  });

  it("rejects conflicting measurement revision expectations", () => {
    const input = createHistoricalInput();

    expect(
      recalculateGoalProgress({
        ...input,

        reconstruction: {
          ...input.reconstruction,

          context: {
            userId: "user-1",
            goalId: "goal-1",
            measurementRevision: 2,
            historyVersion: 10,
          },
        },
      }),
    ).toMatchObject({
      status: "error",

      errorCode: "reconstruction_failure",

      cause: {
        errorCode: "measurement_revision_conflict",
      },
    });
  });

  it("rejects measurement history newer than the expected history version", () => {
    const input = createMultiRevisionInput({
      type: "inherited",

      sourceRevision: 1,
    });

    expect(
      recalculateGoalProgress({
        ...input,

        reconstruction: {
          ...input.reconstruction,

          context: {
            userId: "user-1",
            goalId: "goal-1",
            measurementRevision: 2,
            historyVersion: 1,
          },
        },
      }),
    ).toMatchObject({
      status: "error",

      errorCode: "reconstruction_failure",

      cause: {
        errorCode: "history_version_conflict",
      },
    });
  });

  it("does not expose partial recalculation results after reconstruction failure", () => {
    const input = createHistoricalInput();

    const result = recalculateGoalProgress({
      ...input,

      reconstruction: {
        ...input.reconstruction,

        records: null,
      },
    });

    expect(result.status).toBe("error");

    expect(result).not.toHaveProperty("state");
    expect(result).not.toHaveProperty("calculation");
    expect(result).not.toHaveProperty("reconstruction");
  });

  it("does not expose partial results after milestone derivation failure", () => {
    const input = createMilestoneInput();

    const result = recalculateGoalProgress({
      ...input,

      milestoneEvidence: {
        ...input.milestoneEvidence,

        completionEvidence: [],
      },
    });

    expect(result.status).toBe("error");

    expect(result).not.toHaveProperty("state");
    expect(result).not.toHaveProperty("calculation");
    expect(result).not.toHaveProperty("reconstruction");
  });

  it("does not expose partial results after assessment calculation failure", () => {
    const input = createMaintainRangeInput(
      Array(8).fill(15),
    );

    const result = recalculateGoalProgress({
      ...input,

      assessmentEvidence: {
        ...input.assessmentEvidence,

        expectedProgressRecordCount: 9,
      },
    });

    expect(result.status).toBe("error");

    expect(result).not.toHaveProperty("state");
    expect(result).not.toHaveProperty("calculation");
    expect(result).not.toHaveProperty("reconstruction");
  });

  it("ignores stale stored projection properties", () => {
    const input = createHistoricalInput();

    const contaminatedInput = {
      ...input,

      measurementProjection: {
        status: "ready",

        state: {
          type: "numerical",
          mode: "increase",
          currentValue: 999,
        },
      },

      reconstruction: {
        ...input.reconstruction,

        storedProjection: {
          status: "ready",

          state: {
            type: "numerical",
            mode: "increase",
            currentValue: 999,
          },
        },
      },
    };

    expectProgress(
      contaminatedInput,
      50,
    );
  });
});

/* =========================================================
   Empty milestone allocations
   ========================================================= */

function createEmptyMilestoneInput(
  configuration: GoalMeasurementConfig,
) {
  const allocation =
    createMeasurementAllocation(configuration);

  if (allocation === undefined) {
    throw new Error("Expected milestone allocation.");
  }

  const emptyAllocation = Object.fromEntries(
    Object.entries(allocation).map(
      ([key, value]) => [
        key,
        Array.isArray(value) ? [] : value,
      ],
    ),
  ) as typeof allocation;

  const measurementRevision =
    createInitialMeasurementRevision(
      configuration,
      {
        milestoneAllocation: emptyAllocation,
      },
    );

  const structuralRevision =
    createStructuralRevision({
      userId: measurementRevision.userId,
      goalId: measurementRevision.goalId,

      milestones: [],
      actions: [],

      milestoneAllocation: emptyAllocation,
    });

  return {
    reconstruction: {
      context: {
        userId: measurementRevision.userId,
        goalId: measurementRevision.goalId,

        measurementRevision: 1,
        historyVersion: 10,
      },

      records: [],
      revisions: [],

      measurementRevisions: [
        measurementRevision,
      ],
    },

    milestoneEvidence: {
      structuralRevision,

      completionEvidence: [],
    },
  };
}

describe("empty milestone recalculation", () => {
  it.each([
    createEqualMilestoneConfiguration(),
    createCustomMilestoneConfiguration(),
  ])("handles empty $weightingMode milestone allocations", (configuration) => {
    const result = requireSuccess(
      createEmptyMilestoneInput(configuration),
    );

    expect(result.calculation.progress)
      .toMatchObject({
        status: "unavailable",

        reason: "no_applicable_milestones",
      });

    expect(result.state).toMatchObject({
      type: "milestone",

      completedMilestoneCount: 0,
    });
  });

  it("handles a missing hybrid milestone component", () => {
    const result = requireSuccess(
      createEmptyMilestoneInput(
        createHybridIncreaseConfiguration(),
      ),
    );

    expect(result.calculation.progress)
      .toMatchObject({
        status: "unavailable",

        reason: "missing_component",
      });
  });
});

/* =========================================================
   Historical assessment threshold changes
   ========================================================= */

describe("historical assessment threshold recalculation", () => {
  it("evaluates observations against their governing historical thresholds", () => {
    const input = createMaintainRangeInput(
      Array(10).fill(15),
    );

    const first =
      createInitialMeasurementRevision(
        createMaintainRangeConfiguration(),
        {
          effectiveDateKey: "2026-12-01",
        },
      );

    const second =
      createMeasurementRevision({
        revision: 2,

        effectiveDateKey: "2026-12-06",

        configuration:
          createMaintainRangeConfiguration({
            minimum: 20,
            maximum: 30,
          }),

        transition: {
          type: "inherited",

          sourceRevision: 1,
        },
      });

    const records =
      input.reconstruction.records.map(
        (record, index) => ({
          ...record,

          measurementRevision:
            index < 5 ? 1 : 2,
        }),
      );

    const revisions =
      input.reconstruction.revisions.map(
        (revision, index) => ({
          ...revision,

          measurementRevision:
            index < 5 ? 1 : 2,
        }),
      );

    const result = expectProgress(
      {
        ...input,

        reconstruction: {
          ...input.reconstruction,

          context: {
            ...input.reconstruction.context,

            measurementRevision: 2,
          },

          records,
          revisions,

          measurementRevisions: [
            first,
            second,
          ],
        },
      },
      50,
    );

    expect(result.calculation.assessment)
      .toMatchObject({
        expectedObservationCount: 10,
        validObservationCount: 10,

        withinRangeCount: 5,
        belowRangeCount: 5,

        consistencyPercentage: 50,
        coveragePercentage: 100,
      });
  });
});

/* =========================================================
   Recursive immutable fixture preparation
   ========================================================= */

function freezeRecalculationInput<T>(
  value: T,
): T {
  if (
    value !== null &&
    typeof value === "object" &&
    !Object.isFrozen(value)
  ) {
    for (
      const child of Object.values(value)
    ) {
      freezeRecalculationInput(child);
    }

    Object.freeze(value);
  }

  return value;
}

/* =========================================================
   Recalculation immutability
   ========================================================= */

describe("recalculation immutability", () => {
  it("does not mutate numerical history", () => {
    const input = createHistoricalInput([
      {
        type: "correction",

        operation:
          createSetValueOperation({
            value: 75,
          }),
      },
    ]);

    const original = structuredClone(input);

    expectProgress(input, 75);

    expect(input).toEqual(original);
  });

  it("accepts deeply frozen numerical history", () => {
    expectProgress(
      freezeRecalculationInput(
        createHistoricalInput(),
      ),
      50,
    );
  });

  it("accepts deeply frozen milestone evidence", () => {
    expectProgress(
      freezeRecalculationInput(
        createMilestoneInput(
          createCustomMilestoneConfiguration(),
          true,
          false,
        ),
      ),
      60,
    );
  });

  it("accepts deeply frozen assessment evidence", () => {
    expectProgress(
      freezeRecalculationInput(
        createMaintainRangeInput(
          Array(8).fill(15),
        ),
      ),
      100,
    );
  });

  it("accepts deeply frozen derived transition evidence", () => {
    expectProgress(
      freezeRecalculationInput(
        createDerivedRecalculationInput(
          createHybridIncreaseConfiguration(),
        ),
      ),
      75,
    );
  });

  it("preserves input after successful milestone derivation", () => {
    const input =
      createDerivedRecalculationInput();

    const original = structuredClone(input);

    expectProgress(input, 100);

    expect(input).toEqual(original);
  });

  it("preserves input after successful assessment recalculation", () => {
    const input =
      createHistoricalAssessmentInput([
        { type: "void" },
        { type: "restore" },
      ]);

    const original = structuredClone(input);

    expectProgress(input, 100);

    expect(input).toEqual(original);
  });

  it("preserves input after reconstruction failure", () => {
    const historical = createHistoricalInput();

    const input = {
      ...historical,

      reconstruction: {
        ...historical.reconstruction,

        revisions: [],
      },
    };

    const original = structuredClone(input);

    expect(
      recalculateGoalProgress(input).status,
    ).toBe("error");

    expect(input).toEqual(original);
  });

  it("preserves frozen input after assessment failure", () => {
    const assessment =
      createMaintainRangeInput(
        Array(8).fill(15),
      );

    const input = freezeRecalculationInput({
      ...assessment,

      assessmentEvidence: {
        ...assessment.assessmentEvidence,

        expectedProgressRecordCount: 9,
      },
    });

    expect(
      recalculateGoalProgress(input).status,
    ).toBe("error");
  });

  it("returns independent final and reconstructed state snapshots", () => {
    const result = requireSuccess(
      createHistoricalInput(),
    );

    expect(result.state)
      .not.toBe(result.reconstruction.state);

    if (
      result.state.type !== "numerical" ||
      result.state.mode !== "increase"
    ) {
      throw new Error("Expected increase state.");
    }

    result.state.currentValue = 999;

    expect(result.reconstruction.state)
      .toMatchObject({
        currentValue: 50,
      });

    expect(result.reconstruction.replay.finalState)
      .toMatchObject({
        currentValue: 50,
      });
  });

  it("returns independent results across repeated recalculations", () => {
    const input = createHistoricalInput();

    const first = requireSuccess(input);

    const second = requireSuccess(input);

    expect(first).toEqual(second);

    expect(first.state).not.toBe(second.state);

    expect(first.calculation)
      .not.toBe(second.calculation);

    expect(first.reconstruction)
      .not.toBe(second.reconstruction);
  });

  it("does not share derived hybrid components with replay state", () => {
    const result = requireSuccess(
      createDerivedRecalculationInput(
        createHybridIncreaseConfiguration(),
      ),
    );

    if (
      result.state.type !== "hybrid" ||
      result.reconstruction.state.type !== "hybrid"
    ) {
      throw new Error("Expected hybrid states.");
    }

    expect(result.state.milestoneComponent)
      .not.toBe(
        result.reconstruction.state.milestoneComponent,
      );

    expect(result.state.secondaryComponent)
      .not.toBe(
        result.reconstruction.state.secondaryComponent,
      );
  });
});

/* =========================================================
   Deterministic recalculation
   ========================================================= */

describe("deterministic progress recalculation", () => {
  it.each([
    createHistoricalInput(),

    createMilestoneInput(
      createCustomMilestoneConfiguration(),
      true,
      false,
    ),

    createMaintainRangeInput(
      Array(8).fill(15),
    ),

    createDerivedRecalculationInput(
      createHybridIncreaseConfiguration(),
    ),
  ])("produces identical results for identical inputs", (input) => {
    const first = requireSuccess(input);

    const second = requireSuccess(input);

    expect(second).toEqual(first);
  });

  it("produces deterministic failures", () => {
    const input = createInput(
      createCompletionConfiguration(),
    );

    expect(
      recalculateGoalProgress(input),
    ).toEqual(
      recalculateGoalProgress(input),
    );
  });

  it("is unaffected by reversed measurement revision ordering", () => {
    const input =
      createDerivedRecalculationInput(
        createHybridIncreaseConfiguration(),
      );

    const first = requireSuccess(input);

    const second = requireSuccess({
      ...input,

      reconstruction: {
        ...input.reconstruction,

        measurementRevisions: [
          ...input.reconstruction.measurementRevisions,
        ].reverse(),
      },
    });

    expect(second.state).toEqual(first.state);

    expect(second.calculation)
      .toEqual(first.calculation);

    expect(second.reconstruction.replay)
      .toEqual(first.reconstruction.replay);
  });
});

/* =========================================================
   Large authoritative history fixtures
   ========================================================= */

function createLargeRecalculationInput(
  count = 1000,
) {
  const measurementRevision =
    createInitialMeasurementRevision(
      createIncreaseConfiguration(),
    );

  const fixtures = Array.from(
    { length: count },

    (_, index) => {
      const recordId =
        "large-recalculation-" + (index + 1);

      return createProgressHistoryFixture(
        [
          {
            type: "correction",

            operation:
              createSetValueOperation({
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
            recordId + "-operation-1",
        },
        {
          sequence: index + 1,
        },
      );
    },
  );

  return {
    reconstruction: {
      context: {
        userId: measurementRevision.userId,
        goalId: measurementRevision.goalId,

        measurementRevision: 1,

        historyVersion: count * 4 + 10,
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
}

/* =========================================================
   Large authoritative recalculation histories
   ========================================================= */

describe("large authoritative recalculation histories", () => {
  it("recalculates 1000 records and 4000 immutable revisions", () => {
    const result = expectProgress(
      createLargeRecalculationInput(),
      60,
    );

    expect(result.reconstruction.history.records)
      .toHaveLength(1000);

    expect(result.reconstruction.history.revisions)
      .toHaveLength(4000);

    expect(result.reconstruction.replay)
      .toMatchObject({
        appliedRecordCount: 1000,

        excludedRecordCount: 0,
      });
  }, 30000);

  it("accepts a deeply frozen large history", () => {
    expectProgress(
      freezeRecalculationInput(
        createLargeRecalculationInput(),
      ),
      60,
    );
  }, 30000);

  it("produces identical calculations from reversed large histories", () => {
    const input =
      createLargeRecalculationInput();

    const first = requireSuccess(input);

    const second = requireSuccess({
      ...input,

      reconstruction: {
        ...input.reconstruction,

        records: [
          ...input.reconstruction.records,
        ].reverse(),

        revisions: [
          ...input.reconstruction.revisions,
        ].reverse(),
      },
    });

    expect(second.state).toEqual(first.state);

    expect(second.calculation)
      .toEqual(first.calculation);

    expect(second.reconstruction.replay)
      .toEqual(first.reconstruction.replay);
  }, 30000);

  it("rejects incomplete large immutable histories", () => {
    const input =
      createLargeRecalculationInput();

    const result = recalculateGoalProgress({
      ...input,

      reconstruction: {
        ...input.reconstruction,

        revisions:
          input.reconstruction.revisions.slice(
            0,
            -1,
          ),
      },
    });

    expect(result).toMatchObject({
      status: "error",

      errorCode: "reconstruction_failure",

      cause: {
        errorCode: "history_validation_failure",
      },
    });

    expect(result).not.toHaveProperty("state");
    expect(result).not.toHaveProperty("calculation");
  }, 30000);
});
