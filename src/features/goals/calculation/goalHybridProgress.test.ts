import {
  describe,
  expect,
  it,
} from "vitest";

import {
  calculateGoalHybridProgress,
} from "./goalHybridProgress";

import {
  calculateGoalNumericalProgress,
} from "./goalNumericalProgress";

import {
  calculateGoalMilestoneProgress,
} from "./goalMilestoneProgress";

import {
  calculateGoalPercentageProgress,
} from "./goalPercentageProgress";

/* =========================================================
   Test helpers
   ========================================================= */

type WeightingMode = "equal" | "custom";

type SecondaryMode =
  | "increase"
  | "decrease"
  | "accumulate"
  | "percentage";

const WEIGHTING_MODES = [
  "equal",
  "custom",
] as const;

const SECONDARY_MODES = [
  "increase",
  "decrease",
  "accumulate",
  "percentage",
] as const;

function createSecondaryConfiguration(
  mode: SecondaryMode,
) {
  switch (mode) {
    case "increase":
      return {
        type: "numerical" as const,
        mode: "increase" as const,
        unit: "units",
        decimalPlaces: 0,
        baseline: 100,
        target: 200,
      };

    case "decrease":
      return {
        type: "numerical" as const,
        mode: "decrease" as const,
        unit: "units",
        decimalPlaces: 0,
        baseline: 200,
        target: 100,
      };

    case "accumulate":
      return {
        type: "numerical" as const,
        mode: "accumulate" as const,
        unit: "units",
        decimalPlaces: 0,
        startingValue: 0,
        target: 100,
      };

    case "percentage":
      return {
        type: "percentage" as const,
        startingPercentage: 0,
      };
  }
}

function createSecondaryState(
  mode: SecondaryMode,
  progress: number,
) {
  switch (mode) {
    case "increase":
      return {
        type: "numerical" as const,
        mode: "increase" as const,
        currentValue: 100 + progress,
      };

    case "decrease":
      return {
        type: "numerical" as const,
        mode: "decrease" as const,
        currentValue: 200 - progress,
      };

    case "accumulate":
      return {
        type: "numerical" as const,
        mode: "accumulate" as const,
        currentValue: progress,
      };

    case "percentage":
      return {
        type: "percentage" as const,
        currentPercentage: progress * 100,
      };
  }
}

function createConfiguration(
  weightingMode: WeightingMode = "equal",
  secondaryMode: SecondaryMode = "percentage",
  milestoneWeight = 5000,
) {
  return {
    type: "hybrid" as const,

    milestoneComponent: {
      type: "milestone" as const,
      weightingMode,
    },

    secondaryComponent:
      createSecondaryConfiguration(
        secondaryMode,
      ),

    milestoneWeight,
    secondaryWeight: 10_000 - milestoneWeight,
  };
}

function createState(
  weightingMode: WeightingMode = "equal",
  secondaryMode: SecondaryMode = "percentage",
  milestoneProgress = 50,
  secondaryProgress = 50,
) {
  return {
    type: "hybrid" as const,

    milestoneComponent: {
      type: "milestone" as const,
      applicableMilestoneCount: 100,
      completedMilestoneCount: milestoneProgress,

      completedWeight:
        weightingMode === "custom"
          ? milestoneProgress * 100
          : null,
    },

    secondaryComponent:
      createSecondaryState(
        secondaryMode,
        secondaryProgress,
      ),
  };
}

function availableProgress(
  percentage: number,
  targetReached = false,
) {
  return {
    status: "available",
    rawPercentage: percentage,
    displayPercentage: percentage,
    targetReached,
    targetExceeded: false,
  };
}

function unavailableProgress() {
  return {
    status: "unavailable",
    reason: "missing_component",
    rawPercentage: null,
    displayPercentage: null,
    targetReached: null,
    targetExceeded: null,
  };
}

function invalidProgress(
  errorCode: string,
) {
  return {
    status: "invalid",
    errorCode,
    rawPercentage: null,
    displayPercentage: null,
    targetReached: null,
    targetExceeded: null,
  };
}

const COMPONENT_COMBINATIONS =
  WEIGHTING_MODES.flatMap(
    (weightingMode) =>
      SECONDARY_MODES.map(
        (secondaryMode) =>
          [
            weightingMode,
            secondaryMode,
          ] as const,
      ),
  );

/* =========================================================
   Supported component combinations
   ========================================================= */

describe.each(COMPONENT_COMBINATIONS)(
  "hybrid %s milestones with %s measurements",
  (weightingMode, secondaryMode) => {
    it.each([
      [0, 0, 0, false],
      [25, 25, 25, false],
      [50, 50, 50, false],
      [75, 75, 75, false],
      [100, 100, 100, true],
      [100, 0, 50, false],
      [0, 100, 50, false],
      [100, 50, 75, false],
      [50, 100, 75, false],
      [25, 75, 50, false],
      [75, 25, 50, false],
    ] as const)(
      "combines %i%% milestones and %i%% secondary progress",
      (
        milestoneProgress,
        secondaryProgress,
        expected,
        reached,
      ) => {
        expect(
          calculateGoalHybridProgress(
            createConfiguration(
              weightingMode,
              secondaryMode,
            ),
            createState(
              weightingMode,
              secondaryMode,
              milestoneProgress,
              secondaryProgress,
            ),
          ),
        ).toEqual(
          availableProgress(
            expected,
            reached,
          ),
        );
      },
    );
  },
);

/* =========================================================
   Unequal component weights
   ========================================================= */

describe("hybrid component weighting", () => {
  it.each([
    [6000, 75, 50, 65],
    [4000, 75, 50, 60],
    [8000, 100, 0, 80],
    [2000, 100, 0, 20],
    [8000, 0, 100, 20],
    [2000, 0, 100, 80],
    [1, 100, 0, 0.01],
    [9999, 100, 0, 99.99],
    [1, 0, 100, 99.99],
    [9999, 0, 100, 0.01],
  ])(
    "supports milestone weight %i",
    (
      weight,
      milestoneProgress,
      secondaryProgress,
      expected,
    ) => {
      expect(
        calculateGoalHybridProgress(
          createConfiguration(
            "equal",
            "percentage",
            weight,
          ),
          createState(
            "equal",
            "percentage",
            milestoneProgress,
            secondaryProgress,
          ),
        ),
      ).toEqual(
        availableProgress(expected),
      );
    },
  );

  it("uses completed custom weight rather than milestone count", () => {
    const configuration =
      createConfiguration(
        "custom",
        "percentage",
        6000,
      );

    const state = {
      ...createState(
        "custom",
        "percentage",
        50,
        50,
      ),

      milestoneComponent: {
        type: "milestone",
        applicableMilestoneCount: 4,
        completedMilestoneCount: 1,
        completedWeight: 7500,
      },
    };

    expect(
      calculateGoalHybridProgress(
        configuration,
        state,
      ),
    ).toEqual(
      availableProgress(65),
    );
  });
});

/* =========================================================
   Regression and overachievement
   ========================================================= */

describe("hybrid component bounding", () => {
  it.each([
    "increase",
    "decrease",
    "accumulate",
  ] as const)(
    "prevents %s overachievement from compensating for milestones",
    (mode) => {
      expect(
        calculateGoalHybridProgress(
          createConfiguration(
            "equal",
            mode,
          ),
          createState(
            "equal",
            mode,
            50,
            150,
          ),
        ),
      ).toEqual(
        availableProgress(75),
      );
    },
  );

  it.each([
    "increase",
    "decrease",
  ] as const)(
    "prevents %s regression from subtracting milestone progress",
    (mode) => {
      expect(
        calculateGoalHybridProgress(
          createConfiguration(
            "equal",
            mode,
          ),
          createState(
            "equal",
            mode,
            50,
            -50,
          ),
        ),
      ).toEqual(
        availableProgress(25),
      );
    },
  );

  it.each([
    "increase",
    "decrease",
    "accumulate",
  ] as const)(
    "caps completed hybrid %s progress at 100%",
    (mode) => {
      expect(
        calculateGoalHybridProgress(
          createConfiguration(
            "equal",
            mode,
          ),
          createState(
            "equal",
            mode,
            100,
            200,
          ),
        ),
      ).toEqual(
        availableProgress(100, true),
      );
    },
  );

  it("supports regression after previous achievement", () => {
    const configuration =
      createConfiguration(
        "equal",
        "increase",
      );

    expect(
      calculateGoalHybridProgress(
        configuration,
        createState(
          "equal",
          "increase",
          100,
          100,
        ),
      ),
    ).toEqual(
      availableProgress(100, true),
    );

    expect(
      calculateGoalHybridProgress(
        configuration,
        createState(
          "equal",
          "increase",
          100,
          80,
        ),
      ),
    ).toEqual(
      availableProgress(90),
    );
  });
});

/* =========================================================
   Component availability
   ========================================================= */

describe.each(COMPONENT_COMBINATIONS)(
  "hybrid availability for %s and %s",
  (weightingMode, secondaryMode) => {
    it.each([0, 50, 100])(
      "reports unavailable progress with empty milestones and %i%% secondary progress",
      (secondaryProgress) => {
        const configuration =
          createConfiguration(
            weightingMode,
            secondaryMode,
          );

        const state = {
          ...createState(
            weightingMode,
            secondaryMode,
            0,
            secondaryProgress,
          ),

          milestoneComponent: {
            type: "milestone",
            applicableMilestoneCount: 0,
            completedMilestoneCount: 0,
            completedWeight: null,
          },
        };

        expect(
          calculateGoalHybridProgress(
            configuration,
            state,
          ),
        ).toEqual(
          unavailableProgress(),
        );
      },
    );
  },
);

/* =========================================================
   Configuration validation
   ========================================================= */

describe("hybrid configuration validation", () => {
  const validState = createState();

  it.each([
    null,
    undefined,
    false,
    42,
    "hybrid",
    {},
  ])(
    "rejects malformed configuration %#",
    (configuration) => {
      expect(
        calculateGoalHybridProgress(
          configuration,
          validState,
        ),
      ).toEqual(
        invalidProgress(
          "invalid_configuration",
        ),
      );
    },
  );

  it.each([
    [0, 10000],
    [10000, 0],
    [-1, 10001],
    [5000, 4999],
    [5000, 5001],
    [5000.5, 4999.5],
    [NaN, 5000],
    [Infinity, 5000],
  ])(
    "rejects invalid component weights %s and %s",
    (milestoneWeight, secondaryWeight) => {
      expect(
        calculateGoalHybridProgress(
          {
            ...createConfiguration(),
            milestoneWeight,
            secondaryWeight,
          },
          validState,
        ),
      ).toEqual(
        invalidProgress(
          "invalid_configuration",
        ),
      );
    },
  );

  it.each([
    {
      type: "completion",
    },
    {
      type: "qualitative",
    },
    {
      type: "milestone",
      weightingMode: "equal",
    },
    {
      type: "numerical",
      mode: "maintain_range",
      unit: "units",
      decimalPlaces: 0,
      minimum: 10,
      maximum: 20,
      assessmentFrequency: "daily",
    },
    null,
    undefined,
  ])(
    "rejects unsupported secondary configuration %#",
    (secondaryComponent) => {
      expect(
        calculateGoalHybridProgress(
          {
            ...createConfiguration(),
            secondaryComponent,
          },
          validState,
        ),
      ).toEqual(
        invalidProgress(
          "invalid_configuration",
        ),
      );
    },
  );

  it("rejects unexpected configuration fields", () => {
    expect(
      calculateGoalHybridProgress(
        {
          ...createConfiguration(),
          unexpected: true,
        },
        validState,
      ),
    ).toEqual(
      invalidProgress(
        "invalid_configuration",
      ),
    );
  });

  it("rejects invalid nested milestone configuration", () => {
    expect(
      calculateGoalHybridProgress(
        {
          ...createConfiguration(),

          milestoneComponent: {
            type: "milestone",
            weightingMode: "unknown",
          },
        },
        validState,
      ),
    ).toEqual(
      invalidProgress(
        "invalid_configuration",
      ),
    );
  });
});

/* =========================================================
   Measurement state validation
   ========================================================= */

describe("hybrid measurement state validation", () => {
  const configuration =
    createConfiguration();

  it.each([
    null,
    undefined,
    false,
    42,
    "hybrid",
    {},
  ])(
    "rejects malformed state %#",
    (state) => {
      expect(
        calculateGoalHybridProgress(
          configuration,
          state,
        ),
      ).toEqual(
        invalidProgress(
          "invalid_measurement_state",
        ),
      );
    },
  );

  it.each([
    -1,
    10001,
    1.5,
    NaN,
    Infinity,
  ])(
    "rejects invalid nested percentage %s",
    (currentPercentage) => {
      expect(
        calculateGoalHybridProgress(
          configuration,
          {
            ...createState(),

            secondaryComponent: {
              type: "percentage",
              currentPercentage,
            },
          },
        ),
      ).toEqual(
        invalidProgress(
          "invalid_measurement_state",
        ),
      );
    },
  );

  it("rejects impossible milestone completion counts", () => {
    expect(
      calculateGoalHybridProgress(
        configuration,
        {
          ...createState(),

          milestoneComponent: {
            type: "milestone",
            applicableMilestoneCount: 4,
            completedMilestoneCount: 5,
            completedWeight: null,
          },
        },
      ),
    ).toEqual(
      invalidProgress(
        "invalid_measurement_state",
      ),
    );
  });

  it("rejects missing milestone state", () => {
    expect(
      calculateGoalHybridProgress(
        configuration,
        {
          ...createState(),
          milestoneComponent: undefined,
        },
      ),
    ).toEqual(
      invalidProgress(
        "invalid_measurement_state",
      ),
    );
  });

  it("rejects missing secondary state", () => {
    expect(
      calculateGoalHybridProgress(
        configuration,
        {
          ...createState(),
          secondaryComponent: undefined,
        },
      ),
    ).toEqual(
      invalidProgress(
        "invalid_measurement_state",
      ),
    );
  });

  it("rejects unexpected state fields", () => {
    expect(
      calculateGoalHybridProgress(
        configuration,
        {
          ...createState(),
          unexpected: true,
        },
      ),
    ).toEqual(
      invalidProgress(
        "invalid_measurement_state",
      ),
    );
  });
});

/* =========================================================
   Compatibility validation
   ========================================================= */

describe("hybrid component compatibility", () => {
  it("rejects equal configuration with custom state", () => {
    expect(
      calculateGoalHybridProgress(
        createConfiguration("equal"),
        createState("custom"),
      ),
    ).toEqual(
      invalidProgress(
        "incompatible_measurement",
      ),
    );
  });

  it("rejects custom configuration with equal state", () => {
    expect(
      calculateGoalHybridProgress(
        createConfiguration("custom"),
        createState("equal"),
      ),
    ).toEqual(
      invalidProgress(
        "incompatible_measurement",
      ),
    );
  });

  it.each(
    SECONDARY_MODES.flatMap(
      (configurationMode) =>
        SECONDARY_MODES
          .filter(
            (stateMode) =>
              stateMode !== configurationMode,
          )
          .map(
            (stateMode) =>
              [
                configurationMode,
                stateMode,
              ] as const,
          ),
    ),
  )(
    "rejects %s configuration with %s state",
    (configurationMode, stateMode) => {
      expect(
        calculateGoalHybridProgress(
          createConfiguration(
            "equal",
            configurationMode,
          ),
          createState(
            "equal",
            stateMode,
          ),
        ),
      ).toEqual(
        invalidProgress(
          "incompatible_measurement",
        ),
      );
    },
  );
});

/* =========================================================
   Validation precedence
   ========================================================= */

describe("hybrid validation precedence", () => {
  it("validates configuration before state", () => {
    expect(
      calculateGoalHybridProgress(
        null,
        null,
      ),
    ).toEqual(
      invalidProgress(
        "invalid_configuration",
      ),
    );
  });

  it("validates state before compatibility", () => {
    expect(
      calculateGoalHybridProgress(
        createConfiguration("custom"),
        {
          ...createState("equal"),
          secondaryComponent: null,
        },
      ),
    ).toEqual(
      invalidProgress(
        "invalid_measurement_state",
      ),
    );
  });

  it("validates compatibility before availability", () => {
    expect(
      calculateGoalHybridProgress(
        createConfiguration(
          "equal",
          "increase",
        ),
        {
          ...createState(
            "equal",
            "percentage",
          ),

          milestoneComponent: {
            type: "milestone",
            applicableMilestoneCount: 0,
            completedMilestoneCount: 0,
            completedWeight: null,
          },
        },
      ),
    ).toEqual(
      invalidProgress(
        "incompatible_measurement",
      ),
    );
  });
});

/* =========================================================
   Exact fractional progress
   ========================================================= */

describe("hybrid fractional precision", () => {
  it("combines fractional milestone progress without premature rounding", () => {
    const configuration =
      createConfiguration(
        "equal",
        "percentage",
      );

    const state = {
      ...createState(
        "equal",
        "percentage",
        0,
        50,
      ),

      milestoneComponent: {
        type: "milestone",
        applicableMilestoneCount: 3,
        completedMilestoneCount: 1,
        completedWeight: null,
      },
    };

    const result =
      calculateGoalHybridProgress(
        configuration,
        state,
      );

    expect(result.status).toBe("available");

    expect(result.rawPercentage)
      .toBeCloseTo(125 / 3, 12);

    expect(result.displayPercentage)
      .toBeCloseTo(125 / 3, 12);

    expect(result.targetReached).toBe(false);
  });

  it("combines fractional numerical and milestone ratios", () => {
    const configuration = {
      ...createConfiguration(
        "equal",
        "increase",
        6000,
      ),

      secondaryComponent: {
        type: "numerical",
        mode: "increase",
        unit: "units",
        decimalPlaces: 0,
        baseline: 0,
        target: 7,
      },
    };

    const state = {
      type: "hybrid",

      milestoneComponent: {
        type: "milestone",
        applicableMilestoneCount: 3,
        completedMilestoneCount: 1,
        completedWeight: null,
      },

      secondaryComponent: {
        type: "numerical",
        mode: "increase",
        currentValue: 2,
      },
    };

    const result =
      calculateGoalHybridProgress(
        configuration,
        state,
      );

    expect(result.status).toBe("available");

    expect(result.rawPercentage)
      .toBeCloseTo(220 / 7, 12);

    expect(result.targetReached).toBe(false);
  });

  it("does not mistake near-complete progress for achievement", () => {
    const result =
      calculateGoalHybridProgress(
        createConfiguration(
          "custom",
          "percentage",
          1,
        ),
        {
          ...createState(
            "custom",
            "percentage",
            99,
            100,
          ),

          milestoneComponent: {
            type: "milestone",
            applicableMilestoneCount: 2,
            completedMilestoneCount: 1,
            completedWeight: 9999,
          },
        },
      );

    expect(result.status).toBe("available");

    expect(result.rawPercentage)
      .toBeCloseTo(99.999999, 12);

    expect(result.targetReached).toBe(false);
    expect(result.targetExceeded).toBe(false);
  });
});

/* =========================================================
   Standalone calculator consistency
   ========================================================= */

describe.each(COMPONENT_COMBINATIONS)(
  "standalone consistency for %s and %s",
  (weightingMode, secondaryMode) => {
    it("matches the weighted standalone component results", () => {
      const configuration =
        createConfiguration(
          weightingMode,
          secondaryMode,
          6000,
        );

      const state =
        createState(
          weightingMode,
          secondaryMode,
          75,
          50,
        );

      const milestone =
        calculateGoalMilestoneProgress(
          configuration.milestoneComponent,
          state.milestoneComponent,
        );

      const secondary =
        secondaryMode === "percentage"
          ? calculateGoalPercentageProgress(
              configuration.secondaryComponent,
              state.secondaryComponent,
            )
          : calculateGoalNumericalProgress(
              configuration.secondaryComponent,
              state.secondaryComponent,
            );

      expect(milestone.status)
        .toBe("available");

      expect(secondary.status)
        .toBe("available");

      expect(milestone.displayPercentage)
        .toBe(75);

      expect(secondary.displayPercentage)
        .toBe(50);

      expect(
        calculateGoalHybridProgress(
          configuration,
          state,
        ),
      ).toEqual(
        availableProgress(65),
      );
    });
  },
);

/* =========================================================
   Immutability and determinism
   ========================================================= */

describe("hybrid calculation purity", () => {
  it("preserves deeply frozen inputs", () => {
    const configuration =
      createConfiguration(
        "custom",
        "increase",
      );

    const state =
      createState(
        "custom",
        "increase",
        75,
        50,
      );

    const originalConfiguration =
      structuredClone(configuration);

    const originalState =
      structuredClone(state);

    Object.freeze(
      configuration.milestoneComponent,
    );

    Object.freeze(
      configuration.secondaryComponent,
    );

    Object.freeze(configuration);

    Object.freeze(
      state.milestoneComponent,
    );

    Object.freeze(
      state.secondaryComponent,
    );

    Object.freeze(state);

    expect(
      calculateGoalHybridProgress(
        configuration,
        state,
      ),
    ).toEqual(
      availableProgress(62.5),
    );

    expect(configuration)
      .toEqual(originalConfiguration);

    expect(state)
      .toEqual(originalState);
  });

  it("produces deterministic and independent results", () => {
    const configuration =
      createConfiguration();

    const state = createState();

    const first =
      calculateGoalHybridProgress(
        configuration,
        state,
      );

    const second =
      calculateGoalHybridProgress(
        configuration,
        state,
      );

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
  });

  it("does not produce negative zero", () => {
    const result =
      calculateGoalHybridProgress(
        createConfiguration(),
        createState(
          "equal",
          "percentage",
          0,
          0,
        ),
      );

    expect(result.rawPercentage).toBe(0);
    expect(result.displayPercentage).toBe(0);

    expect(
      Object.is(result.rawPercentage, -0),
    ).toBe(false);

    expect(
      Object.is(result.displayPercentage, -0),
    ).toBe(false);
  });
});

/* =========================================================
   Exhaustive component weight verification
   ========================================================= */

describe("exhaustive hybrid component weights", () => {
  it("supports every valid positive basis-point weight allocation", () => {
    for (
      let weight = 1;
      weight < 10_000;
      weight++
    ) {
      const configuration =
        createConfiguration(
          "equal",
          "percentage",
          weight,
        );

      const milestoneOnly =
        calculateGoalHybridProgress(
          configuration,
          createState(
            "equal",
            "percentage",
            100,
            0,
          ),
        );

      const secondaryOnly =
        calculateGoalHybridProgress(
          configuration,
          createState(
            "equal",
            "percentage",
            0,
            100,
          ),
        );

      expect(milestoneOnly).toEqual(
        availableProgress(weight / 100),
      );

      expect(secondaryOnly).toEqual(
        availableProgress(
          (10_000 - weight) / 100,
        ),
      );
    }
  }, 30_000);
});

/* =========================================================
   Exhaustive component progress verification
   ========================================================= */

describe("exhaustive hybrid component progress", () => {
  it.each(WEIGHTING_MODES)(
    "verifies all integer progress combinations for %s milestones",
    (weightingMode) => {
      const configuration =
        createConfiguration(
          weightingMode,
          "percentage",
        );

      for (
        let milestone = 0;
        milestone <= 100;
        milestone++
      ) {
        for (
          let secondary = 0;
          secondary <= 100;
          secondary++
        ) {
          const result =
            calculateGoalHybridProgress(
              configuration,
              createState(
                weightingMode,
                "percentage",
                milestone,
                secondary,
              ),
            );

          expect(result).toEqual(
            availableProgress(
              (milestone + secondary) / 2,
              milestone === 100 &&
                secondary === 100,
            ),
          );
        }
      }
    },
    30_000,
  );
});