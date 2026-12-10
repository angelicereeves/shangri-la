import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  GoalMeasurementConfig,
  DirectionalNumericalMeasurementConfig,
  PercentageMeasurementConfig,
  HybridMeasurementConfig,
} from "@/types/goals";

import type {
  GoalProgressOperation,
  GoalProgressOperationType,
} from "@/types/goalProgress";

import {
  getSupportedGoalProgressOperations,
  checkGoalProgressCompatibility,
} from "./goalProgressCompatibility";

/* =========================================================
   Measurement fixtures
   ========================================================= */

const completion = {
  type: "completion",
} satisfies GoalMeasurementConfig;

const increase = {
  type: "numerical",

  mode: "increase",

  unit: "units",

  decimalPlaces: 0,

  baseline: 0,

  target: 100,
} satisfies DirectionalNumericalMeasurementConfig;

const decrease = {
  type: "numerical",

  mode: "decrease",

  unit: "units",

  decimalPlaces: 0,

  baseline: 100,

  target: 0,
} satisfies DirectionalNumericalMeasurementConfig;

const accumulate = {
  type: "numerical",

  mode: "accumulate",

  unit: "units",

  decimalPlaces: 0,

  startingValue: 0,

  target: 100,
} satisfies DirectionalNumericalMeasurementConfig;

const maintainRange = {
  type: "numerical",

  mode: "maintain_range",

  unit: "units",

  decimalPlaces: 0,

  minimum: 10,

  maximum: 20,

  assessmentFrequency: "daily",
} satisfies GoalMeasurementConfig;

const percentage = {
  type: "percentage",

  startingPercentage: 0,
} satisfies PercentageMeasurementConfig;

const milestone = {
  type: "milestone",

  weightingMode: "equal",
} satisfies GoalMeasurementConfig;

const customMilestone = {
  type: "milestone",

  weightingMode: "custom",
} satisfies GoalMeasurementConfig;

const qualitative = {
  type: "qualitative",
} satisfies GoalMeasurementConfig;

function createHybrid(
  secondaryComponent:
    | DirectionalNumericalMeasurementConfig
    | PercentageMeasurementConfig,
): HybridMeasurementConfig {
  return {
    type: "hybrid",

    milestoneComponent: {
      type: "milestone",

      weightingMode: "equal",
    },

    secondaryComponent,

    milestoneWeight: 5000,

    secondaryWeight: 5000,
  };
}

/* =========================================================
   Progress operation fixtures
   ========================================================= */

const operations: GoalProgressOperation[] = [
  {
    type: "set_value",
    value: 50,
  },
  {
    type: "add_contribution",
    amount: 25,
  },
  {
    type: "subtract_contribution",
    amount: 10,
  },
  {
    type: "set_percentage",
    percentage: 5000,
  },
  {
    type: "record_assessment",
    assessment: 3,
  },
  {
    type: "record_observation",
    value: 15,
    assessmentSlotKey: "2026-12-07",
  },
];

/* =========================================================
   Compatibility matrix
   ========================================================= */

interface CompatibilityCase {
  name: string;

  configuration: GoalMeasurementConfig;

  supported: GoalProgressOperationType[];
}

const compatibilityCases: CompatibilityCase[] = [
  {
    name: "completion",

    configuration: completion,

    supported: [],
  },
  {
    name: "numerical increase",

    configuration: increase,

    supported: ["set_value"],
  },
  {
    name: "numerical decrease",

    configuration: decrease,

    supported: ["set_value"],
  },
  {
    name: "numerical accumulation",

    configuration: accumulate,

    supported: [
      "set_value",
      "add_contribution",
      "subtract_contribution",
    ],
  },
  {
    name: "maintain range",

    configuration: maintainRange,

    supported: ["record_observation"],
  },
  {
    name: "percentage",

    configuration: percentage,

    supported: ["set_percentage"],
  },
  {
    name: "equal milestone",

    configuration: milestone,

    supported: [],
  },
  {
    name: "custom milestone",

    configuration: customMilestone,

    supported: [],
  },
  {
    name: "qualitative",

    configuration: qualitative,

    supported: ["record_assessment"],
  },
  {
    name: "hybrid increase",

    configuration: createHybrid(increase),

    supported: ["set_value"],
  },
  {
    name: "hybrid decrease",

    configuration: createHybrid(decrease),

    supported: ["set_value"],
  },
  {
    name: "hybrid accumulation",

    configuration: createHybrid(accumulate),

    supported: [
      "set_value",
      "add_contribution",
      "subtract_contribution",
    ],
  },
  {
    name: "hybrid percentage",

    configuration: createHybrid(percentage),

    supported: ["set_percentage"],
  },
];

/* =========================================================
   Supported operation discovery
   ========================================================= */

describe.each(compatibilityCases)(
  "$name supported operations",
  ({ configuration, supported }) => {
    it("returns exactly the permitted operations", () => {
      expect(
        getSupportedGoalProgressOperations(
          configuration,
        ),
      ).toEqual(supported);
    });

    it("returns unique operation types", () => {
      const result =
        getSupportedGoalProgressOperations(
          configuration,
        );

      expect(new Set(result).size).toBe(
        result.length,
      );
    });

    it("returns a frozen operation collection", () => {
      expect(
        Object.isFrozen(
          getSupportedGoalProgressOperations(
            configuration,
          ),
        ),
      ).toBe(true);
    });
  },
);

/* =========================================================
   Complete compatibility matrix
   ========================================================= */

describe.each(compatibilityCases)(
  "$name operation compatibility",
  ({ configuration, supported }) => {
    it.each(
      operations.map((operation) => ({
        operation,
      })),
    )(
      "evaluates $operation.type correctly",
      ({ operation }) => {
        const result =
          checkGoalProgressCompatibility(
            configuration,
            operation,
          );

        if (
          supported.includes(operation.type)
        ) {
          expect(result).toEqual({
            compatible: true,
          });

          return;
        }

        const expectedReason =
          configuration.type === "completion"
            ? "measurement_requires_lifecycle_operation"
            : configuration.type === "milestone"
              ? "measurement_requires_milestone_operation"
              : "incompatible_progress_operation";

        expect(result).toEqual({
          compatible: false,

          reason: expectedReason,
        });
      },
    );
  },
);

/* =========================================================
   Accumulation restrictions
   ========================================================= */

describe.each([
  {
    name: "standalone accumulation",

    configuration: accumulate,
  },
  {
    name: "hybrid accumulation",

    configuration: createHybrid(accumulate),
  },
])(
  "$name absolute value restrictions",
  ({ configuration }) => {
    it.each([
      0,
      1,
      100,
      1_000_000_000_000,
    ])("accepts nonnegative value %s", (value) => {
      expect(
        checkGoalProgressCompatibility(
          configuration,
          {
            type: "set_value",
            value,
          },
        ),
      ).toEqual({
        compatible: true,
      });
    });

    it.each([
      -1,
      -100,
      -1_000_000_000_000,
    ])("rejects negative value %s", (value) => {
      expect(
        checkGoalProgressCompatibility(
          configuration,
          {
            type: "set_value",
            value,
          },
        ),
      ).toEqual({
        compatible: false,

        reason:
          "negative_accumulation_value",
      });
    });

    it("accepts positive contributions", () => {
      expect(
        checkGoalProgressCompatibility(
          configuration,
          {
            type: "add_contribution",
            amount: 100,
          },
        ),
      ).toEqual({
        compatible: true,
      });
    });

    it("accepts subtraction for subsequent replay validation", () => {
      expect(
        checkGoalProgressCompatibility(
          configuration,
          {
            type: "subtract_contribution",
            amount: 100,
          },
        ),
      ).toEqual({
        compatible: true,
      });
    });
  },
);

/* =========================================================
   Directional numerical values
   ========================================================= */

describe.each([
  {
    name: "increase",

    configuration: increase,
  },
  {
    name: "decrease",

    configuration: decrease,
  },
  {
    name: "hybrid increase",

    configuration: createHybrid(increase),
  },
  {
    name: "hybrid decrease",

    configuration: createHybrid(decrease),
  },
])(
  "$name numerical value compatibility",
  ({ configuration }) => {
    it.each([
      -100,
      -1,
      0,
      50,
      100,
      150,
      1000,
    ])("accepts scaled value %s", (value) => {
      expect(
        checkGoalProgressCompatibility(
          configuration,
          {
            type: "set_value",
            value,
          },
        ),
      ).toEqual({
        compatible: true,
      });
    });

    it("does not prohibit regression", () => {
      expect(
        checkGoalProgressCompatibility(
          configuration,
          {
            type: "set_value",
            value: 25,
          },
        ).compatible,
      ).toBe(true);
    });

    it("does not prohibit overachievement", () => {
      expect(
        checkGoalProgressCompatibility(
          configuration,
          {
            type: "set_value",

            value: 200,
          },
        ).compatible,
      ).toBe(true);
    });
  },
);

/* =========================================================
   Maintain-range observations
   ========================================================= */

describe("Maintain-range observation compatibility", () => {
  it.each([
    -100,
    0,
    9,
    10,
    15,
    20,
    21,
    100,
  ])("accepts observation value %s", (value) => {
    expect(
      checkGoalProgressCompatibility(
        maintainRange,
        {
          type: "record_observation",

          value,

          assessmentSlotKey: "2026-12-07",
        },
      ),
    ).toEqual({
      compatible: true,
    });
  });

  it("does not reject observations outside the desired range", () => {
    const result =
      checkGoalProgressCompatibility(
        maintainRange,
        {
          type: "record_observation",

          value: 100,

          assessmentSlotKey: "2026-12-07",
        },
      );

    expect(result.compatible).toBe(true);
  });

  it("rejects absolute value replacement", () => {
    expect(
      checkGoalProgressCompatibility(
        maintainRange,
        {
          type: "set_value",

          value: 15,
        },
      ),
    ).toEqual({
      compatible: false,

      reason:
        "incompatible_progress_operation",
    });
  });
});

/* =========================================================
   Percentage compatibility
   ========================================================= */

describe.each([
  {
    name: "standalone percentage",

    configuration: percentage,
  },
  {
    name: "hybrid percentage",

    configuration: createHybrid(percentage),
  },
])(
  "$name compatibility",
  ({ configuration }) => {
    it.each([
      0,
      1,
      2500,
      5000,
      9999,
      10000,
    ])("accepts %s basis points", (value) => {
      expect(
        checkGoalProgressCompatibility(
          configuration,
          {
            type: "set_percentage",

            percentage: value,
          },
        ),
      ).toEqual({
        compatible: true,
      });
    });
  },
);

/* =========================================================
   Qualitative compatibility
   ========================================================= */

describe("Qualitative assessment compatibility", () => {
  it.each([
    1,
    2,
    3,
    4,
    5,
  ] as const)(
    "accepts assessment level %s",
    (assessment) => {
      expect(
        checkGoalProgressCompatibility(
          qualitative,
          {
            type: "record_assessment",

            assessment,
          },
        ),
      ).toEqual({
        compatible: true,
      });
    },
  );

  it("does not require an initial assessment", () => {
    expect(
      checkGoalProgressCompatibility(
        qualitative,
        {
          type: "record_assessment",

          assessment: 3,
        },
      ).compatible,
    ).toBe(true);
  });
});

/* =========================================================
   Hybrid measurement behavior
   ========================================================= */

describe("Hybrid progress compatibility", () => {
  it("uses the secondary component's supported operations", () => {
    const configuration =
      createHybrid(accumulate);

    expect(
      getSupportedGoalProgressOperations(
        configuration,
      ),
    ).toEqual(
      getSupportedGoalProgressOperations(
        accumulate,
      ),
    );
  });

  it("does not depend on milestone weighting mode", () => {
    const configuration: HybridMeasurementConfig = {
      ...createHybrid(percentage),

      milestoneComponent: {
        type: "milestone",

        weightingMode: "custom",
      },
    };

    expect(
      checkGoalProgressCompatibility(
        configuration,
        {
          type: "set_percentage",

          percentage: 5000,
        },
      ).compatible,
    ).toBe(true);
  });

  it("does not depend on component weight distribution", () => {
    const configuration: HybridMeasurementConfig = {
      ...createHybrid(increase),

      milestoneWeight: 2500,

      secondaryWeight: 7500,
    };

    expect(
      checkGoalProgressCompatibility(
        configuration,
        {
          type: "set_value",

          value: 50,
        },
      ).compatible,
    ).toBe(true);
  });

  it("preserves secondary accumulation restrictions", () => {
    expect(
      checkGoalProgressCompatibility(
        createHybrid(accumulate),
        {
          type: "set_value",

          value: -1,
        },
      ),
    ).toEqual({
      compatible: false,

      reason:
        "negative_accumulation_value",
    });
  });
});

/* =========================================================
   Configuration changes
   ========================================================= */

describe("Measurement configuration changes", () => {
  it("rejects previously supported operations after incompatible changes", () => {
    const operation: GoalProgressOperation = {
      type: "add_contribution",

      amount: 100,
    };

    expect(
      checkGoalProgressCompatibility(
        accumulate,
        operation,
      ).compatible,
    ).toBe(true);

    expect(
      checkGoalProgressCompatibility(
        percentage,
        operation,
      ).compatible,
    ).toBe(false);
  });

  it("retains absolute value compatibility across directional changes", () => {
    const operation: GoalProgressOperation = {
      type: "set_value",

      value: 50,
    };

    expect(
      checkGoalProgressCompatibility(
        increase,
        operation,
      ).compatible,
    ).toBe(true);

    expect(
      checkGoalProgressCompatibility(
        decrease,
        operation,
      ).compatible,
    ).toBe(true);
  });

  it("rejects accumulation contributions after changing to increase", () => {
    const operation: GoalProgressOperation = {
      type: "add_contribution",

      amount: 50,
    };

    expect(
      checkGoalProgressCompatibility(
        increase,
        operation,
      ).compatible,
    ).toBe(false);
  });
});

/* =========================================================
   Immutability and determinism
   ========================================================= */

describe("Progress compatibility immutability", () => {
  it("does not mutate measurement configurations", () => {
    const configuration =
      createHybrid(accumulate);

    const original =
      structuredClone(configuration);

    checkGoalProgressCompatibility(
      configuration,
      {
        type: "add_contribution",

        amount: 100,
      },
    );

    expect(configuration).toEqual(original);
  });

  it("does not mutate progress operations", () => {
    const operation: GoalProgressOperation = {
      type: "set_value",

      value: -100,
    };

    const original =
      structuredClone(operation);

    checkGoalProgressCompatibility(
      accumulate,
      operation,
    );

    expect(operation).toEqual(original);
  });

  it("supports frozen configurations and operations", () => {
    const configuration =
      Object.freeze({
        ...increase,
      });

    const operation = Object.freeze({
      type: "set_value" as const,

      value: 100,
    });

    expect(
      checkGoalProgressCompatibility(
        configuration,
        operation,
      ),
    ).toEqual({
      compatible: true,
    });
  });

  it("returns deterministic results", () => {
    const operation: GoalProgressOperation = {
      type: "set_percentage",

      percentage: 5000,
    };

    const first =
      checkGoalProgressCompatibility(
        percentage,
        operation,
      );

    const second =
      checkGoalProgressCompatibility(
        percentage,
        operation,
      );

    expect(first).toEqual(second);
  });

  it("returns independent compatibility result objects", () => {
    const operation: GoalProgressOperation = {
      type: "set_value",

      value: 100,
    };

    expect(
      checkGoalProgressCompatibility(
        increase,
        operation,
      ),
    ).not.toBe(
      checkGoalProgressCompatibility(
        increase,
        operation,
      ),
    );
  });
});