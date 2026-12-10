import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import { z } from "zod";

import type {
  GoalMeasurementState,
  GoalMeasurementProjection,
} from "@/types/goalMeasurement";

import {
  goalMeasurementStateSchema,
  completionMeasurementStateSchema,
  directionalNumericalMeasurementStateSchema,
  maintainRangeMeasurementStateSchema,
  percentageMeasurementStateSchema,
  milestoneMeasurementStateSchema,
  qualitativeMeasurementStateSchema,
  hybridMeasurementStateSchema,
  goalMeasurementProjectionSchema,
  readyGoalMeasurementProjectionSchema,
  pendingGoalMeasurementProjectionSchema,
  invalidGoalMeasurementProjectionSchema,
} from "./goalMeasurementState";

/* =========================================================
   Fixtures
   ========================================================= */

const completion = {
  type: "completion",
  isComplete: false,
} as const;

const increase = {
  type: "numerical",
  mode: "increase",
  currentValue: 5000,
} as const;

const decrease = {
  type: "numerical",
  mode: "decrease",
  currentValue: 8000,
} as const;

const accumulate = {
  type: "numerical",
  mode: "accumulate",
  currentValue: 0,
} as const;

const maintainRange = {
  type: "numerical",
  mode: "maintain_range",
  latestObservation: null,
  latestObservationDateKey: null,
} as const;

const percentage = {
  type: "percentage",
  currentPercentage: 5000,
} as const;

const milestone = {
  type: "milestone",
  applicableMilestoneCount: 4,
  completedMilestoneCount: 2,
  completedWeight: null,
} as const;

const qualitative = {
  type: "qualitative",
  currentAssessment: null,
  latestAssessmentDateKey: null,
} as const;

const hybrid = {
  type: "hybrid",
  milestoneComponent: milestone,
  secondaryComponent: increase,
} as const;

const readyProjection = {
  goalId: "goal-1",
  measurementRevision: 1,
  historyVersion: 1,

  status: "ready",

  state: completion,

  latestEffectiveRecordId: null,

  calculatedAt: "2026-12-07T12:00:00Z",
} as const;

const pendingProjection = {
  goalId: "goal-1",
  measurementRevision: 2,
  historyVersion: 3,

  status: "recalculating",

  operationId: "operation-1",

  lastVerifiedProjection: readyProjection,
} as const;

const invalidProjection = {
  goalId: "goal-1",
  measurementRevision: 1,
  historyVersion: 1,

  status: "integrity_error",

  errorCode: "invalid_history",

  detectedAt: "2026-12-07T12:00:00Z",
} as const;

/* =========================================================
   Type alignment
   ========================================================= */

describe("Measurement state type contracts", () => {
  it("matches the declared measurement state type", () => {
    expectTypeOf<
      z.infer<typeof goalMeasurementStateSchema>
    >().toEqualTypeOf<GoalMeasurementState>();
  });

  it("matches the declared projection type", () => {
    expectTypeOf<
      z.infer<typeof goalMeasurementProjectionSchema>
    >().toEqualTypeOf<GoalMeasurementProjection>();
  });
});

/* =========================================================
   Completion state
   ========================================================= */

describe("Completion measurement state", () => {
  it.each([true, false])(
    "accepts completion state %s",
    (isComplete) => {
      expect(
        completionMeasurementStateSchema.safeParse({
          ...completion,
          isComplete,
        }).success,
      ).toBe(true);
    },
  );

  it.each([0, 1, "true", null, undefined])(
    "rejects invalid completion state %j",
    (isComplete) => {
      expect(
        completionMeasurementStateSchema.safeParse({
          ...completion,
          isComplete,
        }).success,
      ).toBe(false);
    },
  );

  it("rejects independently supplied percentages", () => {
    expect(
      completionMeasurementStateSchema.safeParse({
        ...completion,
        percentage: 100,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Directional numerical state
   ========================================================= */

describe("Directional numerical measurement state", () => {
  it.each([
    increase,
    decrease,
    accumulate,
  ])("accepts valid $mode state", (state) => {
    expect(
      directionalNumericalMeasurementStateSchema
        .parse(state),
    ).toEqual(state);
  });

  it.each(["increase", "decrease"])(
    "supports negative values for %s",
    (mode) => {
      expect(
        directionalNumericalMeasurementStateSchema
          .safeParse({
            ...increase,
            mode,
            currentValue: -500,
          }).success,
      ).toBe(true);
    },
  );

  it.each([-1, -1000])(
    "rejects negative accumulated value %s",
    (currentValue) => {
      expect(
        directionalNumericalMeasurementStateSchema
          .safeParse({
            ...accumulate,
            currentValue,
          }).success,
      ).toBe(false);
    },
  );

  it.each([0, 1, 1000, 1_000_000_000_000])(
    "accepts accumulated value %s",
    (currentValue) => {
      expect(
        directionalNumericalMeasurementStateSchema
          .safeParse({
            ...accumulate,
            currentValue,
          }).success,
      ).toBe(true);
    },
  );

  it.each([
    0.5,
    NaN,
    Infinity,
    -Infinity,
    1_000_000_000_001,
    "5000",
    null,
    undefined,
  ])(
    "rejects invalid numerical value %j",
    (currentValue) => {
      expect(
        directionalNumericalMeasurementStateSchema
          .safeParse({
            ...increase,
            currentValue,
          }).success,
      ).toBe(false);
    },
  );

  it("rejects independently supplied target values", () => {
    expect(
      directionalNumericalMeasurementStateSchema
        .safeParse({
          ...increase,
          target: 10000,
        }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Maintain-range state
   ========================================================= */

describe("Maintain-range measurement state", () => {
  it("accepts a state without observations", () => {
    expect(
      maintainRangeMeasurementStateSchema
        .parse(maintainRange),
    ).toEqual(maintainRange);
  });

  it.each([0, -100, 800])(
    "accepts observation %s with its date",
    (latestObservation) => {
      expect(
        maintainRangeMeasurementStateSchema
          .safeParse({
            ...maintainRange,
            latestObservation,
            latestObservationDateKey:
              "2026-12-07",
          }).success,
      ).toBe(true);
    },
  );

  it("rejects an observation without a date", () => {
    expect(
      maintainRangeMeasurementStateSchema
        .safeParse({
          ...maintainRange,
          latestObservation: 800,
        }).success,
    ).toBe(false);
  });

  it("rejects a date without an observation", () => {
    expect(
      maintainRangeMeasurementStateSchema
        .safeParse({
          ...maintainRange,
          latestObservationDateKey:
            "2026-12-07",
        }).success,
    ).toBe(false);
  });

  it("rejects invalid observation dates", () => {
    expect(
      maintainRangeMeasurementStateSchema
        .safeParse({
          ...maintainRange,
          latestObservation: 800,
          latestObservationDateKey:
            "2026-02-30",
        }).success,
    ).toBe(false);
  });

  it("rejects fabricated consistency percentages", () => {
    expect(
      maintainRangeMeasurementStateSchema
        .safeParse({
          ...maintainRange,
          consistencyPercentage: 100,
        }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Percentage state
   ========================================================= */

describe("Percentage measurement state", () => {
  it.each([0, 1, 5000, 9999, 10000])(
    "accepts percentage %s",
    (currentPercentage) => {
      expect(
        percentageMeasurementStateSchema
          .safeParse({
            ...percentage,
            currentPercentage,
          }).success,
      ).toBe(true);
    },
  );

  it.each([
    -1,
    10001,
    0.5,
    Infinity,
    NaN,
    "5000",
    null,
  ])(
    "rejects invalid percentage %j",
    (currentPercentage) => {
      expect(
        percentageMeasurementStateSchema
          .safeParse({
            ...percentage,
            currentPercentage,
          }).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Milestone state
   ========================================================= */

describe("Milestone measurement state", () => {
  it("accepts an empty milestone collection", () => {
    expect(
      milestoneMeasurementStateSchema.safeParse({
        ...milestone,
        applicableMilestoneCount: 0,
        completedMilestoneCount: 0,
      }).success,
    ).toBe(true);
  });

  it("accepts equal-weight milestone state", () => {
    expect(
      milestoneMeasurementStateSchema.parse(
        milestone,
      ),
    ).toEqual(milestone);
  });

  it("accepts custom-weight milestone state", () => {
    expect(
      milestoneMeasurementStateSchema.safeParse({
        ...milestone,
        completedWeight: 6000,
      }).success,
    ).toBe(true);
  });

  it.each([
    [4, 0, 0],
    [4, 1, 1],
    [4, 2, 5000],
    [4, 3, 9999],
    [4, 4, 10000],
  ])(
    "accepts counts %s/%s and weight %s",
    (
      applicableMilestoneCount,
      completedMilestoneCount,
      completedWeight,
    ) => {
      expect(
        milestoneMeasurementStateSchema.safeParse({
          type: "milestone",
          applicableMilestoneCount,
          completedMilestoneCount,
          completedWeight,
        }).success,
      ).toBe(true);
    },
  );

  it.each([
    [0, 0, 0],
    [0, 1, null],
    [4, 5, null],
    [4, 0, 100],
    [4, 1, 0],
    [4, 2, 10000],
    [4, 4, 9999],
    [-1, 0, null],
    [4, -1, null],
    [4.5, 2, null],
    [4, 2.5, null],
  ])(
    "rejects counts %s/%s and weight %s",
    (
      applicableMilestoneCount,
      completedMilestoneCount,
      completedWeight,
    ) => {
      expect(
        milestoneMeasurementStateSchema.safeParse({
          type: "milestone",
          applicableMilestoneCount,
          completedMilestoneCount,
          completedWeight,
        }).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Qualitative state
   ========================================================= */

describe("Qualitative measurement state", () => {
  it("accepts an unassessed goal", () => {
    expect(
      qualitativeMeasurementStateSchema.parse(
        qualitative,
      ),
    ).toEqual(qualitative);
  });

  it.each([1, 2, 3, 4, 5])(
    "accepts initial assessment %s without a record date",
    (currentAssessment) => {
      expect(
        qualitativeMeasurementStateSchema
          .safeParse({
            ...qualitative,
            currentAssessment,
          }).success,
      ).toBe(true);
    },
  );

  it.each([1, 2, 3, 4, 5])(
    "accepts recorded assessment %s",
    (currentAssessment) => {
      expect(
        qualitativeMeasurementStateSchema
          .safeParse({
            ...qualitative,
            currentAssessment,
            latestAssessmentDateKey:
              "2026-12-07",
          }).success,
      ).toBe(true);
    },
  );

  it.each([0, 6, 2.5, "3", undefined])(
    "rejects invalid assessment %j",
    (currentAssessment) => {
      expect(
        qualitativeMeasurementStateSchema
          .safeParse({
            ...qualitative,
            currentAssessment,
          }).success,
      ).toBe(false);
    },
  );

  it("rejects an assessment date without an assessment", () => {
    expect(
      qualitativeMeasurementStateSchema
        .safeParse({
          ...qualitative,
          latestAssessmentDateKey:
            "2026-12-07",
        }).success,
    ).toBe(false);
  });

  it("rejects artificial percentage state", () => {
    expect(
      qualitativeMeasurementStateSchema
        .safeParse({
          ...qualitative,
          currentPercentage: 5000,
        }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Hybrid state
   ========================================================= */

describe("Hybrid measurement state", () => {
  it.each([
    increase,
    decrease,
    accumulate,
    percentage,
  ])(
    "accepts supported secondary state %j",
    (secondaryComponent) => {
      expect(
        hybridMeasurementStateSchema.safeParse({
          ...hybrid,
          secondaryComponent,
        }).success,
      ).toBe(true);
    },
  );

  it.each([
    completion,
    maintainRange,
    milestone,
    qualitative,
    hybrid,
  ])(
    "rejects unsupported secondary state %j",
    (secondaryComponent) => {
      expect(
        hybridMeasurementStateSchema.safeParse({
          ...hybrid,
          secondaryComponent,
        }).success,
      ).toBe(false);
    },
  );

  it("rejects invalid nested milestone state", () => {
    expect(
      hybridMeasurementStateSchema.safeParse({
        ...hybrid,
        milestoneComponent: {
          ...milestone,
          completedMilestoneCount: 5,
        },
      }).success,
    ).toBe(false);
  });

  it("rejects invalid nested accumulation state", () => {
    expect(
      hybridMeasurementStateSchema.safeParse({
        ...hybrid,
        secondaryComponent: {
          ...accumulate,
          currentValue: -1,
        },
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Combined measurement state
   ========================================================= */

describe("Combined measurement state", () => {
  it.each([
    completion,
    increase,
    decrease,
    accumulate,
    maintainRange,
    percentage,
    milestone,
    qualitative,
    hybrid,
  ])("accepts supported state %j", (state) => {
    expect(
      goalMeasurementStateSchema.parse(state),
    ).toEqual(state);
  });

  it.each([
    {},
    null,
    undefined,
    "completion",
    123,
    { type: "unsupported" },
    { type: "numerical", mode: "unsupported" },
  ])("rejects malformed state %j", (state) => {
    expect(
      goalMeasurementStateSchema.safeParse(state)
        .success,
    ).toBe(false);
  });

  it("enforces nested accumulation constraints", () => {
    expect(
      goalMeasurementStateSchema.safeParse({
        ...accumulate,
        currentValue: -1,
      }).success,
    ).toBe(false);
  });

  it("rejects unknown state fields", () => {
    expect(
      goalMeasurementStateSchema.safeParse({
        ...completion,
        unexpected: true,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Ready projection
   ========================================================= */

describe("Ready measurement projection", () => {
  it("accepts a valid ready projection", () => {
    expect(
      readyGoalMeasurementProjectionSchema.parse(
        readyProjection,
      ),
    ).toEqual(readyProjection);
  });

  it("accepts an effective record reference", () => {
    expect(
      readyGoalMeasurementProjectionSchema
        .safeParse({
          ...readyProjection,
          latestEffectiveRecordId: "record-1",
        }).success,
    ).toBe(true);
  });

  it("requires measurement state", () => {
    expect(
      readyGoalMeasurementProjectionSchema
        .safeParse({
          ...readyProjection,
          state: undefined,
        }).success,
    ).toBe(false);
  });

  it("rejects invalid nested measurement state", () => {
    expect(
      readyGoalMeasurementProjectionSchema
        .safeParse({
          ...readyProjection,
          state: {
            ...accumulate,
            currentValue: -1,
          },
        }).success,
    ).toBe(false);
  });

  it("requires a valid calculation timestamp", () => {
    expect(
      readyGoalMeasurementProjectionSchema
        .safeParse({
          ...readyProjection,
          calculatedAt: "invalid",
        }).success,
    ).toBe(false);
  });

  it("rejects invalid record identifiers", () => {
    expect(
      readyGoalMeasurementProjectionSchema
        .safeParse({
          ...readyProjection,
          latestEffectiveRecordId: "invalid/path",
        }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Pending projection
   ========================================================= */

describe("Pending measurement projection", () => {
  it.each([
    "pending",
    "recalculating",
    "interrupted",
  ])("accepts projection status %s", (status) => {
    expect(
      pendingGoalMeasurementProjectionSchema
        .safeParse({
          ...pendingProjection,
          status,
        }).success,
    ).toBe(true);
  });

  it("supports a missing verified projection", () => {
    expect(
      pendingGoalMeasurementProjectionSchema
        .safeParse({
          ...pendingProjection,
          lastVerifiedProjection: null,
        }).success,
    ).toBe(true);
  });

  it("supports recalculation at the same revision", () => {
    expect(
      pendingGoalMeasurementProjectionSchema
        .safeParse({
          ...pendingProjection,
          measurementRevision: 1,
          historyVersion: 1,
        }).success,
    ).toBe(true);
  });

  it("requires an operation identifier", () => {
    expect(
      pendingGoalMeasurementProjectionSchema
        .safeParse({
          ...pendingProjection,
          operationId: undefined,
        }).success,
    ).toBe(false);
  });

  it("rejects a verified projection from another goal", () => {
    expect(
      pendingGoalMeasurementProjectionSchema
        .safeParse({
          ...pendingProjection,
          lastVerifiedProjection: {
            ...readyProjection,
            goalId: "another-goal",
          },
        }).success,
    ).toBe(false);
  });

  it("rejects a future verified measurement revision", () => {
    expect(
      pendingGoalMeasurementProjectionSchema
        .safeParse({
          ...pendingProjection,
          lastVerifiedProjection: {
            ...readyProjection,
            measurementRevision: 3,
          },
        }).success,
    ).toBe(false);
  });

  it("rejects a future verified history version", () => {
    expect(
      pendingGoalMeasurementProjectionSchema
        .safeParse({
          ...pendingProjection,
          lastVerifiedProjection: {
            ...readyProjection,
            historyVersion: 4,
          },
        }).success,
    ).toBe(false);
  });

  it("rejects recursively nested pending projections", () => {
    expect(
      pendingGoalMeasurementProjectionSchema
        .safeParse({
          ...pendingProjection,
          lastVerifiedProjection:
            pendingProjection,
        }).success,
    ).toBe(false);
  });

  it("rejects an independently supplied current state", () => {
    expect(
      pendingGoalMeasurementProjectionSchema
        .safeParse({
          ...pendingProjection,
          state: completion,
        }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Invalid projection
   ========================================================= */

describe("Invalid measurement projection", () => {
  it("accepts an integrity error projection", () => {
    expect(
      invalidGoalMeasurementProjectionSchema.parse(
        invalidProjection,
      ),
    ).toEqual(invalidProjection);
  });

  it.each([
    "",
    " ",
    null,
    undefined,
    "a".repeat(101),
  ])("rejects invalid error code %j", (errorCode) => {
    expect(
      invalidGoalMeasurementProjectionSchema
        .safeParse({
          ...invalidProjection,
          errorCode,
        }).success,
    ).toBe(false);
  });

  it("requires a detection timestamp", () => {
    expect(
      invalidGoalMeasurementProjectionSchema
        .safeParse({
          ...invalidProjection,
          detectedAt: undefined,
        }).success,
    ).toBe(false);
  });

  it("rejects authoritative measurement state", () => {
    expect(
      invalidGoalMeasurementProjectionSchema
        .safeParse({
          ...invalidProjection,
          state: completion,
        }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Shared projection constraints
   ========================================================= */

describe("Combined measurement projection", () => {
  const projections = [
    readyProjection,
    pendingProjection,
    invalidProjection,
  ];

  it.each(projections)(
    "accepts $status projection",
    (projection) => {
      expect(
        goalMeasurementProjectionSchema.parse(
          projection,
        ),
      ).toEqual(projection);
    },
  );

  describe.each(projections)(
    "$status projection",
    (projection) => {
      it.each([
        "measurementRevision",
        "historyVersion",
      ] as const)(
        "rejects invalid %s",
        (field) => {
          for (const value of [
            0,
            -1,
            1.5,
            Infinity,
            undefined,
          ]) {
            expect(
              goalMeasurementProjectionSchema
                .safeParse({
                  ...projection,
                  [field]: value,
                }).success,
            ).toBe(false);
          }
        },
      );

      it("rejects invalid goal identifiers", () => {
        expect(
          goalMeasurementProjectionSchema
            .safeParse({
              ...projection,
              goalId: "invalid/path",
            }).success,
        ).toBe(false);
      });

      it("rejects unknown fields", () => {
        expect(
          goalMeasurementProjectionSchema
            .safeParse({
              ...projection,
              unexpected: true,
            }).success,
        ).toBe(false);
      });
    },
  );

  it("enforces nested projection consistency", () => {
    expect(
      goalMeasurementProjectionSchema.safeParse({
        ...pendingProjection,
        lastVerifiedProjection: {
          ...readyProjection,
          goalId: "another-goal",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects unsupported projection statuses", () => {
    expect(
      goalMeasurementProjectionSchema.safeParse({
        ...readyProjection,
        status: "unknown",
      }).success,
    ).toBe(false);
  });

  it("does not mutate the supplied projection", () => {
    const input = structuredClone(
      pendingProjection,
    );

    const original = structuredClone(input);

    goalMeasurementProjectionSchema.parse(input);

    expect(input).toEqual(original);
  });
});