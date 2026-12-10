import { describe, expect, it } from "vitest";

import {
  initializeGoalMeasurement,
} from "./goalMeasurementInitialization";

import {
  goalMeasurementStateSchema,
} from "@/lib/validation/goalMeasurementState";

import {
  goalMeasurementRevisionSchema,
} from "@/lib/validation/goalMeasurementRevision";

import {
  checkGoalMeasurementCompatibility,
} from "@/lib/validation/goalMeasurementCompatibility";

import {
  createCompletionConfiguration,
  createIncreaseConfiguration,
  createDecreaseConfiguration,
  createAccumulationConfiguration,
  createMaintainRangeConfiguration,
  createPercentageConfiguration,
  createEqualMilestoneConfiguration,
  createCustomMilestoneConfiguration,
  createQualitativeConfiguration,
  createHybridIncreaseConfiguration,
  createHybridDecreaseConfiguration,
  createHybridAccumulationConfiguration,
  createHybridPercentageConfiguration,
  createAllMeasurementConfigurations,
  createMeasurementAllocation,
  createInitialMeasurementRevision,
} from "../testing/measurementCompatibilityFixtures";

/* =========================================================
   Shared test allocations
   ========================================================= */

const equalAllocation = {
  type: "equal",
  applicableMilestoneIds: [
    "milestone-1",
    "milestone-2",
    "milestone-3",
  ],
} as const;

const customAllocation = {
  type: "custom",
  weights: [
    {
      milestoneId: "milestone-1",
      weight: 6000,
    },
    {
      milestoneId: "milestone-2",
      weight: 4000,
    },
  ],
} as const;

const emptyEqualAllocation = {
  type: "equal",
  applicableMilestoneIds: [],
};

const emptyCustomAllocation = {
  type: "custom",
  weights: [],
};

/* =========================================================
   Completion initialization
   ========================================================= */

describe("completion measurement initialization", () => {
  it("initializes completion as incomplete", () => {
    expect(
      initializeGoalMeasurement(
        createCompletionConfiguration(),
      ),
    ).toEqual({
      status: "success",
      state: {
        type: "completion",
        isComplete: false,
      },
    });
  });
});

/* =========================================================
   Numerical initialization
   ========================================================= */

describe("numerical measurement initialization", () => {
  it.each([
    [-100, 100],
    [0, 100],
    [50, 100],
    [-1_000_000_000_000, 1_000_000_000_000],
    [999_999_999_999, 1_000_000_000_000],
  ])(
    "preserves increase baseline %s with target %s",
    (baseline, target) => {
      expect(
        initializeGoalMeasurement(
          createIncreaseConfiguration({
            baseline,
            target,
          }),
        ),
      ).toEqual({
        status: "success",
        state: {
          type: "numerical",
          mode: "increase",
          currentValue: baseline,
        },
      });
    },
  );

  it.each([
    [100, 0],
    [100, -100],
    [0, -100],
    [-50, -100],
    [1_000_000_000_000, -1_000_000_000_000],
    [-999_999_999_999, -1_000_000_000_000],
  ])(
    "preserves decrease baseline %s with target %s",
    (baseline, target) => {
      expect(
        initializeGoalMeasurement(
          createDecreaseConfiguration({
            baseline,
            target,
          }),
        ),
      ).toEqual({
        status: "success",
        state: {
          type: "numerical",
          mode: "decrease",
          currentValue: baseline,
        },
      });
    },
  );

  it.each([
    [0, 100],
    [25, 100],
    [100, 100],
    [150, 100],
    [1_000_000_000_000, 1],
  ])(
    "preserves accumulation starting value %s with target %s",
    (startingValue, target) => {
      expect(
        initializeGoalMeasurement(
          createAccumulationConfiguration({
            startingValue,
            target,
          }),
        ),
      ).toEqual({
        status: "success",
        state: {
          type: "numerical",
          mode: "accumulate",
          currentValue: startingValue,
        },
      });
    },
  );

  it.each([0, 1, 2, 3, 4, 5, 6])(
    "preserves scaled values at precision %s",
    (decimalPlaces) => {
      expect(
        initializeGoalMeasurement(
          createIncreaseConfiguration({
            decimalPlaces,
            baseline: 1250,
            target: 2500,
          }),
        ),
      ).toEqual({
        status: "success",
        state: {
          type: "numerical",
          mode: "increase",
          currentValue: 1250,
        },
      });
    },
  );

  it.each([
    createIncreaseConfiguration({
      baseline: -0,
    }),

    createDecreaseConfiguration({
      baseline: -0,
      target: -100,
    }),

    createAccumulationConfiguration({
      startingValue: -0,
    }),
  ])(
    "normalizes negative numerical zero",
    (configuration) => {
      const result =
        initializeGoalMeasurement(configuration);

      expect(result.status).toBe("success");

      if (
        result.status !== "success" ||
        result.state.type !== "numerical" ||
        result.state.mode === "maintain_range"
      ) {
        throw new Error(
          "Expected directional numerical state.",
        );
      }

      expect(result.state.currentValue).toBe(0);

      expect(
        Object.is(result.state.currentValue, -0),
      ).toBe(false);
    },
  );
});

/* =========================================================
   Maintain-range initialization
   ========================================================= */

describe("maintain-range measurement initialization", () => {
  it.each([
    "daily",
    "weekly",
    "monthly",
  ] as const)(
    "does not fabricate observations for %s assessments",
    (assessmentFrequency) => {
      expect(
        initializeGoalMeasurement(
          createMaintainRangeConfiguration({
            assessmentFrequency,
          }),
        ),
      ).toEqual({
        status: "success",
        state: {
          type: "numerical",
          mode: "maintain_range",
          latestObservation: null,
          latestObservationDateKey: null,
        },
      });
    },
  );

  it.each([
    [-100, -50],
    [-100, 100],
    [0, 0],
    [50, 50],
    [-1_000_000_000_000, 1_000_000_000_000],
  ])(
    "supports valid range boundaries %s through %s",
    (minimum, maximum) => {
      expect(
        initializeGoalMeasurement(
          createMaintainRangeConfiguration({
            minimum,
            maximum,
          }),
        ),
      ).toEqual({
        status: "success",
        state: {
          type: "numerical",
          mode: "maintain_range",
          latestObservation: null,
          latestObservationDateKey: null,
        },
      });
    },
  );
});

/* =========================================================
   Percentage initialization
   ========================================================= */

describe("percentage measurement initialization", () => {
  it.each([
    0,
    1,
    100,
    2500,
    5000,
    9999,
    10000,
  ])(
    "preserves starting percentage %s basis points",
    (startingPercentage) => {
      expect(
        initializeGoalMeasurement(
          createPercentageConfiguration({
            startingPercentage,
          }),
        ),
      ).toEqual({
        status: "success",
        state: {
          type: "percentage",
          currentPercentage: startingPercentage,
        },
      });
    },
  );

  it("normalizes negative percentage zero", () => {
    const result = initializeGoalMeasurement(
      createPercentageConfiguration({
        startingPercentage: -0,
      }),
    );

    expect(result).toEqual({
      status: "success",
      state: {
        type: "percentage",
        currentPercentage: 0,
      },
    });
  });
});

/* =========================================================
   Equal milestone initialization
   ========================================================= */

describe("equal milestone measurement initialization", () => {
  it("initializes all applicable milestones as incomplete", () => {
    expect(
      initializeGoalMeasurement(
        createEqualMilestoneConfiguration(),
        equalAllocation,
      ),
    ).toEqual({
      status: "success",
      state: {
        type: "milestone",
        applicableMilestoneCount: 3,
        completedMilestoneCount: 0,
        completedWeight: null,
      },
    });
  });

  it("supports an explicitly empty allocation", () => {
    expect(
      initializeGoalMeasurement(
        createEqualMilestoneConfiguration(),
        emptyEqualAllocation,
      ),
    ).toEqual({
      status: "success",
      state: {
        type: "milestone",
        applicableMilestoneCount: 0,
        completedMilestoneCount: 0,
        completedWeight: null,
      },
    });
  });

  it("supports a single applicable milestone", () => {
    expect(
      initializeGoalMeasurement(
        createEqualMilestoneConfiguration(),
        {
          type: "equal",
          applicableMilestoneIds: [
            "milestone-1",
          ],
        },
      ),
    ).toEqual({
      status: "success",
      state: {
        type: "milestone",
        applicableMilestoneCount: 1,
        completedMilestoneCount: 0,
        completedWeight: null,
      },
    });
  });
});

/* =========================================================
   Custom milestone initialization
   ========================================================= */

describe("custom milestone measurement initialization", () => {
  it("initializes nonempty custom allocations with zero completed weight", () => {
    expect(
      initializeGoalMeasurement(
        createCustomMilestoneConfiguration(),
        customAllocation,
      ),
    ).toEqual({
      status: "success",
      state: {
        type: "milestone",
        applicableMilestoneCount: 2,
        completedMilestoneCount: 0,
        completedWeight: 0,
      },
    });
  });

  it("preserves null weight for empty custom allocations", () => {
    expect(
      initializeGoalMeasurement(
        createCustomMilestoneConfiguration(),
        emptyCustomAllocation,
      ),
    ).toEqual({
      status: "success",
      state: {
        type: "milestone",
        applicableMilestoneCount: 0,
        completedMilestoneCount: 0,
        completedWeight: null,
      },
    });
  });

  it("supports one milestone carrying the entire allocation", () => {
    expect(
      initializeGoalMeasurement(
        createCustomMilestoneConfiguration(),
        {
          type: "custom",
          weights: [
            {
              milestoneId: "milestone-1",
              weight: 10000,
            },
          ],
        },
      ),
    ).toEqual({
      status: "success",
      state: {
        type: "milestone",
        applicableMilestoneCount: 1,
        completedMilestoneCount: 0,
        completedWeight: 0,
      },
    });
  });
});

/* =========================================================
   Qualitative initialization
   ========================================================= */

describe("qualitative measurement initialization", () => {
  it("initializes without an assessment when none is configured", () => {
    expect(
      initializeGoalMeasurement(
        createQualitativeConfiguration(),
      ),
    ).toEqual({
      status: "success",
      state: {
        type: "qualitative",
        currentAssessment: null,
        latestAssessmentDateKey: null,
      },
    });
  });

  it.each([1, 2, 3, 4, 5] as const)(
    "preserves initial assessment %s without fabricating a date",
    (initialAssessment) => {
      expect(
        initializeGoalMeasurement(
          createQualitativeConfiguration({
            initialAssessment,
          }),
        ),
      ).toEqual({
        status: "success",
        state: {
          type: "qualitative",
          currentAssessment: initialAssessment,
          latestAssessmentDateKey: null,
        },
      });
    },
  );

  it("does not treat a target assessment as an initial assessment", () => {
    expect(
      initializeGoalMeasurement(
        createQualitativeConfiguration({
          targetAssessment: 5,
        }),
      ),
    ).toEqual({
      status: "success",
      state: {
        type: "qualitative",
        currentAssessment: null,
        latestAssessmentDateKey: null,
      },
    });
  });

  it("preserves an initial assessment equal to its target", () => {
    expect(
      initializeGoalMeasurement(
        createQualitativeConfiguration({
          initialAssessment: 3,
          targetAssessment: 3,
        }),
      ),
    ).toEqual({
      status: "success",
      state: {
        type: "qualitative",
        currentAssessment: 3,
        latestAssessmentDateKey: null,
      },
    });
  });
});

/* =========================================================
   Hybrid initialization
   ========================================================= */

describe("hybrid measurement initialization", () => {
  const cases = [
    {
      configuration:
        createHybridIncreaseConfiguration({
          secondaryComponent: {
            baseline: -50,
            target: 100,
          },
        }),

      expectedSecondary: {
        type: "numerical",
        mode: "increase",
        currentValue: -50,
      },
    },

    {
      configuration:
        createHybridDecreaseConfiguration({
          secondaryComponent: {
            baseline: 150,
            target: 50,
          },
        }),

      expectedSecondary: {
        type: "numerical",
        mode: "decrease",
        currentValue: 150,
      },
    },

    {
      configuration:
        createHybridAccumulationConfiguration({
          secondaryComponent: {
            startingValue: 125,
            target: 100,
          },
        }),

      expectedSecondary: {
        type: "numerical",
        mode: "accumulate",
        currentValue: 125,
      },
    },

    {
      configuration:
        createHybridPercentageConfiguration({
          secondaryComponent: {
            startingPercentage: 7500,
          },
        }),

      expectedSecondary: {
        type: "percentage",
        currentPercentage: 7500,
      },
    },
  ];

  it.each(cases)(
    "initializes equal milestones and the secondary component independently",
    ({
      configuration,
      expectedSecondary,
    }) => {
      expect(
        initializeGoalMeasurement(
          configuration,
          equalAllocation,
        ),
      ).toEqual({
        status: "success",
        state: {
          type: "hybrid",

          milestoneComponent: {
            type: "milestone",
            applicableMilestoneCount: 3,
            completedMilestoneCount: 0,
            completedWeight: null,
          },

          secondaryComponent: expectedSecondary,
        },
      });
    },
  );

  it.each(cases)(
    "initializes custom milestones and the secondary component independently",
    ({
      configuration,
      expectedSecondary,
    }) => {
      expect(
        initializeGoalMeasurement(
          {
            ...configuration,

            milestoneComponent: {
              type: "milestone",
              weightingMode: "custom",
            },
          },

          customAllocation,
        ),
      ).toEqual({
        status: "success",
        state: {
          type: "hybrid",

          milestoneComponent: {
            type: "milestone",
            applicableMilestoneCount: 2,
            completedMilestoneCount: 0,
            completedWeight: 0,
          },

          secondaryComponent: expectedSecondary,
        },
      });
    },
  );

  it.each([
    {
      weightingMode: "equal",
      allocation: emptyEqualAllocation,
    },

    {
      weightingMode: "custom",
      allocation: emptyCustomAllocation,
    },
  ] as const)(
    "preserves secondary progress with empty $weightingMode milestones",
    ({ weightingMode, allocation }) => {
      expect(
        initializeGoalMeasurement(
          createHybridPercentageConfiguration({
            milestoneComponent: {
              weightingMode,
            },

            secondaryComponent: {
              startingPercentage: 10000,
            },
          }),

          allocation,
        ),
      ).toEqual({
        status: "success",
        state: {
          type: "hybrid",

          milestoneComponent: {
            type: "milestone",
            applicableMilestoneCount: 0,
            completedMilestoneCount: 0,
            completedWeight: null,
          },

          secondaryComponent: {
            type: "percentage",
            currentPercentage: 10000,
          },
        },
      });
    },
  );

  it("does not apply hybrid weights to initial component states", () => {
    expect(
      initializeGoalMeasurement(
        createHybridPercentageConfiguration({
          milestoneWeight: 9000,
          secondaryWeight: 1000,

          secondaryComponent: {
            startingPercentage: 8000,
          },
        }),

        equalAllocation,
      ),
    ).toEqual({
      status: "success",
      state: {
        type: "hybrid",

        milestoneComponent: {
          type: "milestone",
          applicableMilestoneCount: 3,
          completedMilestoneCount: 0,
          completedWeight: null,
        },

        secondaryComponent: {
          type: "percentage",
          currentPercentage: 8000,
        },
      },
    });
  });
});

/* =========================================================
   Invalid configuration handling
   ========================================================= */

describe("invalid measurement configurations", () => {
  const invalidConfigurations: unknown[] = [
    undefined,
    null,
    true,
    123,
    "completion",
    [],
    {},
    { type: "unknown" },
    { type: "completion", isComplete: true },

    createIncreaseConfiguration({
      baseline: 100,
      target: 100,
    }),

    createIncreaseConfiguration({
      baseline: 200,
      target: 100,
    }),

    createDecreaseConfiguration({
      baseline: 100,
      target: 100,
    }),

    createDecreaseConfiguration({
      baseline: 0,
      target: 100,
    }),

    createIncreaseConfiguration({
      baseline: NaN,
    }),

    createIncreaseConfiguration({
      baseline: -Infinity,
    }),

    createIncreaseConfiguration({
      target: Infinity,
    }),

    createIncreaseConfiguration({
      baseline: 1.5,
    }),

    createIncreaseConfiguration({
      target: 1_000_000_000_001,
    }),

    createIncreaseConfiguration({
      baseline: -1_000_000_000_001,
    }),

    createIncreaseConfiguration({
      decimalPlaces: -1,
    }),

    createIncreaseConfiguration({
      decimalPlaces: 7,
    }),

    createIncreaseConfiguration({
      decimalPlaces: 1.5,
    }),

    createAccumulationConfiguration({
      startingValue: -1,
    }),

    createAccumulationConfiguration({
      target: 0,
    }),

    createMaintainRangeConfiguration({
      minimum: 100,
      maximum: 50,
    }),

    createPercentageConfiguration({
      startingPercentage: -1,
    }),

    createPercentageConfiguration({
      startingPercentage: 10001,
    }),

    createPercentageConfiguration({
      startingPercentage: 12.5,
    }),

    {
      type: "qualitative",
      initialAssessment: 0,
    },

    {
      type: "qualitative",
      initialAssessment: 6,
    },

    {
      type: "qualitative",
      initialAssessment: 2.5,
    },

    {
      type: "milestone",
      weightingMode: "unknown",
    },

    createHybridPercentageConfiguration({
      milestoneWeight: 5000,
      secondaryWeight: 4000,
    }),

    createHybridPercentageConfiguration({
      milestoneWeight: 0,
      secondaryWeight: 10000,
    }),

    {
      ...createHybridPercentageConfiguration(),

      secondaryComponent:
        createMaintainRangeConfiguration(),
    },

    {
      ...createHybridPercentageConfiguration(),

      secondaryComponent:
        createQualitativeConfiguration(),
    },

    {
      ...createHybridPercentageConfiguration(),

      secondaryComponent:
        createCompletionConfiguration(),
    },

    {
      ...createHybridPercentageConfiguration(),

      secondaryComponent:
        createHybridPercentageConfiguration(),
    },
  ];

  it.each(
    invalidConfigurations.map(
      (configuration) => ({ configuration }),
    ),
  )(
    "rejects malformed configuration %#",
    ({ configuration }) => {
      expect(
        initializeGoalMeasurement(configuration),
      ).toEqual({
        status: "error",
        errorCode: "invalid_configuration",
      });
    },
  );
});

/* =========================================================
   Allocation requirements
   ========================================================= */

describe("measurement allocation requirements", () => {
  it.each([
    createEqualMilestoneConfiguration(),
    createCustomMilestoneConfiguration(),
    createHybridIncreaseConfiguration(),
    createHybridDecreaseConfiguration(),
    createHybridAccumulationConfiguration(),
    createHybridPercentageConfiguration(),
  ])(
    "requires an explicit milestone allocation",
    (configuration) => {
      expect(
        initializeGoalMeasurement(configuration),
      ).toEqual({
        status: "error",
        errorCode: "missing_allocation",
      });
    },
  );

  it.each([
    createCompletionConfiguration(),
    createIncreaseConfiguration(),
    createDecreaseConfiguration(),
    createAccumulationConfiguration(),
    createMaintainRangeConfiguration(),
    createPercentageConfiguration(),
    createQualitativeConfiguration(),
  ])(
    "rejects allocations for non-milestone configurations",
    (configuration) => {
      expect(
        initializeGoalMeasurement(
          configuration,
          equalAllocation,
        ),
      ).toEqual({
        status: "error",
        errorCode: "unexpected_allocation",
      });
    },
  );

  it("rejects null as an unexpected allocation", () => {
    expect(
      initializeGoalMeasurement(
        createCompletionConfiguration(),
        null,
      ),
    ).toEqual({
      status: "error",
      errorCode: "unexpected_allocation",
    });
  });

  it("rejects a custom allocation for equal milestones", () => {
    expect(
      initializeGoalMeasurement(
        createEqualMilestoneConfiguration(),
        customAllocation,
      ),
    ).toEqual({
      status: "error",
      errorCode: "incompatible_allocation",
    });
  });

  it("rejects an equal allocation for custom milestones", () => {
    expect(
      initializeGoalMeasurement(
        createCustomMilestoneConfiguration(),
        equalAllocation,
      ),
    ).toEqual({
      status: "error",
      errorCode: "incompatible_allocation",
    });
  });

  it("rejects incompatible allocations even when empty", () => {
    expect(
      initializeGoalMeasurement(
        createEqualMilestoneConfiguration(),
        emptyCustomAllocation,
      ),
    ).toEqual({
      status: "error",
      errorCode: "incompatible_allocation",
    });
  });

  it("enforces the hybrid milestone weighting mode", () => {
    expect(
      initializeGoalMeasurement(
        createHybridPercentageConfiguration({
          milestoneComponent: {
            weightingMode: "custom",
          },
        }),

        equalAllocation,
      ),
    ).toEqual({
      status: "error",
      errorCode: "incompatible_allocation",
    });
  });
});

/* =========================================================
   Malformed allocations
   ========================================================= */

describe("invalid milestone allocations", () => {
  const invalidAllocations: unknown[] = [
    null,
    true,
    123,
    [],
    {},
    { type: "unknown" },

    {
      type: "equal",
    },

    {
      type: "equal",
      applicableMilestoneIds: [
        "milestone-1",
        "milestone-1",
      ],
    },

    {
      type: "equal",
      applicableMilestoneIds: [""],
    },

    {
      type: "equal",
      applicableMilestoneIds: [123],
    },

    {
      type: "equal",
      applicableMilestoneIds: [],
      unexpected: true,
    },

    {
      type: "custom",
      weights: [
        {
          milestoneId: "milestone-1",
          weight: 9999,
        },
      ],
    },

    {
      type: "custom",
      weights: [
        {
          milestoneId: "milestone-1",
          weight: 10001,
        },
      ],
    },

    {
      type: "custom",
      weights: [
        {
          milestoneId: "milestone-1",
          weight: 5000,
        },
        {
          milestoneId: "milestone-1",
          weight: 5000,
        },
      ],
    },

    {
      type: "custom",
      weights: [
        {
          milestoneId: "milestone-1",
          weight: 10000,
        },
        {
          milestoneId: "milestone-2",
          weight: 0,
        },
      ],
    },

    {
      type: "custom",
      weights: [
        {
          milestoneId: "milestone-1",
          weight: -1,
        },
      ],
    },

    {
      type: "custom",
      weights: [
        {
          milestoneId: "milestone-1",
          weight: 5000.5,
        },
        {
          milestoneId: "milestone-2",
          weight: 4999.5,
        },
      ],
    },

    {
      type: "custom",
      weights: [
        {
          milestoneId: "milestone-1",
          weight: NaN,
        },
      ],
    },
  ];

  it.each(
    invalidAllocations.map(
      (allocation) => ({ allocation }),
    ),
  )(
    "rejects malformed allocation %#",
    ({ allocation }) => {
      expect(
        initializeGoalMeasurement(
          createEqualMilestoneConfiguration(),
          allocation,
        ),
      ).toEqual({
        status: "error",
        errorCode: "invalid_allocation",
      });
    },
  );
});

/* =========================================================
   Deterministic error precedence
   ========================================================= */

describe("initialization error precedence", () => {
  it("validates configuration before allocation", () => {
    expect(
      initializeGoalMeasurement(
        { type: "unknown" },
        null,
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_configuration",
    });
  });

  it("rejects invalid configurations before missing allocations", () => {
    expect(
      initializeGoalMeasurement({
        type: "milestone",
        weightingMode: "unknown",
      }),
    ).toEqual({
      status: "error",
      errorCode: "invalid_configuration",
    });
  });

  it("validates allocation contents before weighting compatibility", () => {
    expect(
      initializeGoalMeasurement(
        createEqualMilestoneConfiguration(),
        {
          type: "custom",
          weights: [
            {
              milestoneId: "milestone-1",
              weight: 5000,
            },
          ],
        },
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_allocation",
    });
  });
});

/* =========================================================
   Schema and revision integration
   ========================================================= */

describe("initialization contract integration", () => {
  it.each(createAllMeasurementConfigurations())(
    "produces a valid and compatible state for every configuration variant",
    (configuration) => {
      const allocation =
        createMeasurementAllocation(configuration);

      const result =
        initializeGoalMeasurement(
          configuration,
          allocation,
        );

      expect(result.status).toBe("success");

      if (result.status !== "success") {
        throw new Error(
          "Expected successful initialization.",
        );
      }

      expect(
        goalMeasurementStateSchema.safeParse(
          result.state,
        ).success,
      ).toBe(true);

      expect(
        checkGoalMeasurementCompatibility(
          configuration,
          result.state,
        ),
      ).toEqual({
        compatible: true,
      });
    },
  );

  it.each(createAllMeasurementConfigurations())(
    "produces a state accepted by the initial revision schema",
    (configuration) => {
      const allocation =
        createMeasurementAllocation(configuration);

      const result =
        initializeGoalMeasurement(
          configuration,
          allocation,
        );

      if (result.status !== "success") {
        throw new Error(
          "Expected successful initialization.",
        );
      }

      const revision =
        createInitialMeasurementRevision(
          configuration,
          {
            transition: {
              type: "initial",
              initialState: result.state,
            },

            ...(allocation !== undefined
              ? {
                  milestoneAllocation: allocation,
                }
              : {}),
          },
        );

      expect(
        goalMeasurementRevisionSchema.safeParse(
          revision,
        ).success,
      ).toBe(true);
    },
  );
});

/* =========================================================
   Determinism and immutability
   ========================================================= */

describe("initialization determinism and immutability", () => {
  it.each(createAllMeasurementConfigurations())(
    "does not mutate inputs and returns independent states",
    (configuration) => {
      const allocation =
        createMeasurementAllocation(configuration);

      const originalConfiguration =
        structuredClone(configuration);

      const originalAllocation =
        structuredClone(allocation);

      const first =
        initializeGoalMeasurement(
          configuration,
          allocation,
        );

      const second =
        initializeGoalMeasurement(
          configuration,
          allocation,
        );

      expect(first).toEqual(second);

      expect(first).not.toBe(second);

      expect(configuration).toEqual(
        originalConfiguration,
      );

      expect(allocation).toEqual(
        originalAllocation,
      );

      if (
        first.status !== "success" ||
        second.status !== "success"
      ) {
        throw new Error(
          "Expected successful initialization.",
        );
      }

      expect(first.state).not.toBe(second.state);

      if (
        first.state.type === "hybrid" &&
        second.state.type === "hybrid"
      ) {
        expect(
          first.state.milestoneComponent,
        ).not.toBe(
          second.state.milestoneComponent,
        );

        expect(
          first.state.secondaryComponent,
        ).not.toBe(
          second.state.secondaryComponent,
        );
      }
    },
  );

  it("supports frozen configuration and allocation inputs", () => {
    const configuration = Object.freeze({
      ...createHybridPercentageConfiguration(),

      milestoneComponent: Object.freeze({
        type: "milestone" as const,
        weightingMode: "custom" as const,
      }),

      secondaryComponent: Object.freeze({
        type: "percentage" as const,
        startingPercentage: 7500,
      }),
    });

    const allocation = Object.freeze({
      type: "custom",

      weights: Object.freeze([
        Object.freeze({
          milestoneId: "milestone-1",
          weight: 6000,
        }),

        Object.freeze({
          milestoneId: "milestone-2",
          weight: 4000,
        }),
      ]),
    });

    expect(
      initializeGoalMeasurement(
        configuration,
        allocation,
      ),
    ).toEqual({
      status: "success",
      state: {
        type: "hybrid",

        milestoneComponent: {
          type: "milestone",
          applicableMilestoneCount: 2,
          completedMilestoneCount: 0,
          completedWeight: 0,
        },

        secondaryComponent: {
          type: "percentage",
          currentPercentage: 7500,
        },
      },
    });
  });

  it("does not share mutable hybrid component states between calls", () => {
    const configuration =
      createHybridPercentageConfiguration({
        secondaryComponent: {
          startingPercentage: 7500,
        },
      });

    const first =
      initializeGoalMeasurement(
        configuration,
        equalAllocation,
      );

    const second =
      initializeGoalMeasurement(
        configuration,
        equalAllocation,
      );

    if (
      first.status !== "success" ||
      second.status !== "success" ||
      first.state.type !== "hybrid" ||
      second.state.type !== "hybrid" ||
      first.state.secondaryComponent.type !== "percentage" ||
      second.state.secondaryComponent.type !== "percentage"
    ) {
      throw new Error(
        "Expected successful hybrid initialization.",
      );
    }

    first.state.milestoneComponent.completedMilestoneCount = 1;

    first.state.secondaryComponent.currentPercentage = 10000;

    expect(
      second.state.milestoneComponent.completedMilestoneCount,
    ).toBe(0);

    expect(
      second.state.secondaryComponent.currentPercentage,
    ).toBe(7500);

    expect(
      configuration.secondaryComponent.startingPercentage,
    ).toBe(7500);
  });
});

/* =========================================================
   Large allocation boundaries
   ========================================================= */

describe("large milestone allocation initialization", () => {
  it("supports 20,000 equal-weight milestones", () => {
    const allocation = {
      type: "equal",

      applicableMilestoneIds: Array.from(
        { length: 20_000 },
        (_, index) => `milestone-${index + 1}`,
      ),
    };

    expect(
      initializeGoalMeasurement(
        createEqualMilestoneConfiguration(),
        allocation,
      ),
    ).toEqual({
      status: "success",
      state: {
        type: "milestone",
        applicableMilestoneCount: 20_000,
        completedMilestoneCount: 0,
        completedWeight: null,
      },
    });
  });

  it("supports the maximum custom allocation of 10,000 milestones", () => {
    const allocation = {
      type: "custom",

      weights: Array.from(
        { length: 10_000 },
        (_, index) => ({
          milestoneId: `milestone-${index + 1}`,
          weight: 1,
        }),
      ),
    };

    expect(
      initializeGoalMeasurement(
        createCustomMilestoneConfiguration(),
        allocation,
      ),
    ).toEqual({
      status: "success",
      state: {
        type: "milestone",
        applicableMilestoneCount: 10_000,
        completedMilestoneCount: 0,
        completedWeight: 0,
      },
    });
  });

  it("rejects custom allocations exceeding 10,000 milestones", () => {
    const allocation = {
      type: "custom",

      weights: Array.from(
        { length: 10_001 },
        (_, index) => ({
          milestoneId: `milestone-${index + 1}`,
          weight: 1,
        }),
      ),
    };

    expect(
      initializeGoalMeasurement(
        createCustomMilestoneConfiguration(),
        allocation,
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_allocation",
    });
  });

  it("rejects duplicate identifiers near the end of a large allocation", () => {
    const applicableMilestoneIds = Array.from(
      { length: 20_000 },
      (_, index) => `milestone-${index + 1}`,
    );

    applicableMilestoneIds.push("milestone-1");

    expect(
      initializeGoalMeasurement(
        createEqualMilestoneConfiguration(),
        {
          type: "equal",
          applicableMilestoneIds,
        },
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_allocation",
    });
  });
});