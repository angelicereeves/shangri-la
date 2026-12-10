import {
  describe,
  expect,
  it,
} from "vitest";

import {
  goalMeasurementRevisionSchema,
} from "@/lib/validation/goalMeasurementRevision"; 

import {
  goalProgressRecordRevisionSchema,
} from "@/lib/validation/goalProgressRevision";

import {
  goalProgressRecordSchema,
} from "@/lib/validation/goalProgressRecord";

import {
  goalProgressOperationSchema,
} from "@/lib/validation/goalProgressOperation";

import {
  GOAL_VALIDATION_LIMITS,
} from "@/lib/validation/goalPrimitives";

import type {
  GoalProgressOperation,
  GoalProgressRecordRevision,
} from "@/types/goalProgress";

import type {
  ProgressHistoryMutation,
} from "./measurementCompatibilityFixtures";

import {
  goalMeasurementConfigSchema,
} from "@/lib/validation/goalMeasurement";

import type {
  GoalMeasurementConfig,
} from "@/types/goals";

import {
  validateGoalProgressRecordRevisionConsistency,
} from "@/features/goals/utils/goalProgressIntegrity";

import {
  validateGoalProgressHistoryIntegrity,
} from "@/features/goals/utils/goalProgressHistoryIntegrity";

import {
  FIXTURE_USER_ID,
  FIXTURE_GOAL_ID,
  FIXTURE_MEASUREMENT_REVISION,
  FIXTURE_DATE_KEY,
  FIXTURE_TIMESTAMP,

  createCompatibilityContext,
  createMeasurementReference,
  createMeasurementAllocation,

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
  createInitialMeasurementState,
  createInitialMilestoneState,
  createMeasurementRevision,
  createInitialMeasurementRevision,
  createSubsequentMeasurementRevision,

  createSetValueOperation,
  createAddContributionOperation,
  createSubtractContributionOperation,
  createSetPercentageOperation,
  createRecordAssessmentOperation,
  createRecordObservationOperation,
  createAllProgressOperations,

  createProgressRecord,
  createEffectiveProgressRecord,
  createVoidedProgressRecord,
  createProgressRecordCollection,

  createProgressRevision,
  createOriginalProgressRevision,
  createCorrectionProgressRevision,
  createVoidProgressRevision,
  createRestoreProgressRevision,
  createAllProgressRevisionVariants,

  createMeasurementRevisionCollection,
  createAllMeasurementRevisions,
  createProgressRevisionHistory,
  createHistoryTimestamp,
  createProgressRecordFromHistory,
  createProgressHistoryFixture,
} from "./measurementCompatibilityFixtures";

/* =========================================================
   A. Shared fixture constants
   ========================================================= */

describe("shared fixture constants", () => {
  it("defines a deterministic user identifier", () => {
    expect(FIXTURE_USER_ID).toBe("user-1");
  });

  it("defines a deterministic goal identifier", () => {
    expect(FIXTURE_GOAL_ID).toBe("goal-1");
  });

  it("defines the initial measurement revision", () => {
    expect(FIXTURE_MEASUREMENT_REVISION).toBe(1);
  });

  it("defines a deterministic effective date", () => {
    expect(FIXTURE_DATE_KEY).toBe("2026-12-07");
  });

  it("defines a deterministic timestamp", () => {
    expect(FIXTURE_TIMESTAMP).toBe(
      "2026-12-07T10:00:00Z",
    );
  });

  it("uses a parseable timestamp", () => {
    expect(
      Number.isFinite(
        Date.parse(FIXTURE_TIMESTAMP),
      ),
    ).toBe(true);
  });

  it("uses a timestamp consistent with the fixture date", () => {
    expect(
      new Date(FIXTURE_TIMESTAMP)
        .toISOString()
        .slice(0, 10),
    ).toBe(FIXTURE_DATE_KEY);
  });
});

/* =========================================================
   B. Trusted compatibility context factories
   ========================================================= */

describe("createCompatibilityContext", () => {
  it("creates the default trusted context", () => {
    expect(
      createCompatibilityContext(),
    ).toEqual({
      userId: FIXTURE_USER_ID,

      goalId: FIXTURE_GOAL_ID,
    });
  });

  it("supports an independent user override", () => {
    expect(
      createCompatibilityContext({
        userId: "another-user",
      }),
    ).toEqual({
      userId: "another-user",

      goalId: FIXTURE_GOAL_ID,
    });
  });

  it("supports an independent goal override", () => {
    expect(
      createCompatibilityContext({
        goalId: "another-goal",
      }),
    ).toEqual({
      userId: FIXTURE_USER_ID,

      goalId: "another-goal",
    });
  });

  it("supports simultaneous identity overrides", () => {
    expect(
      createCompatibilityContext({
        userId: "another-user",

        goalId: "another-goal",
      }),
    ).toEqual({
      userId: "another-user",

      goalId: "another-goal",
    });
  });

  it("creates a fresh object on every invocation", () => {
    const first = createCompatibilityContext();

    const second = createCompatibilityContext();

    expect(first).toEqual(second);

    expect(first).not.toBe(second);
  });

  it("isolates mutations between generated contexts", () => {
    const first = createCompatibilityContext();

    const second = createCompatibilityContext();

    first.userId = "modified-user";

    first.goalId = "modified-goal";

    expect(second).toEqual({
      userId: FIXTURE_USER_ID,

      goalId: FIXTURE_GOAL_ID,
    });
  });

  it("does not mutate caller-supplied overrides", () => {
    const overrides = Object.freeze({
      userId: "another-user",
    });

    expect(
      createCompatibilityContext(overrides),
    ).toEqual({
      userId: "another-user",

      goalId: FIXTURE_GOAL_ID,
    });

    expect(overrides).toEqual({
      userId: "another-user",
    });
  });

  it("does not retain the caller's override object", () => {
    const overrides = {
      userId: "another-user",
    };

    const context =
      createCompatibilityContext(overrides);

    overrides.userId = "modified-user";

    expect(context.userId).toBe("another-user");
  });

  it("preserves default identities after overridden calls", () => {
    createCompatibilityContext({
      userId: "another-user",

      goalId: "another-goal",
    });

    expect(
      createCompatibilityContext(),
    ).toEqual({
      userId: FIXTURE_USER_ID,

      goalId: FIXTURE_GOAL_ID,
    });
  });
});

/* =========================================================
   C. Historical measurement reference factories
   ========================================================= */

describe("createMeasurementReference", () => {
  it("creates the default historical reference", () => {
    expect(
      createMeasurementReference(),
    ).toEqual({
      userId: FIXTURE_USER_ID,

      goalId: FIXTURE_GOAL_ID,

      measurementRevision:
        FIXTURE_MEASUREMENT_REVISION,
    });
  });

  it("supports a user override", () => {
    expect(
      createMeasurementReference({
        userId: "another-user",
      }),
    ).toEqual({
      userId: "another-user",

      goalId: FIXTURE_GOAL_ID,

      measurementRevision: 1,
    });
  });

  it("supports a goal override", () => {
    expect(
      createMeasurementReference({
        goalId: "another-goal",
      }),
    ).toEqual({
      userId: FIXTURE_USER_ID,

      goalId: "another-goal",

      measurementRevision: 1,
    });
  });

  it.each([
    1,
    2,
    10,
    100,
    1000,
    Number.MAX_SAFE_INTEGER,
  ])(
    "preserves historical measurement revision %s",
    (measurementRevision) => {
      expect(
        createMeasurementReference({
          measurementRevision,
        }).measurementRevision,
      ).toBe(measurementRevision);
    },
  );

  it("supports simultaneous reference overrides", () => {
    expect(
      createMeasurementReference({
        userId: "another-user",

        goalId: "another-goal",

        measurementRevision: 15,
      }),
    ).toEqual({
      userId: "another-user",

      goalId: "another-goal",

      measurementRevision: 15,
    });
  });

  it("creates independent reference objects", () => {
    const first = createMeasurementReference();

    const second = createMeasurementReference();

    expect(first).toEqual(second);

    expect(first).not.toBe(second);
  });

  it("isolates mutations between generated references", () => {
    const first = createMeasurementReference();

    const second = createMeasurementReference();

    first.userId = "modified-user";

    first.goalId = "modified-goal";

    first.measurementRevision = 99;

    expect(second).toEqual({
      userId: FIXTURE_USER_ID,

      goalId: FIXTURE_GOAL_ID,

      measurementRevision: 1,
    });
  });

  it("does not mutate frozen overrides", () => {
    const overrides = Object.freeze({
      measurementRevision: 12,
    });

    expect(
      createMeasurementReference(overrides)
        .measurementRevision,
    ).toBe(12);

    expect(overrides).toEqual({
      measurementRevision: 12,
    });
  });

  it("does not retain the caller's override object", () => {
    const overrides = {
      measurementRevision: 12,
    };

    const reference =
      createMeasurementReference(overrides);

    overrides.measurementRevision = 99;

    expect(reference.measurementRevision).toBe(12);
  });

  it("preserves defaults after overridden calls", () => {
    createMeasurementReference({
      userId: "another-user",

      goalId: "another-goal",

      measurementRevision: 25,
    });

    expect(
      createMeasurementReference(),
    ).toEqual({
      userId: FIXTURE_USER_ID,

      goalId: FIXTURE_GOAL_ID,

      measurementRevision: 1,
    });
  });

  it.each([
    0,
    -1,
    1.5,
    Number.MAX_SAFE_INTEGER + 1,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    Number.NaN,
  ])(
    "preserves intentionally invalid revision override %s",
    (measurementRevision) => {
      expect(
        createMeasurementReference({
          measurementRevision,
        }).measurementRevision,
      ).toBe(measurementRevision);
    },
  );
});

/* =========================================================
   D. Context and reference consistency
   ========================================================= */

describe("context and reference consistency", () => {
  it("creates matching default identities", () => {
    const context =
      createCompatibilityContext();

    const reference =
      createMeasurementReference();

    expect(reference.userId).toBe(context.userId);

    expect(reference.goalId).toBe(context.goalId);
  });

  it("supports matching overridden identities", () => {
    const identity = {
      userId: "another-user",

      goalId: "another-goal",
    };

    const context =
      createCompatibilityContext(identity);

    const reference =
      createMeasurementReference({
        ...identity,

        measurementRevision: 5,
      });

    expect(reference.userId).toBe(context.userId);

    expect(reference.goalId).toBe(context.goalId);
  });

  it("supports intentionally mismatched ownership", () => {
    const context =
      createCompatibilityContext();

    const reference =
      createMeasurementReference({
        userId: "another-user",
      });

    expect(reference.userId).not.toBe(
      context.userId,
    );

    expect(reference.goalId).toBe(
      context.goalId,
    );
  });

  it("supports intentionally mismatched goals", () => {
    const context =
      createCompatibilityContext();

    const reference =
      createMeasurementReference({
        goalId: "another-goal",
      });

    expect(reference.userId).toBe(
      context.userId,
    );

    expect(reference.goalId).not.toBe(
      context.goalId,
    );
  });

  it("isolates context mutations from references", () => {
    const context =
      createCompatibilityContext();

    const reference =
      createMeasurementReference();

    context.userId = "modified-user";

    context.goalId = "modified-goal";

    expect(reference.userId).toBe(
      FIXTURE_USER_ID,
    );

    expect(reference.goalId).toBe(
      FIXTURE_GOAL_ID,
    );
  });

  it("isolates reference mutations from contexts", () => {
    const context =
      createCompatibilityContext();

    const reference =
      createMeasurementReference();

    reference.userId = "modified-user";

    reference.goalId = "modified-goal";

    reference.measurementRevision = 99;

    expect(context).toEqual({
      userId: FIXTURE_USER_ID,

      goalId: FIXTURE_GOAL_ID,
    });
  });
});


/* =========================================================
   E. Measurement configuration validation matrix
   ========================================================= */

const configurationFactoryCases: {
  name: string;
  create: () => GoalMeasurementConfig;
}[] = [
  {
    name: "completion",
    create: createCompletionConfiguration,
  },
  {
    name: "numerical increase",
    create: createIncreaseConfiguration,
  },
  {
    name: "numerical decrease",
    create: createDecreaseConfiguration,
  },
  {
    name: "numerical accumulation",
    create: createAccumulationConfiguration,
  },
  {
    name: "numerical maintain range",
    create: createMaintainRangeConfiguration,
  },
  {
    name: "percentage",
    create: createPercentageConfiguration,
  },
  {
    name: "equal milestone",
    create: createEqualMilestoneConfiguration,
  },
  {
    name: "custom milestone",
    create: createCustomMilestoneConfiguration,
  },
  {
    name: "qualitative",
    create: createQualitativeConfiguration,
  },
  {
    name: "hybrid increase",
    create: createHybridIncreaseConfiguration,
  },
  {
    name: "hybrid decrease",
    create: createHybridDecreaseConfiguration,
  },
  {
    name: "hybrid accumulation",
    create: createHybridAccumulationConfiguration,
  },
  {
    name: "hybrid percentage",
    create: createHybridPercentageConfiguration,
  },
];

describe.each(configurationFactoryCases)(
  "$name configuration factory",
  ({ create }) => {
    it("produces a valid default configuration", () => {
      const configuration = create();

      expect(
        goalMeasurementConfigSchema.parse(
          configuration,
        ),
      ).toEqual(configuration);
    });

    it("produces deterministic defaults", () => {
      expect(create()).toEqual(create());
    });

    it("creates independent configuration objects", () => {
      const first = create();

      const second = create();

      expect(first).not.toBe(second);

      expect(first).toEqual(second);
    });

    it("remains valid after another factory invocation", () => {
      const first = create();

      const snapshot = structuredClone(first);

      create();

      expect(first).toEqual(snapshot);

      expect(
        goalMeasurementConfigSchema.safeParse(first)
          .success,
      ).toBe(true);
    });
  },
);

/* =========================================================
   F. Individual measurement configuration defaults
   ========================================================= */

describe("individual configuration defaults", () => {
  it("creates a completion configuration", () => {
    expect(
      createCompletionConfiguration(),
    ).toEqual({
      type: "completion",
    });
  });

  it("creates an increasing numerical configuration", () => {
    expect(
      createIncreaseConfiguration(),
    ).toEqual({
      type: "numerical",

      mode: "increase",

      unit: "units",

      decimalPlaces: 0,

      baseline: 0,

      target: 100,
    });
  });

  it("creates a decreasing numerical configuration", () => {
    expect(
      createDecreaseConfiguration(),
    ).toEqual({
      type: "numerical",

      mode: "decrease",

      unit: "units",

      decimalPlaces: 0,

      baseline: 100,

      target: 0,
    });
  });

  it("creates an accumulation configuration", () => {
    expect(
      createAccumulationConfiguration(),
    ).toEqual({
      type: "numerical",

      mode: "accumulate",

      unit: "units",

      decimalPlaces: 0,

      startingValue: 0,

      target: 100,
    });
  });

  it("creates a maintain-range configuration", () => {
    expect(
      createMaintainRangeConfiguration(),
    ).toEqual({
      type: "numerical",

      mode: "maintain_range",

      unit: "units",

      decimalPlaces: 0,

      minimum: 10,

      maximum: 20,

      assessmentFrequency: "daily",
    });
  });

  it("creates a percentage configuration", () => {
    expect(
      createPercentageConfiguration(),
    ).toEqual({
      type: "percentage",

      startingPercentage: 0,
    });
  });

  it("creates an equally weighted milestone configuration", () => {
    expect(
      createEqualMilestoneConfiguration(),
    ).toEqual({
      type: "milestone",

      weightingMode: "equal",
    });
  });

  it("creates a custom-weighted milestone configuration", () => {
    expect(
      createCustomMilestoneConfiguration(),
    ).toEqual({
      type: "milestone",

      weightingMode: "custom",
    });
  });

  it("creates a qualitative configuration", () => {
    expect(
      createQualitativeConfiguration(),
    ).toEqual({
      type: "qualitative",
    });
  });
});

/* =========================================================
   G. Measurement configuration overrides
   ========================================================= */

describe("measurement configuration overrides", () => {
  it("supports increasing numerical overrides", () => {
    const configuration =
      createIncreaseConfiguration({
        unit: "kilometers",

        decimalPlaces: 2,

        baseline: 100,

        target: 500,
      });

    expect(configuration).toEqual({
      type: "numerical",

      mode: "increase",

      unit: "kilometers",

      decimalPlaces: 2,

      baseline: 100,

      target: 500,
    });

    expect(
      goalMeasurementConfigSchema.safeParse(
        configuration,
      ).success,
    ).toBe(true);
  });

  it("supports decreasing numerical overrides", () => {
    const configuration =
      createDecreaseConfiguration({
        unit: "kilograms",

        decimalPlaces: 1,

        baseline: 800,

        target: 700,
      });

    expect(configuration.baseline).toBe(800);

    expect(configuration.target).toBe(700);

    expect(configuration.unit).toBe("kilograms");

    expect(configuration.decimalPlaces).toBe(1);

    expect(
      goalMeasurementConfigSchema.safeParse(
        configuration,
      ).success,
    ).toBe(true);
  });

  it("supports accumulation overrides", () => {
    const configuration =
      createAccumulationConfiguration({
        startingValue: 50,

        target: 500,

        unit: "pages",
      });

    expect(configuration.startingValue).toBe(50);

    expect(configuration.target).toBe(500);

    expect(configuration.unit).toBe("pages");

    expect(
      goalMeasurementConfigSchema.safeParse(
        configuration,
      ).success,
    ).toBe(true);
  });

  it.each([
    "daily",
    "weekly",
    "monthly",
  ] as const)(
    "supports %s assessment frequency",
    (assessmentFrequency) => {
      const configuration =
        createMaintainRangeConfiguration({
          assessmentFrequency,
        });

      expect(
        configuration.assessmentFrequency,
      ).toBe(assessmentFrequency);

      expect(
        goalMeasurementConfigSchema.safeParse(
          configuration,
        ).success,
      ).toBe(true);
    },
  );

  it("supports custom maintain-range boundaries", () => {
    const configuration =
      createMaintainRangeConfiguration({
        minimum: 100,

        maximum: 200,
      });

    expect(configuration.minimum).toBe(100);

    expect(configuration.maximum).toBe(200);

    expect(
      goalMeasurementConfigSchema.safeParse(
        configuration,
      ).success,
    ).toBe(true);
  });

  it.each([
    0,
    1,
    2500,
    5000,
    9999,
    10000,
  ])(
    "supports starting percentage %s",
    (startingPercentage) => {
      const configuration =
        createPercentageConfiguration({
          startingPercentage,
        });

      expect(
        configuration.startingPercentage,
      ).toBe(startingPercentage);

      expect(
        goalMeasurementConfigSchema.safeParse(
          configuration,
        ).success,
      ).toBe(true);
    },
  );

  it("supports qualitative assessment overrides", () => {
    const configuration =
      createQualitativeConfiguration({
        assessmentPrompt: "How confident do you feel?",

        initialAssessment: 2,

        targetAssessment: 5,
      });

    expect(configuration).toEqual({
      type: "qualitative",

      assessmentPrompt: "How confident do you feel?",

      initialAssessment: 2,

      targetAssessment: 5,
    });

    expect(
      goalMeasurementConfigSchema.safeParse(
        configuration,
      ).success,
    ).toBe(true);
  });

  it("does not mutate frozen numerical overrides", () => {
    const overrides = Object.freeze({
      baseline: 10,

      target: 200,
    });

    const configuration =
      createIncreaseConfiguration(overrides);

    expect(configuration.baseline).toBe(10);

    expect(configuration.target).toBe(200);

    expect(overrides).toEqual({
      baseline: 10,

      target: 200,
    });
  });

  it("preserves defaults after overridden calls", () => {
    createIncreaseConfiguration({
      baseline: 50,

      target: 500,

      unit: "pages",
    });

    expect(
      createIncreaseConfiguration(),
    ).toEqual({
      type: "numerical",

      mode: "increase",

      unit: "units",

      decimalPlaces: 0,

      baseline: 0,

      target: 100,
    });
  });
});

/* =========================================================
   H. Hybrid measurement configuration factories
   ========================================================= */

const hybridFactoryCases = [
  {
    name: "increase",

    create: () =>
      createHybridIncreaseConfiguration(),

    createSecondary:
      createIncreaseConfiguration,
  },
  {
    name: "decrease",

    create: () =>
      createHybridDecreaseConfiguration(),

    createSecondary:
      createDecreaseConfiguration,
  },
  {
    name: "accumulation",

    create: () =>
      createHybridAccumulationConfiguration(),

    createSecondary:
      createAccumulationConfiguration,
  },
  {
    name: "percentage",

    create: () =>
      createHybridPercentageConfiguration(),

    createSecondary:
      createPercentageConfiguration,
  },
];

describe.each(hybridFactoryCases)(
  "hybrid $name configuration",
  ({ create, createSecondary }) => {
    it("creates the correct default components", () => {
      expect(create()).toEqual({
        type: "hybrid",

        milestoneWeight: 5000,

        secondaryWeight: 5000,

        milestoneComponent:
          createEqualMilestoneConfiguration(),

        secondaryComponent:
          createSecondary(),
      });
    });

    it("assigns the full measurement weight", () => {
      const configuration = create();

      expect(
        configuration.milestoneWeight +
          configuration.secondaryWeight,
      ).toBe(10000);
    });

    it("creates independent milestone components", () => {
      const first = create();

      const second = create();

      expect(
        first.milestoneComponent,
      ).not.toBe(second.milestoneComponent);
    });

    it("creates independent secondary components", () => {
      const first = create();

      const second = create();

      expect(
        first.secondaryComponent,
      ).not.toBe(second.secondaryComponent);
    });

    it("isolates nested milestone mutations", () => {
      const first = create();

      const second = create();

      first.milestoneComponent.weightingMode =
        "custom";

      expect(
        second.milestoneComponent.weightingMode,
      ).toBe("equal");
    });

    it("preserves default components after mutations", () => {
      const first = create();

      first.milestoneComponent.weightingMode =
        "custom";

      expect(
        create().milestoneComponent.weightingMode,
      ).toBe("equal");
    });
  },
);

describe("hybrid configuration overrides", () => {
  it("supports custom component weights", () => {
    const configuration =
      createHybridIncreaseConfiguration({
        milestoneWeight: 3000,

        secondaryWeight: 7000,
      });

    expect(
      configuration.milestoneWeight,
    ).toBe(3000);

    expect(
      configuration.secondaryWeight,
    ).toBe(7000);

    expect(
      goalMeasurementConfigSchema.safeParse(
        configuration,
      ).success,
    ).toBe(true);
  });

  it("supports custom milestone weighting", () => {
    const configuration =
      createHybridPercentageConfiguration({
        milestoneComponent: {
          weightingMode: "custom",
        },
      });

    expect(
      configuration.milestoneComponent,
    ).toEqual({
      type: "milestone",

      weightingMode: "custom",
    });

    expect(
      goalMeasurementConfigSchema.safeParse(
        configuration,
      ).success,
    ).toBe(true);
  });

  it("supports increasing secondary overrides", () => {
    const configuration =
      createHybridIncreaseConfiguration({
        secondaryComponent: {
          baseline: 20,

          target: 200,

          unit: "pages",
        },
      });

    expect(
      configuration.secondaryComponent,
    ).toEqual(
      createIncreaseConfiguration({
        baseline: 20,

        target: 200,

        unit: "pages",
      }),
    );

    expect(
      goalMeasurementConfigSchema.safeParse(
        configuration,
      ).success,
    ).toBe(true);
  });

  it("supports decreasing secondary overrides", () => {
    const configuration =
      createHybridDecreaseConfiguration({
        secondaryComponent: {
          baseline: 200,

          target: 20,
        },
      });

    expect(
      configuration.secondaryComponent,
    ).toEqual(
      createDecreaseConfiguration({
        baseline: 200,

        target: 20,
      }),
    );

    expect(
      goalMeasurementConfigSchema.safeParse(
        configuration,
      ).success,
    ).toBe(true);
  });

  it("supports accumulation secondary overrides", () => {
    const configuration =
      createHybridAccumulationConfiguration({
        secondaryComponent: {
          startingValue: 50,

          target: 500,
        },
      });

    expect(
      configuration.secondaryComponent,
    ).toEqual(
      createAccumulationConfiguration({
        startingValue: 50,

        target: 500,
      }),
    );

    expect(
      goalMeasurementConfigSchema.safeParse(
        configuration,
      ).success,
    ).toBe(true);
  });

  it("supports percentage secondary overrides", () => {
    const configuration =
      createHybridPercentageConfiguration({
        secondaryComponent: {
          startingPercentage: 7500,
        },
      });

    expect(
      configuration.secondaryComponent,
    ).toEqual(
      createPercentageConfiguration({
        startingPercentage: 7500,
      }),
    );

    expect(
      goalMeasurementConfigSchema.safeParse(
        configuration,
      ).success,
    ).toBe(true);
  });

  it("supports simultaneous root and component overrides", () => {
    const configuration =
      createHybridIncreaseConfiguration({
        milestoneWeight: 4000,

        secondaryWeight: 6000,

        milestoneComponent: {
          weightingMode: "custom",
        },

        secondaryComponent: {
          baseline: 10,

          target: 250,

          unit: "pages",
        },
      });

    expect(configuration).toEqual({
      type: "hybrid",

      milestoneWeight: 4000,

      secondaryWeight: 6000,

      milestoneComponent:
        createCustomMilestoneConfiguration(),

      secondaryComponent:
        createIncreaseConfiguration({
          baseline: 10,

          target: 250,

          unit: "pages",
        }),
    });

    expect(
      goalMeasurementConfigSchema.safeParse(
        configuration,
      ).success,
    ).toBe(true);
  });

  it("does not retain nested override objects", () => {
    const overrides = {
      milestoneComponent: {
        weightingMode: "custom" as const,
      },

      secondaryComponent: {
        baseline: 10,

        target: 200,
      },
    };

    const configuration =
      createHybridIncreaseConfiguration(
        overrides,
      );

    expect(
      configuration.milestoneComponent,
    ).not.toBe(overrides.milestoneComponent);

    expect(
      configuration.secondaryComponent,
    ).not.toBe(overrides.secondaryComponent);

    overrides.secondaryComponent.target = 999;

    expect(
      configuration.secondaryComponent.target,
    ).toBe(200);
  });

  it("accepts frozen nested overrides without mutation", () => {
    const overrides = Object.freeze({
      milestoneComponent: Object.freeze({
        weightingMode: "custom" as const,
      }),

      secondaryComponent: Object.freeze({
        startingPercentage: 2500,
      }),
    });

    const configuration =
      createHybridPercentageConfiguration(
        overrides,
      );

    expect(
      configuration.milestoneComponent.weightingMode,
    ).toBe("custom");

    expect(
      configuration.secondaryComponent.startingPercentage,
    ).toBe(2500);

    expect(overrides).toEqual({
      milestoneComponent: {
        weightingMode: "custom",
      },

      secondaryComponent: {
        startingPercentage: 2500,
      },
    });
  });
});

/* =========================================================
   I. Intentional invalid configuration fixtures
   ========================================================= */

describe("intentional invalid configuration fixtures", () => {
  it("preserves invalid increasing numerical boundaries", () => {
    const configuration =
      createIncreaseConfiguration({
        baseline: 100,

        target: 50,
      });

    expect(configuration.baseline).toBe(100);

    expect(configuration.target).toBe(50);

    expect(
      goalMeasurementConfigSchema.safeParse(
        configuration,
      ).success,
    ).toBe(false);
  });

  it("preserves invalid decreasing numerical boundaries", () => {
    const configuration =
      createDecreaseConfiguration({
        baseline: 50,

        target: 100,
      });

    expect(configuration.baseline).toBe(50);

    expect(configuration.target).toBe(100);

    expect(
      goalMeasurementConfigSchema.safeParse(
        configuration,
      ).success,
    ).toBe(false);
  });

  it("preserves a negative accumulation starting value", () => {
    const configuration =
      createAccumulationConfiguration({
        startingValue: -10,
      });

    expect(
      configuration.startingValue,
    ).toBe(-10);

    expect(
      goalMeasurementConfigSchema.safeParse(
        configuration,
      ).success,
    ).toBe(false);
  });

  it("preserves invalid maintain-range boundaries", () => {
    const configuration =
      createMaintainRangeConfiguration({
        minimum: 200,

        maximum: 100,
      });

    expect(configuration.minimum).toBe(200);

    expect(configuration.maximum).toBe(100);

    expect(
      goalMeasurementConfigSchema.safeParse(
        configuration,
      ).success,
    ).toBe(false);
  });

  it.each([
    -1,
    10001,
    1.5,
  ])(
    "preserves invalid starting percentage %s",
    (startingPercentage) => {
      const configuration =
        createPercentageConfiguration({
          startingPercentage,
        });

      expect(
        configuration.startingPercentage,
      ).toBe(startingPercentage);

      expect(
        goalMeasurementConfigSchema.safeParse(
          configuration,
        ).success,
      ).toBe(false);
    },
  );

  it("preserves invalid hybrid weight totals", () => {
    const configuration =
      createHybridPercentageConfiguration({
        milestoneWeight: 3000,

        secondaryWeight: 3000,
      });

    expect(
      configuration.milestoneWeight +
        configuration.secondaryWeight,
    ).toBe(6000);

    expect(
      goalMeasurementConfigSchema.safeParse(
        configuration,
      ).success,
    ).toBe(false);
  });

  it("preserves invalid nested hybrid configurations", () => {
    const configuration =
      createHybridIncreaseConfiguration({
        secondaryComponent: {
          baseline: 100,

          target: 50,
        },
      });

    expect(
      configuration.secondaryComponent.baseline,
    ).toBe(100);

    expect(
      configuration.secondaryComponent.target,
    ).toBe(50);

    expect(
      goalMeasurementConfigSchema.safeParse(
        configuration,
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   J. Complete measurement configuration collection
   ========================================================= */

function getConfigurationVariantKey(
  configuration: GoalMeasurementConfig,
): string {
  switch (configuration.type) {
    case "numerical":
      return `numerical:${configuration.mode}`;

    case "milestone":
      return `milestone:${configuration.weightingMode}`;

    case "hybrid":
      return configuration.secondaryComponent.type ===
        "numerical"
        ? `hybrid:numerical:${configuration.secondaryComponent.mode}`
        : "hybrid:percentage";

    default:
      return configuration.type;
  }
}

describe("createAllMeasurementConfigurations", () => {
  it("contains exactly thirteen configuration variants", () => {
    expect(
      createAllMeasurementConfigurations(),
    ).toHaveLength(13);
  });

  it("contains every expected configuration variant", () => {
    const keys =
      createAllMeasurementConfigurations().map(
        getConfigurationVariantKey,
      );

    expect(keys).toEqual([
      "completion",
      "numerical:increase",
      "numerical:decrease",
      "numerical:accumulate",
      "numerical:maintain_range",
      "percentage",
      "milestone:equal",
      "milestone:custom",
      "qualitative",
      "hybrid:numerical:increase",
      "hybrid:numerical:decrease",
      "hybrid:numerical:accumulate",
      "hybrid:percentage",
    ]);
  });

  it("contains no duplicate configuration variants", () => {
    const keys =
      createAllMeasurementConfigurations().map(
        getConfigurationVariantKey,
      );

    expect(
      new Set(keys).size,
    ).toBe(keys.length);
  });

  it("contains only valid default configurations", () => {
    for (
      const configuration of
      createAllMeasurementConfigurations()
    ) {
      expect(
        goalMeasurementConfigSchema.safeParse(
          configuration,
        ).success,
      ).toBe(true);
    }
  });

  it("matches the individual configuration factories", () => {
    expect(
      createAllMeasurementConfigurations(),
    ).toEqual(
      configurationFactoryCases.map(
        ({ create }) => create(),
      ),
    );
  });

  it("creates independent collection arrays", () => {
    const first =
      createAllMeasurementConfigurations();

    const second =
      createAllMeasurementConfigurations();

    expect(first).not.toBe(second);

    expect(first).toEqual(second);
  });

  it("creates independent collection members", () => {
    const first =
      createAllMeasurementConfigurations();

    const second =
      createAllMeasurementConfigurations();

    first.forEach(
      (configuration, index) => {
        expect(configuration).not.toBe(
          second[index],
        );
      },
    );
  });

  it("isolates collection mutations", () => {
    const first =
      createAllMeasurementConfigurations();

    const second =
      createAllMeasurementConfigurations();

    first.reverse();

    first.pop();

    expect(second).toHaveLength(13);

    expect(second).toEqual(
      createAllMeasurementConfigurations(),
    );
  });

  it("isolates nested hybrid mutations across collections", () => {
    const first =
      createAllMeasurementConfigurations();

    const second =
      createAllMeasurementConfigurations();

    for (const configuration of first) {
      if (configuration.type === "hybrid") {
        configuration.milestoneComponent.weightingMode =
          "custom";
      }
    }

    expect(second).toEqual(
      createAllMeasurementConfigurations(),
    );
  });

  it("does not share milestone components between hybrids", () => {
    const hybrids =
      createAllMeasurementConfigurations().filter(
        (configuration) =>
          configuration.type === "hybrid",
      );

    expect(hybrids).toHaveLength(4);

    const components = hybrids.map(
      (configuration) =>
        configuration.milestoneComponent,
    );

    expect(
      new Set(components).size,
    ).toBe(4);
  });
});

/* =========================================================
   K. Non-milestone measurement allocations
   ========================================================= */

const nonMilestoneConfigurationCases = [
  {
    name: "completion",
    create: createCompletionConfiguration,
  },
  {
    name: "numerical increase",
    create: createIncreaseConfiguration,
  },
  {
    name: "numerical decrease",
    create: createDecreaseConfiguration,
  },
  {
    name: "numerical accumulation",
    create: createAccumulationConfiguration,
  },
  {
    name: "numerical maintain range",
    create: createMaintainRangeConfiguration,
  },
  {
    name: "percentage",
    create: createPercentageConfiguration,
  },
  {
    name: "qualitative",
    create: createQualitativeConfiguration,
  },
];

describe.each(nonMilestoneConfigurationCases)(
  "$name measurement allocation",
  ({ create }) => {
    it("does not generate an unnecessary allocation", () => {
      expect(
        createMeasurementAllocation(create()),
      ).toBeUndefined();
    });

    it("does not mutate the measurement configuration", () => {
      const configuration = create();

      const snapshot = structuredClone(configuration);

      createMeasurementAllocation(configuration);

      expect(configuration).toEqual(snapshot);
    });

    it("accepts frozen measurement configurations", () => {
      const configuration = Object.freeze(create());

      expect(
        createMeasurementAllocation(configuration),
      ).toBeUndefined();
    });
  },
);

/* =========================================================
   L. Equal milestone allocations
   ========================================================= */

describe("equal milestone allocations", () => {
  it("creates the expected equal allocation", () => {
    expect(
      createMeasurementAllocation(
        createEqualMilestoneConfiguration(),
      ),
    ).toEqual({
      type: "equal",

      applicableMilestoneIds: [
        "milestone-1",
        "milestone-2",
      ],
    });
  });

  it("creates exactly two applicable milestones", () => {
    const allocation =
      createMeasurementAllocation(
        createEqualMilestoneConfiguration(),
      );

    if (allocation?.type !== "equal") {
      throw new Error("Expected an equal allocation.");
    }

    expect(
      allocation.applicableMilestoneIds,
    ).toHaveLength(2);
  });

  it("creates unique milestone identifiers", () => {
    const allocation =
      createMeasurementAllocation(
        createEqualMilestoneConfiguration(),
      );

    if (allocation?.type !== "equal") {
      throw new Error("Expected an equal allocation.");
    }

    expect(
      new Set(
        allocation.applicableMilestoneIds,
      ).size,
    ).toBe(
      allocation.applicableMilestoneIds.length,
    );
  });

  it("creates deterministic allocations", () => {
    expect(
      createMeasurementAllocation(
        createEqualMilestoneConfiguration(),
      ),
    ).toEqual(
      createMeasurementAllocation(
        createEqualMilestoneConfiguration(),
      ),
    );
  });

  it("creates independent allocation objects", () => {
    const configuration =
      createEqualMilestoneConfiguration();

    const first =
      createMeasurementAllocation(configuration);

    const second =
      createMeasurementAllocation(configuration);

    expect(first).not.toBe(second);

    expect(first).toEqual(second);
  });

  it("creates independent milestone identifier arrays", () => {
    const configuration =
      createEqualMilestoneConfiguration();

    const first =
      createMeasurementAllocation(configuration);

    const second =
      createMeasurementAllocation(configuration);

    if (
      first?.type !== "equal" ||
      second?.type !== "equal"
    ) {
      throw new Error("Expected equal allocations.");
    }

    expect(
      first.applicableMilestoneIds,
    ).not.toBe(
      second.applicableMilestoneIds,
    );
  });

  it("isolates milestone array mutations", () => {
    const configuration =
      createEqualMilestoneConfiguration();

    const first =
      createMeasurementAllocation(configuration);

    const second =
      createMeasurementAllocation(configuration);

    if (
      first?.type !== "equal" ||
      second?.type !== "equal"
    ) {
      throw new Error("Expected equal allocations.");
    }

    first.applicableMilestoneIds.push(
      "milestone-3",
    );

    expect(
      second.applicableMilestoneIds,
    ).toEqual([
      "milestone-1",
      "milestone-2",
    ]);
  });

  it("preserves default allocations after mutations", () => {
    const configuration =
      createEqualMilestoneConfiguration();

    const first =
      createMeasurementAllocation(configuration);

    if (first?.type !== "equal") {
      throw new Error("Expected an equal allocation.");
    }

    first.applicableMilestoneIds.length = 0;

    expect(
      createMeasurementAllocation(configuration),
    ).toEqual({
      type: "equal",

      applicableMilestoneIds: [
        "milestone-1",
        "milestone-2",
      ],
    });
  });
});

/* =========================================================
   M. Custom milestone allocations
   ========================================================= */

describe("custom milestone allocations", () => {
  it("creates the expected custom allocation", () => {
    expect(
      createMeasurementAllocation(
        createCustomMilestoneConfiguration(),
      ),
    ).toEqual({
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
    });
  });

  it("creates exactly two weighted milestones", () => {
    const allocation =
      createMeasurementAllocation(
        createCustomMilestoneConfiguration(),
      );

    if (allocation?.type !== "custom") {
      throw new Error("Expected a custom allocation.");
    }

    expect(allocation.weights).toHaveLength(2);
  });

  it("assigns the full available milestone weight", () => {
    const allocation =
      createMeasurementAllocation(
        createCustomMilestoneConfiguration(),
      );

    if (allocation?.type !== "custom") {
      throw new Error("Expected a custom allocation.");
    }

    const total = allocation.weights.reduce(
      (sum, entry) => sum + entry.weight,

      0,
    );

    expect(total).toBe(10000);
  });

  it("assigns positive weights to every milestone", () => {
    const allocation =
      createMeasurementAllocation(
        createCustomMilestoneConfiguration(),
      );

    if (allocation?.type !== "custom") {
      throw new Error("Expected a custom allocation.");
    }

    for (const entry of allocation.weights) {
      expect(entry.weight).toBeGreaterThan(0);
    }
  });

  it("creates unique weighted milestone identifiers", () => {
    const allocation =
      createMeasurementAllocation(
        createCustomMilestoneConfiguration(),
      );

    if (allocation?.type !== "custom") {
      throw new Error("Expected a custom allocation.");
    }

    const identifiers = allocation.weights.map(
      (entry) => entry.milestoneId,
    );

    expect(
      new Set(identifiers).size,
    ).toBe(identifiers.length);
  });

  it("creates deterministic custom allocations", () => {
    expect(
      createMeasurementAllocation(
        createCustomMilestoneConfiguration(),
      ),
    ).toEqual(
      createMeasurementAllocation(
        createCustomMilestoneConfiguration(),
      ),
    );
  });

  it("creates independent allocation objects", () => {
    const configuration =
      createCustomMilestoneConfiguration();

    const first =
      createMeasurementAllocation(configuration);

    const second =
      createMeasurementAllocation(configuration);

    expect(first).not.toBe(second);

    expect(first).toEqual(second);
  });

  it("creates independent weight arrays", () => {
    const configuration =
      createCustomMilestoneConfiguration();

    const first =
      createMeasurementAllocation(configuration);

    const second =
      createMeasurementAllocation(configuration);

    if (
      first?.type !== "custom" ||
      second?.type !== "custom"
    ) {
      throw new Error("Expected custom allocations.");
    }

    expect(first.weights).not.toBe(second.weights);
  });

  it("creates independent nested weight entries", () => {
    const configuration =
      createCustomMilestoneConfiguration();

    const first =
      createMeasurementAllocation(configuration);

    const second =
      createMeasurementAllocation(configuration);

    if (
      first?.type !== "custom" ||
      second?.type !== "custom"
    ) {
      throw new Error("Expected custom allocations.");
    }

    first.weights.forEach(
      (entry, index) => {
        expect(entry).not.toBe(
          second.weights[index],
        );
      },
    );
  });

  it("isolates nested weight mutations", () => {
    const configuration =
      createCustomMilestoneConfiguration();

    const first =
      createMeasurementAllocation(configuration);

    const second =
      createMeasurementAllocation(configuration);

    if (
      first?.type !== "custom" ||
      second?.type !== "custom"
    ) {
      throw new Error("Expected custom allocations.");
    }

    const firstEntry = first.weights[0];

    if (firstEntry === undefined) {
      throw new Error("Expected a weight entry.");
    }

    firstEntry.weight = 1000;

    firstEntry.milestoneId = "modified-milestone";

    expect(second.weights).toEqual([
      {
        milestoneId: "milestone-1",

        weight: 6000,
      },
      {
        milestoneId: "milestone-2",

        weight: 4000,
      },
    ]);
  });

  it("isolates weight array mutations", () => {
    const configuration =
      createCustomMilestoneConfiguration();

    const first =
      createMeasurementAllocation(configuration);

    const second =
      createMeasurementAllocation(configuration);

    if (
      first?.type !== "custom" ||
      second?.type !== "custom"
    ) {
      throw new Error("Expected custom allocations.");
    }

    first.weights.pop();

    expect(second.weights).toHaveLength(2);
  });

  it("preserves default allocations after mutations", () => {
    const configuration =
      createCustomMilestoneConfiguration();

    const first =
      createMeasurementAllocation(configuration);

    if (first?.type !== "custom") {
      throw new Error("Expected a custom allocation.");
    }

    first.weights.length = 0;

    expect(
      createMeasurementAllocation(configuration),
    ).toEqual({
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
    });
  });
});

/* =========================================================
   N. Hybrid milestone allocation matrix
   ========================================================= */

const hybridAllocationCases = [
  {
    name: "increase",

    createEqual: () =>
      createHybridIncreaseConfiguration(),

    createCustom: () =>
      createHybridIncreaseConfiguration({
        milestoneComponent: {
          weightingMode: "custom",
        },
      }),
  },
  {
    name: "decrease",

    createEqual: () =>
      createHybridDecreaseConfiguration(),

    createCustom: () =>
      createHybridDecreaseConfiguration({
        milestoneComponent: {
          weightingMode: "custom",
        },
      }),
  },
  {
    name: "accumulation",

    createEqual: () =>
      createHybridAccumulationConfiguration(),

    createCustom: () =>
      createHybridAccumulationConfiguration({
        milestoneComponent: {
          weightingMode: "custom",
        },
      }),
  },
  {
    name: "percentage",

    createEqual: () =>
      createHybridPercentageConfiguration(),

    createCustom: () =>
      createHybridPercentageConfiguration({
        milestoneComponent: {
          weightingMode: "custom",
        },
      }),
  },
];

describe.each(hybridAllocationCases)(
  "hybrid $name milestone allocations",
  ({ createEqual, createCustom }) => {
    it("creates an equal milestone allocation", () => {
      expect(
        createMeasurementAllocation(
          createEqual(),
        ),
      ).toEqual({
        type: "equal",

        applicableMilestoneIds: [
          "milestone-1",
          "milestone-2",
        ],
      });
    });

    it("creates a custom milestone allocation", () => {
      expect(
        createMeasurementAllocation(
          createCustom(),
        ),
      ).toEqual({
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
      });
    });

    it("matches standalone equal milestone allocation behavior", () => {
      expect(
        createMeasurementAllocation(
          createEqual(),
        ),
      ).toEqual(
        createMeasurementAllocation(
          createEqualMilestoneConfiguration(),
        ),
      );
    });

    it("matches standalone custom milestone allocation behavior", () => {
      expect(
        createMeasurementAllocation(
          createCustom(),
        ),
      ).toEqual(
        createMeasurementAllocation(
          createCustomMilestoneConfiguration(),
        ),
      );
    });

    it("does not mutate the hybrid configuration", () => {
      const configuration = createCustom();

      const snapshot =
        structuredClone(configuration);

      createMeasurementAllocation(configuration);

      expect(configuration).toEqual(snapshot);
    });

    it("accepts frozen hybrid configurations", () => {
      const configuration = createCustom();

      Object.freeze(
        configuration.milestoneComponent,
      );

      Object.freeze(
        configuration.secondaryComponent,
      );

      Object.freeze(configuration);

      expect(
        createMeasurementAllocation(configuration),
      ).toEqual(
        createMeasurementAllocation(
          createCustomMilestoneConfiguration(),
        ),
      );
    });

    it("creates independent hybrid allocations", () => {
      const configuration = createCustom();

      const first =
        createMeasurementAllocation(configuration);

      const second =
        createMeasurementAllocation(configuration);

      expect(first).not.toBe(second);

      expect(first).toEqual(second);
    });
  },
);

/* =========================================================
   O. Allocation isolation and weighting independence
   ========================================================= */

describe("allocation isolation", () => {
  it("does not scale milestone allocations by hybrid component weights", () => {
    const configuration =
      createHybridPercentageConfiguration({
        milestoneWeight: 3000,

        secondaryWeight: 7000,

        milestoneComponent: {
          weightingMode: "custom",
        },
      });

    const allocation =
      createMeasurementAllocation(configuration);

    if (allocation?.type !== "custom") {
      throw new Error("Expected a custom allocation.");
    }

    expect(
      allocation.weights.reduce(
        (sum, entry) => sum + entry.weight,

        0,
      ),
    ).toBe(10000);
  });

  it("preserves allocation behavior across secondary configuration changes", () => {
    const first =
      createHybridIncreaseConfiguration();

    const second =
      createHybridIncreaseConfiguration({
        secondaryComponent: {
          baseline: 100,

          target: 1000,

          decimalPlaces: 2,

          unit: "pages",
        },
      });

    expect(
      createMeasurementAllocation(first),
    ).toEqual(
      createMeasurementAllocation(second),
    );
  });

  it("does not share equal allocation arrays between standalone and hybrid measurements", () => {
    const standalone =
      createMeasurementAllocation(
        createEqualMilestoneConfiguration(),
      );

    const hybrid =
      createMeasurementAllocation(
        createHybridPercentageConfiguration(),
      );

    if (
      standalone?.type !== "equal" ||
      hybrid?.type !== "equal"
    ) {
      throw new Error("Expected equal allocations.");
    }

    expect(
      standalone.applicableMilestoneIds,
    ).not.toBe(
      hybrid.applicableMilestoneIds,
    );
  });

  it("does not share custom weight arrays between standalone and hybrid measurements", () => {
    const standalone =
      createMeasurementAllocation(
        createCustomMilestoneConfiguration(),
      );

    const hybrid =
      createMeasurementAllocation(
        createHybridPercentageConfiguration({
          milestoneComponent: {
            weightingMode: "custom",
          },
        }),
      );

    if (
      standalone?.type !== "custom" ||
      hybrid?.type !== "custom"
    ) {
      throw new Error("Expected custom allocations.");
    }

    expect(
      standalone.weights,
    ).not.toBe(hybrid.weights);

    standalone.weights.forEach(
      (entry, index) => {
        expect(entry).not.toBe(
          hybrid.weights[index],
        );
      },
    );
  });

  it("does not retroactively change an existing allocation when configuration weighting changes", () => {
    const configuration =
      createEqualMilestoneConfiguration();

    const original =
      createMeasurementAllocation(configuration);

    configuration.weightingMode = "custom";

    const subsequent =
      createMeasurementAllocation(configuration);

    expect(original?.type).toBe("equal");

    expect(subsequent?.type).toBe("custom");
  });

  it("generates allocations only for milestone-bearing configuration variants", () => {
    const configurations =
      createAllMeasurementConfigurations();

    const allocations = configurations.map(
      createMeasurementAllocation,
    );

    expect(
      allocations.filter(
        (allocation) => allocation !== undefined,
      ),
    ).toHaveLength(6);

    expect(
      allocations.filter(
        (allocation) => allocation === undefined,
      ),
    ).toHaveLength(7);
  });
});

/* =========================================================
   P. Default initial measurement states
   ========================================================= */

describe("default initial measurement states", () => {
  it("creates an incomplete completion state", () => {
    expect(
      createInitialMeasurementState(
        createCompletionConfiguration(),
      ),
    ).toEqual({
      type: "completion",
      isComplete: false,
    });
  });

  it("initializes increasing numerical measurements at their baseline", () => {
    expect(
      createInitialMeasurementState(
        createIncreaseConfiguration(),
      ),
    ).toEqual({
      type: "numerical",
      mode: "increase",
      currentValue: 0,
    });
  });

  it("initializes decreasing numerical measurements at their baseline", () => {
    expect(
      createInitialMeasurementState(
        createDecreaseConfiguration(),
      ),
    ).toEqual({
      type: "numerical",
      mode: "decrease",
      currentValue: 100,
    });
  });

  it("initializes accumulation measurements at their starting value", () => {
    expect(
      createInitialMeasurementState(
        createAccumulationConfiguration(),
      ),
    ).toEqual({
      type: "numerical",
      mode: "accumulate",
      currentValue: 0,
    });
  });

  it("initializes maintain-range measurements without observations", () => {
    expect(
      createInitialMeasurementState(
        createMaintainRangeConfiguration(),
      ),
    ).toEqual({
      type: "numerical",
      mode: "maintain_range",
      latestObservation: null,
      latestObservationDateKey: null,
    });
  });

  it("initializes percentage measurements at their starting percentage", () => {
    expect(
      createInitialMeasurementState(
        createPercentageConfiguration(),
      ),
    ).toEqual({
      type: "percentage",
      currentPercentage: 0,
    });
  });

  it("initializes equally weighted milestone measurements", () => {
    expect(
      createInitialMeasurementState(
        createEqualMilestoneConfiguration(),
      ),
    ).toEqual({
      type: "milestone",
      applicableMilestoneCount: 2,
      completedMilestoneCount: 0,
      completedWeight: null,
    });
  });

  it("initializes custom-weighted milestone measurements", () => {
    expect(
      createInitialMeasurementState(
        createCustomMilestoneConfiguration(),
      ),
    ).toEqual({
      type: "milestone",
      applicableMilestoneCount: 2,
      completedMilestoneCount: 0,
      completedWeight: 0,
    });
  });

  it("initializes qualitative measurements without assessments", () => {
    expect(
      createInitialMeasurementState(
        createQualitativeConfiguration(),
      ),
    ).toEqual({
      type: "qualitative",
      currentAssessment: null,
      latestAssessmentDateKey: null,
    });
  });
});

/* =========================================================
   Q. Configuration-dependent initial values
   ========================================================= */

describe("configuration-dependent initial values", () => {
  it.each([
    -100,
    -1,
    0,
    1,
    100,
    1000,
  ])(
    "preserves increasing numerical baseline %s",
    (baseline) => {
      expect(
        createInitialMeasurementState(
          createIncreaseConfiguration({
            baseline,
            target: baseline + 100,
          }),
        ),
      ).toEqual({
        type: "numerical",
        mode: "increase",
        currentValue: baseline,
      });
    },
  );

  it.each([
    -100,
    -1,
    0,
    1,
    100,
    1000,
  ])(
    "preserves decreasing numerical baseline %s",
    (baseline) => {
      expect(
        createInitialMeasurementState(
          createDecreaseConfiguration({
            baseline,
            target: baseline - 100,
          }),
        ),
      ).toEqual({
        type: "numerical",
        mode: "decrease",
        currentValue: baseline,
      });
    },
  );

  it.each([
    0,
    1,
    50,
    100,
    1000,
  ])(
    "preserves accumulation starting value %s",
    (startingValue) => {
      expect(
        createInitialMeasurementState(
          createAccumulationConfiguration({
            startingValue,
            target: startingValue + 100,
          }),
        ),
      ).toEqual({
        type: "numerical",
        mode: "accumulate",
        currentValue: startingValue,
      });
    },
  );

  it.each([
    0,
    1,
    2500,
    5000,
    9999,
    10000,
  ])(
    "preserves starting percentage %s",
    (startingPercentage) => {
      expect(
        createInitialMeasurementState(
          createPercentageConfiguration({
            startingPercentage,
          }),
        ),
      ).toEqual({
        type: "percentage",
        currentPercentage: startingPercentage,
      });
    },
  );

  it.each([
    1,
    2,
    3,
    4,
    5,
  ] as const)(
    "preserves initial qualitative assessment %s",
    (initialAssessment) => {
      expect(
        createInitialMeasurementState(
          createQualitativeConfiguration({
            initialAssessment,
          }),
        ),
      ).toEqual({
        type: "qualitative",
        currentAssessment: initialAssessment,
        latestAssessmentDateKey: null,
      });
    },
  );

  it.each([
    "daily",
    "weekly",
    "monthly",
  ] as const)(
    "initializes %s maintain-range measurements without observations",
    (assessmentFrequency) => {
      expect(
        createInitialMeasurementState(
          createMaintainRangeConfiguration({
            assessmentFrequency,
          }),
        ),
      ).toEqual({
        type: "numerical",
        mode: "maintain_range",
        latestObservation: null,
        latestObservationDateKey: null,
      });
    },
  );

  it("does not rescale numerical values using decimal precision", () => {
    expect(
      createInitialMeasurementState(
        createIncreaseConfiguration({
          baseline: 1250,
          target: 2500,
          decimalPlaces: 2,
        }),
      ),
    ).toEqual({
      type: "numerical",
      mode: "increase",
      currentValue: 1250,
    });
  });

  it("does not substitute a qualitative target for an initial assessment", () => {
    expect(
      createInitialMeasurementState(
        createQualitativeConfiguration({
          targetAssessment: 5,
        }),
      ),
    ).toEqual({
      type: "qualitative",
      currentAssessment: null,
      latestAssessmentDateKey: null,
    });
  });

  it("does not substitute maintain-range boundaries for observations", () => {
    expect(
      createInitialMeasurementState(
        createMaintainRangeConfiguration({
          minimum: 100,
          maximum: 200,
        }),
      ),
    ).toEqual({
      type: "numerical",
      mode: "maintain_range",
      latestObservation: null,
      latestObservationDateKey: null,
    });
  });
});

/* =========================================================
   R. Explicit milestone allocation states
   ========================================================= */

describe("explicit milestone allocation states", () => {
  it.each([
    0,
    1,
    2,
    5,
    10,
    100,
  ])(
    "initializes an equal allocation containing %s milestones",
    (count) => {
      const allocation = {
        type: "equal" as const,

        applicableMilestoneIds: Array.from(
          { length: count },
          (_, index) => `milestone-${index + 1}`,
        ),
      };

      expect(
        createInitialMilestoneState(
          createEqualMilestoneConfiguration(),
          allocation,
        ),
      ).toEqual({
        type: "milestone",
        applicableMilestoneCount: count,
        completedMilestoneCount: 0,
        completedWeight: null,
      });
    },
  );

  it("initializes an empty custom allocation without completed weight", () => {
    expect(
      createInitialMilestoneState(
        createCustomMilestoneConfiguration(),
        {
          type: "custom",
          weights: [],
        },
      ),
    ).toEqual({
      type: "milestone",
      applicableMilestoneCount: 0,
      completedMilestoneCount: 0,
      completedWeight: null,
    });
  });

  it("initializes a single custom-weighted milestone", () => {
    expect(
      createInitialMilestoneState(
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
      type: "milestone",
      applicableMilestoneCount: 1,
      completedMilestoneCount: 0,
      completedWeight: 0,
    });
  });

  it("initializes multiple custom-weighted milestones", () => {
    expect(
      createInitialMilestoneState(
        createCustomMilestoneConfiguration(),
        {
          type: "custom",
          weights: [
            {
              milestoneId: "milestone-1",
              weight: 2000,
            },
            {
              milestoneId: "milestone-2",
              weight: 3000,
            },
            {
              milestoneId: "milestone-3",
              weight: 5000,
            },
          ],
        },
      ),
    ).toEqual({
      type: "milestone",
      applicableMilestoneCount: 3,
      completedMilestoneCount: 0,
      completedWeight: 0,
    });
  });

  it("honors an explicit empty equal allocation", () => {
    expect(
      createInitialMeasurementState(
        createEqualMilestoneConfiguration(),
        {
          type: "equal",
          applicableMilestoneIds: [],
        },
      ),
    ).toEqual({
      type: "milestone",
      applicableMilestoneCount: 0,
      completedMilestoneCount: 0,
      completedWeight: null,
    });
  });

  it("honors an explicit empty custom allocation", () => {
    expect(
      createInitialMeasurementState(
        createCustomMilestoneConfiguration(),
        {
          type: "custom",
          weights: [],
        },
      ),
    ).toEqual({
      type: "milestone",
      applicableMilestoneCount: 0,
      completedMilestoneCount: 0,
      completedWeight: null,
    });
  });

  it("does not mutate the supplied allocation", () => {
    const configuration =
      createCustomMilestoneConfiguration();

    const allocation =
      createMeasurementAllocation(configuration);

    if (allocation?.type !== "custom") {
      throw new Error("Expected a custom allocation.");
    }

    const snapshot = structuredClone(allocation);

    createInitialMilestoneState(
      configuration,
      allocation,
    );

    expect(allocation).toEqual(snapshot);
  });

  it("does not retroactively modify a state when its allocation changes", () => {
    const configuration =
      createEqualMilestoneConfiguration();

    const allocation = {
      type: "equal" as const,
      applicableMilestoneIds: [
        "milestone-1",
        "milestone-2",
      ],
    };

    const state =
      createInitialMilestoneState(
        configuration,
        allocation,
      );

    allocation.applicableMilestoneIds.push(
      "milestone-3",
    );

    expect(
      state.applicableMilestoneCount,
    ).toBe(2);

    expect(
      createInitialMilestoneState(
        configuration,
        allocation,
      ).applicableMilestoneCount,
    ).toBe(3);
  });
});

/* =========================================================
   S. Hybrid initial measurement states
   ========================================================= */

const hybridInitialStateCases = [
  {
    name: "increase",

    create: () =>
      createHybridIncreaseConfiguration({
        secondaryComponent: {
          baseline: 25,
        },
      }),

    expectedSecondary: {
      type: "numerical",
      mode: "increase",
      currentValue: 25,
    },
  },
  {
    name: "decrease",

    create: () =>
      createHybridDecreaseConfiguration({
        secondaryComponent: {
          baseline: 75,
        },
      }),

    expectedSecondary: {
      type: "numerical",
      mode: "decrease",
      currentValue: 75,
    },
  },
  {
    name: "accumulation",

    create: () =>
      createHybridAccumulationConfiguration({
        secondaryComponent: {
          startingValue: 50,
        },
      }),

    expectedSecondary: {
      type: "numerical",
      mode: "accumulate",
      currentValue: 50,
    },
  },
  {
    name: "percentage",

    create: () =>
      createHybridPercentageConfiguration({
        secondaryComponent: {
          startingPercentage: 2500,
        },
      }),

    expectedSecondary: {
      type: "percentage",
      currentPercentage: 2500,
    },
  },
];

describe.each(hybridInitialStateCases)(
  "hybrid $name initial measurement state",
  ({ create, expectedSecondary }) => {
    it("initializes both measurement components", () => {
      expect(
        createInitialMeasurementState(create()),
      ).toEqual({
        type: "hybrid",

        milestoneComponent: {
          type: "milestone",
          applicableMilestoneCount: 2,
          completedMilestoneCount: 0,
          completedWeight: null,
        },

        secondaryComponent: expectedSecondary,
      });
    });

    it("initializes custom-weighted milestone components", () => {
      const configuration = create();

      configuration.milestoneComponent.weightingMode =
        "custom";

      expect(
        createInitialMeasurementState(configuration),
      ).toEqual({
        type: "hybrid",

        milestoneComponent: {
          type: "milestone",
          applicableMilestoneCount: 2,
          completedMilestoneCount: 0,
          completedWeight: 0,
        },

        secondaryComponent: expectedSecondary,
      });
    });

    it("honors explicit empty equal allocations", () => {
      expect(
        createInitialMeasurementState(
          create(),
          {
            type: "equal",
            applicableMilestoneIds: [],
          },
        ),
      ).toEqual({
        type: "hybrid",

        milestoneComponent: {
          type: "milestone",
          applicableMilestoneCount: 0,
          completedMilestoneCount: 0,
          completedWeight: null,
        },

        secondaryComponent: expectedSecondary,
      });
    });

    it("honors explicit empty custom allocations", () => {
      const configuration = create();

      configuration.milestoneComponent.weightingMode =
        "custom";

      expect(
        createInitialMeasurementState(
          configuration,
          {
            type: "custom",
            weights: [],
          },
        ),
      ).toEqual({
        type: "hybrid",

        milestoneComponent: {
          type: "milestone",
          applicableMilestoneCount: 0,
          completedMilestoneCount: 0,
          completedWeight: null,
        },

        secondaryComponent: expectedSecondary,
      });
    });

    it("does not scale initial component values using hybrid weights", () => {
      const configuration = create();

      configuration.milestoneWeight = 3000;

      configuration.secondaryWeight = 7000;

      const state =
        createInitialMeasurementState(configuration);

      if (state.type !== "hybrid") {
        throw new Error("Expected a hybrid state.");
      }

      expect(
        state.secondaryComponent,
      ).toEqual(expectedSecondary);
    });

    it("creates independent nested measurement states", () => {
      const configuration = create();

      const first =
        createInitialMeasurementState(configuration);

      const second =
        createInitialMeasurementState(configuration);

      if (
        first.type !== "hybrid" ||
        second.type !== "hybrid"
      ) {
        throw new Error("Expected hybrid states.");
      }

      expect(first).not.toBe(second);

      expect(
        first.milestoneComponent,
      ).not.toBe(second.milestoneComponent);

      expect(
        first.secondaryComponent,
      ).not.toBe(second.secondaryComponent);

      expect(first).toEqual(second);
    });

    it("isolates mutations between generated milestone states", () => {
      const configuration = create();

      const first =
        createInitialMeasurementState(configuration);

      const second =
        createInitialMeasurementState(configuration);

      if (
        first.type !== "hybrid" ||
        second.type !== "hybrid"
      ) {
        throw new Error("Expected hybrid states.");
      }

      first.milestoneComponent.completedMilestoneCount =
        1;

      expect(
        second.milestoneComponent.completedMilestoneCount,
      ).toBe(0);
    });

    it("does not mutate the supplied hybrid configuration", () => {
      const configuration = create();

      const snapshot =
        structuredClone(configuration);

      createInitialMeasurementState(configuration);

      expect(configuration).toEqual(snapshot);
    });
  },
);

/* =========================================================
   T. General initial measurement state independence
   ========================================================= */

describe.each(configurationFactoryCases)(
  "$name initial state independence",
  ({ create }) => {
    it("creates deterministic initial states", () => {
      const configuration = create();

      expect(
        createInitialMeasurementState(configuration),
      ).toEqual(
        createInitialMeasurementState(configuration),
      );
    });

    it("creates independent state objects", () => {
      const configuration = create();

      const first =
        createInitialMeasurementState(configuration);

      const second =
        createInitialMeasurementState(configuration);

      expect(first).not.toBe(second);

      expect(first).toEqual(second);
    });

    it("preserves the original measurement configuration", () => {
      const configuration = create();

      const snapshot =
        structuredClone(configuration);

      createInitialMeasurementState(configuration);

      expect(configuration).toEqual(snapshot);
    });

    it("accepts frozen measurement configurations", () => {
      const configuration = create();

      if (configuration.type === "hybrid") {
        Object.freeze(
          configuration.milestoneComponent,
        );

        Object.freeze(
          configuration.secondaryComponent,
        );
      }

      Object.freeze(configuration);

      expect(
        createInitialMeasurementState(configuration),
      ).toEqual(
        createInitialMeasurementState(create()),
      );
    });
  },
);

/* =========================================================
   U. Default historical measurement revision
   ========================================================= */

describe("createMeasurementRevision", () => {
  it("creates a valid default measurement revision", () => {
    const revision = createMeasurementRevision();

    expect(
      goalMeasurementRevisionSchema.parse(revision),
    ).toEqual(revision);
  });

  it("creates the expected default revision metadata", () => {
    expect(
      createMeasurementRevision(),
    ).toMatchObject({
      id: "measurement-revision-1",

      userId: FIXTURE_USER_ID,

      goalId: FIXTURE_GOAL_ID,

      type: "measurement",

      revision: 1,

      previousRevision: null,

      operationId: "measurement-operation-1",

      effectiveDateKey: FIXTURE_DATE_KEY,

      createdAt: FIXTURE_TIMESTAMP,

      structuralVersion: 1,

      historyVersion: 1,
    });
  });

  it("defaults to an increasing numerical configuration", () => {
    expect(
      createMeasurementRevision().configuration,
    ).toEqual(
      createIncreaseConfiguration(),
    );
  });

  it("creates an initial transition for the first revision", () => {
    expect(
      createMeasurementRevision().transition,
    ).toEqual({
      type: "initial",

      initialState: {
        type: "numerical",

        mode: "increase",

        currentValue: 0,
      },
    });
  });

  it("does not include unnecessary milestone allocations", () => {
    expect(
      createMeasurementRevision(),
    ).not.toHaveProperty("milestoneAllocation");
  });

  it("creates deterministic measurement revisions", () => {
    expect(
      createMeasurementRevision(),
    ).toEqual(
      createMeasurementRevision(),
    );
  });

  it("creates independent measurement revision objects", () => {
    const first = createMeasurementRevision();

    const second = createMeasurementRevision();

    expect(first).not.toBe(second);

    expect(first).toEqual(second);
  });

  it("creates independent configuration objects", () => {
    const first = createMeasurementRevision();

    const second = createMeasurementRevision();

    expect(
      first.configuration,
    ).not.toBe(second.configuration);
  });

  it("creates independent transition objects", () => {
    const first = createMeasurementRevision();

    const second = createMeasurementRevision();

    expect(
      first.transition,
    ).not.toBe(second.transition);
  });
});

/* =========================================================
   V. Historical measurement revision validation matrix
   ========================================================= */

describe.each(configurationFactoryCases)(
  "$name historical measurement revisions",
  ({ create }) => {
    it("creates a schema-valid initial revision", () => {
      const revision =
        createInitialMeasurementRevision(
          create(),
        );

      expect(
        goalMeasurementRevisionSchema.parse(
          revision,
        ),
      ).toEqual(revision);
    });

    it("creates a schema-valid subsequent revision", () => {
      const revision =
        createSubsequentMeasurementRevision(
          create(),
        );

      expect(
        goalMeasurementRevisionSchema.parse(
          revision,
        ),
      ).toEqual(revision);
    });

    it("preserves the supplied measurement configuration", () => {
      const configuration = create();

      const revision =
        createInitialMeasurementRevision(
          configuration,
        );

      expect(
        revision.configuration,
      ).toEqual(configuration);
    });

    it("creates an independent configuration snapshot", () => {
      const configuration = create();

      const revision =
        createInitialMeasurementRevision(
          configuration,
        );

      expect(
        revision.configuration,
      ).not.toBe(configuration);
    });

    it("constructs the correct initial transition", () => {
      const configuration = create();

      const revision =
        createInitialMeasurementRevision(
          configuration,
        );

      expect(revision.transition).toEqual({
        type: "initial",

        initialState:
          createInitialMeasurementState(
            configuration,
          ),
      });
    });

    it("constructs the correct explicit reset transition", () => {
      const configuration = create();

      const revision =
        createSubsequentMeasurementRevision(
          configuration,
        );

      expect(revision.transition).toEqual({
        type: "explicit_reset",

        initialState:
          createInitialMeasurementState(
            configuration,
          ),
      });
    });

    it("constructs the appropriate milestone allocation", () => {
      const configuration = create();

      const revision =
        createInitialMeasurementRevision(
          configuration,
        );

      const expectedAllocation =
        createMeasurementAllocation(
          configuration,
        );

      expect(
        revision.milestoneAllocation,
      ).toEqual(expectedAllocation);
    });

    it("does not mutate the supplied configuration", () => {
      const configuration = create();

      const snapshot =
        structuredClone(configuration);

      createInitialMeasurementRevision(
        configuration,
      );

      expect(configuration).toEqual(snapshot);
    });

    it("accepts frozen measurement configurations", () => {
      const configuration = create();

      if (configuration.type === "hybrid") {
        Object.freeze(
          configuration.milestoneComponent,
        );

        Object.freeze(
          configuration.secondaryComponent,
        );
      }

      Object.freeze(configuration);

      const revision =
        createInitialMeasurementRevision(
          configuration,
        );

      expect(
        goalMeasurementRevisionSchema.safeParse(
          revision,
        ).success,
      ).toBe(true);
    });

    it("creates independent historical revision snapshots", () => {
      const configuration = create();

      const first =
        createInitialMeasurementRevision(
          configuration,
        );

      const second =
        createInitialMeasurementRevision(
          configuration,
        );

      expect(first).toEqual(second);

      expect(first).not.toBe(second);

      expect(
        first.configuration,
      ).not.toBe(second.configuration);

      expect(
        first.transition,
      ).not.toBe(second.transition);
    });
  },
);

/* =========================================================
   W. Historical revision sequencing and metadata
   ========================================================= */

describe("historical revision sequencing", () => {
  it("assigns the correct initial revision metadata", () => {
    const revision =
      createInitialMeasurementRevision();

    expect(revision.revision).toBe(1);

    expect(
      revision.previousRevision,
    ).toBeNull();

    expect(
      revision.transition.type,
    ).toBe("initial");
  });

  it("assigns the correct subsequent revision metadata", () => {
    const revision =
      createSubsequentMeasurementRevision();

    expect(revision.revision).toBe(2);

    expect(
      revision.previousRevision,
    ).toBe(1);

    expect(
      revision.transition.type,
    ).toBe("explicit_reset");
  });

  it.each([
    2,
    3,
    10,
    100,
    1000,
  ])(
    "constructs historical revision %s",
    (revisionNumber) => {
      const revision =
        createMeasurementRevision({
          revision: revisionNumber,
        });

      expect(revision.revision).toBe(
        revisionNumber,
      );

      expect(
        revision.previousRevision,
      ).toBe(revisionNumber - 1);

      expect(revision.id).toBe(
        `measurement-revision-${revisionNumber}`,
      );

      expect(revision.operationId).toBe(
        `measurement-operation-${revisionNumber}`,
      );

      expect(
        revision.transition.type,
      ).toBe("explicit_reset");

      expect(
        goalMeasurementRevisionSchema.safeParse(
          revision,
        ).success,
      ).toBe(true);
    },
  );

  it("generates distinct revision identifiers", () => {
    const first =
      createMeasurementRevision({
        revision: 1,
      });

    const second =
      createMeasurementRevision({
        revision: 2,
      });

    expect(first.id).not.toBe(second.id);
  });

  it("generates distinct operation identifiers", () => {
    const first =
      createMeasurementRevision({
        revision: 1,
      });

    const second =
      createMeasurementRevision({
        revision: 2,
      });

    expect(
      first.operationId,
    ).not.toBe(second.operationId);
  });

  it("supports independent structural and history versions", () => {
    const revision =
      createMeasurementRevision({
        revision: 3,

        structuralVersion: 7,

        historyVersion: 25,
      });

    expect(revision.revision).toBe(3);

    expect(
      revision.structuralVersion,
    ).toBe(7);

    expect(
      revision.historyVersion,
    ).toBe(25);

    expect(
      goalMeasurementRevisionSchema.safeParse(
        revision,
      ).success,
    ).toBe(true);
  });

  it("supports independent ownership overrides", () => {
    const revision =
      createMeasurementRevision({
        userId: "another-user",

        goalId: "another-goal",
      });

    expect(revision.userId).toBe(
      "another-user",
    );

    expect(revision.goalId).toBe(
      "another-goal",
    );

    expect(
      goalMeasurementRevisionSchema.safeParse(
        revision,
      ).success,
    ).toBe(true);
  });

  it("supports explicit document and operation identifiers", () => {
    const revision =
      createMeasurementRevision({
        id: "custom-measurement-revision",

        operationId: "custom-operation",
      });

    expect(revision.id).toBe(
      "custom-measurement-revision",
    );

    expect(revision.operationId).toBe(
      "custom-operation",
    );
  });

  it("supports independent effective and recording dates", () => {
    const revision =
      createMeasurementRevision({
        effectiveDateKey: "2026-12-01",

        createdAt: "2026-12-08T12:00:00Z",
      });

    expect(
      revision.effectiveDateKey,
    ).toBe("2026-12-01");

    expect(
      revision.createdAt,
    ).toBe("2026-12-08T12:00:00Z");

    expect(
      goalMeasurementRevisionSchema.safeParse(
        revision,
      ).success,
    ).toBe(true);
  });

  it("preserves defaults after overridden calls", () => {
    createMeasurementRevision({
      revision: 10,

      userId: "another-user",

      goalId: "another-goal",
    });

    const revision =
      createMeasurementRevision();

    expect(revision.revision).toBe(1);

    expect(revision.userId).toBe(
      FIXTURE_USER_ID,
    );

    expect(revision.goalId).toBe(
      FIXTURE_GOAL_ID,
    );
  });
});

/* =========================================================
   X. Explicit historical transition overrides
   ========================================================= */

describe("explicit measurement transition overrides", () => {
  it("preserves an explicitly supplied initial state", () => {
    const revision =
      createMeasurementRevision({
        configuration:
          createPercentageConfiguration({
            startingPercentage: 2500,
          }),

        transition: {
          type: "initial",

          initialState: {
            type: "percentage",

            currentPercentage: 2500,
          },
        },
      });

    expect(revision.transition).toEqual({
      type: "initial",

      initialState: {
        type: "percentage",

        currentPercentage: 2500,
      },
    });

    expect(
      goalMeasurementRevisionSchema.safeParse(
        revision,
      ).success,
    ).toBe(true);
  });

  it("supports inherited transitions", () => {
    const revision =
      createMeasurementRevision({
        revision: 2,

        transition: {
          type: "inherited",

          sourceRevision: 1,
        },
      });

    expect(revision.transition).toEqual({
      type: "inherited",

      sourceRevision: 1,
    });

    expect(
      goalMeasurementRevisionSchema.safeParse(
        revision,
      ).success,
    ).toBe(true);
  });

  it.each([
    "reject",
    "half_up",
    "toward_zero",
  ] as const)(
    "supports converted transitions using %s rounding",
    (roundingMode) => {
      const revision =
        createMeasurementRevision({
          revision: 2,

          configuration:
            createIncreaseConfiguration(),

          transition: {
            type: "converted",

            sourceRevision: 1,

            numerator: 2,

            denominator: 1,

            roundingMode,
          },
        });

      expect(revision.transition).toEqual({
        type: "converted",

        sourceRevision: 1,

        numerator: 2,

        denominator: 1,

        roundingMode,
      });

      expect(
        goalMeasurementRevisionSchema.safeParse(
          revision,
        ).success,
      ).toBe(true);
    },
  );

  it("supports derived milestone transitions", () => {
    const revision =
      createMeasurementRevision({
        revision: 2,

        structuralVersion: 3,

        configuration:
          createEqualMilestoneConfiguration(),

        transition: {
          type: "derived",

          structuralVersion: 3,
        },
      });

    expect(revision.transition).toEqual({
      type: "derived",

      structuralVersion: 3,
    });

    expect(
      goalMeasurementRevisionSchema.safeParse(
        revision,
      ).success,
    ).toBe(true);
  });

  it("supports explicit reset transitions", () => {
    const revision =
      createMeasurementRevision({
        revision: 2,

        configuration:
          createPercentageConfiguration({
            startingPercentage: 5000,
          }),

        transition: {
          type: "explicit_reset",

          initialState: {
            type: "percentage",

            currentPercentage: 5000,
          },
        },
      });

    expect(
      goalMeasurementRevisionSchema.safeParse(
        revision,
      ).success,
    ).toBe(true);
  });

  it("does not retain caller-owned transition objects", () => {
    const transition = {
      type: "inherited" as const,

      sourceRevision: 1,
    };

    const revision =
      createMeasurementRevision({
        revision: 2,

        transition,
      });

    expect(
      revision.transition,
    ).not.toBe(transition);

    transition.sourceRevision = 99;

    expect(revision.transition).toEqual({
      type: "inherited",

      sourceRevision: 1,
    });
  });
});

/* =========================================================
   Y. Explicit historical allocation overrides
   ========================================================= */

describe("explicit historical allocation overrides", () => {
  it("supports empty equal allocations", () => {
    const revision =
      createInitialMeasurementRevision(
        createEqualMilestoneConfiguration(),

        {
          milestoneAllocation: {
            type: "equal",

            applicableMilestoneIds: [],
          },
        },
      );

    expect(revision.transition).toEqual({
      type: "initial",

      initialState: {
        type: "milestone",

        applicableMilestoneCount: 0,

        completedMilestoneCount: 0,

        completedWeight: null,
      },
    });

    expect(
      goalMeasurementRevisionSchema.safeParse(
        revision,
      ).success,
    ).toBe(true);
  });

  it("supports empty custom allocations", () => {
    const revision =
      createInitialMeasurementRevision(
        createCustomMilestoneConfiguration(),

        {
          milestoneAllocation: {
            type: "custom",

            weights: [],
          },
        },
      );

    expect(revision.transition).toEqual({
      type: "initial",

      initialState: {
        type: "milestone",

        applicableMilestoneCount: 0,

        completedMilestoneCount: 0,

        completedWeight: null,
      },
    });

    expect(
      goalMeasurementRevisionSchema.safeParse(
        revision,
      ).success,
    ).toBe(true);
  });

  it("supports custom milestone identifiers", () => {
    const revision =
      createInitialMeasurementRevision(
        createEqualMilestoneConfiguration(),

        {
          milestoneAllocation: {
            type: "equal",

            applicableMilestoneIds: [
              "first",
              "second",
              "third",
            ],
          },
        },
      );

    expect(
      revision.milestoneAllocation,
    ).toEqual({
      type: "equal",

      applicableMilestoneIds: [
        "first",
        "second",
        "third",
      ],
    });

    expect(revision.transition).toMatchObject({
      initialState: {
        applicableMilestoneCount: 3,
      },
    });

    expect(
      goalMeasurementRevisionSchema.safeParse(
        revision,
      ).success,
    ).toBe(true);
  });

  it("supports custom milestone weights", () => {
    const revision =
      createInitialMeasurementRevision(
        createCustomMilestoneConfiguration(),

        {
          milestoneAllocation: {
            type: "custom",

            weights: [
              {
                milestoneId: "first",

                weight: 2500,
              },
              {
                milestoneId: "second",

                weight: 7500,
              },
            ],
          },
        },
      );

    expect(
      goalMeasurementRevisionSchema.safeParse(
        revision,
      ).success,
    ).toBe(true);
  });

  it("does not retain caller-owned allocation arrays", () => {
    const allocation = {
      type: "equal" as const,

      applicableMilestoneIds: [
        "milestone-1",
      ],
    };

    const revision =
      createInitialMeasurementRevision(
        createEqualMilestoneConfiguration(),

        {
          milestoneAllocation: allocation,
        },
      );

    expect(
      revision.milestoneAllocation,
    ).not.toBe(allocation);

    allocation.applicableMilestoneIds.push(
      "milestone-2",
    );

    expect(
      revision.milestoneAllocation,
    ).toEqual({
      type: "equal",

      applicableMilestoneIds: [
        "milestone-1",
      ],
    });
  });

  it("does not retain caller-owned nested weight entries", () => {
    const allocation = {
      type: "custom" as const,

      weights: [
        {
          milestoneId: "milestone-1",

          weight: 10000,
        },
      ],
    };

    const revision =
      createInitialMeasurementRevision(
        createCustomMilestoneConfiguration(),

        {
          milestoneAllocation: allocation,
        },
      );

    allocation.weights[0].weight = 5000;

    expect(
      revision.milestoneAllocation,
    ).toEqual({
      type: "custom",

      weights: [
        {
          milestoneId: "milestone-1",

          weight: 10000,
        },
      ],
    });
  });
});

/* =========================================================
   Z. Intentional invalid historical revision fixtures
   ========================================================= */

describe("intentional invalid measurement revisions", () => {
  it("preserves an invalid revision number", () => {
    const revision =
      createMeasurementRevision({
        revision: 0,
      });

    expect(revision.revision).toBe(0);

    expect(
      goalMeasurementRevisionSchema.safeParse(
        revision,
      ).success,
    ).toBe(false);
  });

  it("preserves an invalid predecessor reference", () => {
    const revision =
      createMeasurementRevision({
        revision: 3,

        previousRevision: 1,
      });

    expect(
      revision.previousRevision,
    ).toBe(1);

    expect(
      goalMeasurementRevisionSchema.safeParse(
        revision,
      ).success,
    ).toBe(false);
  });

  it("preserves an invalid initial transition on a subsequent revision", () => {
    const revision =
      createMeasurementRevision({
        revision: 2,

        transition: {
          type: "initial",

          initialState: {
            type: "numerical",

            mode: "increase",

            currentValue: 0,
          },
        },
      });

    expect(
      revision.transition.type,
    ).toBe("initial");

    expect(
      goalMeasurementRevisionSchema.safeParse(
        revision,
      ).success,
    ).toBe(false);
  });

  it("preserves an incompatible initial measurement state", () => {
    const revision =
      createMeasurementRevision({
        configuration:
          createPercentageConfiguration(),

        transition: {
          type: "initial",

          initialState: {
            type: "completion",

            isComplete: false,
          },
        },
      });

    expect(
      goalMeasurementRevisionSchema.safeParse(
        revision,
      ).success,
    ).toBe(false);
  });

  it("preserves an invalid measurement configuration", () => {
    const configuration =
      createIncreaseConfiguration({
        baseline: 100,

        target: 50,
      });

    const revision =
      createMeasurementRevision({
        configuration,
      });

    expect(
      revision.configuration,
    ).toEqual(configuration);

    expect(
      goalMeasurementRevisionSchema.safeParse(
        revision,
      ).success,
    ).toBe(false);
  });

  it("preserves an explicitly missing required milestone allocation", () => {
    const revision =
      createInitialMeasurementRevision(
        createEqualMilestoneConfiguration(),

        {
          milestoneAllocation: undefined,
        },
      );

    expect(
      revision.milestoneAllocation,
    ).toBeUndefined();

    expect(
      goalMeasurementRevisionSchema.safeParse(
        revision,
      ).success,
    ).toBe(false);
  });

  it("preserves an unnecessary milestone allocation", () => {
    const revision =
      createInitialMeasurementRevision(
        createPercentageConfiguration(),

        {
          milestoneAllocation: {
            type: "equal",

            applicableMilestoneIds: [
              "milestone-1",
            ],
          },
        },
      );

    expect(
      revision.milestoneAllocation,
    ).toBeDefined();

    expect(
      goalMeasurementRevisionSchema.safeParse(
        revision,
      ).success,
    ).toBe(false);
  });

  it("preserves invalid custom allocation weight totals", () => {
    const revision =
      createInitialMeasurementRevision(
        createCustomMilestoneConfiguration(),

        {
          milestoneAllocation: {
            type: "custom",

            weights: [
              {
                milestoneId: "milestone-1",

                weight: 5000,
              },
            ],
          },
        },
      );

    expect(
      goalMeasurementRevisionSchema.safeParse(
        revision,
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   AA. Progress operation validation matrix
   ========================================================= */

const progressOperationFactoryCases: {
  name: string;
  create: () => GoalProgressOperation;
  expected: GoalProgressOperation;
}[] = [
  {
    name: "set value",

    create: createSetValueOperation,

    expected: {
      type: "set_value",
      value: 50,
    },
  },
  {
    name: "add contribution",

    create: createAddContributionOperation,

    expected: {
      type: "add_contribution",
      amount: 25,
    },
  },
  {
    name: "subtract contribution",

    create: createSubtractContributionOperation,

    expected: {
      type: "subtract_contribution",
      amount: 10,
    },
  },
  {
    name: "set percentage",

    create: createSetPercentageOperation,

    expected: {
      type: "set_percentage",
      percentage: 5000,
    },
  },
  {
    name: "record assessment",

    create: createRecordAssessmentOperation,

    expected: {
      type: "record_assessment",
      assessment: 3,
    },
  },
  {
    name: "record observation",

    create: createRecordObservationOperation,

    expected: {
      type: "record_observation",
      value: 15,
      assessmentSlotKey: FIXTURE_DATE_KEY,
    },
  },
];

describe.each(progressOperationFactoryCases)(
  "$name progress operation factory",
  ({ create, expected }) => {
    it("creates the expected default operation", () => {
      expect(create()).toEqual(expected);
    });

    it("creates a schema-valid operation", () => {
      const operation = create();

      expect(
        goalProgressOperationSchema.parse(operation),
      ).toEqual(operation);
    });

    it("creates deterministic operation defaults", () => {
      expect(create()).toEqual(create());
    });

    it("creates independent operation objects", () => {
      const first = create();

      const second = create();

      expect(first).not.toBe(second);

      expect(first).toEqual(second);
    });

    it("preserves previously generated operations", () => {
      const first = create();

      const snapshot = structuredClone(first);

      create();

      expect(first).toEqual(snapshot);
    });

    it("does not share operation objects with expected fixtures", () => {
      expect(create()).not.toBe(expected);
    });
  },
);

/* =========================================================
   AB. Numerical progress operation boundaries
   ========================================================= */

const maximumFixtureScaledValue =
  GOAL_VALIDATION_LIMITS.maximumScaledValue;

describe("numerical progress operation boundaries", () => {
  it.each([
    -maximumFixtureScaledValue,
    -1000,
    -1,
    0,
    1,
    1000,
    maximumFixtureScaledValue,
  ])(
    "preserves valid absolute measurement value %s",
    (value) => {
      const operation =
        createSetValueOperation({
          value,
        });

      expect(operation.value).toBe(value);

      expect(
        goalProgressOperationSchema.safeParse(
          operation,
        ).success,
      ).toBe(true);
    },
  );

  it.each([
    1,
    10,
    1000,
    maximumFixtureScaledValue,
  ])(
    "preserves valid contribution amount %s",
    (amount) => {
      const operation =
        createAddContributionOperation({
          amount,
        });

      expect(operation.amount).toBe(amount);

      expect(
        goalProgressOperationSchema.safeParse(
          operation,
        ).success,
      ).toBe(true);
    },
  );

  it.each([
    1,
    10,
    1000,
    maximumFixtureScaledValue,
  ])(
    "preserves valid subtraction amount %s",
    (amount) => {
      const operation =
        createSubtractContributionOperation({
          amount,
        });

      expect(operation.amount).toBe(amount);

      expect(
        goalProgressOperationSchema.safeParse(
          operation,
        ).success,
      ).toBe(true);
    },
  );

  it.each([
    -maximumFixtureScaledValue,
    -100,
    -1,
    0,
    1,
    100,
    maximumFixtureScaledValue,
  ])(
    "preserves valid observation value %s",
    (value) => {
      const operation =
        createRecordObservationOperation({
          value,
        });

      expect(operation.value).toBe(value);

      expect(
        goalProgressOperationSchema.safeParse(
          operation,
        ).success,
      ).toBe(true);
    },
  );
});

/* =========================================================
   AC. Percentage and assessment operation boundaries
   ========================================================= */

describe("percentage progress operation boundaries", () => {
  it.each([
    0,
    1,
    2500,
    5000,
    7500,
    9999,
    10000,
  ])(
    "preserves percentage value %s",
    (percentage) => {
      const operation =
        createSetPercentageOperation({
          percentage,
        });

      expect(
        operation.percentage,
      ).toBe(percentage);

      expect(
        goalProgressOperationSchema.safeParse(
          operation,
        ).success,
      ).toBe(true);
    },
  );
});

describe("qualitative assessment operation boundaries", () => {
  it.each([
    1,
    2,
    3,
    4,
    5,
  ] as const)(
    "preserves assessment rating %s",
    (assessment) => {
      const operation =
        createRecordAssessmentOperation({
          assessment,
        });

      expect(
        operation.assessment,
      ).toBe(assessment);

      expect(
        goalProgressOperationSchema.safeParse(
          operation,
        ).success,
      ).toBe(true);
    },
  );
});

/* =========================================================
   AD. Observation assessment slot overrides
   ========================================================= */

describe("observation assessment slot overrides", () => {
  it.each([
    "2026-01-01",
    "2026-06-15",
    "2026-12-07",
    "2026-12-31",
    "2027-01-01",
    "2028-02-29",
  ])(
    "preserves assessment slot %s",
    (assessmentSlotKey) => {
      const operation =
        createRecordObservationOperation({
          assessmentSlotKey,
        });

      expect(
        operation.assessmentSlotKey,
      ).toBe(assessmentSlotKey);

      expect(
        goalProgressOperationSchema.safeParse(
          operation,
        ).success,
      ).toBe(true);
    },
  );

  it("supports simultaneous observation overrides", () => {
    const operation =
      createRecordObservationOperation({
        value: 1250,

        assessmentSlotKey: "2026-12-01",
      });

    expect(operation).toEqual({
      type: "record_observation",

      value: 1250,

      assessmentSlotKey: "2026-12-01",
    });

    expect(
      goalProgressOperationSchema.safeParse(
        operation,
      ).success,
    ).toBe(true);
  });

  it("does not mutate frozen observation overrides", () => {
    const overrides = Object.freeze({
      value: 25,

      assessmentSlotKey: "2026-12-01",
    });

    expect(
      createRecordObservationOperation(
        overrides,
      ),
    ).toEqual({
      type: "record_observation",

      ...overrides,
    });

    expect(overrides).toEqual({
      value: 25,

      assessmentSlotKey: "2026-12-01",
    });
  });

  it("does not retain caller-owned observation overrides", () => {
    const overrides = {
      value: 25,

      assessmentSlotKey: "2026-12-01",
    };

    const operation =
      createRecordObservationOperation(
        overrides,
      );

    overrides.value = 999;

    overrides.assessmentSlotKey =
      "2027-01-01";

    expect(operation).toEqual({
      type: "record_observation",

      value: 25,

      assessmentSlotKey: "2026-12-01",
    });
  });
});

/* =========================================================
   AE. Intentionally invalid progress operations
   ========================================================= */

describe("intentionally invalid progress operations", () => {
  it.each([
    maximumFixtureScaledValue + 1,
    -maximumFixtureScaledValue - 1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
  ])(
    "preserves invalid absolute value %s",
    (value) => {
      const operation =
        createSetValueOperation({
          value,
        });

      expect(operation.value).toBe(value);

      expect(
        goalProgressOperationSchema.safeParse(
          operation,
        ).success,
      ).toBe(false);
    },
  );

  it.each([
    0,
    -1,
    1.5,
    maximumFixtureScaledValue + 1,
    Number.NaN,
    Number.POSITIVE_INFINITY,
  ])(
    "preserves invalid contribution amount %s",
    (amount) => {
      const operation =
        createAddContributionOperation({
          amount,
        });

      expect(operation.amount).toBe(amount);

      expect(
        goalProgressOperationSchema.safeParse(
          operation,
        ).success,
      ).toBe(false);
    },
  );

  it.each([
    0,
    -1,
    1.5,
    maximumFixtureScaledValue + 1,
    Number.NaN,
    Number.POSITIVE_INFINITY,
  ])(
    "preserves invalid subtraction amount %s",
    (amount) => {
      const operation =
        createSubtractContributionOperation({
          amount,
        });

      expect(operation.amount).toBe(amount);

      expect(
        goalProgressOperationSchema.safeParse(
          operation,
        ).success,
      ).toBe(false);
    },
  );

  it.each([
    -1,
    10001,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
  ])(
    "preserves invalid percentage %s",
    (percentage) => {
      const operation =
        createSetPercentageOperation({
          percentage,
        });

      expect(
        operation.percentage,
      ).toBe(percentage);

      expect(
        goalProgressOperationSchema.safeParse(
          operation,
        ).success,
      ).toBe(false);
    },
  );

  it.each([
    0,
    6,
    -1,
    2.5,
    Number.NaN,
  ])(
    "rejects invalid assessment rating %s",
    (assessment) => {
      const operation = {
        ...createRecordAssessmentOperation(),

        assessment,
      };

      expect(
        goalProgressOperationSchema.safeParse(
          operation,
        ).success,
      ).toBe(false);
    },
  );

  it.each([
    maximumFixtureScaledValue + 1,
    -maximumFixtureScaledValue - 1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
  ])(
    "preserves invalid observation value %s",
    (value) => {
      const operation =
        createRecordObservationOperation({
          value,
        });

      expect(operation.value).toBe(value);

      expect(
        goalProgressOperationSchema.safeParse(
          operation,
        ).success,
      ).toBe(false);
    },
  );

  it.each([
    "",
    "invalid-date",
    "2026-13-01",
    "2026-02-30",
    "2026-12-32",
    "2026-12-07T10:00:00Z",
  ])(
    "preserves invalid assessment slot %s",
    (assessmentSlotKey) => {
      const operation =
        createRecordObservationOperation({
          assessmentSlotKey,
        });

      expect(
        operation.assessmentSlotKey,
      ).toBe(assessmentSlotKey);

      expect(
        goalProgressOperationSchema.safeParse(
          operation,
        ).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   AF. Complete progress operation collection
   ========================================================= */

describe("createAllProgressOperations", () => {
  it("contains exactly six progress operation variants", () => {
    expect(
      createAllProgressOperations(),
    ).toHaveLength(6);
  });

  it("contains every supported operation discriminator", () => {
    expect(
      createAllProgressOperations().map(
        (operation) => operation.type,
      ),
    ).toEqual([
      "set_value",
      "add_contribution",
      "subtract_contribution",
      "set_percentage",
      "record_assessment",
      "record_observation",
    ]);
  });

  it("contains no duplicate operation variants", () => {
    const operations =
      createAllProgressOperations();

    expect(
      new Set(
        operations.map(
          (operation) => operation.type,
        ),
      ).size,
    ).toBe(operations.length);
  });

  it("contains only schema-valid default operations", () => {
    for (
      const operation of
      createAllProgressOperations()
    ) {
      expect(
        goalProgressOperationSchema.safeParse(
          operation,
        ).success,
      ).toBe(true);
    }
  });

  it("matches the individual operation factories", () => {
    expect(
      createAllProgressOperations(),
    ).toEqual(
      progressOperationFactoryCases.map(
        ({ create }) => create(),
      ),
    );
  });

  it("creates independent collection arrays", () => {
    const first =
      createAllProgressOperations();

    const second =
      createAllProgressOperations();

    expect(first).not.toBe(second);

    expect(first).toEqual(second);
  });

  it("creates independent operation objects", () => {
    const first =
      createAllProgressOperations();

    const second =
      createAllProgressOperations();

    first.forEach(
      (operation, index) => {
        expect(operation).not.toBe(
          second[index],
        );
      },
    );
  });

  it("isolates collection mutations", () => {
    const first =
      createAllProgressOperations();

    const second =
      createAllProgressOperations();

    first.reverse();

    first.pop();

    expect(second).toHaveLength(6);

    expect(second).toEqual(
      createAllProgressOperations(),
    );
  });

  it("isolates operation payload mutations", () => {
    const first =
      createAllProgressOperations();

    const second =
      createAllProgressOperations();

    for (const operation of first) {
      switch (operation.type) {
        case "set_value":
          operation.value = 999;
          break;

        case "add_contribution":
        case "subtract_contribution":
          operation.amount = 999;
          break;

        case "set_percentage":
          operation.percentage = 999;
          break;

        case "record_assessment":
          operation.assessment = 5;
          break;

        case "record_observation":
          operation.value = 999;

          operation.assessmentSlotKey =
            "2027-01-01";
          break;
      }
    }

    expect(second).toEqual(
      createAllProgressOperations(),
    );
  });

  it("preserves default operations after overridden factory calls", () => {
    createSetValueOperation({
      value: 999,
    });

    createAddContributionOperation({
      amount: 999,
    });

    createSubtractContributionOperation({
      amount: 999,
    });

    createSetPercentageOperation({
      percentage: 999,
    });

    createRecordAssessmentOperation({
      assessment: 5,
    });

    createRecordObservationOperation({
      value: 999,

      assessmentSlotKey: "2027-01-01",
    });

    expect(
      createAllProgressOperations(),
    ).toEqual(
      progressOperationFactoryCases.map(
        ({ expected }) => expected,
      ),
    );
  });
});

/* =========================================================
   AG. Default persisted progress records
   ========================================================= */

describe("createProgressRecord", () => {
  it("creates a schema-valid default record", () => {
    const record = createProgressRecord();

    expect(
      goalProgressRecordSchema.parse(record),
    ).toEqual(record);
  });

  it("creates the expected default record", () => {
    expect(createProgressRecord()).toEqual({
      id: "record-1",

      userId: FIXTURE_USER_ID,

      goalId: FIXTURE_GOAL_ID,

      operationId: "progress-operation-1",

      sequence: 1,

      version: 1,

      measurementRevision:
        FIXTURE_MEASUREMENT_REVISION,

      effectiveDateKey: FIXTURE_DATE_KEY,

      recordedAt: FIXTURE_TIMESTAMP,

      createdAt: FIXTURE_TIMESTAMP,

      updatedAt: FIXTURE_TIMESTAMP,

      operation: createSetValueOperation(),

      status: "effective",

      currentRevision: 1,
    });
  });

  it("defaults to an effective record", () => {
    expect(
      createProgressRecord().status,
    ).toBe("effective");
  });

  it("does not include unnecessary void metadata", () => {
    expect(
      createProgressRecord(),
    ).not.toHaveProperty("voidedAt");
  });

  it("does not include unnecessary notes metadata", () => {
    expect(
      createProgressRecord(),
    ).not.toHaveProperty("notesId");
  });

  it("creates deterministic record defaults", () => {
    expect(
      createProgressRecord(),
    ).toEqual(
      createProgressRecord(),
    );
  });

  it("creates independent record objects", () => {
    const first = createProgressRecord();

    const second = createProgressRecord();

    expect(first).not.toBe(second);

    expect(first).toEqual(second);
  });

  it("creates independent operation objects", () => {
    const first = createProgressRecord();

    const second = createProgressRecord();

    expect(
      first.operation,
    ).not.toBe(second.operation);
  });

  it("uses consistent original recording timestamps", () => {
    const record = createProgressRecord();

    expect(record.recordedAt).toBe(
      record.createdAt,
    );

    expect(record.updatedAt).toBe(
      record.createdAt,
    );
  });
});

/* =========================================================
   AH. Effective and voided progress record fixtures
   ========================================================= */

describe("effective progress record fixtures", () => {
  it("creates a schema-valid effective record", () => {
    const record =
      createEffectiveProgressRecord();

    expect(
      goalProgressRecordSchema.parse(record),
    ).toEqual(record);
  });

  it("matches the default persisted record", () => {
    expect(
      createEffectiveProgressRecord(),
    ).toEqual(
      createProgressRecord(),
    );
  });

  it("preserves effective status", () => {
    expect(
      createEffectiveProgressRecord().status,
    ).toBe("effective");
  });

  it("supports effective records with historical revisions", () => {
    const record =
      createEffectiveProgressRecord({
        version: 5,

        currentRevision: 4,

        updatedAt: "2026-12-07T12:00:00Z",
      });

    expect(record.version).toBe(5);

    expect(record.currentRevision).toBe(4);

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(true);
  });

  it("does not automatically include void metadata", () => {
    expect(
      createEffectiveProgressRecord(),
    ).not.toHaveProperty("voidedAt");
  });
});

describe("voided progress record fixtures", () => {
  it("creates a schema-valid voided record", () => {
    const record =
      createVoidedProgressRecord();

    expect(
      goalProgressRecordSchema.parse(record),
    ).toEqual(record);
  });

  it("creates the expected voided metadata", () => {
    expect(
      createVoidedProgressRecord(),
    ).toMatchObject({
      status: "voided",

      version: 2,

      currentRevision: 2,

      voidedAt: "2026-12-07T11:00:00Z",

      updatedAt: "2026-12-07T11:00:00Z",
    });
  });

  it("preserves original creation and recording timestamps", () => {
    const record =
      createVoidedProgressRecord();

    expect(record.createdAt).toBe(
      FIXTURE_TIMESTAMP,
    );

    expect(record.recordedAt).toBe(
      FIXTURE_TIMESTAMP,
    );
  });

  it("supports an explicit void timestamp", () => {
    const voidedAt =
      "2026-12-08T12:00:00Z";

    const record =
      createVoidedProgressRecord({
        voidedAt,
      });

    expect(record.voidedAt).toBe(voidedAt);

    expect(record.updatedAt).toBe(voidedAt);

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(true);
  });

  it("supports an update timestamp after the void timestamp", () => {
    const record =
      createVoidedProgressRecord({
        voidedAt: "2026-12-07T11:00:00Z",

        updatedAt: "2026-12-07T12:00:00Z",
      });

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(true);
  });

  it("supports later historical revision numbers", () => {
    const record =
      createVoidedProgressRecord({
        version: 8,

        currentRevision: 6,
      });

    expect(record.version).toBe(8);

    expect(record.currentRevision).toBe(6);

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(true);
  });

  it("preserves the original operation payload", () => {
    expect(
      createVoidedProgressRecord().operation,
    ).toEqual(
      createProgressRecord().operation,
    );
  });

  it("creates independent voided records", () => {
    const first =
      createVoidedProgressRecord();

    const second =
      createVoidedProgressRecord();

    expect(first).not.toBe(second);

    expect(first).toEqual(second);

    expect(
      first.operation,
    ).not.toBe(second.operation);
  });
});

/* =========================================================
   AI. Persisted progress operation matrix
   ========================================================= */

describe.each(progressOperationFactoryCases)(
  "$name persisted progress records",
  ({ create, expected }) => {
    it("creates a valid effective record", () => {
      const record =
        createEffectiveProgressRecord({
          operation: create(),
        });

      expect(record.operation).toEqual(expected);

      expect(
        goalProgressRecordSchema.safeParse(record)
          .success,
      ).toBe(true);
    });

    it("creates a valid voided record", () => {
      const record =
        createVoidedProgressRecord({
          operation: create(),
        });

      expect(record.operation).toEqual(expected);

      expect(
        goalProgressRecordSchema.safeParse(record)
          .success,
      ).toBe(true);
    });

    it("does not retain caller-owned operation objects", () => {
      const operation = create();

      const record =
        createProgressRecord({
          operation,
        });

      expect(
        record.operation,
      ).not.toBe(operation);

      expect(
        record.operation,
      ).toEqual(operation);
    });

    it("accepts frozen operation overrides", () => {
      const operation =
        Object.freeze(create());

      const record =
        createProgressRecord({
          operation,
        });

      expect(record.operation).toEqual(operation);

      expect(
        goalProgressRecordSchema.safeParse(record)
          .success,
      ).toBe(true);
    });

    it("does not mutate the supplied operation", () => {
      const operation = create();

      const snapshot =
        structuredClone(operation);

      createProgressRecord({
        operation,
      });

      expect(operation).toEqual(snapshot);
    });

    it("creates independent persisted operation snapshots", () => {
      const operation = create();

      const first =
        createProgressRecord({
          operation,
        });

      const second =
        createProgressRecord({
          operation,
        });

      expect(
        first.operation,
      ).not.toBe(second.operation);

      expect(
        first.operation,
      ).toEqual(second.operation);
    });
  },
);

/* =========================================================
   AJ. Persisted record metadata overrides
   ========================================================= */

describe("persisted record metadata overrides", () => {
  it.each([
    1,
    2,
    10,
    100,
    1000,
  ])(
    "constructs record sequence %s",
    (sequence) => {
      const record =
        createProgressRecord({
          sequence,
        });

      expect(record.sequence).toBe(sequence);

      expect(record.id).toBe(
        `record-${sequence}`,
      );

      expect(record.operationId).toBe(
        `progress-operation-${sequence}`,
      );

      expect(
        goalProgressRecordSchema.safeParse(record)
          .success,
      ).toBe(true);
    },
  );

  it.each([
    1,
    2,
    10,
    100,
    1000,
  ])(
    "preserves historical measurement revision %s",
    (measurementRevision) => {
      const record =
        createProgressRecord({
          measurementRevision,
        });

      expect(
        record.measurementRevision,
      ).toBe(measurementRevision);

      expect(
        goalProgressRecordSchema.safeParse(record)
          .success,
      ).toBe(true);
    },
  );

  it("supports explicit document identifiers", () => {
    const record =
      createProgressRecord({
        id: "custom-record",
      });

    expect(record.id).toBe("custom-record");
  });

  it("supports explicit operation identifiers", () => {
    const record =
      createProgressRecord({
        operationId: "custom-operation",
      });

    expect(record.operationId).toBe(
      "custom-operation",
    );
  });

  it("supports independent ownership overrides", () => {
    const record =
      createProgressRecord({
        userId: "another-user",

        goalId: "another-goal",
      });

    expect(record.userId).toBe(
      "another-user",
    );

    expect(record.goalId).toBe(
      "another-goal",
    );

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(true);
  });

  it("supports independent version and revision counters", () => {
    const record =
      createProgressRecord({
        version: 10,

        currentRevision: 3,
      });

    expect(record.version).toBe(10);

    expect(record.currentRevision).toBe(3);

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(true);
  });

  it("supports an explicit notes reference", () => {
    const record =
      createProgressRecord({
        notesId: "notes-1",
      });

    expect(record.notesId).toBe("notes-1");

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(true);
  });

  it("supports backdated effective dates", () => {
    const record =
      createProgressRecord({
        effectiveDateKey: "2026-11-01",
      });

    expect(
      record.effectiveDateKey,
    ).toBe("2026-11-01");

    expect(record.recordedAt).toBe(
      FIXTURE_TIMESTAMP,
    );

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(true);
  });

  it("supports explicitly supplied timestamps", () => {
    const record =
      createProgressRecord({
        createdAt: "2026-12-01T10:00:00Z",

        recordedAt: "2026-12-01T10:00:00Z",

        updatedAt: "2026-12-08T10:00:00Z",
      });

    expect(record.createdAt).toBe(
      "2026-12-01T10:00:00Z",
    );

    expect(record.recordedAt).toBe(
      "2026-12-01T10:00:00Z",
    );

    expect(record.updatedAt).toBe(
      "2026-12-08T10:00:00Z",
    );

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(true);
  });

  it("preserves defaults after overridden calls", () => {
    createProgressRecord({
      sequence: 100,

      measurementRevision: 10,

      userId: "another-user",

      goalId: "another-goal",

      notesId: "notes-1",
    });

    const record =
      createProgressRecord();

    expect(record.sequence).toBe(1);

    expect(
      record.measurementRevision,
    ).toBe(FIXTURE_MEASUREMENT_REVISION);

    expect(record.userId).toBe(
      FIXTURE_USER_ID,
    );

    expect(record.goalId).toBe(
      FIXTURE_GOAL_ID,
    );

    expect(record.notesId).toBeUndefined();
  });
});

/* =========================================================
   AK. Intentionally invalid persisted records
   ========================================================= */

describe("intentionally invalid persisted records", () => {
  it.each([
    0,
    -1,
    1.5,
    Number.MAX_SAFE_INTEGER + 1,
  ])(
    "preserves invalid sequence %s",
    (sequence) => {
      const record =
        createProgressRecord({
          sequence,
        });

      expect(record.sequence).toBe(sequence);

      expect(
        goalProgressRecordSchema.safeParse(record)
          .success,
      ).toBe(false);
    },
  );

  it.each([
    0,
    -1,
    1.5,
    Number.MAX_SAFE_INTEGER + 1,
  ])(
    "preserves invalid measurement revision %s",
    (measurementRevision) => {
      const record =
        createProgressRecord({
          measurementRevision,
        });

      expect(
        record.measurementRevision,
      ).toBe(measurementRevision);

      expect(
        goalProgressRecordSchema.safeParse(record)
          .success,
      ).toBe(false);
    },
  );

  it("preserves a revision exceeding the record version", () => {
    const record =
      createProgressRecord({
        version: 1,

        currentRevision: 2,
      });

    expect(record.version).toBe(1);

    expect(record.currentRevision).toBe(2);

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(false);
  });

  it("preserves invalid update chronology", () => {
    const record =
      createProgressRecord({
        updatedAt: "2026-12-06T10:00:00Z",
      });

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(false);
  });

  it("preserves mismatched creation and recording timestamps", () => {
    const record =
      createProgressRecord({
        recordedAt: "2026-12-07T09:00:00Z",
      });

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(false);
  });

  it("preserves unnecessary void metadata on effective records", () => {
    const record =
      createEffectiveProgressRecord({
        voidedAt: FIXTURE_TIMESTAMP,
      });

    expect(record.voidedAt).toBe(
      FIXTURE_TIMESTAMP,
    );

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(false);
  });

  it("preserves missing void metadata", () => {
    const record =
      createProgressRecord({
        status: "voided",

        version: 2,

        currentRevision: 2,
      });

    expect(record.voidedAt).toBeUndefined();

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(false);
  });

  it("preserves invalid initial voided revisions", () => {
    const record =
      createVoidedProgressRecord({
        version: 1,

        currentRevision: 1,
      });

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(false);
  });

  it("preserves void timestamps before record creation", () => {
    const record =
      createVoidedProgressRecord({
        voidedAt: "2026-12-06T10:00:00Z",

        updatedAt: "2026-12-08T10:00:00Z",
      });

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(false);
  });

  it("preserves void timestamps after the record update", () => {
    const record =
      createVoidedProgressRecord({
        voidedAt: "2026-12-08T10:00:00Z",

        updatedAt: "2026-12-07T11:00:00Z",
      });

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(false);
  });

  it("preserves invalid nested operation payloads", () => {
    const operation =
      createAddContributionOperation({
        amount: -1,
      });

    const record =
      createProgressRecord({
        operation,
      });

    expect(record.operation).toEqual(operation);

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(false);
  });
});

/* =========================================================
   AL. Persisted progress record collections
   ========================================================= */

describe("createProgressRecordCollection", () => {
  it.each([
    0,
    1,
    2,
    5,
    10,
    100,
    1000,
  ])(
    "creates exactly %s records",
    (count) => {
      expect(
        createProgressRecordCollection(count),
      ).toHaveLength(count);
    },
  );

  it("creates sequential record sequence numbers", () => {
    const records =
      createProgressRecordCollection(5);

    expect(
      records.map(
        (record) => record.sequence,
      ),
    ).toEqual([
      1,
      2,
      3,
      4,
      5,
    ]);
  });

  it("creates unique document identifiers", () => {
    const records =
      createProgressRecordCollection(100);

    expect(
      new Set(
        records.map(
          (record) => record.id,
        ),
      ).size,
    ).toBe(100);
  });

  it("creates unique operation identifiers", () => {
    const records =
      createProgressRecordCollection(100);

    expect(
      new Set(
        records.map(
          (record) => record.operationId,
        ),
      ).size,
    ).toBe(100);
  });

  it("creates only schema-valid default records", () => {
    const records =
      createProgressRecordCollection(100);

    for (const record of records) {
      expect(
        goalProgressRecordSchema.safeParse(record)
          .success,
      ).toBe(true);
    }
  });

  it("applies shared ownership overrides", () => {
    const records =
      createProgressRecordCollection(10, {
        userId: "another-user",

        goalId: "another-goal",
      });

    for (const record of records) {
      expect(record.userId).toBe(
        "another-user",
      );

      expect(record.goalId).toBe(
        "another-goal",
      );
    }
  });

  it("applies shared historical measurement references", () => {
    const records =
      createProgressRecordCollection(10, {
        measurementRevision: 5,
      });

    for (const record of records) {
      expect(
        record.measurementRevision,
      ).toBe(5);
    }
  });

  it("applies shared operation overrides", () => {
    const operation =
      createSetPercentageOperation({
        percentage: 7500,
      });

    const records =
      createProgressRecordCollection(10, {
        operation,
      });

    for (const record of records) {
      expect(record.operation).toEqual(operation);

      expect(
        record.operation,
      ).not.toBe(operation);
    }
  });

  it("creates independent record objects within collections", () => {
    const records =
      createProgressRecordCollection(100);

    expect(
      new Set(records).size,
    ).toBe(100);
  });

  it("creates independent operation objects within collections", () => {
    const records =
      createProgressRecordCollection(100);

    expect(
      new Set(
        records.map(
          (record) => record.operation,
        ),
      ).size,
    ).toBe(100);
  });

  it("creates independent operation objects from shared overrides", () => {
    const records =
      createProgressRecordCollection(100, {
        operation:
          createAddContributionOperation(),
      });

    expect(
      new Set(
        records.map(
          (record) => record.operation,
        ),
      ).size,
    ).toBe(100);
  });

  it("isolates nested operation mutations between records", () => {
    const records =
      createProgressRecordCollection(2);

    const [first, second] = records;

    if (
      first.operation.type !== "set_value" ||
      second.operation.type !== "set_value"
    ) {
      throw new Error(
        "Expected set-value operations.",
      );
    }

    first.operation.value = 999;

    expect(
      second.operation.value,
    ).toBe(50);
  });

  it("creates deterministic collections", () => {
    expect(
      createProgressRecordCollection(10),
    ).toEqual(
      createProgressRecordCollection(10),
    );
  });

  it("creates independent collection arrays", () => {
    const first =
      createProgressRecordCollection(10);

    const second =
      createProgressRecordCollection(10);

    expect(first).not.toBe(second);

    expect(first).toEqual(second);
  });

  it("isolates collection mutations", () => {
    const first =
      createProgressRecordCollection(10);

    const second =
      createProgressRecordCollection(10);

    first.reverse();

    first.pop();

    expect(second).toHaveLength(10);

    expect(second).toEqual(
      createProgressRecordCollection(10),
    );
  });

  it("preserves explicitly duplicated identifiers for negative testing", () => {
    const records =
      createProgressRecordCollection(3, {
        id: "duplicate-record",
      });

    expect(
      records.map(
        (record) => record.id,
      ),
    ).toEqual([
      "duplicate-record",
      "duplicate-record",
      "duplicate-record",
    ]);
  });

  it("preserves explicitly duplicated sequences for negative testing", () => {
    const records =
      createProgressRecordCollection(3, {
        sequence: 5,
      });

    expect(
      records.map(
        (record) => record.sequence,
      ),
    ).toEqual([
      5,
      5,
      5,
    ]);
  });

  it.each([
    -1,
    -100,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    Number.MAX_SAFE_INTEGER + 1,
  ])(
    "rejects invalid collection count %s",
    (count) => {
      expect(
        () => createProgressRecordCollection(count),
      ).toThrow(RangeError);
    },
  );
});

/* =========================================================
   AM. Default historical progress revisions
   ========================================================= */

describe("createProgressRevision", () => {
  it("creates a schema-valid default revision", () => {
    const revision = createProgressRevision();

    expect(
      goalProgressRecordRevisionSchema.parse(revision),
    ).toEqual(revision);
  });

  it("creates the expected default revision", () => {
    expect(createProgressRevision()).toEqual({
      id: "record-1-revision-1",
      userId: FIXTURE_USER_ID,
      goalId: FIXTURE_GOAL_ID,
      recordId: "record-1",
      operationId: "record-1-revision-operation-1",
      revision: 1,
      revisionType: "original",
      measurementRevision: FIXTURE_MEASUREMENT_REVISION,
      effectiveDateKey: FIXTURE_DATE_KEY,
      operation: createSetValueOperation(),
      status: "effective",
      createdAt: FIXTURE_TIMESTAMP,
    });
  });

  it("defaults to an original revision", () => {
    expect(
      createProgressRevision().revisionType,
    ).toBe("original");
  });

  it("defaults to an effective revision", () => {
    expect(
      createProgressRevision().status,
    ).toBe("effective");
  });

  it("does not include unnecessary notes metadata", () => {
    expect(
      createProgressRevision(),
    ).not.toHaveProperty("notesId");
  });

  it("does not include unnecessary reason metadata", () => {
    expect(
      createProgressRevision(),
    ).not.toHaveProperty("reasonId");
  });

  it("creates deterministic revisions", () => {
    expect(createProgressRevision()).toEqual(
      createProgressRevision(),
    );
  });

  it("creates independent revision objects", () => {
    const first = createProgressRevision();
    const second = createProgressRevision();

    expect(first).not.toBe(second);
    expect(first).toEqual(second);
  });

  it("creates independent operation objects", () => {
    const first = createProgressRevision();
    const second = createProgressRevision();

    expect(first.operation).not.toBe(
      second.operation,
    );
  });
});

/* =========================================================
   AN. Historical progress revision lifecycle matrix
   ========================================================= */

const progressRevisionFactoryCases: {
  name: string;
  create: (
    overrides?: Partial<GoalProgressRecordRevision>,
  ) => GoalProgressRecordRevision;
  revisionType: GoalProgressRecordRevision["revisionType"];
  revision: number;
  status: GoalProgressRecordRevision["status"];
  createdAt: string;
}[] = [
  {
    name: "original",
    create: createOriginalProgressRevision,
    revisionType: "original",
    revision: 1,
    status: "effective",
    createdAt: FIXTURE_TIMESTAMP,
  },
  {
    name: "correction",
    create: createCorrectionProgressRevision,
    revisionType: "correction",
    revision: 2,
    status: "effective",
    createdAt: "2026-12-07T11:00:00Z",
  },
  {
    name: "void",
    create: createVoidProgressRevision,
    revisionType: "void",
    revision: 2,
    status: "voided",
    createdAt: "2026-12-07T11:00:00Z",
  },
  {
    name: "restore",
    create: createRestoreProgressRevision,
    revisionType: "restore",
    revision: 3,
    status: "effective",
    createdAt: "2026-12-07T12:00:00Z",
  },
];

describe.each(progressRevisionFactoryCases)(
  "$name historical progress revision",
  ({
    create,
    revisionType,
    revision,
    status,
    createdAt,
  }) => {
    it("creates a schema-valid revision", () => {
      const result = create();

      expect(
        goalProgressRecordRevisionSchema.parse(result),
      ).toEqual(result);
    });

    it("assigns the correct revision type", () => {
      expect(create().revisionType).toBe(
        revisionType,
      );
    });

    it("assigns the correct revision number", () => {
      expect(create().revision).toBe(revision);
    });

    it("assigns the correct lifecycle status", () => {
      expect(create().status).toBe(status);
    });

    it("assigns the expected recording timestamp", () => {
      expect(create().createdAt).toBe(createdAt);
    });

    it("generates the expected revision identifier", () => {
      expect(create().id).toBe(
        `record-1-revision-${revision}`,
      );
    });

    it("generates the expected operation identifier", () => {
      expect(create().operationId).toBe(
        `record-1-revision-operation-${revision}`,
      );
    });

    it("preserves the default historical measurement reference", () => {
      expect(
        create().measurementRevision,
      ).toBe(FIXTURE_MEASUREMENT_REVISION);
    });

    it("creates deterministic revision defaults", () => {
      expect(create()).toEqual(create());
    });

    it("creates independent revision objects", () => {
      const first = create();
      const second = create();

      expect(first).not.toBe(second);
      expect(first).toEqual(second);
    });

    it("creates independent operation objects", () => {
      const first = create();
      const second = create();

      expect(first.operation).not.toBe(
        second.operation,
      );
    });

    it("supports explicit record identity overrides", () => {
      const result = create({
        recordId: "another-record",
      });

      expect(result.recordId).toBe(
        "another-record",
      );

      expect(result.id).toBe(
        `another-record-revision-${revision}`,
      );

      expect(result.operationId).toBe(
        `another-record-revision-operation-${revision}`,
      );
    });

    it("supports independent ownership overrides", () => {
      const result = create({
        userId: "another-user",
        goalId: "another-goal",
      });

      expect(result.userId).toBe("another-user");
      expect(result.goalId).toBe("another-goal");

      expect(
        goalProgressRecordRevisionSchema.safeParse(
          result,
        ).success,
      ).toBe(true);
    });

    it("supports explicit historical measurement references", () => {
      const result = create({
        measurementRevision: 10,
      });

      expect(
        result.measurementRevision,
      ).toBe(10);

      expect(
        goalProgressRecordRevisionSchema.safeParse(
          result,
        ).success,
      ).toBe(true);
    });

    it("supports explicit notes references", () => {
      const result = create({
        notesId: "notes-1",
      });

      expect(result.notesId).toBe("notes-1");

      expect(
        goalProgressRecordRevisionSchema.safeParse(
          result,
        ).success,
      ).toBe(true);
    });
  },
);

/* =========================================================
   AO. Generic progress revision inference
   ========================================================= */

describe("generic progress revision inference", () => {
  it("infers an original revision from revision number one", () => {
    const result = createProgressRevision({
      revision: 1,
    });

    expect(result.revisionType).toBe("original");
    expect(result.status).toBe("effective");
  });

  it.each([2, 3, 10, 100, 1000])(
    "infers a correction from revision number %s",
    (revision) => {
      const result = createProgressRevision({
        revision,
      });

      expect(result.revision).toBe(revision);
      expect(result.revisionType).toBe("correction");
      expect(result.status).toBe("effective");

      expect(
        goalProgressRecordRevisionSchema.safeParse(
          result,
        ).success,
      ).toBe(true);
    },
  );

  it.each([
    {
      revisionType: "original",
      expectedRevision: 1,
      expectedStatus: "effective",
    },
    {
      revisionType: "correction",
      expectedRevision: 2,
      expectedStatus: "effective",
    },
    {
      revisionType: "void",
      expectedRevision: 2,
      expectedStatus: "voided",
    },
    {
      revisionType: "restore",
      expectedRevision: 3,
      expectedStatus: "effective",
    },
  ] as const)(
    "infers appropriate defaults for $revisionType",
    ({
      revisionType,
      expectedRevision,
      expectedStatus,
    }) => {
      const result = createProgressRevision({
        revisionType,
      });

      expect(result.revision).toBe(expectedRevision);
      expect(result.status).toBe(expectedStatus);

      expect(
        goalProgressRecordRevisionSchema.safeParse(
          result,
        ).success,
      ).toBe(true);
    },
  );

  it("preserves an explicitly supplied revision type", () => {
    const result = createProgressRevision({
      revision: 10,
      revisionType: "restore",
    });

    expect(result.revision).toBe(10);
    expect(result.revisionType).toBe("restore");
    expect(result.status).toBe("effective");
  });

  it("preserves an explicitly supplied lifecycle status", () => {
    const result = createProgressRevision({
      revisionType: "void",
      status: "effective",
    });

    expect(result.status).toBe("effective");

    expect(
      goalProgressRecordRevisionSchema.safeParse(
        result,
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   AP. Historical progress operation matrix
   ========================================================= */

const historicalOperationFactoryCases =
  progressRevisionFactoryCases.flatMap(
    (revisionCase) =>
      progressOperationFactoryCases.map(
        (operationCase) => ({
          name: `${revisionCase.name} / ${operationCase.name}`,
          createRevision: revisionCase.create,
          createOperation: operationCase.create,
          expectedOperation: operationCase.expected,
        }),
      ),
  );

describe.each(historicalOperationFactoryCases)(
  "$name historical operation",
  ({
    createRevision,
    createOperation,
    expectedOperation,
  }) => {
    it("creates a schema-valid historical revision", () => {
      const result = createRevision({
        operation: createOperation(),
      });

      expect(result.operation).toEqual(
        expectedOperation,
      );

      expect(
        goalProgressRecordRevisionSchema.safeParse(
          result,
        ).success,
      ).toBe(true);
    });

    it("does not retain caller-owned operation objects", () => {
      const operation = createOperation();

      const result = createRevision({
        operation,
      });

      expect(result.operation).not.toBe(operation);
      expect(result.operation).toEqual(operation);
    });

    it("accepts frozen operation overrides", () => {
      const operation = Object.freeze(
        createOperation(),
      );

      const result = createRevision({
        operation,
      });

      expect(result.operation).toEqual(operation);

      expect(
        goalProgressRecordRevisionSchema.safeParse(
          result,
        ).success,
      ).toBe(true);
    });

    it("preserves the supplied operation", () => {
      const operation = createOperation();
      const snapshot = structuredClone(operation);

      createRevision({ operation });

      expect(operation).toEqual(snapshot);
    });

    it("creates independent historical operation snapshots", () => {
      const operation = createOperation();

      const first = createRevision({ operation });
      const second = createRevision({ operation });

      expect(first.operation).not.toBe(
        second.operation,
      );

      expect(first.operation).toEqual(
        second.operation,
      );
    });
  },
);

/* =========================================================
   AQ. Historical progress revision metadata
   ========================================================= */

describe("historical progress revision metadata", () => {
  it("supports explicit revision document identifiers", () => {
    const result = createProgressRevision({
      id: "custom-revision",
    });

    expect(result.id).toBe("custom-revision");
  });

  it("supports explicit operation identifiers", () => {
    const result = createProgressRevision({
      operationId: "custom-operation",
    });

    expect(result.operationId).toBe(
      "custom-operation",
    );
  });

  it("supports explicit effective dates", () => {
    const result = createProgressRevision({
      effectiveDateKey: "2026-11-01",
    });

    expect(result.effectiveDateKey).toBe(
      "2026-11-01",
    );

    expect(result.createdAt).toBe(FIXTURE_TIMESTAMP);

    expect(
      goalProgressRecordRevisionSchema.safeParse(
        result,
      ).success,
    ).toBe(true);
  });

  it("supports explicit recording timestamps", () => {
    const result = createProgressRevision({
      createdAt: "2026-12-08T10:00:00Z",
    });

    expect(result.createdAt).toBe(
      "2026-12-08T10:00:00Z",
    );

    expect(
      goalProgressRecordRevisionSchema.safeParse(
        result,
      ).success,
    ).toBe(true);
  });

  it.each(
    progressRevisionFactoryCases.filter(
      ({ revisionType }) =>
        revisionType !== "original",
    ),
  )(
    "supports reason references on $name revisions",
    ({ create }) => {
      const result = create({
        reasonId: "reason-1",
      });

      expect(result.reasonId).toBe("reason-1");

      expect(
        goalProgressRecordRevisionSchema.safeParse(
          result,
        ).success,
      ).toBe(true);
    },
  );

  it("supports independent progress and measurement revision numbers", () => {
    const result = createCorrectionProgressRevision({
      revision: 5,
      measurementRevision: 20,
    });

    expect(result.revision).toBe(5);
    expect(result.measurementRevision).toBe(20);

    expect(
      goalProgressRecordRevisionSchema.safeParse(
        result,
      ).success,
    ).toBe(true);
  });

  it("generates distinct identifiers for successive revisions", () => {
    const first = createOriginalProgressRevision();
    const second = createCorrectionProgressRevision();
    const third = createRestoreProgressRevision();

    expect(
      new Set([
        first.id,
        second.id,
        third.id,
      ]).size,
    ).toBe(3);
  });

  it("generates distinct operation identifiers for successive revisions", () => {
    const first = createOriginalProgressRevision();
    const second = createCorrectionProgressRevision();
    const third = createRestoreProgressRevision();

    expect(
      new Set([
        first.operationId,
        second.operationId,
        third.operationId,
      ]).size,
    ).toBe(3);
  });

  it("preserves defaults after overridden calls", () => {
    createProgressRevision({
      recordId: "another-record",
      revision: 10,
      measurementRevision: 20,
      notesId: "notes-1",
      reasonId: "reason-1",
    });

    expect(createProgressRevision()).toEqual(
      createOriginalProgressRevision(),
    );
  });
});

/* =========================================================
   AR. Intentionally invalid historical progress revisions
   ========================================================= */

const invalidProgressRevisionCases: {
  name: string;
  overrides: Partial<GoalProgressRecordRevision>;
}[] = [
  {
    name: "zero revision number",
    overrides: { revision: 0 },
  },
  {
    name: "negative revision number",
    overrides: { revision: -1 },
  },
  {
    name: "fractional revision number",
    overrides: { revision: 1.5 },
  },
  {
    name: "unsafe revision number",
    overrides: {
      revision: Number.MAX_SAFE_INTEGER + 1,
    },
  },
  {
    name: "original revision with later revision number",
    overrides: {
      revision: 2,
      revisionType: "original",
    },
  },
  {
    name: "original revision with reason metadata",
    overrides: {
      revisionType: "original",
      reasonId: "reason-1",
    },
  },
  {
    name: "correction at revision one",
    overrides: {
      revision: 1,
      revisionType: "correction",
    },
  },
  {
    name: "void at revision one",
    overrides: {
      revision: 1,
      revisionType: "void",
    },
  },
  {
    name: "restore at revision one",
    overrides: {
      revision: 1,
      revisionType: "restore",
    },
  },
  {
    name: "restore at revision two",
    overrides: {
      revision: 2,
      revisionType: "restore",
    },
  },
  {
    name: "voided original revision",
    overrides: {
      revisionType: "original",
      status: "voided",
    },
  },
  {
    name: "voided correction revision",
    overrides: {
      revisionType: "correction",
      status: "voided",
    },
  },
  {
    name: "effective void revision",
    overrides: {
      revisionType: "void",
      status: "effective",
    },
  },
  {
    name: "voided restore revision",
    overrides: {
      revisionType: "restore",
      status: "voided",
    },
  },
  {
    name: "zero measurement revision",
    overrides: {
      measurementRevision: 0,
    },
  },
  {
    name: "negative measurement revision",
    overrides: {
      measurementRevision: -1,
    },
  },
  {
    name: "fractional measurement revision",
    overrides: {
      measurementRevision: 1.5,
    },
  },
  {
    name: "invalid effective date",
    overrides: {
      effectiveDateKey: "2026-02-30",
    },
  },
  {
    name: "invalid recording timestamp",
    overrides: {
      createdAt: "invalid-timestamp",
    },
  },
  {
    name: "invalid nested operation",
    overrides: {
      operation: createAddContributionOperation({
        amount: -1,
      }),
    },
  },
  {
    name: "empty record identifier",
    overrides: {
      recordId: "",
    },
  },
  {
    name: "empty user identifier",
    overrides: {
      userId: "",
    },
  },
  {
    name: "empty goal identifier",
    overrides: {
      goalId: "",
    },
  },
];

describe.each(invalidProgressRevisionCases)(
  "invalid historical revision: $name",
  ({ overrides }) => {
    it("preserves the intentionally invalid overrides", () => {
      const result = createProgressRevision(
        overrides,
      );

      expect(result).toMatchObject(overrides);
    });

    it("produces a revision rejected by the production schema", () => {
      const result = createProgressRevision(
        overrides,
      );

      expect(
        goalProgressRecordRevisionSchema.safeParse(
          result,
        ).success,
      ).toBe(false);
    });

    it("does not mutate the supplied overrides", () => {
      const snapshot = structuredClone(overrides);

      createProgressRevision(overrides);

      expect(overrides).toEqual(snapshot);
    });
  },
);

/* =========================================================
   AS. Historical progress revision variant collections
   ========================================================= */

describe("createAllProgressRevisionVariants", () => {
  it("contains exactly four revision variants", () => {
    expect(
      createAllProgressRevisionVariants(),
    ).toHaveLength(4);
  });

  it("contains every historical revision type", () => {
    expect(
      createAllProgressRevisionVariants().map(
        (revision) => revision.revisionType,
      ),
    ).toEqual([
      "original",
      "correction",
      "void",
      "restore",
    ]);
  });

  it("assigns the correct lifecycle statuses", () => {
    expect(
      createAllProgressRevisionVariants().map(
        (revision) => revision.status,
      ),
    ).toEqual([
      "effective",
      "effective",
      "voided",
      "effective",
    ]);
  });

  it("assigns independent record identities", () => {
    expect(
      createAllProgressRevisionVariants().map(
        (revision) => revision.recordId,
      ),
    ).toEqual([
      "original-record",
      "corrected-record",
      "voided-record",
      "restored-record",
    ]);
  });

  it("creates unique revision identifiers", () => {
    const revisions =
      createAllProgressRevisionVariants();

    expect(
      new Set(
        revisions.map((revision) => revision.id),
      ).size,
    ).toBe(4);
  });

  it("creates unique operation identifiers", () => {
    const revisions =
      createAllProgressRevisionVariants();

    expect(
      new Set(
        revisions.map(
          (revision) => revision.operationId,
        ),
      ).size,
    ).toBe(4);
  });

  it("contains only schema-valid default revisions", () => {
    for (
      const revision of
      createAllProgressRevisionVariants()
    ) {
      expect(
        goalProgressRecordRevisionSchema.safeParse(
          revision,
        ).success,
      ).toBe(true);
    }
  });

  it("supports shared ownership overrides", () => {
    const revisions =
      createAllProgressRevisionVariants({
        userId: "another-user",
        goalId: "another-goal",
      });

    for (const revision of revisions) {
      expect(revision.userId).toBe("another-user");
      expect(revision.goalId).toBe("another-goal");
    }
  });

  it("supports shared historical measurement references", () => {
    const revisions =
      createAllProgressRevisionVariants({
        measurementRevision: 10,
      });

    for (const revision of revisions) {
      expect(revision.measurementRevision).toBe(10);
    }
  });

  it("supports shared operation overrides", () => {
    const operation = createSetPercentageOperation({
      percentage: 7500,
    });

    const revisions =
      createAllProgressRevisionVariants({
        operation,
      });

    for (const revision of revisions) {
      expect(revision.operation).toEqual(operation);
      expect(revision.operation).not.toBe(operation);
    }
  });

  it("creates independent operation objects from shared overrides", () => {
    const revisions =
      createAllProgressRevisionVariants({
        operation: createAddContributionOperation(),
      });

    expect(
      new Set(
        revisions.map(
          (revision) => revision.operation,
        ),
      ).size,
    ).toBe(4);
  });

  it("creates deterministic variant collections", () => {
    expect(
      createAllProgressRevisionVariants(),
    ).toEqual(
      createAllProgressRevisionVariants(),
    );
  });

  it("creates independent collection arrays", () => {
    const first =
      createAllProgressRevisionVariants();

    const second =
      createAllProgressRevisionVariants();

    expect(first).not.toBe(second);
    expect(first).toEqual(second);
  });

  it("creates independent revision objects", () => {
    const first =
      createAllProgressRevisionVariants();

    const second =
      createAllProgressRevisionVariants();

    first.forEach((revision, index) => {
      expect(revision).not.toBe(second[index]);

      expect(revision.operation).not.toBe(
        second[index].operation,
      );
    });
  });

  it("isolates collection mutations", () => {
    const first =
      createAllProgressRevisionVariants();

    const second =
      createAllProgressRevisionVariants();

    first.reverse();
    first.pop();

    expect(second).toHaveLength(4);

    expect(second).toEqual(
      createAllProgressRevisionVariants(),
    );
  });

  it("preserves explicitly shared record identities", () => {
    const revisions =
      createAllProgressRevisionVariants({
        recordId: "shared-record",
      });

    expect(
      revisions.map(
        (revision) => revision.recordId,
      ),
    ).toEqual([
      "shared-record",
      "shared-record",
      "shared-record",
      "shared-record",
    ]);
  });

  it("preserves explicitly duplicated revision identifiers for negative testing", () => {
    const revisions =
      createAllProgressRevisionVariants({
        id: "duplicate-revision",
      });

    expect(
      revisions.map((revision) => revision.id),
    ).toEqual([
      "duplicate-revision",
      "duplicate-revision",
      "duplicate-revision",
      "duplicate-revision",
    ]);
  });
});

/* =========================================================
   AT. Measurement revision collection construction
   ========================================================= */

describe("createMeasurementRevisionCollection", () => {
  it("creates an empty collection from empty configurations", () => {
    expect(
      createMeasurementRevisionCollection([]),
    ).toEqual([]);
  });

  it("creates a single initial measurement revision", () => {
    const configuration =
      createIncreaseConfiguration();

    const revisions =
      createMeasurementRevisionCollection([
        configuration,
      ]);

    expect(revisions).toHaveLength(1);

    expect(revisions[0]).toEqual(
      createInitialMeasurementRevision(
        configuration,
      ),
    );
  });

  it.each([1, 2, 5, 10, 100, 1000])(
    "creates exactly %s measurement revisions",
    (count) => {
      const configurations = Array.from(
        { length: count },
        () => createIncreaseConfiguration(),
      );

      expect(
        createMeasurementRevisionCollection(
          configurations,
        ),
      ).toHaveLength(count);
    },
  );

  it("preserves configuration ordering", () => {
    const configurations = [
      createIncreaseConfiguration(),
      createPercentageConfiguration(),
      createDecreaseConfiguration(),
      createQualitativeConfiguration(),
    ];

    const revisions =
      createMeasurementRevisionCollection(
        configurations,
      );

    expect(
      revisions.map(
        (revision) => revision.configuration,
      ),
    ).toEqual(configurations);
  });

  it("does not deduplicate identical configurations", () => {
    const configuration =
      createIncreaseConfiguration();

    const revisions =
      createMeasurementRevisionCollection([
        configuration,
        configuration,
        configuration,
      ]);

    expect(revisions).toHaveLength(3);

    expect(
      revisions.map(
        (revision) => revision.revision,
      ),
    ).toEqual([1, 2, 3]);
  });

  it("creates deterministic collections", () => {
    const configurations =
      createAllMeasurementConfigurations();

    expect(
      createMeasurementRevisionCollection(
        configurations,
      ),
    ).toEqual(
      createMeasurementRevisionCollection(
        configurations,
      ),
    );
  });

  it("creates independent collection arrays", () => {
    const configurations =
      createAllMeasurementConfigurations();

    const first =
      createMeasurementRevisionCollection(
        configurations,
      );

    const second =
      createMeasurementRevisionCollection(
        configurations,
      );

    expect(first).not.toBe(second);

    expect(first).toEqual(second);
  });
});

/* =========================================================
   AU. Measurement revision collection sequencing
   ========================================================= */

describe("measurement revision collection sequencing", () => {
  it("assigns sequential revision numbers", () => {
    const revisions =
      createAllMeasurementRevisions();

    expect(
      revisions.map(
        (revision) => revision.revision,
      ),
    ).toEqual(
      Array.from(
        { length: 13 },
        (_, index) => index + 1,
      ),
    );
  });

  it("assigns the correct predecessor references", () => {
    const revisions =
      createAllMeasurementRevisions();

    expect(
      revisions.map(
        (revision) => revision.previousRevision,
      ),
    ).toEqual([
      null,
      1,
      2,
      3,
      4,
      5,
      6,
      7,
      8,
      9,
      10,
      11,
      12,
    ]);
  });

  it("assigns no predecessor to the initial revision", () => {
    expect(
      createAllMeasurementRevisions()[0]
        .previousRevision,
    ).toBeNull();
  });

  it("references the preceding revision in every subsequent document", () => {
    const revisions =
      createAllMeasurementRevisions();

    for (
      let index = 1;
      index < revisions.length;
      index++
    ) {
      expect(
        revisions[index].previousRevision,
      ).toBe(
        revisions[index - 1].revision,
      );
    }
  });

  it("creates unique measurement revision identifiers", () => {
    const revisions =
      createAllMeasurementRevisions();

    expect(
      new Set(
        revisions.map(
          (revision) => revision.id,
        ),
      ).size,
    ).toBe(revisions.length);
  });

  it("creates unique measurement operation identifiers", () => {
    const revisions =
      createAllMeasurementRevisions();

    expect(
      new Set(
        revisions.map(
          (revision) => revision.operationId,
        ),
      ).size,
    ).toBe(revisions.length);
  });

  it("derives document identifiers from revision numbers", () => {
    for (
      const revision of
      createAllMeasurementRevisions()
    ) {
      expect(revision.id).toBe(
        `measurement-revision-${revision.revision}`,
      );
    }
  });

  it("derives operation identifiers from revision numbers", () => {
    for (
      const revision of
      createAllMeasurementRevisions()
    ) {
      expect(revision.operationId).toBe(
        `measurement-operation-${revision.revision}`,
      );
    }
  });

  it("assigns an initial transition to the first revision", () => {
    expect(
      createAllMeasurementRevisions()[0]
        .transition.type,
    ).toBe("initial");
  });

  it("assigns explicit reset transitions to subsequent revisions", () => {
    const revisions =
      createAllMeasurementRevisions();

    for (const revision of revisions.slice(1)) {
      expect(
        revision.transition.type,
      ).toBe("explicit_reset");
    }
  });

  it("assigns deterministic default history versions", () => {
    for (
      const revision of
      createAllMeasurementRevisions()
    ) {
      expect(revision.historyVersion).toBe(
        revision.revision,
      );
    }
  });

  it("preserves the default structural version", () => {
    for (
      const revision of
      createAllMeasurementRevisions()
    ) {
      expect(
        revision.structuralVersion,
      ).toBe(1);
    }
  });
});

/* =========================================================
   AV. Complete measurement revision collections
   ========================================================= */

describe("createAllMeasurementRevisions", () => {
  it("contains exactly thirteen measurement revisions", () => {
    expect(
      createAllMeasurementRevisions(),
    ).toHaveLength(13);
  });

  it("contains every measurement configuration variant", () => {
    expect(
      createAllMeasurementRevisions().map(
        (revision) => revision.configuration,
      ),
    ).toEqual(
      createAllMeasurementConfigurations(),
    );
  });

  it("matches the generic collection factory", () => {
    expect(
      createAllMeasurementRevisions(),
    ).toEqual(
      createMeasurementRevisionCollection(
        createAllMeasurementConfigurations(),
      ),
    );
  });

  it("contains only schema-valid measurement revisions", () => {
    for (
      const revision of
      createAllMeasurementRevisions()
    ) {
      expect(
        goalMeasurementRevisionSchema.parse(
          revision,
        ),
      ).toEqual(revision);
    }
  });

  it("contains only measurement revision documents", () => {
    for (
      const revision of
      createAllMeasurementRevisions()
    ) {
      expect(revision.type).toBe("measurement");
    }
  });

  it("assigns consistent default ownership", () => {
    for (
      const revision of
      createAllMeasurementRevisions()
    ) {
      expect(revision.userId).toBe(
        FIXTURE_USER_ID,
      );

      expect(revision.goalId).toBe(
        FIXTURE_GOAL_ID,
      );
    }
  });

  it("assigns consistent default recording timestamps", () => {
    for (
      const revision of
      createAllMeasurementRevisions()
    ) {
      expect(revision.createdAt).toBe(
        FIXTURE_TIMESTAMP,
      );
    }
  });

  it("assigns consistent default effective dates", () => {
    for (
      const revision of
      createAllMeasurementRevisions()
    ) {
      expect(revision.effectiveDateKey).toBe(
        FIXTURE_DATE_KEY,
      );
    }
  });

  it("includes milestone allocations only where required", () => {
    const revisions =
      createAllMeasurementRevisions();

    const allocated = revisions.filter(
      (revision) =>
        revision.milestoneAllocation !== undefined,
    );

    expect(allocated).toHaveLength(6);

    for (const revision of revisions) {
      expect(
        revision.milestoneAllocation,
      ).toEqual(
        createMeasurementAllocation(
          revision.configuration,
        ),
      );
    }
  });

  it("constructs the correct state for each historical configuration", () => {
    for (
      const revision of
      createAllMeasurementRevisions()
    ) {
      const expectedState =
        createInitialMeasurementState(
          revision.configuration,
          revision.milestoneAllocation,
        );

      expect(revision.transition).toEqual({
        type:
          revision.revision === 1
            ? "initial"
            : "explicit_reset",

        initialState: expectedState,
      });
    }
  });

  it("creates independent revision objects", () => {
    const revisions =
      createAllMeasurementRevisions();

    expect(
      new Set(revisions).size,
    ).toBe(revisions.length);
  });

  it("creates independent configuration objects", () => {
    const revisions =
      createAllMeasurementRevisions();

    expect(
      new Set(
        revisions.map(
          (revision) => revision.configuration,
        ),
      ).size,
    ).toBe(revisions.length);
  });

  it("creates independent transition objects", () => {
    const revisions =
      createAllMeasurementRevisions();

    expect(
      new Set(
        revisions.map(
          (revision) => revision.transition,
        ),
      ).size,
    ).toBe(revisions.length);
  });
});

/* =========================================================
   AW. Shared measurement revision collection overrides
   ========================================================= */

describe("measurement revision collection overrides", () => {
  it("supports shared user ownership overrides", () => {
    const revisions =
      createAllMeasurementRevisions({
        userId: "another-user",
      });

    for (const revision of revisions) {
      expect(revision.userId).toBe(
        "another-user",
      );

      expect(revision.goalId).toBe(
        FIXTURE_GOAL_ID,
      );
    }
  });

  it("supports shared goal identity overrides", () => {
    const revisions =
      createAllMeasurementRevisions({
        goalId: "another-goal",
      });

    for (const revision of revisions) {
      expect(revision.goalId).toBe(
        "another-goal",
      );

      expect(revision.userId).toBe(
        FIXTURE_USER_ID,
      );
    }
  });

  it("supports simultaneous ownership overrides", () => {
    const revisions =
      createAllMeasurementRevisions({
        userId: "another-user",
        goalId: "another-goal",
      });

    for (const revision of revisions) {
      expect(revision.userId).toBe(
        "another-user",
      );

      expect(revision.goalId).toBe(
        "another-goal",
      );

      expect(
        goalMeasurementRevisionSchema.safeParse(
          revision,
        ).success,
      ).toBe(true);
    }
  });

  it("supports shared structural version overrides", () => {
    const revisions =
      createAllMeasurementRevisions({
        structuralVersion: 10,
      });

    for (const revision of revisions) {
      expect(
        revision.structuralVersion,
      ).toBe(10);
    }
  });

  it("supports shared history version overrides", () => {
    const revisions =
      createAllMeasurementRevisions({
        historyVersion: 100,
      });

    for (const revision of revisions) {
      expect(
        revision.historyVersion,
      ).toBe(100);
    }
  });

  it("supports shared effective date overrides", () => {
    const revisions =
      createAllMeasurementRevisions({
        effectiveDateKey: "2026-11-01",
      });

    for (const revision of revisions) {
      expect(
        revision.effectiveDateKey,
      ).toBe("2026-11-01");
    }
  });

  it("supports shared recording timestamp overrides", () => {
    const revisions =
      createAllMeasurementRevisions({
        createdAt: "2026-12-08T10:00:00Z",
      });

    for (const revision of revisions) {
      expect(revision.createdAt).toBe(
        "2026-12-08T10:00:00Z",
      );
    }
  });

  it("supports shared configuration overrides", () => {
    const configuration =
      createPercentageConfiguration({
        startingPercentage: 7500,
      });

    const revisions =
      createMeasurementRevisionCollection(
        [
          createIncreaseConfiguration(),
          createDecreaseConfiguration(),
        ],
        {
          configuration,
        },
      );

    for (const revision of revisions) {
      expect(
        revision.configuration,
      ).toEqual(configuration);

      expect(
        revision.configuration,
      ).not.toBe(configuration);

      expect(
        goalMeasurementRevisionSchema.safeParse(
          revision,
        ).success,
      ).toBe(true);
    }
  });

  it("preserves sequential numbering when unrelated metadata is overridden", () => {
    const revisions =
      createAllMeasurementRevisions({
        userId: "another-user",
        goalId: "another-goal",
        historyVersion: 100,
      });

    expect(
      revisions.map(
        (revision) => revision.revision,
      ),
    ).toEqual(
      Array.from(
        { length: 13 },
        (_, index) => index + 1,
      ),
    );
  });

  it("does not mutate shared overrides", () => {
    const overrides = {
      userId: "another-user",
      goalId: "another-goal",
      configuration:
        createPercentageConfiguration(),
    };

    const snapshot =
      structuredClone(overrides);

    createAllMeasurementRevisions(
      overrides,
    );

    expect(overrides).toEqual(snapshot);
  });

  it("accepts frozen shared overrides", () => {
    const overrides = Object.freeze({
      userId: "another-user",
      goalId: "another-goal",
    });

    expect(
      createAllMeasurementRevisions(
        overrides,
      ),
    ).toHaveLength(13);
  });

  it("preserves defaults after overridden collection calls", () => {
    createAllMeasurementRevisions({
      userId: "another-user",
      goalId: "another-goal",
      structuralVersion: 10,
      historyVersion: 100,
    });

    const revisions =
      createAllMeasurementRevisions();

    for (const revision of revisions) {
      expect(revision.userId).toBe(
        FIXTURE_USER_ID,
      );

      expect(revision.goalId).toBe(
        FIXTURE_GOAL_ID,
      );

      expect(
        revision.structuralVersion,
      ).toBe(1);

      expect(
        revision.historyVersion,
      ).toBe(revision.revision);
    }
  });
});

/* =========================================================
   AX. Intentionally ambiguous measurement collections
   ========================================================= */

describe("intentionally ambiguous measurement collections", () => {
  it("preserves explicitly duplicated revision numbers", () => {
    const revisions =
      createMeasurementRevisionCollection(
        [
          createIncreaseConfiguration(),
          createDecreaseConfiguration(),
        ],
        {
          revision: 5,
        },
      );

    expect(
      revisions.map(
        (revision) => revision.revision,
      ),
    ).toEqual([5, 5]);
  });

  it("preserves explicitly duplicated document identifiers", () => {
    const revisions =
      createAllMeasurementRevisions({
        id: "duplicate-revision",
      });

    expect(
      new Set(
        revisions.map(
          (revision) => revision.id,
        ),
      ).size,
    ).toBe(1);
  });

  it("preserves explicitly duplicated operation identifiers", () => {
    const revisions =
      createAllMeasurementRevisions({
        operationId: "duplicate-operation",
      });

    expect(
      new Set(
        revisions.map(
          (revision) => revision.operationId,
        ),
      ).size,
    ).toBe(1);
  });

  it("preserves distinct configurations sharing a revision number", () => {
    const revisions =
      createMeasurementRevisionCollection(
        [
          createIncreaseConfiguration(),
          createPercentageConfiguration(),
        ],
        {
          revision: 3,
        },
      );

    expect(
      revisions[0].revision,
    ).toBe(3);

    expect(
      revisions[1].revision,
    ).toBe(3);

    expect(
      revisions[0].configuration,
    ).not.toEqual(
      revisions[1].configuration,
    );
  });

  it("supports individually valid but collectively ambiguous revisions", () => {
    const revisions =
      createMeasurementRevisionCollection(
        [
          createIncreaseConfiguration(),
          createPercentageConfiguration(),
        ],
        {
          revision: 2,
        },
      );

    for (const revision of revisions) {
      expect(
        goalMeasurementRevisionSchema.safeParse(
          revision,
        ).success,
      ).toBe(true);
    }

    expect(
      revisions[0].revision,
    ).toBe(
      revisions[1].revision,
    );

    expect(
      revisions[0].userId,
    ).toBe(
      revisions[1].userId,
    );

    expect(
      revisions[0].goalId,
    ).toBe(
      revisions[1].goalId,
    );
  });

  it("preserves intentionally invalid predecessor references", () => {
    const revisions =
      createMeasurementRevisionCollection(
        [
          createIncreaseConfiguration(),
          createDecreaseConfiguration(),
        ],
        {
          previousRevision: 100,
        },
      );

    for (const revision of revisions) {
      expect(
        revision.previousRevision,
      ).toBe(100);

      expect(
        goalMeasurementRevisionSchema.safeParse(
          revision,
        ).success,
      ).toBe(false);
    }
  });

  it("preserves intentionally invalid revision numbers", () => {
    const revisions =
      createAllMeasurementRevisions({
        revision: 0,
      });

    for (const revision of revisions) {
      expect(revision.revision).toBe(0);

      expect(
        goalMeasurementRevisionSchema.safeParse(
          revision,
        ).success,
      ).toBe(false);
    }
  });
});

/* =========================================================
   AY. Historical measurement snapshot isolation
   ========================================================= */

describe("historical measurement snapshot isolation", () => {
  it("does not retain the supplied configuration array", () => {
    const configurations = [
      createIncreaseConfiguration(),
      createDecreaseConfiguration(),
    ];

    const revisions =
      createMeasurementRevisionCollection(
        configurations,
      );

    configurations.pop();

    expect(revisions).toHaveLength(2);
  });

  it("does not mutate the supplied configurations", () => {
    const configurations =
      createAllMeasurementConfigurations();

    const snapshot =
      structuredClone(configurations);

    createMeasurementRevisionCollection(
      configurations,
    );

    expect(configurations).toEqual(snapshot);
  });

  it("accepts frozen configuration arrays", () => {
    const configurations = Object.freeze(
      createAllMeasurementConfigurations(),
    );

    expect(
      createMeasurementRevisionCollection(
        configurations,
      ),
    ).toHaveLength(13);
  });

  it("isolates repeated configuration snapshots", () => {
    const configuration =
      createIncreaseConfiguration();

    const revisions =
      createMeasurementRevisionCollection([
        configuration,
        configuration,
      ]);

    expect(
      revisions[0].configuration,
    ).not.toBe(
      revisions[1].configuration,
    );

    expect(
      revisions[0].configuration,
    ).toEqual(
      revisions[1].configuration,
    );
  });

  it("does not retroactively change historical numerical baselines", () => {
    const configuration =
      createIncreaseConfiguration({
        baseline: 25,
      });

    const revisions =
      createMeasurementRevisionCollection([
        configuration,
      ]);

    configuration.baseline = 50;

    expect(
      revisions[0].configuration,
    ).toMatchObject({
      baseline: 25,
    });
  });

  it("does not retroactively change historical numerical units", () => {
    const configuration =
      createIncreaseConfiguration({
        unit: "kilometers",
      });

    const revisions =
      createMeasurementRevisionCollection([
        configuration,
      ]);

    configuration.unit = "miles";

    expect(
      revisions[0].configuration,
    ).toMatchObject({
      unit: "kilometers",
    });
  });

  it("does not retroactively change historical decimal precision", () => {
    const configuration =
      createIncreaseConfiguration({
        decimalPlaces: 2,
      });

    const revisions =
      createMeasurementRevisionCollection([
        configuration,
      ]);

    configuration.decimalPlaces = 3;

    expect(
      revisions[0].configuration,
    ).toMatchObject({
      decimalPlaces: 2,
    });
  });

  it("isolates nested hybrid configuration snapshots", () => {
    const configuration =
      createHybridIncreaseConfiguration();

    const revisions =
      createMeasurementRevisionCollection([
        configuration,
        configuration,
      ]);

    const first = revisions[0].configuration;

    const second = revisions[1].configuration;

    if (
      first.type !== "hybrid" ||
      second.type !== "hybrid"
    ) {
      throw new Error(
        "Expected hybrid configurations.",
      );
    }

    expect(
      first.milestoneComponent,
    ).not.toBe(
      second.milestoneComponent,
    );

    expect(
      first.secondaryComponent,
    ).not.toBe(
      second.secondaryComponent,
    );
  });

  it("isolates nested hybrid configuration mutations", () => {
    const configuration =
      createHybridIncreaseConfiguration();

    const revisions =
      createMeasurementRevisionCollection([
        configuration,
        configuration,
      ]);

    const first = revisions[0].configuration;

    const second = revisions[1].configuration;

    if (
      first.type !== "hybrid" ||
      second.type !== "hybrid"
    ) {
      throw new Error(
        "Expected hybrid configurations.",
      );
    }

    first.milestoneComponent.weightingMode =
      "custom";

    expect(
      second.milestoneComponent.weightingMode,
    ).toBe("equal");
  });

  it("isolates historical milestone allocation arrays", () => {
    const configuration =
      createEqualMilestoneConfiguration();

    const revisions =
      createMeasurementRevisionCollection([
        configuration,
        configuration,
      ]);

    const first =
      revisions[0].milestoneAllocation;

    const second =
      revisions[1].milestoneAllocation;

    if (
      first?.type !== "equal" ||
      second?.type !== "equal"
    ) {
      throw new Error(
        "Expected equal allocations.",
      );
    }

    first.applicableMilestoneIds.push(
      "another-milestone",
    );

    expect(
      second.applicableMilestoneIds,
    ).toEqual([
      "milestone-1",
      "milestone-2",
    ]);
  });

  it("isolates historical custom milestone weights", () => {
    const configuration =
      createCustomMilestoneConfiguration();

    const revisions =
      createMeasurementRevisionCollection([
        configuration,
        configuration,
      ]);

    const first =
      revisions[0].milestoneAllocation;

    const second =
      revisions[1].milestoneAllocation;

    if (
      first?.type !== "custom" ||
      second?.type !== "custom"
    ) {
      throw new Error(
        "Expected custom allocations.",
      );
    }

    first.weights[0].weight = 1000;

    expect(
      second.weights[0].weight,
    ).toBe(6000);
  });

  it("isolates historical transition states", () => {
    const revisions =
      createMeasurementRevisionCollection([
        createIncreaseConfiguration(),
        createIncreaseConfiguration(),
      ]);

    const first = revisions[0].transition;

    const second = revisions[1].transition;

    if (
      first.type !== "initial" ||
      second.type !== "explicit_reset"
    ) {
      throw new Error(
        "Unexpected transition types.",
      );
    }

    if (
      first.initialState.type !== "numerical" ||
      first.initialState.mode !== "increase" ||
      second.initialState.type !== "numerical" ||
      second.initialState.mode !== "increase"
    ) {
      throw new Error(
        "Expected increasing numerical states.",
      );
    }

    first.initialState.currentValue = 999;

    expect(
      second.initialState.currentValue,
    ).toBe(0);
  });

  it("isolates mutations between complete collections", () => {
    const first =
      createAllMeasurementRevisions();

    const second =
      createAllMeasurementRevisions();

    first.reverse();

    first.pop();

    expect(second).toHaveLength(13);

    expect(second).toEqual(
      createAllMeasurementRevisions(),
    );
  });
});

/* =========================================================
   AZ. Large measurement revision collections
   ========================================================= */

describe("large measurement revision collections", () => {
  it.each([100, 1000])(
    "preserves sequencing across %s revisions",
    (count) => {
      const configurations = Array.from(
        { length: count },
        () => createIncreaseConfiguration(),
      );

      const revisions =
        createMeasurementRevisionCollection(
          configurations,
        );

      expect(revisions).toHaveLength(count);

      revisions.forEach(
        (revision, index) => {
          expect(revision.revision).toBe(
            index + 1,
          );

          expect(
            revision.previousRevision,
          ).toBe(
            index === 0
              ? null
              : index,
          );
        },
      );
    },
  );

  it("preserves unique identities across one thousand revisions", () => {
    const configurations = Array.from(
      { length: 1000 },
      () => createIncreaseConfiguration(),
    );

    const revisions =
      createMeasurementRevisionCollection(
        configurations,
      );

    expect(
      new Set(
        revisions.map(
          (revision) => revision.id,
        ),
      ).size,
    ).toBe(1000);

    expect(
      new Set(
        revisions.map(
          (revision) => revision.operationId,
        ),
      ).size,
    ).toBe(1000);
  });

  it("creates independent snapshots across one thousand revisions", () => {
    const configuration =
      createHybridIncreaseConfiguration();

    const configurations = Array.from(
      { length: 1000 },
      () => configuration,
    );

    const revisions =
      createMeasurementRevisionCollection(
        configurations,
      );

    expect(
      new Set(
        revisions.map(
          (revision) => revision.configuration,
        ),
      ).size,
    ).toBe(1000);

    expect(
      new Set(
        revisions.map(
          (revision) => revision.transition,
        ),
      ).size,
    ).toBe(1000);
  });

  it("creates schema-valid revisions throughout a large collection", () => {
    const configurations = Array.from(
      { length: 100 },
      () => createIncreaseConfiguration(),
    );

    const revisions =
      createMeasurementRevisionCollection(
        configurations,
      );

    for (const revision of revisions) {
      expect(
        goalMeasurementRevisionSchema.safeParse(
          revision,
        ).success,
      ).toBe(true);
    }
  });
});

/* =========================================================
   BA. Continuous progress history construction
   ========================================================= */

describe("createProgressRevisionHistory", () => {
  it("creates an original revision without mutations", () => {
    const history = createProgressRevisionHistory();

    expect(history).toEqual([
      createOriginalProgressRevision(),
    ]);
  });

  it("creates an original revision from an empty mutation array", () => {
    expect(
      createProgressRevisionHistory([]),
    ).toHaveLength(1);
  });

  it("creates a correction after the original revision", () => {
    const history = createProgressRevisionHistory([
      {
        type: "correction",
      },
    ]);

    expect(history).toHaveLength(2);

    expect(
      history.map((revision) => revision.revisionType),
    ).toEqual([
      "original",
      "correction",
    ]);
  });

  it("creates a void revision after the original revision", () => {
    const history = createProgressRevisionHistory([
      {
        type: "void",
      },
    ]);

    expect(
      history.map((revision) => revision.status),
    ).toEqual([
      "effective",
      "voided",
    ]);
  });

  it("creates a restore revision after a void revision", () => {
    const history = createProgressRevisionHistory([
      {
        type: "void",
      },
      {
        type: "restore",
      },
    ]);

    expect(
      history.map((revision) => revision.revisionType),
    ).toEqual([
      "original",
      "void",
      "restore",
    ]);

    expect(
      history.map((revision) => revision.status),
    ).toEqual([
      "effective",
      "voided",
      "effective",
    ]);
  });

  it("creates deterministic progress histories", () => {
    const mutations: ProgressHistoryMutation[] = [
      { type: "correction" },
      { type: "void" },
      { type: "restore" },
    ];

    expect(
      createProgressRevisionHistory(mutations),
    ).toEqual(
      createProgressRevisionHistory(mutations),
    );
  });

  it("creates independent history arrays", () => {
    const first = createProgressRevisionHistory();

    const second = createProgressRevisionHistory();

    expect(first).not.toBe(second);

    expect(first).toEqual(second);
  });
});

/* =========================================================
   BB. Valid continuous lifecycle sequences
   ========================================================= */

const validHistoryMutationCases: {
  name: string;
  mutations: ProgressHistoryMutation[];
}[] = [
  {
    name: "original only",
    mutations: [],
  },
  {
    name: "single correction",
    mutations: [
      { type: "correction" },
    ],
  },
  {
    name: "multiple corrections",
    mutations: [
      { type: "correction" },
      { type: "correction" },
      { type: "correction" },
    ],
  },
  {
    name: "single void",
    mutations: [
      { type: "void" },
    ],
  },
  {
    name: "void and restore",
    mutations: [
      { type: "void" },
      { type: "restore" },
    ],
  },
  {
    name: "correction followed by void",
    mutations: [
      { type: "correction" },
      { type: "void" },
    ],
  },
  {
    name: "correction followed by void and restore",
    mutations: [
      { type: "correction" },
      { type: "void" },
      { type: "restore" },
    ],
  },
  {
    name: "correction after restoration",
    mutations: [
      { type: "void" },
      { type: "restore" },
      { type: "correction" },
    ],
  },
  {
    name: "repeated void and restore cycles",
    mutations: [
      { type: "void" },
      { type: "restore" },
      { type: "void" },
      { type: "restore" },
    ],
  },
  {
    name: "mixed lifecycle history",
    mutations: [
      { type: "correction" },
      { type: "void" },
      { type: "restore" },
      { type: "correction" },
      { type: "correction" },
      { type: "void" },
      { type: "restore" },
      { type: "void" },
    ],
  },
];

describe.each(validHistoryMutationCases)(
  "$name continuous progress history",
  ({ mutations }) => {
    it("creates the expected number of revisions", () => {
      expect(
        createProgressRevisionHistory(mutations),
      ).toHaveLength(mutations.length + 1);
    });

    it("preserves lifecycle ordering", () => {
      const history =
        createProgressRevisionHistory(mutations);

      expect(
        history.map(
          (revision) => revision.revisionType,
        ),
      ).toEqual([
        "original",
        ...mutations.map(
          (mutation) => mutation.type,
        ),
      ]);
    });

    it("assigns the correct lifecycle statuses", () => {
      const history =
        createProgressRevisionHistory(mutations);

      for (const revision of history) {
        expect(revision.status).toBe(
          revision.revisionType === "void"
            ? "voided"
            : "effective",
        );
      }
    });

    it("assigns continuous revision numbers", () => {
      const history =
        createProgressRevisionHistory(mutations);

      expect(
        history.map(
          (revision) => revision.revision,
        ),
      ).toEqual(
        Array.from(
          { length: mutations.length + 1 },
          (_, index) => index + 1,
        ),
      );
    });

    it("creates unique revision identifiers", () => {
      const history =
        createProgressRevisionHistory(mutations);

      expect(
        new Set(
          history.map(
            (revision) => revision.id,
          ),
        ).size,
      ).toBe(history.length);
    });

    it("creates unique operation identifiers", () => {
      const history =
        createProgressRevisionHistory(mutations);

      expect(
        new Set(
          history.map(
            (revision) => revision.operationId,
          ),
        ).size,
      ).toBe(history.length);
    });

    it("preserves consistent record identity", () => {
      const history =
        createProgressRevisionHistory(mutations);

      for (const revision of history) {
        expect(revision.recordId).toBe(
          history[0].recordId,
        );
      }
    });

    it("preserves the historical measurement reference", () => {
      const history =
        createProgressRevisionHistory(mutations);

      for (const revision of history) {
        expect(revision.measurementRevision).toBe(
          history[0].measurementRevision,
        );
      }
    });

    it("creates schema-valid individual revisions", () => {
      const history =
        createProgressRevisionHistory(mutations);

      for (const revision of history) {
        expect(
          goalProgressRecordRevisionSchema.parse(
            revision,
          ),
        ).toEqual(revision);
      }
    });

    it("does not mutate the supplied mutations", () => {
      const snapshot = structuredClone(mutations);

      createProgressRevisionHistory(mutations);

      expect(mutations).toEqual(snapshot);
    });
  },
);

/* =========================================================
   BC. Invalid continuous lifecycle sequences
   ========================================================= */

const invalidHistoryMutationCases: {
  name: string;
  mutations: ProgressHistoryMutation[];
}[] = [
  {
    name: "restore without a previous void",
    mutations: [
      { type: "restore" },
    ],
  },
  {
    name: "correction while voided",
    mutations: [
      { type: "void" },
      { type: "correction" },
    ],
  },
  {
    name: "repeated void without restoration",
    mutations: [
      { type: "void" },
      { type: "void" },
    ],
  },
  {
    name: "repeated restore",
    mutations: [
      { type: "void" },
      { type: "restore" },
      { type: "restore" },
    ],
  },
  {
    name: "restore after an effective correction",
    mutations: [
      { type: "correction" },
      { type: "restore" },
    ],
  },
  {
    name: "invalid correction after a later void",
    mutations: [
      { type: "void" },
      { type: "restore" },
      { type: "correction" },
      { type: "void" },
      { type: "correction" },
    ],
  },
];

describe.each(invalidHistoryMutationCases)(
  "invalid history: $name",
  ({ mutations }) => {
    it("rejects the invalid lifecycle sequence", () => {
      expect(
        () =>
          createProgressRevisionHistory(mutations),
      ).toThrow();
    });

    it("preserves the supplied mutations after rejection", () => {
      const snapshot = structuredClone(mutations);

      expect(
        () =>
          createProgressRevisionHistory(mutations),
      ).toThrow();

      expect(mutations).toEqual(snapshot);
    });
  },
);

describe("invalid original history revisions", () => {
  it.each([
    { revision: 0 },
    { revision: 2 },
    { revisionType: "correction" },
    { revisionType: "void" },
    { revisionType: "restore" },
    { status: "voided" },
  ] satisfies Partial<GoalProgressRecordRevision>[])(
    "rejects invalid original overrides %j",
    (overrides) => {
      expect(
        () =>
          createProgressRevisionHistory(
            [],
            overrides,
          ),
      ).toThrow();
    },
  );
});

/* =========================================================
   BD. Historical correction payloads
   ========================================================= */

describe("historical correction payloads", () => {
  it("inherits the original operation by default", () => {
    const history = createProgressRevisionHistory([
      { type: "correction" },
    ]);

    expect(history[1].operation).toEqual(
      history[0].operation,
    );
  });

  it("replaces an explicitly corrected operation", () => {
    const operation = createSetValueOperation({
      value: 75,
    });

    const history = createProgressRevisionHistory([
      {
        type: "correction",
        operation,
      },
    ]);

    expect(history[0].operation).toEqual(
      createSetValueOperation(),
    );

    expect(history[1].operation).toEqual(operation);
  });

  it("inherits the most recently corrected operation", () => {
    const operation = createSetValueOperation({
      value: 75,
    });

    const history = createProgressRevisionHistory([
      {
        type: "correction",
        operation,
      },
      {
        type: "correction",
      },
    ]);

    expect(history[2].operation).toEqual(operation);
  });

  it("preserves independent historical operation snapshots", () => {
    const history = createProgressRevisionHistory([
      { type: "correction" },
      { type: "correction" },
    ]);

    expect(
      new Set(
        history.map(
          (revision) => revision.operation,
        ),
      ).size,
    ).toBe(3);
  });

  it("inherits the preceding effective date", () => {
    const history = createProgressRevisionHistory([
      { type: "correction" },
    ]);

    expect(history[1].effectiveDateKey).toBe(
      history[0].effectiveDateKey,
    );
  });

  it("supports backdated corrections", () => {
    const history = createProgressRevisionHistory([
      {
        type: "correction",
        effectiveDateKey: "2026-11-01",
      },
    ]);

    expect(history[0].effectiveDateKey).toBe(
      FIXTURE_DATE_KEY,
    );

    expect(history[1].effectiveDateKey).toBe(
      "2026-11-01",
    );
  });

  it("inherits the most recently corrected effective date", () => {
    const history = createProgressRevisionHistory([
      {
        type: "correction",
        effectiveDateKey: "2026-11-01",
      },
      {
        type: "correction",
      },
    ]);

    expect(history[2].effectiveDateKey).toBe(
      "2026-11-01",
    );
  });

  it("inherits the original notes reference", () => {
    const history = createProgressRevisionHistory(
      [
        { type: "correction" },
      ],
      {
        notesId: "original-notes",
      },
    );

    expect(history[1].notesId).toBe(
      "original-notes",
    );
  });

  it("supports adding a notes reference", () => {
    const history = createProgressRevisionHistory([
      {
        type: "correction",
        notesId: "new-notes",
      },
    ]);

    expect(history[0].notesId).toBeUndefined();

    expect(history[1].notesId).toBe("new-notes");
  });

  it("supports replacing a notes reference", () => {
    const history = createProgressRevisionHistory(
      [
        {
          type: "correction",
          notesId: "corrected-notes",
        },
      ],
      {
        notesId: "original-notes",
      },
    );

    expect(history[0].notesId).toBe(
      "original-notes",
    );

    expect(history[1].notesId).toBe(
      "corrected-notes",
    );
  });

  it("supports explicitly removing a notes reference", () => {
    const history = createProgressRevisionHistory(
      [
        {
          type: "correction",
          notesId: undefined,
        },
      ],
      {
        notesId: "original-notes",
      },
    );

    expect(history[0].notesId).toBe(
      "original-notes",
    );

    expect(history[1]).not.toHaveProperty("notesId");
  });

  it("does not restore previously removed notes", () => {
    const history = createProgressRevisionHistory(
      [
        {
          type: "correction",
          notesId: undefined,
        },
        {
          type: "correction",
        },
      ],
      {
        notesId: "original-notes",
      },
    );

    expect(history[2].notesId).toBeUndefined();
  });

  it("supports correction-specific reason metadata", () => {
    const history = createProgressRevisionHistory([
      {
        type: "correction",
        reasonId: "correction-reason",
      },
    ]);

    expect(history[0].reasonId).toBeUndefined();

    expect(history[1].reasonId).toBe(
      "correction-reason",
    );
  });

  it("does not inherit previous correction reasons", () => {
    const history = createProgressRevisionHistory([
      {
        type: "correction",
        reasonId: "first-reason",
      },
      {
        type: "correction",
      },
    ]);

    expect(history[2].reasonId).toBeUndefined();
  });

  it("supports simultaneous payload corrections", () => {
    const operation = createSetValueOperation({
      value: 125,
    });

    const history = createProgressRevisionHistory([
      {
        type: "correction",
        operation,
        effectiveDateKey: "2026-11-01",
        notesId: "corrected-notes",
        reasonId: "correction-reason",
      },
    ]);

    expect(history[1]).toMatchObject({
      operation,
      effectiveDateKey: "2026-11-01",
      notesId: "corrected-notes",
      reasonId: "correction-reason",
    });
  });
});

/* =========================================================
   BE. Void and restore payload preservation
   ========================================================= */

describe.each(progressOperationFactoryCases)(
  "$name lifecycle payload preservation",
  ({ create }) => {
    it("preserves the operation during voiding", () => {
      const operation = create();

      const history = createProgressRevisionHistory(
        [
          { type: "void" },
        ],
        {
          operation,
        },
      );

      expect(history[1].operation).toEqual(operation);
    });

    it("preserves the operation during restoration", () => {
      const operation = create();

      const history = createProgressRevisionHistory(
        [
          { type: "void" },
          { type: "restore" },
        ],
        {
          operation,
        },
      );

      expect(history[2].operation).toEqual(operation);
    });

    it("preserves the effective date during lifecycle changes", () => {
      const history = createProgressRevisionHistory(
        [
          { type: "void" },
          { type: "restore" },
        ],
        {
          operation: create(),
          effectiveDateKey: "2026-11-01",
        },
      );

      for (const revision of history) {
        expect(revision.effectiveDateKey).toBe(
          "2026-11-01",
        );
      }
    });

    it("preserves notes during lifecycle changes", () => {
      const history = createProgressRevisionHistory(
        [
          { type: "void" },
          { type: "restore" },
        ],
        {
          operation: create(),
          notesId: "original-notes",
        },
      );

      for (const revision of history) {
        expect(revision.notesId).toBe(
          "original-notes",
        );
      }
    });

    it("preserves measurement references during lifecycle changes", () => {
      const history = createProgressRevisionHistory(
        [
          { type: "void" },
          { type: "restore" },
        ],
        {
          operation: create(),
          measurementRevision: 15,
        },
      );

      for (const revision of history) {
        expect(revision.measurementRevision).toBe(15);
      }
    });

    it("creates independent operation snapshots", () => {
      const history = createProgressRevisionHistory(
        [
          { type: "void" },
          { type: "restore" },
        ],
        {
          operation: create(),
        },
      );

      expect(
        new Set(
          history.map(
            (revision) => revision.operation,
          ),
        ).size,
      ).toBe(3);
    });
  },
);

describe("corrected payload lifecycle preservation", () => {
  it("preserves corrected payloads through void and restore", () => {
    const operation = createSetValueOperation({
      value: 125,
    });

    const history = createProgressRevisionHistory([
      {
        type: "correction",
        operation,
        effectiveDateKey: "2026-11-01",
        notesId: "corrected-notes",
      },
      {
        type: "void",
        reasonId: "void-reason",
      },
      {
        type: "restore",
        reasonId: "restore-reason",
      },
    ]);

    for (const revision of history.slice(1)) {
      expect(revision).toMatchObject({
        operation,
        effectiveDateKey: "2026-11-01",
        notesId: "corrected-notes",
      });
    }

    expect(history[2].reasonId).toBe("void-reason");

    expect(history[3].reasonId).toBe(
      "restore-reason",
    );
  });

  it("does not inherit void reasons during restoration", () => {
    const history = createProgressRevisionHistory([
      {
        type: "void",
        reasonId: "void-reason",
      },
      {
        type: "restore",
      },
    ]);

    expect(history[2].reasonId).toBeUndefined();
  });
});

/* =========================================================
   BF. Continuous historical identity propagation
   ========================================================= */

describe("continuous historical identity propagation", () => {
  const mutations: ProgressHistoryMutation[] = [
    { type: "correction" },
    { type: "void" },
    { type: "restore" },
    { type: "correction" },
  ];

  it("preserves custom user ownership", () => {
    const history = createProgressRevisionHistory(
      mutations,
      {
        userId: "another-user",
      },
    );

    for (const revision of history) {
      expect(revision.userId).toBe("another-user");
    }
  });

  it("preserves custom goal identity", () => {
    const history = createProgressRevisionHistory(
      mutations,
      {
        goalId: "another-goal",
      },
    );

    for (const revision of history) {
      expect(revision.goalId).toBe("another-goal");
    }
  });

  it("preserves custom record identity", () => {
    const history = createProgressRevisionHistory(
      mutations,
      {
        recordId: "another-record",
      },
    );

    for (const revision of history) {
      expect(revision.recordId).toBe(
        "another-record",
      );
    }
  });

  it("preserves custom historical measurement references", () => {
    const history = createProgressRevisionHistory(
      mutations,
      {
        measurementRevision: 25,
      },
    );

    for (const revision of history) {
      expect(revision.measurementRevision).toBe(25);
    }
  });

  it("derives subsequent revision identifiers from record identity", () => {
    const history = createProgressRevisionHistory(
      mutations,
      {
        recordId: "another-record",
      },
    );

    for (const revision of history) {
      expect(revision.id).toBe(
        `another-record-revision-${revision.revision}`,
      );
    }
  });

  it("derives subsequent operation identifiers from record identity", () => {
    const history = createProgressRevisionHistory(
      mutations,
      {
        recordId: "another-record",
      },
    );

    for (const revision of history) {
      expect(revision.operationId).toBe(
        `another-record-revision-operation-${revision.revision}`,
      );
    }
  });

  it("preserves explicitly supplied original identifiers", () => {
    const history = createProgressRevisionHistory(
      mutations,
      {
        id: "custom-original-revision",
        operationId: "custom-original-operation",
      },
    );

    expect(history[0].id).toBe(
      "custom-original-revision",
    );

    expect(history[0].operationId).toBe(
      "custom-original-operation",
    );

    expect(history[1].id).toBe(
      "record-1-revision-2",
    );

    expect(history[1].operationId).toBe(
      "record-1-revision-operation-2",
    );
  });
});

/* =========================================================
   BG. Historical timestamp construction
   ========================================================= */

describe("createHistoryTimestamp", () => {
  it.each([1, 2, 3, 10, 100, 1000])(
    "creates the correct timestamp for revision %s",
    (revision) => {
      expect(
        createHistoryTimestamp(revision),
      ).toBe(
        new Date(
          Date.parse(FIXTURE_TIMESTAMP) +
            (revision - 1) * 1000,
        ).toISOString(),
      );
    },
  );

  it("supports custom initial timestamps", () => {
    expect(
      createHistoryTimestamp(
        3,
        "2026-12-01T10:00:00Z",
      ),
    ).toBe("2026-12-01T10:00:02.000Z");
  });

  it("handles transitions across midnight", () => {
    expect(
      createHistoryTimestamp(
        2,
        "2026-12-07T23:59:59Z",
      ),
    ).toBe("2026-12-08T00:00:00.000Z");
  });

  it("handles transitions across calendar years", () => {
    expect(
      createHistoryTimestamp(
        2,
        "2026-12-31T23:59:59Z",
      ),
    ).toBe("2027-01-01T00:00:00.000Z");
  });

  it("preserves millisecond precision", () => {
    expect(
      createHistoryTimestamp(
        2,
        "2026-12-07T10:00:00.125Z",
      ),
    ).toBe("2026-12-07T10:00:01.125Z");
  });

  it.each([
    0,
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    Number.MAX_SAFE_INTEGER + 1,
  ])(
    "rejects invalid revision number %s",
    (revision) => {
      expect(
        () => createHistoryTimestamp(revision),
      ).toThrow();
    },
  );

  it.each([
    "",
    "invalid-timestamp",
    "not-a-date",
  ])(
    "rejects invalid initial timestamp %s",
    (timestamp) => {
      expect(
        () =>
          createHistoryTimestamp(2, timestamp),
      ).toThrow();
    },
  );
});

describe("continuous historical timestamp ordering", () => {
  it("preserves the original recording timestamp", () => {
    const history = createProgressRevisionHistory([
      { type: "correction" },
    ]);

    expect(history[0].createdAt).toBe(
      FIXTURE_TIMESTAMP,
    );
  });

  it("increments subsequent timestamps by one second", () => {
    const history = createProgressRevisionHistory([
      { type: "correction" },
      { type: "void" },
      { type: "restore" },
    ]);

    for (
      let index = 1;
      index < history.length;
      index++
    ) {
      expect(
        Date.parse(history[index].createdAt) -
          Date.parse(history[index - 1].createdAt),
      ).toBe(1000);
    }
  });

  it("supports custom original recording timestamps", () => {
    const createdAt = "2026-12-01T12:00:00Z";

    const history = createProgressRevisionHistory(
      [
        { type: "correction" },
        { type: "void" },
      ],
      {
        createdAt,
      },
    );

    expect(history[0].createdAt).toBe(createdAt);

    expect(history[1].createdAt).toBe(
      "2026-12-01T12:00:01.000Z",
    );

    expect(history[2].createdAt).toBe(
      "2026-12-01T12:00:02.000Z",
    );
  });

  it("keeps effective dates independent from recording chronology", () => {
    const history = createProgressRevisionHistory([
      {
        type: "correction",
        effectiveDateKey: "2026-11-01",
      },
      {
        type: "correction",
        effectiveDateKey: "2026-10-01",
      },
    ]);

    expect(
      history.map(
        (revision) => revision.effectiveDateKey,
      ),
    ).toEqual([
      FIXTURE_DATE_KEY,
      "2026-11-01",
      "2026-10-01",
    ]);

    expect(
      Date.parse(history[2].createdAt),
    ).toBeGreaterThan(
      Date.parse(history[1].createdAt),
    );
  });
});

/* =========================================================
   BH. Continuous history independence and scale
   ========================================================= */

describe("continuous history independence", () => {
  it("accepts frozen mutation arrays and objects", () => {
    const mutations = Object.freeze([
      Object.freeze({
        type: "correction" as const,
      }),
      Object.freeze({
        type: "void" as const,
      }),
      Object.freeze({
        type: "restore" as const,
      }),
    ]);

    expect(
      createProgressRevisionHistory(mutations),
    ).toHaveLength(4);
  });

  it("does not retain caller-owned correction operations", () => {
    const operation = createSetValueOperation({
      value: 75,
    });

    const history = createProgressRevisionHistory([
      {
        type: "correction",
        operation,
      },
    ]);

    operation.value = 999;

    expect(history[1].operation).toEqual({
      type: "set_value",
      value: 75,
    });
  });

  it("does not retain caller-owned original operations", () => {
    const operation = createSetValueOperation({
      value: 25,
    });

    const history = createProgressRevisionHistory(
      [
        { type: "correction" },
      ],
      {
        operation,
      },
    );

    operation.value = 999;

    expect(history[0].operation).toEqual({
      type: "set_value",
      value: 25,
    });

    expect(history[1].operation).toEqual({
      type: "set_value",
      value: 25,
    });
  });

  it("isolates mutations between historical revisions", () => {
    const history = createProgressRevisionHistory([
      { type: "correction" },
      { type: "void" },
      { type: "restore" },
    ]);

    const original = history[0].operation;

    if (original.type !== "set_value") {
      throw new Error(
        "Expected a set-value operation.",
      );
    }

    original.value = 999;

    for (const revision of history.slice(1)) {
      expect(revision.operation).toEqual({
        type: "set_value",
        value: 50,
      });
    }
  });

  it("isolates mutations between separate histories", () => {
    const mutations: ProgressHistoryMutation[] = [
      { type: "correction" },
      { type: "void" },
      { type: "restore" },
    ];

    const first =
      createProgressRevisionHistory(mutations);

    const second =
      createProgressRevisionHistory(mutations);

    first.reverse();
    first.pop();

    expect(second).toEqual(
      createProgressRevisionHistory(mutations),
    );
  });
});

describe("large continuous progress histories", () => {
  it.each([10, 100, 1000])(
    "constructs a continuous history with %s corrections",
    (count) => {
      const mutations: ProgressHistoryMutation[] =
        Array.from(
          { length: count },
          () => ({
            type: "correction",
          }),
        );

      const history =
        createProgressRevisionHistory(mutations);

      expect(history).toHaveLength(count + 1);

      history.forEach((revision, index) => {
        expect(revision.revision).toBe(index + 1);
      });

      expect(
        new Set(
          history.map(
            (revision) => revision.id,
          ),
        ).size,
      ).toBe(count + 1);

      expect(
        new Set(
          history.map(
            (revision) => revision.operationId,
          ),
        ).size,
      ).toBe(count + 1);
    },
  );

  it("supports one hundred complete void and restore cycles", () => {
    const mutations: ProgressHistoryMutation[] =
      Array.from(
        { length: 100 },
        (): ProgressHistoryMutation[] => [
          { type: "void" },
          { type: "restore" },
        ],
      ).flat();

    const history =
      createProgressRevisionHistory(mutations);

    expect(history).toHaveLength(201);

    expect(history[200].revisionType).toBe(
      "restore",
    );

    expect(history[200].status).toBe("effective");
  });

  it("creates schema-valid revisions throughout a large history", () => {
    const mutations: ProgressHistoryMutation[] =
      Array.from(
        { length: 100 },
        () => ({
          type: "correction",
        }),
      );

    const history =
      createProgressRevisionHistory(mutations);

    for (const revision of history) {
      expect(
        goalProgressRecordRevisionSchema.safeParse(
          revision,
        ).success,
      ).toBe(true);
    }
  });
});

/* =========================================================
   BI. Authoritative progress record construction
   ========================================================= */

describe("createProgressRecordFromHistory", () => {
  it("constructs a record from an original revision", () => {
    const history = createProgressRevisionHistory();

    const record = createProgressRecordFromHistory(history);

    expect(
      goalProgressRecordSchema.parse(record),
    ).toEqual(record);
  });

  it("rejects an empty revision history", () => {
    expect(
      () => createProgressRecordFromHistory([]),
    ).toThrow();
  });

  it("derives record identity from the original revision", () => {
    const history = createProgressRevisionHistory(
      [],
      {
        recordId: "custom-record",
      },
    );

    const record = createProgressRecordFromHistory(history);

    expect(record.id).toBe("custom-record");
  });

  it("preserves original ownership", () => {
    const history = createProgressRevisionHistory(
      [],
      {
        userId: "another-user",
        goalId: "another-goal",
      },
    );

    const record = createProgressRecordFromHistory(history);

    expect(record.userId).toBe("another-user");
    expect(record.goalId).toBe("another-goal");
  });

  it("preserves the original operation identifier", () => {
    const history = createProgressRevisionHistory([
      { type: "correction" },
    ]);

    const record = createProgressRecordFromHistory(history);

    expect(record.operationId).toBe(
      history[0].operationId,
    );
  });

  it("derives version counters from the latest revision", () => {
    const history = createProgressRevisionHistory([
      { type: "correction" },
      { type: "void" },
      { type: "restore" },
    ]);

    const record = createProgressRecordFromHistory(history);

    expect(record.version).toBe(4);
    expect(record.currentRevision).toBe(4);
  });

  it("preserves the original creation timestamp", () => {
    const history = createProgressRevisionHistory([
      { type: "correction" },
    ]);

    const record = createProgressRecordFromHistory(history);

    expect(record.createdAt).toBe(
      history[0].createdAt,
    );

    expect(record.recordedAt).toBe(
      history[0].createdAt,
    );
  });

  it("derives the update timestamp from the latest revision", () => {
    const history = createProgressRevisionHistory([
      { type: "correction" },
      { type: "void" },
    ]);

    const record = createProgressRecordFromHistory(history);

    expect(record.updatedAt).toBe(
      history[2].createdAt,
    );
  });

  it("preserves the historical measurement reference", () => {
    const history = createProgressRevisionHistory(
      [
        { type: "correction" },
      ],
      {
        measurementRevision: 15,
      },
    );

    const record = createProgressRecordFromHistory(history);

    expect(record.measurementRevision).toBe(15);
  });

  it("creates deterministic authoritative records", () => {
    const history = createProgressRevisionHistory();

    expect(
      createProgressRecordFromHistory(history),
    ).toEqual(
      createProgressRecordFromHistory(history),
    );
  });

  it("does not mutate the supplied history", () => {
    const history = createProgressRevisionHistory([
      { type: "correction" },
      { type: "void" },
    ]);

    const snapshot = structuredClone(history);

    createProgressRecordFromHistory(history);

    expect(history).toEqual(snapshot);
  });

  it("creates independent authoritative records", () => {
    const history = createProgressRevisionHistory();

    const first = createProgressRecordFromHistory(history);
    const second = createProgressRecordFromHistory(history);

    expect(first).not.toBe(second);
    expect(first).toEqual(second);
    expect(first.operation).not.toBe(second.operation);
  });
});

/* =========================================================
   BJ. Authoritative lifecycle consistency matrix
   ========================================================= */

describe.each(validHistoryMutationCases)(
  "$name authoritative record consistency",
  ({ mutations }) => {
    it("creates a schema-valid authoritative record", () => {
      const fixture = createProgressHistoryFixture(
        mutations,
      );

      expect(
        goalProgressRecordSchema.parse(
          fixture.record,
        ),
      ).toEqual(fixture.record);
    });

    it("creates the expected number of historical revisions", () => {
      const fixture = createProgressHistoryFixture(
        mutations,
      );

      expect(fixture.revisions).toHaveLength(
        mutations.length + 1,
      );
    });

    it("references the latest historical revision", () => {
      const { record, revisions } =
        createProgressHistoryFixture(mutations);

      const latest = revisions[revisions.length - 1];

      expect(record.currentRevision).toBe(
        latest.revision,
      );
    });

    it("reflects the latest historical lifecycle status", () => {
      const { record, revisions } =
        createProgressHistoryFixture(mutations);

      const latest = revisions[revisions.length - 1];

      expect(record.status).toBe(latest.status);
    });

    it("reflects the latest historical operation", () => {
      const { record, revisions } =
        createProgressHistoryFixture(mutations);

      const latest = revisions[revisions.length - 1];

      expect(record.operation).toEqual(
        latest.operation,
      );
    });

    it("reflects the latest effective date", () => {
      const { record, revisions } =
        createProgressHistoryFixture(mutations);

      const latest = revisions[revisions.length - 1];

      expect(record.effectiveDateKey).toBe(
        latest.effectiveDateKey,
      );
    });

    it("includes void metadata only when currently voided", () => {
      const { record, revisions } =
        createProgressHistoryFixture(mutations);

      const latest = revisions[revisions.length - 1];

      if (latest.status === "voided") {
        expect(record.voidedAt).toBe(
          latest.createdAt,
        );
      } else {
        expect(record).not.toHaveProperty("voidedAt");
      }
    });

    it("passes production record revision integrity validation", () => {
      const { record, revisions } =
        createProgressHistoryFixture(mutations);

      const latest = revisions[revisions.length - 1];

      const result =
        validateGoalProgressRecordRevisionConsistency(
          record,
          latest,
          {
            userId: FIXTURE_USER_ID,
            goalId: FIXTURE_GOAL_ID,
            recordId: "record-1",
          },
        );

      expect(result).toEqual({
        valid: true,
        issues: [],
      });
    });

    it("passes production complete history integrity validation", () => {
      const { record, revisions } =
        createProgressHistoryFixture(mutations);

      const result =
        validateGoalProgressHistoryIntegrity(
          record,
          revisions,
          {
            userId: FIXTURE_USER_ID,
            goalId: FIXTURE_GOAL_ID,
            recordId: "record-1",
          },
        );

      expect(result).toEqual({
        valid: true,
        issues: [],
      });
    });

    it("creates independent record and historical operation snapshots", () => {
      const { record, revisions } =
        createProgressHistoryFixture(mutations);

      const latest = revisions[revisions.length - 1];

      expect(record.operation).not.toBe(
        latest.operation,
      );

      expect(record.operation).toEqual(
        latest.operation,
      );
    });
  },
);

/* =========================================================
   BK. Authoritative correction payloads
   ========================================================= */

describe("authoritative correction payloads", () => {
  it("reflects a corrected operation", () => {
    const operation = createSetValueOperation({
      value: 125,
    });

    const { record } = createProgressHistoryFixture([
      {
        type: "correction",
        operation,
      },
    ]);

    expect(record.operation).toEqual(operation);
  });

  it("reflects the most recent correction", () => {
    const { record } = createProgressHistoryFixture([
      {
        type: "correction",
        operation: createSetValueOperation({
          value: 75,
        }),
      },
      {
        type: "correction",
        operation: createSetValueOperation({
          value: 125,
        }),
      },
    ]);

    expect(record.operation).toEqual({
      type: "set_value",
      value: 125,
    });
  });

  it("reflects a corrected effective date", () => {
    const { record } = createProgressHistoryFixture([
      {
        type: "correction",
        effectiveDateKey: "2026-11-01",
      },
    ]);

    expect(record.effectiveDateKey).toBe(
      "2026-11-01",
    );
  });

  it("reflects a newly added notes reference", () => {
    const { record } = createProgressHistoryFixture([
      {
        type: "correction",
        notesId: "new-notes",
      },
    ]);

    expect(record.notesId).toBe("new-notes");
  });

  it("reflects a replaced notes reference", () => {
    const { record } = createProgressHistoryFixture(
      [
        {
          type: "correction",
          notesId: "corrected-notes",
        },
      ],
      {
        notesId: "original-notes",
      },
    );

    expect(record.notesId).toBe("corrected-notes");
  });

  it("reflects explicitly removed notes", () => {
    const { record } = createProgressHistoryFixture(
      [
        {
          type: "correction",
          notesId: undefined,
        },
      ],
      {
        notesId: "original-notes",
      },
    );

    expect(record).not.toHaveProperty("notesId");
  });

  it("does not copy historical reason metadata into the record", () => {
    const { record } = createProgressHistoryFixture([
      {
        type: "correction",
        reasonId: "correction-reason",
      },
    ]);

    expect(record).not.toHaveProperty("reasonId");
  });

  it("preserves corrected payloads through voiding", () => {
    const operation = createSetValueOperation({
      value: 125,
    });

    const { record } = createProgressHistoryFixture([
      {
        type: "correction",
        operation,
        effectiveDateKey: "2026-11-01",
        notesId: "corrected-notes",
      },
      {
        type: "void",
      },
    ]);

    expect(record).toMatchObject({
      operation,
      effectiveDateKey: "2026-11-01",
      notesId: "corrected-notes",
      status: "voided",
    });
  });

  it("preserves corrected payloads through restoration", () => {
    const operation = createSetValueOperation({
      value: 125,
    });

    const { record } = createProgressHistoryFixture([
      {
        type: "correction",
        operation,
        effectiveDateKey: "2026-11-01",
        notesId: "corrected-notes",
      },
      { type: "void" },
      { type: "restore" },
    ]);

    expect(record).toMatchObject({
      operation,
      effectiveDateKey: "2026-11-01",
      notesId: "corrected-notes",
      status: "effective",
    });

    expect(record).not.toHaveProperty("voidedAt");
  });

  it("does not modify original historical payloads", () => {
    const { revisions } = createProgressHistoryFixture([
      {
        type: "correction",
        operation: createSetValueOperation({
          value: 125,
        }),
        effectiveDateKey: "2026-11-01",
        notesId: "corrected-notes",
      },
    ]);

    expect(revisions[0].operation).toEqual(
      createSetValueOperation(),
    );

    expect(revisions[0].effectiveDateKey).toBe(
      FIXTURE_DATE_KEY,
    );

    expect(revisions[0].notesId).toBeUndefined();
  });
});

/* =========================================================
   BL. Complete operation and history integration
   ========================================================= */

const authoritativeOperationHistoryCases =
  progressOperationFactoryCases.flatMap(
    (operationCase) =>
      validHistoryMutationCases.map(
        (historyCase) => ({
          name: `${operationCase.name} / ${historyCase.name}`,
          createOperation: operationCase.create,
          mutations: historyCase.mutations,
        }),
      ),
  );

describe.each(authoritativeOperationHistoryCases)(
  "$name authoritative history",
  ({ createOperation, mutations }) => {
    it("creates schema-valid authoritative and historical documents", () => {
      const { record, revisions } =
        createProgressHistoryFixture(
          mutations,
          {
            operation: createOperation(),
          },
        );

      expect(
        goalProgressRecordSchema.safeParse(record)
          .success,
      ).toBe(true);

      for (const revision of revisions) {
        expect(
          goalProgressRecordRevisionSchema.safeParse(
            revision,
          ).success,
        ).toBe(true);
      }
    });

    it("passes complete production historical integrity validation", () => {
      const { record, revisions } =
        createProgressHistoryFixture(
          mutations,
          {
            operation: createOperation(),
          },
        );

      expect(
        validateGoalProgressHistoryIntegrity(
          record,
          revisions,
          {
            userId: FIXTURE_USER_ID,
            goalId: FIXTURE_GOAL_ID,
            recordId: "record-1",
          },
        ),
      ).toEqual({
        valid: true,
        issues: [],
      });
    });

    it("preserves independent authoritative operation snapshots", () => {
      const operation = createOperation();

      const { record, revisions } =
        createProgressHistoryFixture(
          mutations,
          {
            operation,
          },
        );

      expect(record.operation).toEqual(operation);
      expect(record.operation).not.toBe(operation);

      for (const revision of revisions) {
        expect(record.operation).not.toBe(
          revision.operation,
        );
      }
    });
  },
);

/* =========================================================
   BM. Authoritative record overrides
   ========================================================= */

describe("authoritative record overrides", () => {
  it("supports custom historical ownership and identity", () => {
    const context = {
      userId: "another-user",
      goalId: "another-goal",
      recordId: "another-record",
    };

    const { record, revisions } =
      createProgressHistoryFixture(
        [
          { type: "correction" },
          { type: "void" },
          { type: "restore" },
        ],
        {
          userId: context.userId,
          goalId: context.goalId,
          recordId: context.recordId,
          measurementRevision: 15,
        },
      );

    expect(record.id).toBe(context.recordId);
    expect(record.userId).toBe(context.userId);
    expect(record.goalId).toBe(context.goalId);
    expect(record.measurementRevision).toBe(15);

    expect(
      validateGoalProgressHistoryIntegrity(
        record,
        revisions,
        context,
      ),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("supports independent authoritative sequence numbers", () => {
    const { record } = createProgressHistoryFixture(
      [],
      {},
      {
        sequence: 25,
      },
    );

    expect(record.sequence).toBe(25);

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(true);
  });

  it("supports record versions exceeding current revision numbers", () => {
    const { record, revisions } =
      createProgressHistoryFixture(
        [
          { type: "correction" },
        ],
        {},
        {
          version: 10,
        },
      );

    expect(record.version).toBe(10);
    expect(record.currentRevision).toBe(2);

    expect(
      validateGoalProgressHistoryIntegrity(
        record,
        revisions,
        {
          userId: FIXTURE_USER_ID,
          goalId: FIXTURE_GOAL_ID,
          recordId: "record-1",
        },
      ),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("supports later authoritative update timestamps", () => {
    const { record, revisions } =
      createProgressHistoryFixture(
        [
          { type: "correction" },
        ],
        {},
        {
          updatedAt: "2026-12-08T10:00:00Z",
        },
      );

    expect(
      validateGoalProgressHistoryIntegrity(
        record,
        revisions,
        {
          userId: FIXTURE_USER_ID,
          goalId: FIXTURE_GOAL_ID,
          recordId: "record-1",
        },
      ),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("does not mutate authoritative overrides", () => {
    const overrides = {
      sequence: 25,
      version: 10,
    };

    const snapshot = structuredClone(overrides);

    createProgressHistoryFixture(
      [],
      {},
      overrides,
    );

    expect(overrides).toEqual(snapshot);
  });

  it("accepts frozen authoritative overrides", () => {
    const overrides = Object.freeze({
      sequence: 25,
      version: 10,
    });

    const { record } = createProgressHistoryFixture(
      [],
      {},
      overrides,
    );

    expect(record.sequence).toBe(25);
    expect(record.version).toBe(10);
  });
});

/* =========================================================
   BN. Intentionally inconsistent authoritative records
   ========================================================= */

describe("intentionally inconsistent authoritative records", () => {
  it("preserves mismatched record identity", () => {
    const { record, revisions } =
      createProgressHistoryFixture(
        [],
        {},
        {
          id: "another-record",
        },
      );

    expect(record.id).toBe("another-record");

    const result =
      validateGoalProgressHistoryIntegrity(
        record,
        revisions,
        {
          userId: FIXTURE_USER_ID,
          goalId: FIXTURE_GOAL_ID,
          recordId: "record-1",
        },
      );

    expect(result.valid).toBe(false);

    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "record_identity_mismatch",
        }),
      ]),
    );
  });

  it("preserves mismatched record ownership", () => {
    const { record, revisions } =
      createProgressHistoryFixture(
        [],
        {},
        {
          userId: "another-user",
        },
      );

    const result =
      validateGoalProgressHistoryIntegrity(
        record,
        revisions,
        {
          userId: FIXTURE_USER_ID,
          goalId: FIXTURE_GOAL_ID,
          recordId: "record-1",
        },
      );

    expect(result.valid).toBe(false);

    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "record_ownership_mismatch",
        }),
      ]),
    );
  });

  it("preserves mismatched goal identity", () => {
    const { record, revisions } =
      createProgressHistoryFixture(
        [],
        {},
        {
          goalId: "another-goal",
        },
      );

    const result =
      validateGoalProgressHistoryIntegrity(
        record,
        revisions,
        {
          userId: FIXTURE_USER_ID,
          goalId: FIXTURE_GOAL_ID,
          recordId: "record-1",
        },
      );

    expect(result.valid).toBe(false);

    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "record_goal_mismatch",
        }),
      ]),
    );
  });

  it("preserves mismatched historical measurement references", () => {
    const { record, revisions } =
      createProgressHistoryFixture(
        [],
        {},
        {
          measurementRevision: 10,
        },
      );

    expect(record.measurementRevision).toBe(10);
    expect(revisions[0].measurementRevision).toBe(1);

    const result =
      validateGoalProgressHistoryIntegrity(
        record,
        revisions,
        {
          userId: FIXTURE_USER_ID,
          goalId: FIXTURE_GOAL_ID,
          recordId: "record-1",
        },
      );

    expect(result.valid).toBe(false);

    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "measurement_revision_mismatch",
        }),
      ]),
    );
  });

  it("preserves mismatched authoritative operations", () => {
    const { record, revisions } =
      createProgressHistoryFixture(
        [],
        {},
        {
          operation: createSetValueOperation({
            value: 999,
          }),
        },
      );

    const result =
      validateGoalProgressHistoryIntegrity(
        record,
        revisions,
        {
          userId: FIXTURE_USER_ID,
          goalId: FIXTURE_GOAL_ID,
          recordId: "record-1",
        },
      );

    expect(result.valid).toBe(false);

    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "operation_mismatch",
        }),
      ]),
    );
  });

  it("preserves mismatched authoritative effective dates", () => {
    const { record, revisions } =
      createProgressHistoryFixture(
        [],
        {},
        {
          effectiveDateKey: "2026-11-01",
        },
      );

    const result =
      validateGoalProgressHistoryIntegrity(
        record,
        revisions,
        {
          userId: FIXTURE_USER_ID,
          goalId: FIXTURE_GOAL_ID,
          recordId: "record-1",
        },
      );

    expect(result.valid).toBe(false);

    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "effective_date_mismatch",
        }),
      ]),
    );
  });

  it("preserves mismatched authoritative notes", () => {
    const { record, revisions } =
      createProgressHistoryFixture(
        [],
        {
          notesId: "historical-notes",
        },
        {
          notesId: "different-notes",
        },
      );

    const result =
      validateGoalProgressHistoryIntegrity(
        record,
        revisions,
        {
          userId: FIXTURE_USER_ID,
          goalId: FIXTURE_GOAL_ID,
          recordId: "record-1",
        },
      );

    expect(result.valid).toBe(false);

    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "notes_mismatch",
        }),
      ]),
    );
  });

  it("preserves mismatched void timestamps", () => {
    const { record, revisions } =
      createProgressHistoryFixture(
        [
          { type: "void" },
        ],
        {},
        {
          voidedAt: FIXTURE_TIMESTAMP,
        },
      );

    expect(
      goalProgressRecordSchema.safeParse(record)
        .success,
    ).toBe(true);

    const result =
      validateGoalProgressHistoryIntegrity(
        record,
        revisions,
        {
          userId: FIXTURE_USER_ID,
          goalId: FIXTURE_GOAL_ID,
          recordId: "record-1",
        },
      );

    expect(result.valid).toBe(false);

    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "void_timestamp_mismatch",
        }),
      ]),
    );
  });
});

/* =========================================================
   BO. Complete progress history fixtures
   ========================================================= */

describe("createProgressHistoryFixture", () => {
  it("returns both an authoritative record and revision history", () => {
    const fixture = createProgressHistoryFixture();

    expect(fixture).toHaveProperty("record");
    expect(fixture).toHaveProperty("revisions");
    expect(fixture.revisions).toHaveLength(1);
  });

  it("matches independently constructed records and histories", () => {
    const mutations: ProgressHistoryMutation[] = [
      { type: "correction" },
      { type: "void" },
      { type: "restore" },
    ];

    const revisions =
      createProgressRevisionHistory(mutations);

    expect(
      createProgressHistoryFixture(mutations),
    ).toEqual({
      record: createProgressRecordFromHistory(
        revisions,
      ),
      revisions,
    });
  });

  it("creates deterministic complete fixtures", () => {
    expect(
      createProgressHistoryFixture(),
    ).toEqual(
      createProgressHistoryFixture(),
    );
  });

  it("creates independent complete fixtures", () => {
    const first = createProgressHistoryFixture();
    const second = createProgressHistoryFixture();

    expect(first).not.toBe(second);
    expect(first.record).not.toBe(second.record);
    expect(first.revisions).not.toBe(second.revisions);
    expect(first.revisions[0]).not.toBe(
      second.revisions[0],
    );
  });

  it("isolates authoritative operation mutations from history", () => {
    const { record, revisions } =
      createProgressHistoryFixture([
        { type: "correction" },
      ]);

    if (record.operation.type !== "set_value") {
      throw new Error(
        "Expected a set-value operation.",
      );
    }

    record.operation.value = 999;

    for (const revision of revisions) {
      expect(revision.operation).toEqual({
        type: "set_value",
        value: 50,
      });
    }
  });

  it("isolates historical operation mutations from the record", () => {
    const { record, revisions } =
      createProgressHistoryFixture([
        { type: "correction" },
      ]);

    const latest = revisions[revisions.length - 1];

    if (latest.operation.type !== "set_value") {
      throw new Error(
        "Expected a set-value operation.",
      );
    }

    latest.operation.value = 999;

    expect(record.operation).toEqual({
      type: "set_value",
      value: 50,
    });
  });

  it.each([10, 100, 1000])(
    "constructs an integrity-valid fixture with %s corrections",
    (count) => {
      const mutations: ProgressHistoryMutation[] =
        Array.from(
          { length: count },
          () => ({
            type: "correction",
          }),
        );

      const { record, revisions } =
        createProgressHistoryFixture(mutations);

      expect(revisions).toHaveLength(count + 1);

      expect(record.currentRevision).toBe(
        count + 1,
      );

      expect(
        validateGoalProgressHistoryIntegrity(
          record,
          revisions,
          {
            userId: FIXTURE_USER_ID,
            goalId: FIXTURE_GOAL_ID,
            recordId: "record-1",
          },
        ),
      ).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  it("constructs an integrity-valid history with repeated lifecycle changes", () => {
    const mutations: ProgressHistoryMutation[] =
      Array.from(
        { length: 100 },
        (): ProgressHistoryMutation[] => [
          { type: "void" },
          { type: "restore" },
        ],
      ).flat();

    const { record, revisions } =
      createProgressHistoryFixture(mutations);

    expect(revisions).toHaveLength(201);
    expect(record.currentRevision).toBe(201);
    expect(record.status).toBe("effective");

    expect(
      validateGoalProgressHistoryIntegrity(
        record,
        revisions,
        {
          userId: FIXTURE_USER_ID,
          goalId: FIXTURE_GOAL_ID,
          recordId: "record-1",
        },
      ),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });
});

/* =========================================================
   BP. Cross-factory measurement isolation
   ========================================================= */

describe("cross-factory measurement isolation", () => {
  it("isolates shared configurations across revision factories", () => {
    const configuration = createIncreaseConfiguration();

    const initial =
      createInitialMeasurementRevision(configuration);

    const subsequent =
      createSubsequentMeasurementRevision(configuration);

    const collection =
      createMeasurementRevisionCollection([
        configuration,
      ]);

    configuration.baseline = 75;

    for (const revision of [
      initial,
      subsequent,
      collection[0],
    ]) {
      expect(revision.configuration).toMatchObject({
        baseline: 0,
      });
    }
  });

  it("isolates nested hybrid configurations across factories", () => {
    const configuration =
      createHybridIncreaseConfiguration();

    const initial =
      createInitialMeasurementRevision(configuration);

    const subsequent =
      createSubsequentMeasurementRevision(configuration);

    configuration.secondaryComponent.baseline = 75;

    configuration.milestoneComponent.weightingMode =
      "custom";

    for (const revision of [initial, subsequent]) {
      expect(revision.configuration).toMatchObject({
        secondaryComponent: {
          baseline: 0,
        },
        milestoneComponent: {
          weightingMode: "equal",
        },
      });
    }
  });

  it("isolates standalone allocations from revision allocations", () => {
    const configuration =
      createCustomMilestoneConfiguration();

    const allocation =
      createMeasurementAllocation(configuration);

    if (allocation?.type !== "custom") {
      throw new Error(
        "Expected a custom allocation.",
      );
    }

    const revision =
      createInitialMeasurementRevision(
        configuration,
        {
          milestoneAllocation: allocation,
        },
      );

    allocation.weights[0].weight = 1000;

    expect(revision.milestoneAllocation).toEqual({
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
    });
  });

  it("isolates standalone initial states from revision transition states", () => {
    const configuration =
      createIncreaseConfiguration();

    const state =
      createInitialMeasurementState(configuration);

    const revision =
      createInitialMeasurementRevision(
        configuration,
        {
          transition: {
            type: "initial",
            initialState: state,
          },
        },
      );

    if (
      state.type !== "numerical" ||
      state.mode !== "increase"
    ) {
      throw new Error(
        "Expected an increasing numerical state.",
      );
    }

    state.currentValue = 999;

    expect(revision.transition).toEqual({
      type: "initial",
      initialState: {
        type: "numerical",
        mode: "increase",
        currentValue: 0,
      },
    });
  });

  it("isolates shared transition overrides across revision factories", () => {
    const transition = {
      type: "inherited" as const,
      sourceRevision: 1,
    };

    const first = createMeasurementRevision({
      revision: 2,
      transition,
    });

    const second = createMeasurementRevision({
      revision: 2,
      transition,
    });

    transition.sourceRevision = 99;

    expect(first.transition).toEqual({
      type: "inherited",
      sourceRevision: 1,
    });

    expect(second.transition).toEqual(
      first.transition,
    );

    expect(first.transition).not.toBe(
      second.transition,
    );
  });
});

/* =========================================================
   BQ. Cross-factory progress operation isolation
   ========================================================= */

describe.each(progressOperationFactoryCases)(
  "$name cross-factory operation isolation",
  ({ create }) => {
    it("creates independent operation snapshots across all fixture categories", () => {
      const operation = create();

      const record = createProgressRecord({
        operation,
      });

      const revision = createProgressRevision({
        operation,
      });

      const history = createProgressRevisionHistory(
        [
          { type: "correction" },
          { type: "void" },
          { type: "restore" },
        ],
        {
          operation,
        },
      );

      const fixture = createProgressHistoryFixture(
        [
          { type: "correction" },
        ],
        {
          operation,
        },
      );

      const snapshots = [
        operation,
        record.operation,
        revision.operation,
        ...history.map(
          (entry) => entry.operation,
        ),
        fixture.record.operation,
        ...fixture.revisions.map(
          (entry) => entry.operation,
        ),
      ];

      expect(
        new Set(snapshots).size,
      ).toBe(snapshots.length);

      for (const snapshot of snapshots) {
        expect(snapshot).toEqual(operation);
      }
    });

    it("preserves shared operations after multiple factory calls", () => {
      const operation = create();

      const snapshot =
        structuredClone(operation);

      createProgressRecord({
        operation,
      });

      createProgressRevision({
        operation,
      });

      createProgressRecordCollection(10, {
        operation,
      });

      createAllProgressRevisionVariants({
        operation,
      });

      createProgressHistoryFixture(
        [
          { type: "correction" },
          { type: "void" },
          { type: "restore" },
        ],
        {
          operation,
        },
      );

      expect(operation).toEqual(snapshot);
    });

    it("accepts frozen operations across all fixture categories", () => {
      const operation = Object.freeze(create());

      const record = createProgressRecord({
        operation,
      });

      const revision = createProgressRevision({
        operation,
      });

      const fixture = createProgressHistoryFixture(
        [
          { type: "correction" },
          { type: "void" },
          { type: "restore" },
        ],
        {
          operation,
        },
      );

      expect(record.operation).toEqual(operation);

      expect(revision.operation).toEqual(operation);

      expect(fixture.record.operation).toEqual(
        operation,
      );

      expect(
        goalProgressRecordSchema.safeParse(
          fixture.record,
        ).success,
      ).toBe(true);
    });
  },
);

/* =========================================================
   BR. Deeply frozen measurement inputs
   ========================================================= */

describe("deeply frozen measurement inputs", () => {
  it("accepts deeply frozen hybrid configurations", () => {
    const configuration =
      createHybridIncreaseConfiguration();

    Object.freeze(
      configuration.milestoneComponent,
    );

    Object.freeze(
      configuration.secondaryComponent,
    );

    Object.freeze(configuration);

    const revision =
      createInitialMeasurementRevision(
        configuration,
      );

    expect(revision.configuration).toEqual(
      configuration,
    );

    expect(
      goalMeasurementRevisionSchema.safeParse(
        revision,
      ).success,
    ).toBe(true);
  });

  it("accepts deeply frozen custom milestone allocations", () => {
    const configuration =
      createCustomMilestoneConfiguration();

    const allocation =
      createMeasurementAllocation(configuration);

    if (allocation?.type !== "custom") {
      throw new Error(
        "Expected a custom allocation.",
      );
    }

    allocation.weights.forEach(
      (entry) => Object.freeze(entry),
    );

    Object.freeze(allocation.weights);
    Object.freeze(allocation);

    const revision =
      createInitialMeasurementRevision(
        configuration,
        {
          milestoneAllocation: allocation,
        },
      );

    expect(revision.milestoneAllocation).toEqual(
      allocation,
    );

    expect(
      goalMeasurementRevisionSchema.safeParse(
        revision,
      ).success,
    ).toBe(true);
  });

  it("accepts frozen equal milestone allocations", () => {
    const configuration =
      createEqualMilestoneConfiguration();

    const allocation =
      createMeasurementAllocation(configuration);

    if (allocation?.type !== "equal") {
      throw new Error(
        "Expected an equal allocation.",
      );
    }

    Object.freeze(
      allocation.applicableMilestoneIds,
    );

    Object.freeze(allocation);

    const revision =
      createInitialMeasurementRevision(
        configuration,
        {
          milestoneAllocation: allocation,
        },
      );

    expect(revision.milestoneAllocation).toEqual(
      allocation,
    );

    expect(
      goalMeasurementRevisionSchema.safeParse(
        revision,
      ).success,
    ).toBe(true);
  });

  it("accepts deeply frozen transition overrides", () => {
    const initialState = Object.freeze({
      type: "numerical" as const,
      mode: "increase" as const,
      currentValue: 0,
    });

    const transition = Object.freeze({
      type: "initial" as const,
      initialState,
    });

    const revision =
      createMeasurementRevision({
        transition,
      });

    expect(revision.transition).toEqual(
      transition,
    );

    expect(revision.transition).not.toBe(
      transition,
    );

    expect(
      goalMeasurementRevisionSchema.safeParse(
        revision,
      ).success,
    ).toBe(true);
  });

  it("accepts frozen configuration collections with frozen nested configurations", () => {
    const configurations =
      createAllMeasurementConfigurations();

    for (const configuration of configurations) {
      if (configuration.type === "hybrid") {
        Object.freeze(
          configuration.milestoneComponent,
        );

        Object.freeze(
          configuration.secondaryComponent,
        );
      }

      Object.freeze(configuration);
    }

    Object.freeze(configurations);

    const revisions =
      createMeasurementRevisionCollection(
        configurations,
      );

    expect(revisions).toHaveLength(13);

    for (const revision of revisions) {
      expect(
        goalMeasurementRevisionSchema.safeParse(
          revision,
        ).success,
      ).toBe(true);
    }
  });
});

/* =========================================================
   BS. Deeply frozen historical inputs
   ========================================================= */

describe("deeply frozen historical inputs", () => {
  it("constructs authoritative records from frozen histories", () => {
    const history =
      createProgressRevisionHistory([
        { type: "correction" },
        { type: "void" },
        { type: "restore" },
      ]);

    for (const revision of history) {
      Object.freeze(revision.operation);
      Object.freeze(revision);
    }

    Object.freeze(history);

    const record =
      createProgressRecordFromHistory(history);

    expect(
      validateGoalProgressHistoryIntegrity(
        record,
        history,
        {
          userId: FIXTURE_USER_ID,
          goalId: FIXTURE_GOAL_ID,
          recordId: "record-1",
        },
      ),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("constructs histories from deeply frozen correction mutations", () => {
    const operation = Object.freeze(
      createSetValueOperation({
        value: 75,
      }),
    );

    const mutations = Object.freeze([
      Object.freeze({
        type: "correction" as const,
        operation,
      }),
      Object.freeze({
        type: "void" as const,
      }),
      Object.freeze({
        type: "restore" as const,
      }),
    ]);

    const fixture =
      createProgressHistoryFixture(mutations);

    expect(fixture.record.operation).toEqual(
      operation,
    );

    expect(fixture.record.operation).not.toBe(
      operation,
    );

    expect(
      validateGoalProgressHistoryIntegrity(
        fixture.record,
        fixture.revisions,
        {
          userId: FIXTURE_USER_ID,
          goalId: FIXTURE_GOAL_ID,
          recordId: "record-1",
        },
      ),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("accepts deeply frozen original revision overrides", () => {
    const operation = Object.freeze(
      createSetValueOperation({
        value: 25,
      }),
    );

    const overrides = Object.freeze({
      operation,
      notesId: "original-notes",
      measurementRevision: 10,
    });

    const fixture =
      createProgressHistoryFixture(
        [
          { type: "correction" },
          { type: "void" },
          { type: "restore" },
        ],
        overrides,
      );

    expect(fixture.record.operation).toEqual(
      operation,
    );

    expect(fixture.record.notesId).toBe(
      "original-notes",
    );

    expect(
      fixture.record.measurementRevision,
    ).toBe(10);

    expect(
      validateGoalProgressHistoryIntegrity(
        fixture.record,
        fixture.revisions,
        {
          userId: FIXTURE_USER_ID,
          goalId: FIXTURE_GOAL_ID,
          recordId: "record-1",
        },
      ),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("accepts deeply frozen authoritative record overrides", () => {
    const operation = Object.freeze(
      createSetValueOperation(),
    );

    const overrides = Object.freeze({
      operation,
      sequence: 25,
      version: 10,
    });

    const fixture =
      createProgressHistoryFixture(
        [],
        {},
        overrides,
      );

    expect(fixture.record.operation).toEqual(
      operation,
    );

    expect(fixture.record.operation).not.toBe(
      operation,
    );

    expect(fixture.record.sequence).toBe(25);

    expect(
      validateGoalProgressHistoryIntegrity(
        fixture.record,
        fixture.revisions,
        {
          userId: FIXTURE_USER_ID,
          goalId: FIXTURE_GOAL_ID,
          recordId: "record-1",
        },
      ),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });
});

/* =========================================================
   BT. Historical timestamp arithmetic boundaries
   ========================================================= */

describe("historical timestamp arithmetic boundaries", () => {
  it("supports the earliest revision without advancing time", () => {
    expect(
      Date.parse(createHistoryTimestamp(1)),
    ).toBe(
      Date.parse(FIXTURE_TIMESTAMP),
    );
  });

  it("supports timestamps immediately before the JavaScript date limit", () => {
    const maximumDate =
      8_640_000_000_000_000;

    const initialTimestamp = new Date(
      maximumDate - 1000,
    ).toISOString();

    expect(
      Date.parse(
        createHistoryTimestamp(
          2,
          initialTimestamp,
        ),
      ),
    ).toBe(maximumDate);
  });

  it("rejects timestamp arithmetic exceeding the JavaScript date limit", () => {
    const maximumDate =
      8_640_000_000_000_000;

    const initialTimestamp = new Date(
      maximumDate - 1000,
    ).toISOString();

    expect(
      () =>
        createHistoryTimestamp(
          3,
          initialTimestamp,
        ),
    ).toThrow(RangeError);
  });

  it("rejects safe revision numbers that produce unrepresentable timestamps", () => {
    expect(
      () =>
        createHistoryTimestamp(
          Number.MAX_SAFE_INTEGER,
        ),
    ).toThrow(RangeError);
  });

  it("supports timestamps before the Unix epoch", () => {
    expect(
      createHistoryTimestamp(
        2,
        "1969-12-31T23:59:58Z",
      ),
    ).toBe("1969-12-31T23:59:59.000Z");
  });

  it("supports crossing the Unix epoch", () => {
    expect(
      createHistoryTimestamp(
        2,
        "1969-12-31T23:59:59Z",
      ),
    ).toBe("1970-01-01T00:00:00.000Z");
  });

  it("normalizes explicit timezone offsets", () => {
    expect(
      createHistoryTimestamp(
        2,
        "2026-12-07T12:00:00+02:00",
      ),
    ).toBe("2026-12-07T10:00:01.000Z");
  });

  it("preserves fractional seconds across timezone normalization", () => {
    expect(
      createHistoryTimestamp(
        2,
        "2026-12-07T12:00:00.125+02:00",
      ),
    ).toBe("2026-12-07T10:00:01.125Z");
  });
});

/* =========================================================
   BU. Historical calendar transition boundaries
   ========================================================= */

describe("historical calendar transition boundaries", () => {
  it.each([
    {
      name: "January to February",
      initial: "2026-01-31T23:59:59Z",
      expected: "2026-02-01T00:00:00.000Z",
    },
    {
      name: "non-leap February to March",
      initial: "2026-02-28T23:59:59Z",
      expected: "2026-03-01T00:00:00.000Z",
    },
    {
      name: "leap-year February 28 to February 29",
      initial: "2028-02-28T23:59:59Z",
      expected: "2028-02-29T00:00:00.000Z",
    },
    {
      name: "leap-year February 29 to March",
      initial: "2028-02-29T23:59:59Z",
      expected: "2028-03-01T00:00:00.000Z",
    },
    {
      name: "April to May",
      initial: "2026-04-30T23:59:59Z",
      expected: "2026-05-01T00:00:00.000Z",
    },
    {
      name: "December to January",
      initial: "2026-12-31T23:59:59Z",
      expected: "2027-01-01T00:00:00.000Z",
    },
  ])(
    "supports $name",
    ({ initial, expected }) => {
      expect(
        createHistoryTimestamp(
          2,
          initial,
        ),
      ).toBe(expected);
    },
  );

  it("preserves effective dates when recording timestamps cross midnight", () => {
    const history =
      createProgressRevisionHistory(
        [
          { type: "correction" },
          { type: "void" },
          { type: "restore" },
        ],
        {
          createdAt: "2026-12-07T23:59:59Z",
          effectiveDateKey: "2026-12-07",
        },
      );

    expect(history[1].createdAt).toBe(
      "2026-12-08T00:00:00.000Z",
    );

    for (const revision of history) {
      expect(revision.effectiveDateKey).toBe(
        "2026-12-07",
      );
    }
  });

  it("constructs an integrity-valid history across a leap-day transition", () => {
    const { record, revisions } =
      createProgressHistoryFixture(
        [
          { type: "correction" },
          { type: "void" },
          { type: "restore" },
        ],
        {
          createdAt: "2028-02-28T23:59:59Z",
          effectiveDateKey: "2028-02-28",
        },
      );

    expect(revisions[1].createdAt).toBe(
      "2028-02-29T00:00:00.000Z",
    );

    expect(
      validateGoalProgressHistoryIntegrity(
        record,
        revisions,
        {
          userId: FIXTURE_USER_ID,
          goalId: FIXTURE_GOAL_ID,
          recordId: "record-1",
        },
      ),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });
});

/* =========================================================
   BV. Maximum safe integer preservation
   ========================================================= */

describe("maximum safe integer preservation", () => {
  const maximum = Number.MAX_SAFE_INTEGER;

  it("preserves maximum safe progress record sequences", () => {
    const record = createProgressRecord({
      sequence: maximum,
    });

    expect(record.sequence).toBe(maximum);

    expect(record.id).toBe(
      `record-${maximum}`,
    );

    expect(record.operationId).toBe(
      `progress-operation-${maximum}`,
    );
  });

  it("preserves maximum safe measurement references", () => {
    const record = createProgressRecord({
      measurementRevision: maximum,
    });

    expect(
      record.measurementRevision,
    ).toBe(maximum);
  });

  it("preserves maximum safe record version counters", () => {
    const record = createProgressRecord({
      version: maximum,
      currentRevision: maximum,
    });

    expect(record.version).toBe(maximum);

    expect(record.currentRevision).toBe(maximum);
  });

  it("preserves maximum safe historical progress revision numbers", () => {
    const revision = createProgressRevision({
      revision: maximum,
    });

    expect(revision.revision).toBe(maximum);

    expect(revision.revisionType).toBe(
      "correction",
    );

    expect(revision.id).toBe(
      `record-1-revision-${maximum}`,
    );
  });

  it("preserves maximum safe historical measurement revision numbers", () => {
    const revision = createMeasurementRevision({
      revision: maximum,
    });

    expect(revision.revision).toBe(maximum);

    expect(
      revision.previousRevision,
    ).toBe(maximum - 1);

    expect(revision.historyVersion).toBe(
      maximum,
    );

    expect(revision.id).toBe(
      `measurement-revision-${maximum}`,
    );
  });

  it("preserves maximum safe structural version counters", () => {
    const revision = createMeasurementRevision({
      structuralVersion: maximum,
    });

    expect(
      revision.structuralVersion,
    ).toBe(maximum);
  });

  it("preserves maximum safe history version counters", () => {
    const revision = createMeasurementRevision({
      historyVersion: maximum,
    });

    expect(revision.historyVersion).toBe(
      maximum,
    );
  });

  it("propagates large historical measurement references through complete histories", () => {
    const { record, revisions } =
      createProgressHistoryFixture(
        [
          { type: "correction" },
          { type: "void" },
          { type: "restore" },
        ],
        {
          measurementRevision: maximum,
        },
      );

    expect(
      record.measurementRevision,
    ).toBe(maximum);

    for (const revision of revisions) {
      expect(
        revision.measurementRevision,
      ).toBe(maximum);
    }
  });

  it("preserves distinct adjacent safe revision numbers", () => {
    const first = createMeasurementRevision({
      revision: maximum - 1,
    });

    const second = createMeasurementRevision({
      revision: maximum,
    });

    expect(first.revision).not.toBe(
      second.revision,
    );

    expect(first.id).not.toBe(second.id);

    expect(second.previousRevision).toBe(
      first.revision,
    );
  });
});

/* =========================================================
   BW. Explicit zero-value preservation
   ========================================================= */

describe("explicit zero-value preservation", () => {
  it("preserves zero numerical progress values", () => {
    expect(
      createSetValueOperation({
        value: 0,
      }),
    ).toEqual({
      type: "set_value",
      value: 0,
    });
  });

  it("preserves zero percentage progress", () => {
    expect(
      createSetPercentageOperation({
        percentage: 0,
      }),
    ).toEqual({
      type: "set_percentage",
      percentage: 0,
    });
  });

  it("preserves zero numerical observations", () => {
    expect(
      createRecordObservationOperation({
        value: 0,
      }),
    ).toMatchObject({
      type: "record_observation",
      value: 0,
    });
  });

  it("preserves a zero accumulation starting value", () => {
    const configuration =
      createAccumulationConfiguration({
        startingValue: 0,
      });

    expect(
      createInitialMeasurementState(
        configuration,
      ),
    ).toEqual({
      type: "numerical",
      mode: "accumulate",
      currentValue: 0,
    });
  });

  it("preserves zero starting percentages", () => {
    const configuration =
      createPercentageConfiguration({
        startingPercentage: 0,
      });

    expect(
      createInitialMeasurementState(
        configuration,
      ),
    ).toEqual({
      type: "percentage",
      currentPercentage: 0,
    });
  });

  it("preserves zero numerical values in authoritative records", () => {
    const record = createProgressRecord({
      operation: createSetValueOperation({
        value: 0,
      }),
    });

    expect(record.operation).toEqual({
      type: "set_value",
      value: 0,
    });
  });

  it("preserves zero numerical values in historical revisions", () => {
    const revision = createProgressRevision({
      operation: createSetValueOperation({
        value: 0,
      }),
    });

    expect(revision.operation).toEqual({
      type: "set_value",
      value: 0,
    });
  });

  it("supports correcting a nonzero value to zero", () => {
    const { record, revisions } =
      createProgressHistoryFixture([
        {
          type: "correction",
          operation: createSetValueOperation({
            value: 0,
          }),
        },
      ]);

    expect(revisions[0].operation).toEqual({
      type: "set_value",
      value: 50,
    });

    expect(record.operation).toEqual({
      type: "set_value",
      value: 0,
    });
  });

  it("preserves corrected zero values through voiding and restoration", () => {
    const { record, revisions } =
      createProgressHistoryFixture([
        {
          type: "correction",
          operation: createSetValueOperation({
            value: 0,
          }),
        },
        { type: "void" },
        { type: "restore" },
      ]);

    for (const revision of revisions.slice(1)) {
      expect(revision.operation).toEqual({
        type: "set_value",
        value: 0,
      });
    }

    expect(record.operation).toEqual({
      type: "set_value",
      value: 0,
    });

    expect(
      validateGoalProgressHistoryIntegrity(
        record,
        revisions,
        {
          userId: FIXTURE_USER_ID,
          goalId: FIXTURE_GOAL_ID,
          recordId: "record-1",
        },
      ),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("preserves intentionally invalid zero contributions", () => {
    const operation =
      createAddContributionOperation({
        amount: 0,
      });

    expect(operation.amount).toBe(0);

    expect(
      goalProgressOperationSchema.safeParse(
        operation,
      ).success,
    ).toBe(false);
  });

  it("preserves intentionally invalid zero subtraction amounts", () => {
    const operation =
      createSubtractContributionOperation({
        amount: 0,
      });

    expect(operation.amount).toBe(0);

    expect(
      goalProgressOperationSchema.safeParse(
        operation,
      ).success,
    ).toBe(false);
  });
});