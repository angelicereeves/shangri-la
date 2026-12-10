import { describe, expect, it } from "vitest";

import {
  GOAL_VALIDATION_LIMITS,
} from "@/lib/validation/goalPrimitives";

import type {
  GoalMeasurementState,
} from "@/types/goalMeasurement";

import type {
  GoalMeasurementRevision,
} from "@/types/goalRevision";

import {
  convertGoalMeasurementState,
} from "./goalMeasurementConversion";

import {
  executeGoalMeasurementTransition,
} from "./goalMeasurementTransition";

import {
  checkGoalConversionCompatibility,
  checkGoalInheritanceCompatibility,
} from "./goalInheritanceCompatibility";

import {
  createIncreaseConfiguration,
  createDecreaseConfiguration,
  createMaintainRangeConfiguration,
  createCompletionConfiguration,
  createHybridIncreaseConfiguration,
  createMeasurementRevision,
} from "../testing/measurementCompatibilityFixtures";

const defaultFactors = {
  numerator: 2,
  denominator: 1,
  roundingMode: "reject",
} as const;

function createDestination(
  overrides: Partial<GoalMeasurementRevision> = {},
): GoalMeasurementRevision {
  return createMeasurementRevision({
    revision: 2,
    transition: {
      type: "converted",
      sourceRevision: 1,
      ...defaultFactors,
    },
    ...overrides,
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
   Directional numerical conversion
   ========================================================= */

describe("directional numerical measurement conversion", () => {
  it.each([
    "increase",
    "decrease",
    "accumulate",
  ] as const)(
    "converts %s measurement state",
    (mode) => {
      expect(
        convertGoalMeasurementState(
          {
            type: "numerical",
            mode,
            currentValue: 75,
          },
          defaultFactors,
        ),
      ).toEqual({
        status: "success",
        state: {
          type: "numerical",
          mode,
          currentValue: 150,
        },
      });
    },
  );

  it.each([
    [0, 0],
    [1, 2],
    [-1, -2],
    [75, 150],
    [-75, -150],
  ])(
    "converts signed value %s to %s",
    (currentValue, expected) => {
      expect(
        convertGoalMeasurementState(
          {
            type: "numerical",
            mode: "increase",
            currentValue,
          },
          defaultFactors,
        ),
      ).toEqual({
        status: "success",
        state: {
          type: "numerical",
          mode: "increase",
          currentValue: expected,
        },
      });
    },
  );

  it("supports precision increases", () => {
    expect(
      convertGoalMeasurementState(
        {
          type: "numerical",
          mode: "increase",
          currentValue: 125,
        },
        {
          numerator: 10,
          denominator: 1,
          roundingMode: "reject",
        },
      ),
    ).toEqual({
      status: "success",
      state: {
        type: "numerical",
        mode: "increase",
        currentValue: 1250,
      },
    });
  });

  it("supports exact precision decreases", () => {
    expect(
      convertGoalMeasurementState(
        {
          type: "numerical",
          mode: "increase",
          currentValue: 1250,
        },
        {
          numerator: 1,
          denominator: 10,
          roundingMode: "reject",
        },
      ),
    ).toEqual({
      status: "success",
      state: {
        type: "numerical",
        mode: "increase",
        currentValue: 125,
      },
    });
  });

  it("supports identity conversion", () => {
    const state = {
      type: "numerical",
      mode: "increase",
      currentValue: 75,
    } as const;

    const result = convertGoalMeasurementState(
      state,
      {
        numerator: 1,
        denominator: 1,
        roundingMode: "reject",
      },
    );

    expect(result).toEqual({
      status: "success",
      state,
    });

    if (result.status !== "success") {
      throw new Error("Expected successful conversion.");
    }

    expect(result.state).not.toBe(state);
  });
});

/* =========================================================
   Rounding and arithmetic failures
   ========================================================= */

describe("measurement conversion arithmetic", () => {
  it.each([
    { value: 5, expected: 3 },
    { value: -5, expected: -3 },
    { value: 4, expected: 2 },
    { value: -4, expected: -2 },
  ])(
    "applies half-up rounding to $value",
    ({ value, expected }) => {
      expect(
        convertGoalMeasurementState(
          {
            type: "numerical",
            mode: "increase",
            currentValue: value,
          },
          {
            numerator: 1,
            denominator: 2,
            roundingMode: "half_up",
          },
        ),
      ).toEqual({
        status: "success",
        state: {
          type: "numerical",
          mode: "increase",
          currentValue: expected,
        },
      });
    },
  );

  it.each([
    { value: 5, expected: 2 },
    { value: -5, expected: -2 },
    { value: 1, expected: 0 },
    { value: -1, expected: 0 },
  ])(
    "rounds $value toward zero",
    ({ value, expected }) => {
      expect(
        convertGoalMeasurementState(
          {
            type: "numerical",
            mode: "increase",
            currentValue: value,
          },
          {
            numerator: 1,
            denominator: 2,
            roundingMode: "toward_zero",
          },
        ),
      ).toEqual({
        status: "success",
        state: {
          type: "numerical",
          mode: "increase",
          currentValue: expected,
        },
      });
    },
  );

  it.each([1, -1, 5, -5])(
    "rejects inexact conversion of %s",
    (currentValue) => {
      expect(
        convertGoalMeasurementState(
          {
            type: "numerical",
            mode: "increase",
            currentValue,
          },
          {
            numerator: 1,
            denominator: 2,
            roundingMode: "reject",
          },
        ),
      ).toEqual({
        status: "error",
        errorCode: "rounding_required",
      });
    },
  );

  it.each([
    Number.MAX_SAFE_INTEGER,
    Number.MIN_SAFE_INTEGER,
  ])(
    "rejects conversion overflow for %s",
    (currentValue) => {
      expect(
        convertGoalMeasurementState(
          {
            type: "numerical",
            mode: "increase",
            currentValue,
          },
          defaultFactors,
        ),
      ).toEqual({
        status: "error",
        errorCode: "arithmetic_overflow",
      });
    },
  );

  it("supports exact large intermediate products", () => {
    expect(
      convertGoalMeasurementState(
        {
          type: "numerical",
          mode: "increase",
          currentValue: GOAL_VALIDATION_LIMITS.maximumScaledValue,
        },
        {
          numerator: 10000,
          denominator: 10000,
          roundingMode: "reject",
        },
      ),
    ).toEqual({
      status: "success",
      state: {
        type: "numerical",
        mode: "increase",
        currentValue: GOAL_VALIDATION_LIMITS.maximumScaledValue,
      },
    });
  });

  it.each([
    { numerator: 0, denominator: 1 },
    { numerator: 1, denominator: 0 },
    { numerator: -1, denominator: 1 },
    { numerator: 1, denominator: -1 },
    { numerator: 1.5, denominator: 1 },
    { numerator: 1, denominator: 1.5 },
  ])(
    "rejects invalid factors $numerator/$denominator",
    ({ numerator, denominator }) => {
      expect(
        convertGoalMeasurementState(
          {
            type: "numerical",
            mode: "increase",
            currentValue: 75,
          },
          {
            numerator,
            denominator,
            roundingMode: "reject",
          },
        ),
      ).toEqual({
        status: "error",
        errorCode: "invalid_conversion_factor",
      });
    },
  );

  it("rejects negative accumulated state", () => {
    expect(
      convertGoalMeasurementState(
        {
          type: "numerical",
          mode: "accumulate",
          currentValue: -75,
        },
        defaultFactors,
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_converted_state",
    });
  });
});

/* =========================================================
   Maintain-range conversion
   ========================================================= */

describe("maintain-range measurement conversion", () => {
  it.each([
    [15, 30],
    [-15, -30],
    [0, 0],
  ])(
    "converts observation %s while preserving its date",
    (latestObservation, expected) => {
      expect(
        convertGoalMeasurementState(
          {
            type: "numerical",
            mode: "maintain_range",
            latestObservation,
            latestObservationDateKey: "2026-12-07",
          },
          defaultFactors,
        ),
      ).toEqual({
        status: "success",
        state: {
          type: "numerical",
          mode: "maintain_range",
          latestObservation: expected,
          latestObservationDateKey: "2026-12-07",
        },
      });
    },
  );

  it("preserves absent observations", () => {
    const state = {
      type: "numerical",
      mode: "maintain_range",
      latestObservation: null,
      latestObservationDateKey: null,
    } as const;

    expect(
      convertGoalMeasurementState(
        state,
        defaultFactors,
      ),
    ).toEqual({
      status: "success",
      state,
    });
  });

  it("validates factors even without observations", () => {
    expect(
      convertGoalMeasurementState(
        {
          type: "numerical",
          mode: "maintain_range",
          latestObservation: null,
          latestObservationDateKey: null,
        },
        {
          numerator: 1,
          denominator: 0,
          roundingMode: "reject",
        },
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_conversion_factor",
    });
  });

  it("rejects an observation without its date", () => {
    expect(
      convertGoalMeasurementState(
        {
          type: "numerical",
          mode: "maintain_range",
          latestObservation: 15,
          latestObservationDateKey: null,
        },
        defaultFactors,
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_converted_state",
    });
  });
});

/* =========================================================
   Hybrid conversion
   ========================================================= */

describe("hybrid measurement conversion", () => {
  it.each([
    "increase",
    "decrease",
    "accumulate",
  ] as const)(
    "converts the %s secondary component",
    (mode) => {
      const state = {
        type: "hybrid",

        milestoneComponent: {
          type: "milestone",
          applicableMilestoneCount: 2,
          completedMilestoneCount: 1,
          completedWeight: null,
        },

        secondaryComponent: {
          type: "numerical",
          mode,
          currentValue: 75,
        },
      } as const;

      const result = convertGoalMeasurementState(
        deepFreeze(state),
        defaultFactors,
      );

      expect(result).toEqual({
        status: "success",
        state: {
          ...state,
          secondaryComponent: {
            ...state.secondaryComponent,
            currentValue: 150,
          },
        },
      });

      if (
        result.status !== "success" ||
        result.state.type !== "hybrid"
      ) {
        throw new Error("Expected hybrid conversion.");
      }

      expect(result.state.milestoneComponent)
        .not.toBe(state.milestoneComponent);

      expect(result.state.secondaryComponent)
        .not.toBe(state.secondaryComponent);
    },
  );

  it("preserves custom completed milestone weight", () => {
    const state = {
      type: "hybrid",

      milestoneComponent: {
        type: "milestone",
        applicableMilestoneCount: 2,
        completedMilestoneCount: 1,
        completedWeight: 6000,
      },

      secondaryComponent: {
        type: "numerical",
        mode: "increase",
        currentValue: 75,
      },
    } as const;

    expect(
      convertGoalMeasurementState(
        state,
        defaultFactors,
      ),
    ).toEqual({
      status: "success",
      state: {
        ...state,
        secondaryComponent: {
          ...state.secondaryComponent,
          currentValue: 150,
        },
      },
    });
  });

  it("rejects percentage secondary components", () => {
    expect(
      convertGoalMeasurementState(
        {
          type: "hybrid",

          milestoneComponent: {
            type: "milestone",
            applicableMilestoneCount: 2,
            completedMilestoneCount: 1,
            completedWeight: null,
          },

          secondaryComponent: {
            type: "percentage",
            currentPercentage: 5000,
          },
        },
        defaultFactors,
      ),
    ).toEqual({
      status: "error",
      errorCode: "unsupported_conversion_state",
    });
  });
});

/* =========================================================
   Unsupported measurement states
   ========================================================= */

describe("unsupported measurement conversion", () => {
  const cases: GoalMeasurementState[] = [
    {
      type: "completion",
      isComplete: true,
    },
    {
      type: "percentage",
      currentPercentage: 5000,
    },
    {
      type: "milestone",
      applicableMilestoneCount: 2,
      completedMilestoneCount: 1,
      completedWeight: null,
    },
    {
      type: "qualitative",
      currentAssessment: null,
      latestAssessmentDateKey: null,
    },
  ];

  it.each(cases)(
    "rejects $type conversion",
    (state) => {
      expect(
        convertGoalMeasurementState(
          state,
          defaultFactors,
        ),
      ).toEqual({
        status: "error",
        errorCode: "unsupported_conversion_state",
      });
    },
  );
});

/* =========================================================
   Configuration conversion compatibility
   ========================================================= */

describe("measurement conversion compatibility", () => {
  it("permits unit changes only for conversion", () => {
    const source = createMeasurementRevision();

    const destination = createDestination({
      configuration: createIncreaseConfiguration({
        unit: "kilograms",
      }),
    });

    expect(
      checkGoalConversionCompatibility(
        source,
        destination,
      ),
    ).toEqual({
      compatible: true,
    });

    expect(
      checkGoalInheritanceCompatibility(
        source,
        destination,
      ),
    ).toEqual({
      compatible: false,
      reason: "numerical_unit_changed",
    });
  });

  it("permits precision changes only for conversion", () => {
    const source = createMeasurementRevision();

    const destination = createDestination({
      configuration: createIncreaseConfiguration({
        decimalPlaces: 2,
      }),
    });

    expect(
      checkGoalConversionCompatibility(
        source,
        destination,
      ),
    ).toEqual({
      compatible: true,
    });

    expect(
      checkGoalInheritanceCompatibility(
        source,
        destination,
      ),
    ).toEqual({
      compatible: false,
      reason: "numerical_precision_changed",
    });
  });

  it("rejects numerical mode changes", () => {
    expect(
      checkGoalConversionCompatibility(
        createMeasurementRevision(),
        createDestination({
          configuration: createDecreaseConfiguration(),
        }),
      ),
    ).toEqual({
      compatible: false,
      reason: "numerical_mode_changed",
    });
  });

  it("rejects assessment-frequency changes", () => {
    const source = createMeasurementRevision({
      configuration:
        createMaintainRangeConfiguration(),
    });

    const destination = createDestination({
      configuration:
        createMaintainRangeConfiguration({
          assessmentFrequency: "weekly",
        }),
    });

    expect(
      checkGoalConversionCompatibility(
        source,
        destination,
      ),
    ).toEqual({
      compatible: false,
      reason: "assessment_frequency_changed",
    });

    expect(
      checkGoalInheritanceCompatibility(
        source,
        destination,
      ),
    ).toEqual({
      compatible: false,
      reason: "assessment_frequency_changed",
    });
  });

  it("rejects changed hybrid milestone allocations", () => {
    const configuration =
      createHybridIncreaseConfiguration();

    expect(
      checkGoalConversionCompatibility(
        createMeasurementRevision({
          configuration,
        }),
        createDestination({
          configuration,

          milestoneAllocation: {
            type: "equal",
            applicableMilestoneIds: [
              "milestone-1",
              "milestone-3",
            ],
          },
        }),
      ),
    ).toEqual({
      compatible: false,
      reason: "milestone_allocation_changed",
    });
  });

  it("rejects hybrid structural version changes", () => {
    const configuration =
      createHybridIncreaseConfiguration();

    expect(
      checkGoalConversionCompatibility(
        createMeasurementRevision({
          configuration,
        }),
        createDestination({
          configuration,
          structuralVersion: 2,
        }),
      ),
    ).toEqual({
      compatible: false,
      reason: "structural_version_changed",
    });
  });
});

/* =========================================================
   Converted transition integration
   ========================================================= */

describe("converted measurement transition execution", () => {
  const sourceState = {
    type: "numerical",
    mode: "increase",
    currentValue: 75,
  } as const;

  it("executes a historical numerical conversion", () => {
    expect(
      executeGoalMeasurementTransition({
        revision: createDestination(),
        sourceRevision: createMeasurementRevision(),
        sourceState,
      }),
    ).toEqual({
      status: "success",
      measurementRevision: 2,
      state: {
        ...sourceState,
        currentValue: 150,
      },
    });
  });

  it("rejects missing source revisions", () => {
    expect(
      executeGoalMeasurementTransition({
        revision: createDestination(),
        sourceState,
      }),
    ).toEqual({
      status: "error",
      errorCode: "missing_source_revision",
    });
  });

  it("rejects missing source state", () => {
    expect(
      executeGoalMeasurementTransition({
        revision: createDestination(),
        sourceRevision: createMeasurementRevision(),
      }),
    ).toEqual({
      status: "error",
      errorCode: "missing_source_state",
    });
  });

  it("rejects cross-user conversion", () => {
    expect(
      executeGoalMeasurementTransition({
        revision: createDestination(),

        sourceRevision: createMeasurementRevision({
          userId: "another-user",
        }),

        sourceState,
      }),
    ).toEqual({
      status: "error",
      errorCode: "source_ownership_mismatch",
    });
  });

  it("rejects cross-goal conversion", () => {
    expect(
      executeGoalMeasurementTransition({
        revision: createDestination(),

        sourceRevision: createMeasurementRevision({
          goalId: "another-goal",
        }),

        sourceState,
      }),
    ).toEqual({
      status: "error",
      errorCode: "source_goal_mismatch",
    });
  });

  it("rejects an incompatible source configuration", () => {
    expect(
      executeGoalMeasurementTransition({
        revision: createDestination(),

        sourceRevision: createMeasurementRevision({
          configuration:
            createCompletionConfiguration(),
        }),

        sourceState: {
          type: "completion",
          isComplete: true,
        },
      }),
    ).toEqual({
      status: "error",
      errorCode: "measurement_type_changed",
    });
  });

  it("rejects nonnumerical conversion destinations", () => {
    expect(
      executeGoalMeasurementTransition({
        revision: createDestination({
          configuration:
            createCompletionConfiguration(),
        }),

        sourceRevision: createMeasurementRevision(),
        sourceState,
      }),
    ).toEqual({
      status: "error",
      errorCode: "invalid_revision",
    });
  });

  it("propagates rounding failures", () => {
    expect(
      executeGoalMeasurementTransition({
        revision: createDestination({
          transition: {
            type: "converted",
            sourceRevision: 1,
            numerator: 1,
            denominator: 2,
            roundingMode: "reject",
          },
        }),

        sourceRevision: createMeasurementRevision(),
        sourceState,
      }),
    ).toEqual({
      status: "error",
      errorCode: "rounding_required",
    });
  });

  it("propagates arithmetic overflow", () => {
    expect(
      executeGoalMeasurementTransition({
        revision: createDestination({
          transition: {
            type: "converted",
            sourceRevision: 1,
            numerator: Number.MAX_SAFE_INTEGER,
            denominator: 1,
            roundingMode: "reject",
          },
        }),
        sourceRevision: createMeasurementRevision(),

        sourceState: {
          ...sourceState,
          currentValue: GOAL_VALIDATION_LIMITS.maximumScaledValue,
        },
      }),
    ).toEqual({
      status: "error",
      errorCode: "arithmetic_overflow",
    });
  });

  it("executes maintain-range conversion", () => {
    const configuration =
      createMaintainRangeConfiguration();

    expect(
      executeGoalMeasurementTransition({
        revision: createDestination({
          configuration,
        }),

        sourceRevision: createMeasurementRevision({
          configuration,
        }),

        sourceState: {
          type: "numerical",
          mode: "maintain_range",
          latestObservation: 15,
          latestObservationDateKey: "2026-12-07",
        },
      }),
    ).toEqual({
      status: "success",
      measurementRevision: 2,
      state: {
        type: "numerical",
        mode: "maintain_range",
        latestObservation: 30,
        latestObservationDateKey: "2026-12-07",
      },
    });
  });

  it("executes hybrid numerical conversion", () => {
    const configuration =
      createHybridIncreaseConfiguration();

    const state = {
      type: "hybrid",

      milestoneComponent: {
        type: "milestone",
        applicableMilestoneCount: 2,
        completedMilestoneCount: 1,
        completedWeight: null,
      },

      secondaryComponent: sourceState,
    } as const;

    expect(
      executeGoalMeasurementTransition({
        revision: createDestination({
          configuration,
        }),

        sourceRevision: createMeasurementRevision({
          configuration,
        }),

        sourceState: state,
      }),
    ).toEqual({
      status: "success",
      measurementRevision: 2,
      state: {
        ...state,
        secondaryComponent: {
          ...sourceState,
          currentValue: 150,
        },
      },
    });
  });

  it("preserves frozen historical inputs", () => {
    const input = {
      revision: createDestination(),
      sourceRevision: createMeasurementRevision(),
      sourceState: { ...sourceState },
    };

    const original = structuredClone(input);

    deepFreeze(input);

    const first =
      executeGoalMeasurementTransition(input);

    expect(first.status).toBe("success");
    expect(input).toEqual(original);

    for (let index = 0; index < 10; index++) {
      expect(
        executeGoalMeasurementTransition(input),
      ).toEqual(first);
    }
  });

  it("returns independent converted states", () => {
    const input = {
      revision: createDestination(),
      sourceRevision: createMeasurementRevision(),
      sourceState,
    };

    const first =
      executeGoalMeasurementTransition(input);

    const second =
      executeGoalMeasurementTransition(input);

    expect(first).toEqual(second);

    if (
      first.status !== "success" ||
      second.status !== "success"
    ) {
      throw new Error("Expected successful conversion.");
    }

    expect(first.state).not.toBe(sourceState);
    expect(first.state).not.toBe(second.state);
  });
});

/* =========================================================
   Measurement storage boundaries
   ========================================================= */

describe("measurement conversion storage boundaries", () => {
  const maximum =
    GOAL_VALIDATION_LIMITS.maximumScaledValue;

  it.each([
    maximum,
    -maximum,
  ])(
    "accepts the exact storage boundary %s",
    (currentValue) => {
      expect(
        convertGoalMeasurementState(
          {
            type: "numerical",
            mode: "increase",
            currentValue,
          },
          {
            numerator: 1,
            denominator: 1,
            roundingMode: "reject",
          },
        ),
      ).toEqual({
        status: "success",
        state: {
          type: "numerical",
          mode: "increase",
          currentValue,
        },
      });
    },
  );

  it.each([
    maximum,
    -maximum,
  ])(
    "rejects converted values outside storage limits for %s",
    (currentValue) => {
      expect(
        convertGoalMeasurementState(
          {
            type: "numerical",
            mode: "increase",
            currentValue,
          },
          defaultFactors,
        ),
      ).toEqual({
        status: "error",
        errorCode: "invalid_converted_state",
      });
    },
  );

  it.each([
    maximum,
    -maximum,
  ])(
    "propagates storage overflow for %s",
    (currentValue) => {
      expect(
        executeGoalMeasurementTransition({
          revision: createDestination(),
          sourceRevision: createMeasurementRevision(),
          sourceState: {
            type: "numerical",
            mode: "increase",
            currentValue,
          },
        }),
      ).toEqual({
        status: "error",
        errorCode: "invalid_converted_state",
      });
    },
  );

  it.each([
    maximum + 1,
    -maximum - 1,
  ])(
    "rejects historical source values outside storage limits: %s",
    (currentValue) => {
      expect(
        executeGoalMeasurementTransition({
          revision: createDestination(),
          sourceRevision: createMeasurementRevision(),
          sourceState: {
            type: "numerical",
            mode: "increase",
            currentValue,
          },
        }),
      ).toEqual({
        status: "error",
        errorCode: "invalid_source_state",
      });
    },
  );
});
