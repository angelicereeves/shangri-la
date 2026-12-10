import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import { z } from "zod";

import type {
  GoalMeasurementConfig,
  NumericalMeasurementConfig,
  HybridMeasurementConfig,
  DirectionalNumericalMeasurementConfig,
} from "@/types/goals";

import {
  completionMeasurementConfigSchema,
  increaseMeasurementConfigSchema,
  decreaseMeasurementConfigSchema,
  accumulateMeasurementConfigSchema,
  maintainRangeMeasurementConfigSchema,
  numericalMeasurementConfigSchema,
  directionalNumericalMeasurementConfigSchema,
  percentageMeasurementConfigSchema,
  milestoneMeasurementConfigSchema,
  qualitativeMeasurementConfigSchema,
  hybridMeasurementConfigSchema,
  goalMeasurementConfigSchema,
} from "./goalMeasurement";

/* =========================================================
   Test fixtures
   ========================================================= */

const completion = {
  type: "completion",
} as const;

const increase = {
  type: "numerical",
  mode: "increase",
  unit: "kilograms",
  decimalPlaces: 2,
  baseline: 5000,
  target: 6000,
} as const;

const decrease = {
  type: "numerical",
  mode: "decrease",
  unit: "kilograms",
  decimalPlaces: 2,
  baseline: 8000,
  target: 7000,
} as const;

const accumulate = {
  type: "numerical",
  mode: "accumulate",
  unit: "euros",
  decimalPlaces: 2,
  startingValue: 0,
  target: 100000,
} as const;

const maintainRange = {
  type: "numerical",
  mode: "maintain_range",
  unit: "hours",
  decimalPlaces: 2,
  minimum: 700,
  maximum: 900,
  assessmentFrequency: "daily",
} as const;

const percentage = {
  type: "percentage",
  startingPercentage: 0,
} as const;

const milestone = {
  type: "milestone",
  weightingMode: "equal",
} as const;

const qualitative = {
  type: "qualitative",
  initialAssessment: 2,
  targetAssessment: 4,
} as const;

const hybrid = {
  type: "hybrid",
  milestoneComponent: milestone,
  secondaryComponent: increase,
  milestoneWeight: 5000,
  secondaryWeight: 5000,
} as const;

/* =========================================================
   Schema and TypeScript alignment
   ========================================================= */

describe("Measurement schema type contracts", () => {
  it("matches the measurement configuration type", () => {
    expectTypeOf<
      z.infer<typeof goalMeasurementConfigSchema>
    >().toEqualTypeOf<GoalMeasurementConfig>();
  });

  it("matches the numerical configuration type", () => {
    expectTypeOf<
      z.infer<typeof numericalMeasurementConfigSchema>
    >().toEqualTypeOf<NumericalMeasurementConfig>();
  });

  it("matches the directional numerical configuration type", () => {
    expectTypeOf<
      z.infer<
        typeof directionalNumericalMeasurementConfigSchema
      >
    >().toEqualTypeOf<
      DirectionalNumericalMeasurementConfig
    >();
  });

  it("matches the hybrid configuration type", () => {
    expectTypeOf<
      z.infer<typeof hybridMeasurementConfigSchema>
    >().toEqualTypeOf<HybridMeasurementConfig>();
  });
});

/* =========================================================
   Completion measurement
   ========================================================= */

describe("Completion measurement configuration", () => {
  it("accepts a minimal configuration", () => {
    expect(
      completionMeasurementConfigSchema.parse(completion),
    ).toEqual(completion);
  });

  it("rejects an independently supplied completion state", () => {
    expect(
      completionMeasurementConfigSchema.safeParse({
        ...completion,
        isComplete: true,
      }).success,
    ).toBe(false);
  });

  it("rejects unrelated numerical fields", () => {
    expect(
      completionMeasurementConfigSchema.safeParse({
        ...completion,
        target: 100,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Increasing numerical measurement
   ========================================================= */

describe("Increasing numerical measurement", () => {
  it("accepts a valid increasing target", () => {
    expect(
      increaseMeasurementConfigSchema.parse(increase),
    ).toEqual(increase);
  });

  it.each([4999, 5000])(
    "rejects target %s at or below baseline",
    (target) => {
      expect(
        increaseMeasurementConfigSchema.safeParse({
          ...increase,
          target,
        }).success,
      ).toBe(false);
    },
  );

  it("accepts a target one scaled unit above baseline", () => {
    expect(
      increaseMeasurementConfigSchema.safeParse({
        ...increase,
        target: 5001,
      }).success,
    ).toBe(true);
  });

  it("supports signed numerical measurements", () => {
    expect(
      increaseMeasurementConfigSchema.safeParse({
        ...increase,
        baseline: -1000,
        target: -500,
      }).success,
    ).toBe(true);
  });

  it("supports crossing zero", () => {
    expect(
      increaseMeasurementConfigSchema.safeParse({
        ...increase,
        baseline: -100,
        target: 100,
      }).success,
    ).toBe(true);
  });

  it("requires a baseline", () => {
    expect(
      increaseMeasurementConfigSchema.safeParse({
        ...increase,
        baseline: undefined,
      }).success,
    ).toBe(false);
  });

  it("requires a target", () => {
    expect(
      increaseMeasurementConfigSchema.safeParse({
        ...increase,
        target: undefined,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Decreasing numerical measurement
   ========================================================= */

describe("Decreasing numerical measurement", () => {
  it("accepts a valid decreasing target", () => {
    expect(
      decreaseMeasurementConfigSchema.parse(decrease),
    ).toEqual(decrease);
  });

  it.each([8000, 8001])(
    "rejects target %s at or above baseline",
    (target) => {
      expect(
        decreaseMeasurementConfigSchema.safeParse({
          ...decrease,
          target,
        }).success,
      ).toBe(false);
    },
  );

  it("accepts a target one scaled unit below baseline", () => {
    expect(
      decreaseMeasurementConfigSchema.safeParse({
        ...decrease,
        target: 7999,
      }).success,
    ).toBe(true);
  });

  it("supports negative targets", () => {
    expect(
      decreaseMeasurementConfigSchema.safeParse({
        ...decrease,
        baseline: -100,
        target: -200,
      }).success,
    ).toBe(true);
  });

  it("supports crossing zero", () => {
    expect(
      decreaseMeasurementConfigSchema.safeParse({
        ...decrease,
        baseline: 100,
        target: -100,
      }).success,
    ).toBe(true);
  });
});

/* =========================================================
   Accumulative numerical measurement
   ========================================================= */

describe("Accumulative numerical measurement", () => {
  it("accepts a zero starting value", () => {
    expect(
      accumulateMeasurementConfigSchema.parse(accumulate),
    ).toEqual(accumulate);
  });

  it("accepts existing starting credit", () => {
    expect(
      accumulateMeasurementConfigSchema.safeParse({
        ...accumulate,
        startingValue: 5000,
      }).success,
    ).toBe(true);
  });

  it("accepts starting credit equal to target", () => {
    expect(
      accumulateMeasurementConfigSchema.safeParse({
        ...accumulate,
        startingValue: accumulate.target,
      }).success,
    ).toBe(true);
  });

  it("preserves starting credit above target", () => {
    expect(
      accumulateMeasurementConfigSchema.safeParse({
        ...accumulate,
        startingValue: accumulate.target + 1,
      }).success,
    ).toBe(true);
  });

  it.each([-1, -1000, 0.5, Infinity])(
    "rejects invalid starting value %s",
    (startingValue) => {
      expect(
        accumulateMeasurementConfigSchema.safeParse({
          ...accumulate,
          startingValue,
        }).success,
      ).toBe(false);
    },
  );

  it.each([0, -1, -1000, 0.5, Infinity])(
    "rejects invalid target %s",
    (target) => {
      expect(
        accumulateMeasurementConfigSchema.safeParse({
          ...accumulate,
          target,
        }).success,
      ).toBe(false);
    },
  );

  it("rejects unrelated baseline fields", () => {
    expect(
      accumulateMeasurementConfigSchema.safeParse({
        ...accumulate,
        baseline: 0,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Maintain-range numerical measurement
   ========================================================= */

describe("Maintain-range numerical measurement", () => {
  it("accepts a valid range", () => {
    expect(
      maintainRangeMeasurementConfigSchema.parse(
        maintainRange,
      ),
    ).toEqual(maintainRange);
  });

  it("supports equal range boundaries", () => {
    expect(
      maintainRangeMeasurementConfigSchema.safeParse({
        ...maintainRange,
        minimum: 800,
        maximum: 800,
      }).success,
    ).toBe(true);
  });

  it("rejects reversed boundaries", () => {
    expect(
      maintainRangeMeasurementConfigSchema.safeParse({
        ...maintainRange,
        minimum: 900,
        maximum: 700,
      }).success,
    ).toBe(false);
  });

  it("supports negative range boundaries", () => {
    expect(
      maintainRangeMeasurementConfigSchema.safeParse({
        ...maintainRange,
        minimum: -500,
        maximum: -100,
      }).success,
    ).toBe(true);
  });

  it("supports a range spanning zero", () => {
    expect(
      maintainRangeMeasurementConfigSchema.safeParse({
        ...maintainRange,
        minimum: -100,
        maximum: 100,
      }).success,
    ).toBe(true);
  });

  it.each(["daily", "weekly", "monthly"])(
    "accepts assessment frequency %s",
    (assessmentFrequency) => {
      expect(
        maintainRangeMeasurementConfigSchema.safeParse({
          ...maintainRange,
          assessmentFrequency,
        }).success,
      ).toBe(true);
    },
  );

  it.each([
    "hourly",
    "annually",
    "invalid",
    "",
    null,
    undefined,
  ])(
    "rejects assessment frequency %j",
    (assessmentFrequency) => {
      expect(
        maintainRangeMeasurementConfigSchema.safeParse({
          ...maintainRange,
          assessmentFrequency,
        }).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Shared numerical constraints
   ========================================================= */

describe("Shared numerical measurement constraints", () => {
  describe.each([
    { name: "increase", configuration: increase },
    { name: "decrease", configuration: decrease },
    { name: "accumulate", configuration: accumulate },
    { name: "maintain range", configuration: maintainRange },
  ])("$name", ({ configuration }) => {
    it.each([0, 1, 2, 3, 4, 5, 6])(
      "accepts decimal precision %s",
      (decimalPlaces) => {
        expect(
          numericalMeasurementConfigSchema.safeParse({
            ...configuration,
            decimalPlaces,
          }).success,
        ).toBe(true);
      },
    );

    it.each([-1, 7, 1.5, Infinity, "2"])(
      "rejects decimal precision %j",
      (decimalPlaces) => {
        expect(
          numericalMeasurementConfigSchema.safeParse({
            ...configuration,
            decimalPlaces,
          }).success,
        ).toBe(false);
      },
    );

    it.each(["", " ", null, undefined, 123])(
      "rejects invalid unit %j",
      (unit) => {
        expect(
          numericalMeasurementConfigSchema.safeParse({
            ...configuration,
            unit,
          }).success,
        ).toBe(false);
      },
    );

    it("trims surrounding unit whitespace", () => {
      const parsed =
        numericalMeasurementConfigSchema.parse({
          ...configuration,
          unit: "  hours  ",
        });

      expect(parsed.unit).toBe("hours");
    });

    it("rejects unknown fields", () => {
      expect(
        numericalMeasurementConfigSchema.safeParse({
          ...configuration,
          unexpected: true,
        }).success,
      ).toBe(false);
    });
  });

  it.each([
    NaN,
    Infinity,
    -Infinity,
    5000.5,
    1_000_000_000_001,
    -1_000_000_000_001,
    "6000",
  ])(
    "rejects invalid fixed-point value %j",
    (target) => {
      expect(
        increaseMeasurementConfigSchema.safeParse({
          ...increase,
          target,
        }).success,
      ).toBe(false);
    },
  );

  it("accepts maximum supported scaled boundaries", () => {
    expect(
      increaseMeasurementConfigSchema.safeParse({
        ...increase,
        baseline: -1_000_000_000_000,
        target: 1_000_000_000_000,
      }).success,
    ).toBe(true);
  });
});

/* =========================================================
   Percentage measurement
   ========================================================= */

describe("Percentage measurement configuration", () => {
  it.each([0, 1, 5000, 9999, 10000])(
    "accepts starting percentage %s",
    (startingPercentage) => {
      expect(
        percentageMeasurementConfigSchema.safeParse({
          ...percentage,
          startingPercentage,
        }).success,
      ).toBe(true);
    },
  );

  it.each([
    -1,
    10001,
    0.5,
    NaN,
    Infinity,
    "5000",
    undefined,
  ])(
    "rejects starting percentage %j",
    (startingPercentage) => {
      expect(
        percentageMeasurementConfigSchema.safeParse({
          ...percentage,
          startingPercentage,
        }).success,
      ).toBe(false);
    },
  );

  it("rejects an independently supplied current percentage", () => {
    expect(
      percentageMeasurementConfigSchema.safeParse({
        ...percentage,
        currentPercentage: 5000,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Milestone measurement
   ========================================================= */

describe("Milestone measurement configuration", () => {
  it.each(["equal", "custom"])(
    "accepts weighting mode %s",
    (weightingMode) => {
      expect(
        milestoneMeasurementConfigSchema.safeParse({
          ...milestone,
          weightingMode,
        }).success,
      ).toBe(true);
    },
  );

  it.each([
    "automatic",
    "weighted",
    "",
    null,
    undefined,
  ])(
    "rejects weighting mode %j",
    (weightingMode) => {
      expect(
        milestoneMeasurementConfigSchema.safeParse({
          ...milestone,
          weightingMode,
        }).success,
      ).toBe(false);
    },
  );

  it("rejects independently supplied milestone totals", () => {
    expect(
      milestoneMeasurementConfigSchema.safeParse({
        ...milestone,
        completedMilestoneCount: 10,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Qualitative measurement
   ========================================================= */

describe("Qualitative measurement configuration", () => {
  it("supports a configuration without an initial assessment", () => {
    expect(
      qualitativeMeasurementConfigSchema.safeParse({
        type: "qualitative",
      }).success,
    ).toBe(true);
  });

  it("supports initial and target assessments", () => {
    expect(
      qualitativeMeasurementConfigSchema.parse(qualitative),
    ).toEqual(qualitative);
  });

  it.each([1, 2, 3, 4, 5])(
    "accepts assessment level %s",
    (assessment) => {
      expect(
        qualitativeMeasurementConfigSchema.safeParse({
          ...qualitative,
          initialAssessment: assessment,
          targetAssessment: assessment,
        }).success,
      ).toBe(true);
    },
  );

  it.each([0, 6, -1, 2.5, "3", null])(
    "rejects initial assessment %j",
    (initialAssessment) => {
      expect(
        qualitativeMeasurementConfigSchema.safeParse({
          ...qualitative,
          initialAssessment,
        }).success,
      ).toBe(false);
    },
  );

  it.each([0, 6, -1, 2.5, "3", null])(
    "rejects target assessment %j",
    (targetAssessment) => {
      expect(
        qualitativeMeasurementConfigSchema.safeParse({
          ...qualitative,
          targetAssessment,
        }).success,
      ).toBe(false);
    },
  );

  it("allows an optional assessment prompt", () => {
    expect(
      qualitativeMeasurementConfigSchema.parse({
        ...qualitative,
        assessmentPrompt: "  How confident do I feel?  ",
      }).assessmentPrompt,
    ).toBe("How confident do I feel?");
  });

  it("rejects an empty assessment prompt", () => {
    expect(
      qualitativeMeasurementConfigSchema.safeParse({
        ...qualitative,
        assessmentPrompt: " ",
      }).success,
    ).toBe(false);
  });

  it("rejects artificial percentage fields", () => {
    expect(
      qualitativeMeasurementConfigSchema.safeParse({
        ...qualitative,
        percentage: 80,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Hybrid measurement
   ========================================================= */

describe("Hybrid measurement configuration", () => {
  it.each([
    increase,
    decrease,
    accumulate,
    percentage,
  ])(
    "accepts supported secondary component %j",
    (secondaryComponent) => {
      expect(
        hybridMeasurementConfigSchema.safeParse({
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
    "rejects unsupported secondary component %j",
    (secondaryComponent) => {
      expect(
        hybridMeasurementConfigSchema.safeParse({
          ...hybrid,
          secondaryComponent,
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    [5000, 5000],
    [7000, 3000],
    [3333, 6667],
    [1, 9999],
    [9999, 1],
  ])(
    "accepts weights %s and %s",
    (milestoneWeight, secondaryWeight) => {
      expect(
        hybridMeasurementConfigSchema.safeParse({
          ...hybrid,
          milestoneWeight,
          secondaryWeight,
        }).success,
      ).toBe(true);
    },
  );

  it.each([
    [0, 10000],
    [10000, 0],
    [5000, 4999],
    [5000, 5001],
    [-1, 10001],
    [5000.5, 4999.5],
    [Infinity, 5000],
    [NaN, 5000],
  ])(
    "rejects weights %s and %s",
    (milestoneWeight, secondaryWeight) => {
      expect(
        hybridMeasurementConfigSchema.safeParse({
          ...hybrid,
          milestoneWeight,
          secondaryWeight,
        }).success,
      ).toBe(false);
    },
  );

  it("requires a milestone component", () => {
    expect(
      hybridMeasurementConfigSchema.safeParse({
        ...hybrid,
        milestoneComponent: undefined,
      }).success,
    ).toBe(false);
  });

  it("requires a secondary component", () => {
    expect(
      hybridMeasurementConfigSchema.safeParse({
        ...hybrid,
        secondaryComponent: undefined,
      }).success,
    ).toBe(false);
  });

  it("rejects a non-milestone primary component", () => {
    expect(
      hybridMeasurementConfigSchema.safeParse({
        ...hybrid,
        milestoneComponent: percentage,
      }).success,
    ).toBe(false);
  });

  it("validates secondary component relationships", () => {
    expect(
      hybridMeasurementConfigSchema.safeParse({
        ...hybrid,
        secondaryComponent: {
          ...increase,
          target: increase.baseline,
        },
      }).success,
    ).toBe(false);
  });

  it("supports custom milestone weighting", () => {
    expect(
      hybridMeasurementConfigSchema.safeParse({
        ...hybrid,
        milestoneComponent: {
          type: "milestone",
          weightingMode: "custom",
        },
      }).success,
    ).toBe(true);
  });

  it("rejects unknown nested fields", () => {
    expect(
      hybridMeasurementConfigSchema.safeParse({
        ...hybrid,
        secondaryComponent: {
          ...increase,
          unexpected: true,
        },
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Combined measurement configuration
   ========================================================= */

describe("Combined measurement configuration", () => {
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
  ])(
    "accepts supported configuration %j",
    (configuration) => {
      expect(
        goalMeasurementConfigSchema.parse(configuration),
      ).toEqual(configuration);
    },
  );

  it.each([
    {},
    null,
    undefined,
    [],
    "completion",
    123,
    { type: "unsupported" },
    { type: "numerical" },
    { type: "numerical", mode: "unsupported" },
  ])(
    "rejects malformed configuration %j",
    (configuration) => {
      expect(
        goalMeasurementConfigSchema.safeParse(
          configuration,
        ).success,
      ).toBe(false);
    },
  );

  it("enforces numerical relationships through the combined schema", () => {
    expect(
      goalMeasurementConfigSchema.safeParse({
        ...increase,
        target: increase.baseline,
      }).success,
    ).toBe(false);
  });

  it("enforces hybrid weights through the combined schema", () => {
    expect(
      goalMeasurementConfigSchema.safeParse({
        ...hybrid,
        milestoneWeight: 4000,
        secondaryWeight: 4000,
      }).success,
    ).toBe(false);
  });

  it("rejects authoritative fields in measurement configuration", () => {
    expect(
      goalMeasurementConfigSchema.safeParse({
        ...completion,
        userId: "another-user",
        version: 1,
      }).success,
    ).toBe(false);
  });

  it("does not mutate the original input", () => {
    const input = {
      ...increase,
      unit: "  kilograms  ",
    };

    const parsed =
      goalMeasurementConfigSchema.parse(input);

    expect(input.unit).toBe("  kilograms  ");

    expect(parsed).toEqual({
      ...increase,
      unit: "kilograms",
    });
  });
});