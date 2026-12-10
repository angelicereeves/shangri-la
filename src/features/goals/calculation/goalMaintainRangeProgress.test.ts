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
} from "../testing/revisionIntegrityFixtures";

import {
  calculateGoalMaintainRangeProgress,
  calculateGoalMaintainRangeExactProgress,
  type GoalMaintainRangeCalculationInput,
} from "./goalMaintainRangeProgress";

import {
  DEFAULT_GOAL_ASSESSMENT_POLICY,
} from "./goalAssessmentPolicy";

import {
  shiftGoalAssessmentSlot,
} from "./goalAssessmentSlots";

/* =========================================================
   Test fixtures
   ========================================================= */

function createRevision(
  overrides: Partial<GoalMeasurementRevision> = {},
): GoalMeasurementRevision {
  return createMeasurementRevision({
    id: "measurement-1",
    userId: "user-1",
    goalId: "goal-1",
    revision: 1,
    previousRevision: null,
    effectiveDateKey: "2026-12-01",

    configuration: {
      type: "numerical",
      mode: "maintain_range",
      unit: "kg",
      decimalPlaces: 2,
      minimum: 6000,
      maximum: 7000,
      assessmentFrequency: "daily",
    },

    ...overrides,
  });
}

function createRecords(
  values: readonly number[],
): GoalProgressReplayRecord[] {
  return values.map((value, index) => {
    const dateKey = shiftGoalAssessmentSlot(
      "2026-12-01",
      "daily",
      index,
    );

    return {
      id: `record-${index + 1}`,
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

function createInput(
  values: readonly number[] = [],
  overrides:
    Partial<GoalMaintainRangeCalculationInput> = {},
): GoalMaintainRangeCalculationInput {
  return {
    period: {
      startDateKey: "2026-12-01",
      endDateKey: "2026-12-10",
      asOfDateKey: "2026-12-10",
    },

    revisions: [createRevision()],

    records: createRecords(values),

    expectation: {
      userId: "user-1",
      goalId: "goal-1",
      measurementRevision: 1,
      progressRecordCount: values.length,
    },

    ...overrides,
  };
}

function calculateSuccessfully(
  input: GoalMaintainRangeCalculationInput,
) {
  const result =
    calculateGoalMaintainRangeProgress(input);

  expect(result.status).toBe("success");

  if (result.status !== "success") {
    throw new Error(
      result.diagnostic.errorCode,
    );
  }

  return result;
}

/* =========================================================
   Consistency and coverage
   ========================================================= */

describe("maintain-range progress", () => {
  it("calculates consistency independently from coverage", () => {
    const result = calculateSuccessfully(
      createInput([
        6500,
        6500,
        6000,
        7000,
        6500,
        6500,
        5999,
        7001,
      ]),
    );

    expect(result.assessment).toEqual({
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
    });

    expect(result.progress).toEqual({
      status: "available",
      rawPercentage: 75,
      displayPercentage: 75,
      targetReached: false,
      targetExceeded: false,
    });
  });

  it("reaches the target with sufficient coverage and perfect consistency", () => {
    const result = calculateSuccessfully(
      createInput(
        Array(8).fill(6500),
      ),
    );

    expect(result.assessment.targetReached).toBe(true);

    expect(result.progress).toEqual({
      status: "available",
      rawPercentage: 100,
      displayPercentage: 100,
      targetReached: true,
      targetExceeded: false,
    });
  });

  it("supports complete coverage", () => {
    const result = calculateSuccessfully(
      createInput(
        Array(10).fill(6500),
      ),
    );

    expect(
      result.assessment.coveragePercentage,
    ).toBe(100);

    expect(
      result.assessment.consistencyPercentage,
    ).toBe(100);

    expect(result.assessment.targetReached).toBe(true);
  });

  it("supports zero consistency with sufficient observations", () => {
    const result = calculateSuccessfully(
      createInput(
        Array(10).fill(7500),
      ),
    );

    expect(result.progress).toEqual({
      status: "available",
      rawPercentage: 0,
      displayPercentage: 0,
      targetReached: false,
      targetExceeded: false,
    });
  });

  it("preserves exact internal consistency ratios", () => {
    const result =
      calculateGoalMaintainRangeExactProgress(
        createInput([
          6500,
          6500,
          6500,
          6500,
          6500,
          6500,
          7500,
          7500,
        ]),
      );

    expect(result.status).toBe("success");

    if (result.status !== "success") {
      throw new Error(
        result.diagnostic.errorCode,
      );
    }

    expect(result.progress).toEqual({
      status: "available",

      ratio: {
        numerator: BigInt(3),
        denominator: BigInt(4),
      },

      targetReached: false,
      targetExceeded: false,
    });
  });
});

/* =========================================================
   Progress availability
   ========================================================= */

describe("maintain-range progress availability", () => {
  it("returns unavailable progress when there are no observations", () => {
    const result = calculateSuccessfully(
      createInput(),
    );

    expect(result.progress).toMatchObject({
      status: "unavailable",
      reason: "no_observations",
      rawPercentage: null,
      displayPercentage: null,
      targetReached: null,
      targetExceeded: null,
    });

    expect(
      result.assessment.consistencyPercentage,
    ).toBeNull();

    expect(
      result.assessment.coveragePercentage,
    ).toBe(0);

    expect(
      result.assessment.hasSufficientObservations,
    ).toBe(false);

    expect(
      result.assessment.hasSufficientCoverage,
    ).toBe(false);

    expect(
      result.assessment.targetReached,
    ).toBeNull();
  });

  it("returns unavailable progress when no slots are expected", () => {
    const result = calculateSuccessfully(
      createInput([], {
        period: {
          startDateKey: "2026-12-15",
          endDateKey: "2026-12-31",
          asOfDateKey: "2026-12-10",
        },
      }),
    );

    expect(result.progress).toMatchObject({
      status: "unavailable",
      reason: "data_unavailable",
    });

    expect(
      result.assessment.expectedObservationCount,
    ).toBe(0);

    expect(
      result.assessment.consistencyPercentage,
    ).toBeNull();

    expect(
      result.assessment.coveragePercentage,
    ).toBeNull();

    expect(
      result.assessment.targetReached,
    ).toBeNull();
  });

  it("does not mistake sparse perfect observations for achieved progress", () => {
    const result = calculateSuccessfully(
      createInput([6500]),
    );

    expect(result.progress).toMatchObject({
      status: "unavailable",
      reason: "insufficient_coverage",
    });

    expect(
      result.assessment.consistencyPercentage,
    ).toBe(100);

    expect(
      result.assessment.coveragePercentage,
    ).toBe(10);

    expect(
      result.assessment.targetReached,
    ).toBeNull();
  });

  it("requires the configured minimum observation count", () => {
    const result = calculateSuccessfully(
      createInput(
        Array(8).fill(6500),
        {
          policy: {
            ...DEFAULT_GOAL_ASSESSMENT_POLICY,
            minimumObservations: 9,
          },
        },
      ),
    );

    expect(result.progress).toMatchObject({
      status: "unavailable",
      reason: "insufficient_observations",
    });

    expect(
      result.assessment.hasSufficientObservations,
    ).toBe(false);

    expect(
      result.assessment.hasSufficientCoverage,
    ).toBe(true);
  });

  it("prioritizes insufficient observations before insufficient coverage", () => {
    const result = calculateSuccessfully(
      createInput([6500], {
        policy: {
          ...DEFAULT_GOAL_ASSESSMENT_POLICY,
          minimumObservations: 5,
        },
      }),
    );

    expect(result.progress).toMatchObject({
      status: "unavailable",
      reason: "insufficient_observations",
    });
  });

  it("accepts the exact minimum coverage boundary", () => {
    const result = calculateSuccessfully(
      createInput(
        Array(8).fill(6500),
      ),
    );

    expect(
      result.assessment.hasSufficientCoverage,
    ).toBe(true);
  });

  it("rejects coverage below the minimum boundary", () => {
    const result = calculateSuccessfully(
      createInput(
        Array(7).fill(6500),
      ),
    );

    expect(
      result.assessment.hasSufficientCoverage,
    ).toBe(false);

    expect(result.progress).toMatchObject({
      status: "unavailable",
      reason: "insufficient_coverage",
    });
  });
});

/* =========================================================
   Custom assessment policy
   ========================================================= */

describe("custom maintain-range policy", () => {
  it("supports a lower consistency target", () => {
    const result = calculateSuccessfully(
      createInput(
        [
          6500,
          6500,
          6500,
          6500,
          6500,
          6500,
          7500,
          7500,
        ],
        {
          policy: {
            ...DEFAULT_GOAL_ASSESSMENT_POLICY,
            targetConsistency: 7500,
          },
        },
      ),
    );

    expect(result.progress).toMatchObject({
      status: "available",
      rawPercentage: 75,
      targetReached: true,
      targetExceeded: false,
    });
  });

  it("does not report maintain-range overachievement", () => {
    const result = calculateSuccessfully(
      createInput(
        Array(10).fill(6500),
        {
          policy: {
            ...DEFAULT_GOAL_ASSESSMENT_POLICY,
            targetConsistency: 5000,
          },
        },
      ),
    );

    expect(result.progress).toMatchObject({
      status: "available",
      targetReached: true,
      targetExceeded: false,
    });
  });

  it.each([
    {
      threshold: 3333,
      reached: true,
    },
    {
      threshold: 3334,
      reached: false,
    },
  ])(
    "compares exact consistency against $threshold basis points",
    ({ threshold, reached }) => {
      const result = calculateSuccessfully(
        createInput(
          [6500, 7500, 7500],
          {
            policy: {
              minimumObservations: 1,
              minimumCoverage: 0,
              targetConsistency: threshold,
            },
          },
        ),
      );

      expect(
        result.assessment.consistencyPercentage,
      ).toBeCloseTo(100 / 3, 10);

      expect(
        result.assessment.targetReached,
      ).toBe(reached);
    },
  );

  it.each([
    {
      threshold: 6666,
      sufficient: true,
    },
    {
      threshold: 6667,
      sufficient: false,
    },
  ])(
    "compares exact coverage against $threshold basis points",
    ({ threshold, sufficient }) => {
      const result = calculateSuccessfully(
        createInput(
          [6500, 6500],
          {
            period: {
              startDateKey: "2026-12-01",
              endDateKey: "2026-12-03",
              asOfDateKey: "2026-12-03",
            },

            policy: {
              minimumObservations: 1,
              minimumCoverage: threshold,
              targetConsistency: 10000,
            },
          },
        ),
      );

      expect(
        result.assessment.hasSufficientCoverage,
      ).toBe(sufficient);
    },
  );

  it("supports a zero coverage threshold without inventing observations", () => {
    const result = calculateSuccessfully(
      createInput([], {
        policy: {
          minimumObservations: 1,
          minimumCoverage: 0,
          targetConsistency: 10000,
        },
      }),
    );

    expect(result.progress).toMatchObject({
      status: "unavailable",
      reason: "no_observations",
    });

    expect(
      result.assessment.targetReached,
    ).toBeNull();
  });

  it("supports a zero consistency threshold", () => {
    const result = calculateSuccessfully(
      createInput(
        Array(10).fill(7500),
        {
          policy: {
            ...DEFAULT_GOAL_ASSESSMENT_POLICY,
            targetConsistency: 0,
          },
        },
      ),
    );

    expect(result.progress).toMatchObject({
      status: "available",
      rawPercentage: 0,
      targetReached: true,
      targetExceeded: false,
    });
  });
});

/* =========================================================
   Historical assessment integration
   ========================================================= */

describe("historical maintain-range progress", () => {
  it("uses the as-of date to exclude future expectations", () => {
    const result = calculateSuccessfully(
      createInput(
        Array(5).fill(6500),
        {
          period: {
            startDateKey: "2026-12-01",
            endDateKey: "2026-12-10",
            asOfDateKey: "2026-12-05",
          },
        },
      ),
    );

    expect(
      result.assessment.expectedObservationCount,
    ).toBe(5);

    expect(
      result.assessment.coveragePercentage,
    ).toBe(100);

    expect(
      result.assessment.periodEndDateKey,
    ).toBe("2026-12-10");
  });

  it("preserves historical measurement thresholds", () => {
    const first = createRevision();

    const second = createRevision({
      id: "measurement-2",
      revision: 2,
      previousRevision: 1,
      effectiveDateKey: "2026-12-06",

      configuration: {
        type: "numerical",
        mode: "maintain_range",
        unit: "kg",
        decimalPlaces: 2,
        minimum: 7000,
        maximum: 8000,
        assessmentFrequency: "daily",
      },
    });

    const records = createRecords(
      Array(10).fill(6500),
    ).map((record, index) => ({
      ...record,
      measurementRevision:
        index < 5 ? 1 : 2,
    }));

    const result = calculateSuccessfully(
      createInput([], {
        revisions: [first, second],
        records,

        expectation: {
          userId: "user-1",
          goalId: "goal-1",
          measurementRevision: 2,
          progressRecordCount: 10,
        },
      }),
    );

    expect(
      result.assessment.withinRangeCount,
    ).toBe(5);

    expect(
      result.assessment.belowRangeCount,
    ).toBe(5);

    expect(
      result.assessment.consistencyPercentage,
    ).toBe(50);

    expect(
      result.assessment.coveragePercentage,
    ).toBe(100);
  });

  it("excludes voided observations from valid progress", () => {
    const records = createRecords(
      Array(10).fill(6500),
    );

    records[0] = {
      ...records[0],
      status: "voided",
    };

    const result = calculateSuccessfully(
      createInput([], {
        records,

        expectation: {
          userId: "user-1",
          goalId: "goal-1",
          measurementRevision: 1,
          progressRecordCount: 10,
        },
      }),
    );

    expect(
      result.assessment.validObservationCount,
    ).toBe(9);

    expect(
      result.assessment.missingObservationCount,
    ).toBe(1);

    expect(
      result.assessment.coveragePercentage,
    ).toBe(90);

    expect(
      result.assessment.consistencyPercentage,
    ).toBe(100);
  });
});

/* =========================================================
   Error propagation
   ========================================================= */

describe("maintain-range calculation errors", () => {
  it.each([
    null,
    {},
    {
      ...DEFAULT_GOAL_ASSESSMENT_POLICY,
      minimumCoverage: -1,
    },
    {
      ...DEFAULT_GOAL_ASSESSMENT_POLICY,
      targetConsistency: 10001,
    },
    {
      ...DEFAULT_GOAL_ASSESSMENT_POLICY,
      minimumObservations: 0,
    },
  ])("rejects invalid policy %j", (policy) => {
    expect(
      calculateGoalMaintainRangeProgress(
        createInput([], { policy }),
      ),
    ).toEqual({
      status: "error",

      progress: {
        status: "invalid",
        errorCode: "invalid_configuration",
        rawPercentage: null,
        displayPercentage: null,
        targetReached: null,
        targetExceeded: null,
      },

      assessment: null,

      diagnostic: {
        errorCode: "invalid_assessment_policy",
      },
    });
  });

  it("rejects incomplete revision history", () => {
    const result =
      calculateGoalMaintainRangeProgress(
        createInput([], {
          expectation: {
            userId: "user-1",
            goalId: "goal-1",
            measurementRevision: 2,
            progressRecordCount: 0,
          },
        }),
      );

    expect(result).toMatchObject({
      status: "error",
      assessment: null,

      progress: {
        status: "invalid",
        errorCode: "integrity_error",
      },

      diagnostic: {
        errorCode: "incomplete_revision_history",
      },
    });
  });

  it("rejects incomplete progress history", () => {
    const result =
      calculateGoalMaintainRangeProgress(
        createInput([6500], {
          expectation: {
            userId: "user-1",
            goalId: "goal-1",
            measurementRevision: 1,
            progressRecordCount: 2,
          },
        }),
      );

    expect(result).toMatchObject({
      status: "error",
      assessment: null,

      progress: {
        status: "invalid",
        errorCode: "integrity_error",
      },

      diagnostic: {
        errorCode: "incomplete_progress_history",
      },
    });
  });

  it("preserves record-specific integrity diagnostics", () => {
    const records = createRecords([
      6500,
      6500,
    ]);

    records[1] = {
      ...records[1],
      effectiveDateKey: "2026-12-01",

      operation: {
        type: "record_observation",
        value: 6500,
        assessmentSlotKey: "2026-12-01",
      },
    };

    const result =
      calculateGoalMaintainRangeProgress(
        createInput([], {
          records,

          expectation: {
            userId: "user-1",
            goalId: "goal-1",
            measurementRevision: 1,
            progressRecordCount: 2,
          },
        }),
      );

    expect(result).toMatchObject({
      status: "error",
      assessment: null,

      progress: {
        status: "invalid",
        errorCode: "integrity_error",
      },

      diagnostic: {
        errorCode: "duplicate_assessment_slot",
        recordId: "record-2",
      },
    });
  });

  it("rejects invalid historical range configuration", () => {
    const result =
      calculateGoalMaintainRangeProgress(
        createInput([], {
          revisions: [
            createRevision({
              configuration: {
                type: "numerical",
                mode: "maintain_range",
                unit: "kg",
                decimalPlaces: 2,
                minimum: 8000,
                maximum: 6000,
                assessmentFrequency: "daily",
              },
            }),
          ],
        }),
      );

    expect(result).toMatchObject({
      status: "error",
      assessment: null,

      progress: {
        status: "invalid",
        errorCode: "invalid_configuration",
      },

      diagnostic: {
        errorCode: "invalid_configuration",
      },
    });
  });
});

/* =========================================================
   Determinism and immutability
   ========================================================= */

describe("maintain-range calculation reliability", () => {
  it("does not mutate frozen calculation inputs", () => {
    const input = createInput(
      Array(8).fill(6500),
      {
        policy: Object.freeze({
          ...DEFAULT_GOAL_ASSESSMENT_POLICY,
        }),
      },
    );

    for (const revision of input.revisions) {
      Object.freeze(revision.configuration);
      Object.freeze(revision);
    }

    for (const record of input.records) {
      Object.freeze(record.operation);
      Object.freeze(record);
    }

    Object.freeze(input.revisions);
    Object.freeze(input.records);
    Object.freeze(input.period);
    Object.freeze(input.expectation);
    Object.freeze(input);

    const original = JSON.stringify(input);

    calculateSuccessfully(input);

    expect(JSON.stringify(input)).toBe(original);
  });

  it("returns independent result objects", () => {
    const input = createInput(
      Array(8).fill(6500),
    );

    const first = calculateSuccessfully(input);
    const second = calculateSuccessfully(input);

    expect(first).toEqual(second);
    expect(first).not.toBe(second);

    expect(first.assessment).not.toBe(
      second.assessment,
    );

    expect(first.progress).not.toBe(
      second.progress,
    );
  });

  it("produces deterministic results for unsorted records", () => {
    const input = createInput([
      6500,
      6500,
      6500,
      6500,
      6500,
      6500,
      7500,
      7500,
    ]);

    expect(
      calculateSuccessfully(input),
    ).toEqual(
      calculateSuccessfully({
        ...input,
        records: [...input.records].reverse(),
      }),
    );
  });

  it("supports 10000 historical observations", () => {
    const values = Array.from(
      { length: 10000 },
      (_, index) =>
        index % 2 === 0 ? 6500 : 7500,
    );

    const endDateKey = shiftGoalAssessmentSlot(
      "2026-12-01",
      "daily",
      9999,
    );

    const result = calculateSuccessfully(
      createInput(values, {
        period: {
          startDateKey: "2026-12-01",
          endDateKey,
          asOfDateKey: endDateKey,
        },
      }),
    );

    expect(
      result.assessment.expectedObservationCount,
    ).toBe(10000);

    expect(
      result.assessment.validObservationCount,
    ).toBe(10000);

    expect(
      result.assessment.withinRangeCount,
    ).toBe(5000);

    expect(
      result.assessment.consistencyPercentage,
    ).toBe(50);

    expect(
      result.assessment.coveragePercentage,
    ).toBe(100);

    expect(result.progress).toMatchObject({
      status: "available",
      rawPercentage: 50,
      targetReached: false,
      targetExceeded: false,
    });
  });
});