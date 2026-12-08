import {
  initializeGoalMeasurement,
} from "./goalMeasurementInitialization";

import {
  describe,
  expect,
  it,
} from "vitest";

import {
  calculateGoalMilestoneProgress,
} from "./goalMilestoneProgress";

/* =========================================================
   Test fixtures
   ========================================================= */

type WeightingMode = "equal" | "custom";

function createConfiguration(
  weightingMode: WeightingMode = "equal",
) {
  return {
    type: "milestone" as const,
    weightingMode,
  };
}

function createState(
  applicableMilestoneCount: number,
  completedMilestoneCount: number,
  completedWeight: number | null = null,
) {
  return {
    type: "milestone" as const,
    applicableMilestoneCount,
    completedMilestoneCount,
    completedWeight,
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
    reason: "no_applicable_milestones",
    rawPercentage: null,
    displayPercentage: null,
    targetReached: null,
    targetExceeded: null,
  };
}

function invalidProgress(errorCode: string) {
  return {
    status: "invalid",
    errorCode,
    rawPercentage: null,
    displayPercentage: null,
    targetReached: null,
    targetExceeded: null,
  };
}

/* =========================================================
   Equal-weight progress
   ========================================================= */

describe("equal-weight milestone progress", () => {
  const configuration = createConfiguration("equal");

  it.each([
    [4, 0, 0, false],
    [4, 1, 25, false],
    [4, 2, 50, false],
    [4, 3, 75, false],
    [4, 4, 100, true],
    [1, 0, 0, false],
    [1, 1, 100, true],
    [10, 1, 10, false],
    [10, 9, 90, false],
    [100, 99, 99, false],
    [100, 100, 100, true],
  ] as const)(
    "calculates progress for %i applicable and %i completed milestones",
    (
      applicable,
      completed,
      percentage,
      reached,
    ) => {
      expect(
        calculateGoalMilestoneProgress(
          configuration,
          createState(applicable, completed),
        ),
      ).toEqual(
        availableProgress(percentage, reached),
      );
    },
  );

  it("supports fractional percentages", () => {
    const result =
      calculateGoalMilestoneProgress(
        configuration,
        createState(3, 1),
      );

    expect(result.status).toBe("available");

    expect(result.rawPercentage).toBeCloseTo(
      100 / 3,
      12,
    );

    expect(result.displayPercentage).toBeCloseTo(
      100 / 3,
      12,
    );

    expect(result.targetReached).toBe(false);
    expect(result.targetExceeded).toBe(false);
  });

  it("does not round partial completion to a reached target", () => {
    const result =
      calculateGoalMilestoneProgress(
        configuration,
        createState(10_000, 9_999),
      );

    expect(result).toEqual(
      availableProgress(99.99, false),
    );
  });

  it("supports progress regression", () => {
    const before =
      calculateGoalMilestoneProgress(
        configuration,
        createState(4, 4),
      );

    const after =
      calculateGoalMilestoneProgress(
        configuration,
        createState(4, 3),
      );

    expect(before).toEqual(
      availableProgress(100, true),
    );

    expect(after).toEqual(
      availableProgress(75, false),
    );
  });

  it("recalculates progress when applicability changes", () => {
    const before =
      calculateGoalMilestoneProgress(
        configuration,
        createState(4, 2),
      );

    const after =
      calculateGoalMilestoneProgress(
        configuration,
        createState(5, 2),
      );

    expect(before).toEqual(
      availableProgress(50),
    );

    expect(after).toEqual(
      availableProgress(40),
    );
  });
});

/* =========================================================
   Custom-weight progress
   ========================================================= */

describe("custom-weight milestone progress", () => {
  const configuration = createConfiguration("custom");

  it.each([
    [5, 0, 0, 0, false],
    [5, 1, 1, 0.01, false],
    [5, 1, 1000, 10, false],
    [5, 2, 2500, 25, false],
    [5, 2, 7500, 75, false],
    [5, 3, 3333, 33.33, false],
    [5, 4, 9999, 99.99, false],
    [5, 5, 10000, 100, true],
    [1, 0, 0, 0, false],
    [1, 1, 10000, 100, true],
  ] as const)(
    "calculates %i applicable, %i completed and %i completed weight",
    (
      applicable,
      completed,
      weight,
      percentage,
      reached,
    ) => {
      expect(
        calculateGoalMilestoneProgress(
          configuration,
          createState(
            applicable,
            completed,
            weight,
          ),
        ),
      ).toEqual(
        availableProgress(percentage, reached),
      );
    },
  );

  it("uses completed weight rather than completed count", () => {
    const first =
      calculateGoalMilestoneProgress(
        configuration,
        createState(5, 2, 1000),
      );

    const second =
      calculateGoalMilestoneProgress(
        configuration,
        createState(5, 2, 9000),
      );

    expect(first).toEqual(
      availableProgress(10),
    );

    expect(second).toEqual(
      availableProgress(90),
    );
  });

  it("supports different completed counts with identical progress", () => {
    const first =
      calculateGoalMilestoneProgress(
        configuration,
        createState(5, 1, 5000),
      );

    const second =
      calculateGoalMilestoneProgress(
        configuration,
        createState(5, 4, 5000),
      );

    expect(first).toEqual(
      availableProgress(50),
    );

    expect(second).toEqual(first);
  });

  it("supports regression after milestone completion is reversed", () => {
    const before =
      calculateGoalMilestoneProgress(
        configuration,
        createState(4, 4, 10000),
      );

    const after =
      calculateGoalMilestoneProgress(
        configuration,
        createState(4, 3, 6500),
      );

    expect(before).toEqual(
      availableProgress(100, true),
    );

    expect(after).toEqual(
      availableProgress(65, false),
    );
  });

  it("recalculates progress after aggregate weights change", () => {
    const before =
      calculateGoalMilestoneProgress(
        configuration,
        createState(4, 2, 5000),
      );

    const after =
      calculateGoalMilestoneProgress(
        configuration,
        createState(4, 2, 3500),
      );

    expect(before).toEqual(
      availableProgress(50),
    );

    expect(after).toEqual(
      availableProgress(35),
    );
  });
});

/* =========================================================
   Empty milestone collections
   ========================================================= */

describe("empty milestone collections", () => {
  it.each([
    "equal",
    "custom",
  ] as const)(
    "reports unavailable progress for empty %s collections",
    (weightingMode) => {
      expect(
        calculateGoalMilestoneProgress(
          createConfiguration(weightingMode),
          createState(0, 0),
        ),
      ).toEqual(
        unavailableProgress(),
      );
    },
  );

  it.each([
    "equal",
    "custom",
  ] as const)(
    "distinguishes empty and incomplete %s collections",
    (weightingMode) => {
      const configuration =
        createConfiguration(weightingMode);

      const empty =
        calculateGoalMilestoneProgress(
          configuration,
          createState(0, 0),
        );

      const incomplete =
        calculateGoalMilestoneProgress(
          configuration,
          createState(
            1,
            0,
            weightingMode === "custom"
              ? 0
              : null,
          ),
        );

      expect(empty).toEqual(
        unavailableProgress(),
      );

      expect(incomplete).toEqual(
        availableProgress(0),
      );
    },
  );
});

/* =========================================================
   Configuration validation
   ========================================================= */

describe("milestone configuration validation", () => {
  const state = createState(4, 2);

  it.each([
    null,
    undefined,
    true,
    false,
    42,
    "milestone",
    [],
    {},
    { type: "completion" },
    { type: "milestone" },
    {
      type: "milestone",
      weightingMode: null,
    },
    {
      type: "milestone",
      weightingMode: "weighted",
    },
    {
      type: "milestone",
      weightingMode: "EQUAL",
    },
    {
      type: "milestone",
      weightingMode: 1,
    },
    {
      type: "milestone",
      weightingMode: "equal",
      unexpected: true,
    },
  ])(
    "rejects invalid configuration %#",
    (configuration) => {
      expect(
        calculateGoalMilestoneProgress(
          configuration,
          state,
        ),
      ).toEqual(
        invalidProgress(
          "invalid_configuration",
        ),
      );
    },
  );
});

/* =========================================================
   Measurement state validation
   ========================================================= */

describe("milestone measurement state validation", () => {
  const configuration =
    createConfiguration("equal");

  it.each([
    null,
    undefined,
    true,
    false,
    42,
    "milestone",
    [],
    {},
    { type: "completion" },
    { type: "milestone" },

    createState(-1, 0),
    createState(4, -1),
    createState(4, 5),
    createState(0, 1),

    createState(1.5, 0),
    createState(4, 1.5),

    createState(NaN, 0),
    createState(4, NaN),
    createState(Infinity, 0),
    createState(4, Infinity),

    createState(
      Number.MAX_SAFE_INTEGER + 1,
      0,
    ),

    createState(4, 2, -1),
    createState(4, 2, 10001),
    createState(4, 2, 12.5),
    createState(4, 2, NaN),
    createState(4, 2, Infinity),

    createState(0, 0, 0),
    createState(0, 0, 10000),

    {
      ...createState(4, 2),
      completedWeight: undefined,
    },
    {
      ...createState(4, 2),
      applicableMilestoneCount: "4",
    },
    {
      ...createState(4, 2),
      completedMilestoneCount: "2",
    },
    {
      ...createState(4, 2),
      completedWeight: "5000",
    },
    {
      ...createState(4, 2),
      unexpected: true,
    },
  ])(
    "rejects invalid measurement state %#",
    (state) => {
      expect(
        calculateGoalMilestoneProgress(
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
    createState(4, 0, 1),
    createState(4, 0, 5000),
    createState(4, 1, 0),
    createState(4, 3, 0),
    createState(4, 4, 9999),
    createState(4, 4, 5000),
    createState(4, 4, 0),
    createState(4, 3, 10000),
    createState(4, 1, 10000),
  ])(
    "rejects inconsistent weighted state %#",
    (state) => {
      expect(
        calculateGoalMilestoneProgress(
          createConfiguration("custom"),
          state,
        ),
      ).toEqual(
        invalidProgress(
          "invalid_measurement_state",
        ),
      );
    },
  );
});

/* =========================================================
   Configuration and state compatibility
   ========================================================= */

describe("milestone measurement compatibility", () => {
  it.each([
    createState(4, 0, 0),
    createState(4, 2, 5000),
    createState(4, 4, 10000),
  ])(
    "rejects weighted state for equal configuration %#",
    (state) => {
      expect(
        calculateGoalMilestoneProgress(
          createConfiguration("equal"),
          state,
        ),
      ).toEqual(
        invalidProgress(
          "incompatible_measurement",
        ),
      );
    },
  );

  it.each([
    createState(4, 0),
    createState(4, 2),
    createState(4, 4),
  ])(
    "rejects missing weight for custom configuration %#",
    (state) => {
      expect(
        calculateGoalMilestoneProgress(
          createConfiguration("custom"),
          state,
        ),
      ).toEqual(
        invalidProgress(
          "incompatible_measurement",
        ),
      );
    },
  );

  it("accepts empty state for either weighting mode", () => {
    const state = createState(0, 0);

    expect(
      calculateGoalMilestoneProgress(
        createConfiguration("equal"),
        state,
      ),
    ).toEqual(unavailableProgress());

    expect(
      calculateGoalMilestoneProgress(
        createConfiguration("custom"),
        state,
      ),
    ).toEqual(unavailableProgress());
  });
});

/* =========================================================
   Validation precedence
   ========================================================= */

describe("milestone validation precedence", () => {
  it("prioritizes invalid configuration over invalid state", () => {
    expect(
      calculateGoalMilestoneProgress(
        null,
        null,
      ),
    ).toEqual(
      invalidProgress(
        "invalid_configuration",
      ),
    );
  });

  it("prioritizes invalid configuration over empty state", () => {
    expect(
      calculateGoalMilestoneProgress(
        {},
        createState(0, 0),
      ),
    ).toEqual(
      invalidProgress(
        "invalid_configuration",
      ),
    );
  });

  it("prioritizes invalid state over weighting incompatibility", () => {
    expect(
      calculateGoalMilestoneProgress(
        createConfiguration("equal"),
        createState(4, 5, 5000),
      ),
    ).toEqual(
      invalidProgress(
        "invalid_measurement_state",
      ),
    );
  });

  it("does not treat malformed empty state as unavailable", () => {
    expect(
      calculateGoalMilestoneProgress(
        createConfiguration("custom"),
        createState(0, 0, 0),
      ),
    ).toEqual(
      invalidProgress(
        "invalid_measurement_state",
      ),
    );
  });
});

/* =========================================================
   Immutability and determinism
   ========================================================= */

describe("milestone calculation immutability", () => {
  it.each([
    "equal",
    "custom",
  ] as const)(
    "does not mutate %s configuration or state",
    (weightingMode) => {
      const configuration = Object.freeze(
        createConfiguration(weightingMode),
      );

      const state = Object.freeze(
        createState(
          4,
          2,
          weightingMode === "custom"
            ? 5000
            : null,
        ),
      );

      const originalConfiguration =
        structuredClone(configuration);

      const originalState =
        structuredClone(state);

      expect(
        calculateGoalMilestoneProgress(
          configuration,
          state,
        ),
      ).toEqual(
        availableProgress(50),
      );

      expect(configuration).toEqual(
        originalConfiguration,
      );

      expect(state).toEqual(originalState);
    },
  );

  it("produces deterministic results", () => {
    const configuration =
      createConfiguration("custom");

    const state =
      createState(5, 2, 3333);

    const first =
      calculateGoalMilestoneProgress(
        configuration,
        state,
      );

    for (let index = 0; index < 100; index++) {
      expect(
        calculateGoalMilestoneProgress(
          configuration,
          state,
        ),
      ).toEqual(first);
    }
  });

  it("returns independent result objects", () => {
    const configuration =
      createConfiguration("equal");

    const state = createState(4, 2);

    const first =
      calculateGoalMilestoneProgress(
        configuration,
        state,
      );

    const second =
      calculateGoalMilestoneProgress(
        configuration,
        state,
      );

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
  });

  it("does not retain state between calculations", () => {
    const configuration =
      createConfiguration("equal");

    const first =
      calculateGoalMilestoneProgress(
        configuration,
        createState(4, 1),
      );

    const second =
      calculateGoalMilestoneProgress(
        configuration,
        createState(4, 4),
      );

    const third =
      calculateGoalMilestoneProgress(
        configuration,
        createState(0, 0),
      );

    expect(first).toEqual(
      availableProgress(25),
    );

    expect(second).toEqual(
      availableProgress(100, true),
    );

    expect(third).toEqual(
      unavailableProgress(),
    );
  });

  it.each([
    "equal",
    "custom",
  ] as const)(
    "does not produce negative zero for %s progress",
    (weightingMode) => {
      const result =
        calculateGoalMilestoneProgress(
          createConfiguration(weightingMode),
          createState(
            4,
            -0,
            weightingMode === "custom"
              ? -0
              : null,
          ),
        );

      expect(result).toEqual(
        availableProgress(0),
      );

      expect(
        Object.is(result.rawPercentage, -0),
      ).toBe(false);

      expect(
        Object.is(result.displayPercentage, -0),
      ).toBe(false);
    },
  );
});

/* =========================================================
   Exhaustive equal-weight verification
   ========================================================= */

describe("exhaustive equal-weight verification", () => {
  const configuration =
    createConfiguration("equal");

  it("calculates every valid count combination through 100 applicable milestones", () => {
    for (
      let applicable = 1;
      applicable <= 100;
      applicable++
    ) {
      for (
        let completed = 0;
        completed <= applicable;
        completed++
      ) {
        const result =
          calculateGoalMilestoneProgress(
            configuration,
            createState(
              applicable,
              completed,
            ),
          );

        expect(result.status).toBe("available");

        expect(
          result.rawPercentage,
        ).toBeCloseTo(
          (completed * 100) / applicable,
          12,
        );

        expect(
          result.displayPercentage,
        ).toBe(result.rawPercentage);

        expect(result.targetReached).toBe(
          completed === applicable,
        );

        expect(result.targetExceeded).toBe(false);
      }
    }
  });

  it("is monotonically increasing for every fixed applicable count through 100", () => {
    for (
      let applicable = 1;
      applicable <= 100;
      applicable++
    ) {
      let previous = -1;

      for (
        let completed = 0;
        completed <= applicable;
        completed++
      ) {
        const result =
          calculateGoalMilestoneProgress(
            configuration,
            createState(
              applicable,
              completed,
            ),
          );

        expect(result.status).toBe("available");

        if (
          result.status !== "available" ||
          result.rawPercentage === null
        ) {
          throw new Error(
            "Expected available milestone progress.",
          );
        }

        expect(
          result.rawPercentage,
        ).toBeGreaterThan(previous);

        previous = result.rawPercentage;
      }

      expect(previous).toBe(100);
    }
  });
});

/* =========================================================
   Exhaustive custom-weight verification
   ========================================================= */

describe("exhaustive custom-weight verification", () => {
  const configuration =
    createConfiguration("custom");

  it("calculates every valid basis-point progress value", () => {
    for (
      let weight = 0;
      weight <= 10_000;
      weight++
    ) {
      const completed =
        weight === 0
          ? 0
          : weight === 10_000
            ? 2
            : 1;

      const result =
        calculateGoalMilestoneProgress(
          configuration,
          createState(
            2,
            completed,
            weight,
          ),
        );

      expect(result).toEqual(
        availableProgress(
          weight / 100,
          weight === 10_000,
        ),
      );
    }
  });

  it("is monotonically increasing across all basis-point values", () => {
    let previous = -1;

    for (
      let weight = 0;
      weight <= 10_000;
      weight++
    ) {
      const completed =
        weight === 0
          ? 0
          : weight === 10_000
            ? 2
            : 1;

      const result =
        calculateGoalMilestoneProgress(
          configuration,
          createState(
            2,
            completed,
            weight,
          ),
        );

      expect(result.status).toBe("available");

      if (
        result.status !== "available" ||
        result.rawPercentage === null
      ) {
        throw new Error(
          "Expected available weighted milestone progress.",
        );
      }

      expect(
        result.rawPercentage,
      ).toBeGreaterThan(previous);

      previous = result.rawPercentage;
    }

    expect(previous).toBe(100);
  });
});

/* =========================================================
   Measurement initialization integration
   ========================================================= */

describe("milestone initialization integration", () => {
  function createInitializedState(
    configuration: ReturnType<typeof createConfiguration>,
    allocation: unknown,
  ) {
    const result = initializeGoalMeasurement(
      configuration,
      allocation,
    );

    expect(result.status).toBe("success");

    if (result.status !== "success") {
      throw new Error(
        "Expected successful milestone initialization.",
      );
    }

    return result.state;
  }

  it.each([1, 2, 3, 5, 10, 25, 50, 100])(
    "initializes %i equal-weight milestones at zero progress",
    (count) => {
      const configuration =
        createConfiguration("equal");

      const allocation = {
        type: "equal",
        applicableMilestoneIds: Array.from(
          { length: count },
          (_, index) => "milestone-" + (index + 1),
        ),
      };

      const state = createInitializedState(
        configuration,
        allocation,
      );

      expect(state).toEqual(
        createState(count, 0),
      );

      expect(
        calculateGoalMilestoneProgress(
          configuration,
          state,
        ),
      ).toEqual(
        availableProgress(0),
      );
    },
  );

  it("reports unavailable progress for an initialized empty equal allocation", () => {
    const configuration =
      createConfiguration("equal");

    const state = createInitializedState(
      configuration,
      {
        type: "equal",
        applicableMilestoneIds: [],
      },
    );

    expect(state).toEqual(
      createState(0, 0),
    );

    expect(
      calculateGoalMilestoneProgress(
        configuration,
        state,
      ),
    ).toEqual(
      unavailableProgress(),
    );
  });

  it.each([
    [10000],
    [5000, 5000],
    [2500, 7500],
    [1000, 2000, 7000],
    [3333, 3333, 3334],
    [1, 9999],
    [1000, 2000, 3000, 4000],
  ])(
    "initializes custom allocation %# at zero progress",
    (...weights) => {
      const configuration =
        createConfiguration("custom");

      const allocation = {
        type: "custom",
        weights: weights.map(
          (weight, index) => ({
            milestoneId:
              "milestone-" + (index + 1),
            weight,
          }),
        ),
      };

      const state = createInitializedState(
        configuration,
        allocation,
      );

      expect(state).toEqual(
        createState(weights.length, 0, 0),
      );

      expect(
        calculateGoalMilestoneProgress(
          configuration,
          state,
        ),
      ).toEqual(
        availableProgress(0),
      );
    },
  );

  it("reports unavailable progress for an initialized empty custom allocation", () => {
    const configuration =
      createConfiguration("custom");

    const state = createInitializedState(
      configuration,
      {
        type: "custom",
        weights: [],
      },
    );

    expect(state).toEqual(
      createState(0, 0),
    );

    expect(
      calculateGoalMilestoneProgress(
        configuration,
        state,
      ),
    ).toEqual(
      unavailableProgress(),
    );
  });

  it("supports progress after equal-weight initialization", () => {
    const configuration =
      createConfiguration("equal");

    const state = createInitializedState(
      configuration,
      {
        type: "equal",
        applicableMilestoneIds: [
          "milestone-1",
          "milestone-2",
          "milestone-3",
          "milestone-4",
        ],
      },
    );

    if (state.type !== "milestone") {
      throw new Error(
        "Expected milestone measurement state.",
      );
    }

    for (let completed = 0; completed <= 4; completed++) {
      expect(
        calculateGoalMilestoneProgress(
          configuration,
          {
            ...state,
            completedMilestoneCount: completed,
          },
        ),
      ).toEqual(
        availableProgress(
          completed * 25,
          completed === 4,
        ),
      );
    }

    expect(state).toEqual(
      createState(4, 0),
    );
  });

  it("supports progress after custom-weight initialization", () => {
    const configuration =
      createConfiguration("custom");

    const state = createInitializedState(
      configuration,
      {
        type: "custom",
        weights: [
          {
            milestoneId: "milestone-1",
            weight: 1000,
          },
          {
            milestoneId: "milestone-2",
            weight: 3000,
          },
          {
            milestoneId: "milestone-3",
            weight: 6000,
          },
        ],
      },
    );

    if (state.type !== "milestone") {
      throw new Error(
        "Expected milestone measurement state.",
      );
    }

    const scenarios = [
      [0, 0, 0, false],
      [1, 1000, 10, false],
      [2, 4000, 40, false],
      [3, 10000, 100, true],
    ] as const;

    for (const [
      completed,
      weight,
      percentage,
      reached,
    ] of scenarios) {
      expect(
        calculateGoalMilestoneProgress(
          configuration,
          {
            ...state,
            completedMilestoneCount: completed,
            completedWeight: weight,
          },
        ),
      ).toEqual(
        availableProgress(
          percentage,
          reached,
        ),
      );
    }

    expect(state).toEqual(
      createState(3, 0, 0),
    );
  });

  it.each(["equal", "custom"] as const)(
    "preserves %s configuration, allocation and initialized state",
    (weightingMode) => {
      const configuration = Object.freeze(
        createConfiguration(weightingMode),
      );

      const allocation =
        weightingMode === "equal"
          ? {
              type: "equal",
              applicableMilestoneIds: [
                "milestone-1",
                "milestone-2",
              ],
            }
          : {
              type: "custom",
              weights: [
                {
                  milestoneId: "milestone-1",
                  weight: 2500,
                },
                {
                  milestoneId: "milestone-2",
                  weight: 7500,
                },
              ],
            };

      const originalConfiguration =
        structuredClone(configuration);

      const originalAllocation =
        structuredClone(allocation);

      const state = Object.freeze(
        createInitializedState(
          configuration,
          allocation,
        ),
      );

      const originalState =
        structuredClone(state);

      expect(
        calculateGoalMilestoneProgress(
          configuration,
          state,
        ),
      ).toEqual(
        availableProgress(0),
      );

      expect(configuration).toEqual(
        originalConfiguration,
      );

      expect(allocation).toEqual(
        originalAllocation,
      );

      expect(state).toEqual(originalState);
    },
  );
});
