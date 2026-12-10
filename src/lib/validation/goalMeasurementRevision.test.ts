import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  GoalMeasurementRevision,
  GoalMeasurementTransition,
  MilestoneAllocationSnapshot,
} from "@/types/goalRevision";

import type {
  GoalMeasurementConfig,
} from "@/types/goals";

import type {
  GoalMeasurementState,
  MilestoneMeasurementState,
} from "@/types/goalMeasurement";

import {
  initialMeasurementTransitionSchema,
  inheritedMeasurementTransitionSchema,
  convertedMeasurementTransitionSchema,
  resetMeasurementTransitionSchema,
  derivedMeasurementTransitionSchema,
  goalConversionFactorSchema,
  goalConversionRoundingModeSchema,
  goalMeasurementTransitionSchema,
  goalMeasurementRevisionSchema,
} from "./goalMeasurementRevision";

/* =========================================================
   Measurement configuration fixtures
   ========================================================= */

const completionConfiguration = {
  type: "completion",
} satisfies GoalMeasurementConfig;

const increaseConfiguration = {
  type: "numerical",
  mode: "increase",
  unit: "kilometers",
  decimalPlaces: 2,
  baseline: 0,
  target: 10_000,
} satisfies GoalMeasurementConfig;

const decreaseConfiguration = {
  type: "numerical",
  mode: "decrease",
  unit: "kilograms",
  decimalPlaces: 2,
  baseline: 8000,
  target: 7000,
} satisfies GoalMeasurementConfig;

const accumulateConfiguration = {
  type: "numerical",
  mode: "accumulate",
  unit: "euros",
  decimalPlaces: 2,
  startingValue: 1000,
  target: 100_000,
} satisfies GoalMeasurementConfig;

const maintainRangeConfiguration = {
  type: "numerical",
  mode: "maintain_range",
  unit: "hours",
  decimalPlaces: 1,
  minimum: 70,
  maximum: 90,
  assessmentFrequency: "daily",
} satisfies GoalMeasurementConfig;

const percentageConfiguration = {
  type: "percentage",
  startingPercentage: 0,
} satisfies GoalMeasurementConfig;

const qualitativeConfiguration = {
  type: "qualitative",
  initialAssessment: 2,
  targetAssessment: 5,
} satisfies GoalMeasurementConfig;

const equalMilestoneConfiguration = {
  type: "milestone",
  weightingMode: "equal",
} satisfies GoalMeasurementConfig;

const customMilestoneConfiguration = {
  type: "milestone",
  weightingMode: "custom",
} satisfies GoalMeasurementConfig;

const hybridNumericalConfiguration = {
  type: "hybrid",
  milestoneComponent: equalMilestoneConfiguration,
  secondaryComponent: increaseConfiguration,
  milestoneWeight: 5000,
  secondaryWeight: 5000,
} satisfies GoalMeasurementConfig;

const hybridPercentageConfiguration = {
  type: "hybrid",
  milestoneComponent: customMilestoneConfiguration,
  secondaryComponent: percentageConfiguration,
  milestoneWeight: 6000,
  secondaryWeight: 4000,
} satisfies GoalMeasurementConfig;

/* =========================================================
   Measurement state fixtures
   ========================================================= */

const completionState = {
  type: "completion",
  isComplete: false,
} satisfies GoalMeasurementState;

const increaseState = {
  type: "numerical",
  mode: "increase",
  currentValue: 0,
} satisfies GoalMeasurementState;

const decreaseState = {
  type: "numerical",
  mode: "decrease",
  currentValue: 8000,
} satisfies GoalMeasurementState;

const accumulateState = {
  type: "numerical",
  mode: "accumulate",
  currentValue: 1000,
} satisfies GoalMeasurementState;

const maintainRangeState = {
  type: "numerical",
  mode: "maintain_range",
  latestObservation: null,
  latestObservationDateKey: null,
} satisfies GoalMeasurementState;

const percentageState = {
  type: "percentage",
  currentPercentage: 0,
} satisfies GoalMeasurementState;

const qualitativeState = {
  type: "qualitative",
  currentAssessment: 2,
  latestAssessmentDateKey: null,
} satisfies GoalMeasurementState;

const emptyMilestoneState = {
  type: "milestone",
  applicableMilestoneCount: 0,
  completedMilestoneCount: 0,
  completedWeight: null,
} satisfies MilestoneMeasurementState;

const equalMilestoneState = {
  type: "milestone",
  applicableMilestoneCount: 2,
  completedMilestoneCount: 0,
  completedWeight: null,
} satisfies MilestoneMeasurementState;

const customMilestoneState = {
  type: "milestone",
  applicableMilestoneCount: 2,
  completedMilestoneCount: 0,
  completedWeight: 0,
} satisfies MilestoneMeasurementState;

const hybridNumericalState = {
  type: "hybrid",
  milestoneComponent: equalMilestoneState,
  secondaryComponent: increaseState,
} satisfies GoalMeasurementState;

const hybridPercentageState = {
  type: "hybrid",
  milestoneComponent: customMilestoneState,
  secondaryComponent: percentageState,
} satisfies GoalMeasurementState;

/* =========================================================
   Allocation fixtures
   ========================================================= */

const equalAllocation = {
  type: "equal",
  applicableMilestoneIds: [
    "milestone-1",
    "milestone-2",
  ],
} satisfies MilestoneAllocationSnapshot;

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
} satisfies MilestoneAllocationSnapshot;

/* =========================================================
   Revision fixtures
   ========================================================= */

function createRevision(
  overrides: Partial<GoalMeasurementRevision> = {},
): GoalMeasurementRevision {
  return {
    id: "measurement-revision-1",
    userId: "user-1",
    goalId: "goal-1",

    revision: 1,
    previousRevision: null,

    operationId: "operation-1",

    effectiveDateKey: "2026-12-07",
    createdAt: "2026-12-07T12:00:00.000Z",

    type: "measurement",

    configuration: completionConfiguration,

    transition: {
      type: "initial",
      initialState: completionState,
    },

    structuralVersion: 1,
    historyVersion: 1,

    ...overrides,
  };
}

function createSubsequentRevision(
  overrides: Partial<GoalMeasurementRevision> = {},
): GoalMeasurementRevision {
  return createRevision({
    id: "measurement-revision-2",

    revision: 2,
    previousRevision: 1,

    operationId: "operation-2",

    historyVersion: 2,

    transition: {
      type: "inherited",
      sourceRevision: 1,
    },

    ...overrides,
  });
}

function createInitialRevision(
  configuration: GoalMeasurementConfig,
  initialState: GoalMeasurementState,
  milestoneAllocation?: MilestoneAllocationSnapshot,
): GoalMeasurementRevision {
  return createRevision({
    configuration,

    transition: {
      type: "initial",
      initialState,
    },

    ...(milestoneAllocation !== undefined
      ? { milestoneAllocation }
      : {}),
  });
}

function expectInvalidRevision(
  revision: unknown,
  expectedPath?: Array<string | number>,
): void {
  const result =
    goalMeasurementRevisionSchema.safeParse(
      revision,
    );

  expect(result.success).toBe(false);

  if (!result.success && expectedPath) {
    expect(result.error.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: expectedPath,
        }),
      ]),
    );
  }
}

const validMeasurementFixtures: Array<{
  name: string;
  configuration: GoalMeasurementConfig;
  state: GoalMeasurementState;
  allocation?: MilestoneAllocationSnapshot;
}> = [
  {
    name: "completion",
    configuration: completionConfiguration,
    state: completionState,
  },
  {
    name: "numerical increase",
    configuration: increaseConfiguration,
    state: increaseState,
  },
  {
    name: "numerical decrease",
    configuration: decreaseConfiguration,
    state: decreaseState,
  },
  {
    name: "numerical accumulation",
    configuration: accumulateConfiguration,
    state: accumulateState,
  },
  {
    name: "numerical maintain range",
    configuration: maintainRangeConfiguration,
    state: maintainRangeState,
  },
  {
    name: "percentage",
    configuration: percentageConfiguration,
    state: percentageState,
  },
  {
    name: "qualitative",
    configuration: qualitativeConfiguration,
    state: qualitativeState,
  },
  {
    name: "equal milestone",
    configuration: equalMilestoneConfiguration,
    state: equalMilestoneState,
    allocation: equalAllocation,
  },
  {
    name: "custom milestone",
    configuration: customMilestoneConfiguration,
    state: customMilestoneState,
    allocation: customAllocation,
  },
  {
    name: "hybrid numerical",
    configuration: hybridNumericalConfiguration,
    state: hybridNumericalState,
    allocation: equalAllocation,
  },
  {
    name: "hybrid percentage",
    configuration: hybridPercentageConfiguration,
    state: hybridPercentageState,
    allocation: customAllocation,
  },
];

/* =========================================================
   A. Valid measurement revisions
   ========================================================= */

describe("valid measurement revisions", () => {
  it.each(validMeasurementFixtures)(
    "accepts an initial $name revision",
    ({ configuration, state, allocation }) => {
      const revision = createInitialRevision(
        configuration,
        state,
        allocation,
      );

      expect(
        goalMeasurementRevisionSchema.parse(
          revision,
        ),
      ).toEqual(revision);
    },
  );

  it.each(validMeasurementFixtures)(
    "accepts an inherited $name revision",
    ({ configuration, allocation }) => {
      const revision =
        createSubsequentRevision({
          configuration,

          ...(allocation !== undefined
            ? { milestoneAllocation: allocation }
            : {}),
        });

      expect(
        goalMeasurementRevisionSchema.safeParse(
          revision,
        ).success,
      ).toBe(true);
    },
  );

  it.each(validMeasurementFixtures)(
    "accepts an explicit reset for $name",
    ({ configuration, state, allocation }) => {
      const revision =
        createSubsequentRevision({
          configuration,

          transition: {
            type: "explicit_reset",
            initialState: state,
          },

          ...(allocation !== undefined
            ? { milestoneAllocation: allocation }
            : {}),
        });

      expect(
        goalMeasurementRevisionSchema.safeParse(
          revision,
        ).success,
      ).toBe(true);
    },
  );

  it("accepts a later consecutive revision", () => {
    expect(
      goalMeasurementRevisionSchema.safeParse(
        createSubsequentRevision({
          revision: 50,
          previousRevision: 49,

          transition: {
            type: "inherited",
            sourceRevision: 49,
          },
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts an optional mutation reason", () => {
    expect(
      goalMeasurementRevisionSchema.safeParse(
        createSubsequentRevision({
          reasonId: "reason-1",
        }),
      ).success,
    ).toBe(true);
  });
});

/* =========================================================
   B. Revision identity and metadata
   ========================================================= */

describe("revision identity and metadata", () => {
  const invalidSequences = [
    {
      revision: 1,
      previousRevision: 1,
    },
    {
      revision: 2,
      previousRevision: null,
    },
    {
      revision: 3,
      previousRevision: 1,
    },
    {
      revision: 3,
      previousRevision: 3,
    },
    {
      revision: 3,
      previousRevision: 4,
    },
  ];

  it.each(invalidSequences)(
    "rejects revision $revision with predecessor $previousRevision",
    (sequence) => {
      expectInvalidRevision(
        createRevision(sequence),
        ["previousRevision"],
      );
    },
  );

  const identifierFields = [
    "id",
    "userId",
    "goalId",
    "operationId",
    "reasonId",
  ] as const;

  describe.each(identifierFields)(
    "%s validation",
    (field) => {
      it.each([
        "",
        " ",
        "invalid/id",
        "__reserved__",
        ".",
        "..",
        "a".repeat(151),
      ])(
        "rejects invalid identifier %s",
        (value) => {
          expectInvalidRevision({
            ...createRevision(),
            [field]: value,
          });
        },
      );
    },
  );

  const versionFields = [
    "revision",
    "structuralVersion",
    "historyVersion",
  ] as const;

  const invalidVersions = [
    0,
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.MAX_SAFE_INTEGER + 1,
    "1",
    null,
    undefined,
  ];

  describe.each(versionFields)(
    "%s validation",
    (field) => {
      it.each(
        invalidVersions.map((value) => ({
          value,
        })),
      )(
        "rejects invalid version $value",
        ({ value }) => {
          expectInvalidRevision({
            ...createRevision(),
            [field]: value,
          });
        },
      );
    },
  );

  it.each([
    "2026-02-29",
    "2026-02-30",
    "2026-13-01",
    "0000-01-01",
    "2026/12/07",
    "",
  ])(
    "rejects invalid effective date %s",
    (effectiveDateKey) => {
      expectInvalidRevision(
        createRevision({
          effectiveDateKey,
        }),
      );
    },
  );

  it.each([
    "",
    "2026-12-07",
    "2026-12-07T12:00:00",
    "not-a-timestamp",
  ])(
    "rejects invalid recording timestamp %s",
    (createdAt) => {
      expectInvalidRevision(
        createRevision({
          createdAt,
        }),
      );
    },
  );

  it("accepts a backdated effective date", () => {
    expect(
      goalMeasurementRevisionSchema.safeParse(
        createRevision({
          effectiveDateKey: "2026-11-01",
        }),
      ).success,
    ).toBe(true);
  });
});

/* =========================================================
   C. Initial measurement transitions
   ========================================================= */

describe("initial measurement transitions", () => {
  it.each(validMeasurementFixtures)(
    "accepts an initial transition containing $name state",
    ({ state }) => {
      expect(
        initialMeasurementTransitionSchema.safeParse({
          type: "initial",
          initialState: state,
        }).success,
      ).toBe(true);
    },
  );

  it("rejects a missing initial state", () => {
    expect(
      initialMeasurementTransitionSchema.safeParse({
        type: "initial",
      }).success,
    ).toBe(false);
  });

  it("rejects a null initial state", () => {
    expect(
      initialMeasurementTransitionSchema.safeParse({
        type: "initial",
        initialState: null,
      }).success,
    ).toBe(false);
  });

  it("rejects malformed initial state", () => {
    expect(
      initialMeasurementTransitionSchema.safeParse({
        type: "initial",
        initialState: {
          type: "completion",
          isComplete: "false",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects initial transitions containing source revisions", () => {
    expect(
      initialMeasurementTransitionSchema.safeParse({
        type: "initial",
        initialState: completionState,
        sourceRevision: 1,
      }).success,
    ).toBe(false);
  });

  it.each([
    2,
    3,
    100,
  ])(
    "rejects initial transitions on revision %i",
    (revision) => {
      expectInvalidRevision(
        createRevision({
          revision,
          previousRevision: revision - 1,
        }),
        ["transition", "type"],
      );
    },
  );

  const nonInitialTransitions: GoalMeasurementTransition[] = [
    {
      type: "inherited",
      sourceRevision: 1,
    },
    {
      type: "converted",
      sourceRevision: 1,
      numerator: 1,
      denominator: 2,
      roundingMode: "reject",
    },
    {
      type: "explicit_reset",
      initialState: completionState,
    },
    {
      type: "derived",
      structuralVersion: 1,
    },
  ];

  it.each(nonInitialTransitions)(
    "rejects $type as the first revision transition",
    (transition) => {
      expectInvalidRevision(
        createRevision({
          transition,
        }),
        ["transition", "type"],
      );
    },
  );
});

/* =========================================================
   D. Inherited measurement transitions
   ========================================================= */

describe("inherited measurement transitions", () => {
  it.each([
    1,
    2,
    100,
    Number.MAX_SAFE_INTEGER,
  ])(
    "accepts source revision %i",
    (sourceRevision) => {
      expect(
        inheritedMeasurementTransitionSchema.safeParse({
          type: "inherited",
          sourceRevision,
        }).success,
      ).toBe(true);
    },
  );

  const invalidSources = [
    0,
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.MAX_SAFE_INTEGER + 1,
    null,
    undefined,
    "1",
  ];

  it.each(
    invalidSources.map((sourceRevision) => ({
      sourceRevision,
    })),
  )(
    "rejects invalid source revision $sourceRevision",
    ({ sourceRevision }) => {
      expect(
        inheritedMeasurementTransitionSchema.safeParse({
          type: "inherited",
          sourceRevision,
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    1,
    3,
    4,
    100,
  ])(
    "rejects source revision %i when predecessor is 2",
    (sourceRevision) => {
      expectInvalidRevision(
        createSubsequentRevision({
          revision: 3,
          previousRevision: 2,

          transition: {
            type: "inherited",
            sourceRevision,
          },
        }),
        ["transition", "sourceRevision"],
      );
    },
  );

  it("accepts the immediate predecessor as its source", () => {
    expect(
      goalMeasurementRevisionSchema.safeParse(
        createSubsequentRevision({
          revision: 3,
          previousRevision: 2,

          transition: {
            type: "inherited",
            sourceRevision: 2,
          },
        }),
      ).success,
    ).toBe(true);
  });

  it("rejects inherited transitions containing initial state", () => {
    expect(
      inheritedMeasurementTransitionSchema.safeParse({
        type: "inherited",
        sourceRevision: 1,
        initialState: completionState,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   E. Converted measurement transitions
   ========================================================= */

describe("converted measurement transitions", () => {
  function createConversion(
    overrides: Record<string, unknown> = {},
  ) {
    return {
      type: "converted",
      sourceRevision: 1,
      numerator: 1000,
      denominator: 1,
      roundingMode: "reject",

      ...overrides,
    };
  }

  describe("conversion factors", () => {
    it.each([
      1,
      2,
      100,
      1000,
      1_000_000,
      Number.MAX_SAFE_INTEGER,
    ])(
      "accepts positive integer factor %i",
      (value) => {
        expect(
          goalConversionFactorSchema.safeParse(
            value,
          ).success,
        ).toBe(true);
      },
    );

    const invalidFactors = [
      0,
      -1,
      -100,
      0.5,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      Number.MAX_SAFE_INTEGER + 1,
      "1000",
      null,
      undefined,
      {},
      [],
    ];

    it.each(
      invalidFactors.map((value) => ({
        value,
      })),
    )(
      "rejects invalid conversion factor $value",
      ({ value }) => {
        expect(
          goalConversionFactorSchema.safeParse(
            value,
          ).success,
        ).toBe(false);
      },
    );

    describe.each([
      "numerator",
      "denominator",
    ])(
      "%s validation",
      (field) => {
        it.each(
          invalidFactors.map((value) => ({
            value,
          })),
        )(
          "rejects invalid factor $value",
          ({ value }) => {
            expect(
              convertedMeasurementTransitionSchema.safeParse(
                createConversion({
                  [field]: value,
                }),
              ).success,
            ).toBe(false);
          },
        );
      },
    );
  });

  describe("rounding policies", () => {
    it.each([
      "reject",
      "half_up",
      "toward_zero",
    ] as const)(
      "accepts rounding mode %s",
      (roundingMode) => {
        expect(
          goalConversionRoundingModeSchema.safeParse(
            roundingMode,
          ).success,
        ).toBe(true);

        expect(
          convertedMeasurementTransitionSchema.safeParse(
            createConversion({
              roundingMode,
            }),
          ).success,
        ).toBe(true);
      },
    );

    it.each([
      "",
      "round",
      "floor",
      "ceil",
      "half_even",
      "truncate",
      "automatic",
    ])(
      "rejects unsupported rounding mode %s",
      (roundingMode) => {
        expect(
          convertedMeasurementTransitionSchema.safeParse(
            createConversion({
              roundingMode,
            }),
          ).success,
        ).toBe(false);
      },
    );
  });

  describe("required conversion fields", () => {
    it.each([
      "type",
      "sourceRevision",
      "numerator",
      "denominator",
      "roundingMode",
    ])(
      "rejects missing field %s",
      (field) => {
        const transition: Record<string, unknown> =
          createConversion();

        delete transition[field];

        expect(
          convertedMeasurementTransitionSchema.safeParse(
            transition,
          ).success,
        ).toBe(false);
      },
    );
  });

  describe("conversion destination compatibility", () => {
    const validDestinations = [
      increaseConfiguration,
      decreaseConfiguration,
      accumulateConfiguration,
      maintainRangeConfiguration,
    ];

    it.each(validDestinations)(
      "accepts conversion into numerical $mode measurement",
      (configuration) => {
        expect(
          goalMeasurementRevisionSchema.safeParse(
            createSubsequentRevision({
              configuration,

              transition: {
                type: "converted",
                sourceRevision: 1,
                numerator: 1000,
                denominator: 1,
                roundingMode: "reject",
              },
            }),
          ).success,
        ).toBe(true);
      },
    );

    it("accepts conversion into a hybrid numerical component", () => {
      expect(
        goalMeasurementRevisionSchema.safeParse(
          createSubsequentRevision({
            configuration:
              hybridNumericalConfiguration,

            milestoneAllocation:
              equalAllocation,

            transition: {
              type: "converted",
              sourceRevision: 1,
              numerator: 1,
              denominator: 1000,
              roundingMode: "half_up",
            },
          }),
        ).success,
      ).toBe(true);
    });

    const invalidDestinations = [
      {
        configuration: completionConfiguration,
      },
      {
        configuration: percentageConfiguration,
      },
      {
        configuration: qualitativeConfiguration,
      },
      {
        configuration: equalMilestoneConfiguration,
        milestoneAllocation: equalAllocation,
      },
      {
        configuration: customMilestoneConfiguration,
        milestoneAllocation: customAllocation,
      },
      {
        configuration: hybridPercentageConfiguration,
        milestoneAllocation: customAllocation,
      },
    ];

    it.each(invalidDestinations)(
      "rejects conversion into $configuration.type",
      (destination) => {
        expectInvalidRevision(
          createSubsequentRevision({
            ...destination,

            transition: {
              type: "converted",
              sourceRevision: 1,
              numerator: 1,
              denominator: 2,
              roundingMode: "reject",
            },
          }),
          ["transition", "type"],
        );
      },
    );
  });

  it.each([
    1,
    3,
    4,
    100,
  ])(
    "rejects conversion source %i when predecessor is 2",
    (sourceRevision) => {
      expectInvalidRevision(
        createSubsequentRevision({
          revision: 3,
          previousRevision: 2,

          configuration: increaseConfiguration,

          transition: {
            type: "converted",
            sourceRevision,
            numerator: 1,
            denominator: 2,
            roundingMode: "reject",
          },
        }),
        ["transition", "sourceRevision"],
      );
    },
  );

  it("accepts a rational conversion factor without normalization", () => {
    const transition = createConversion({
      numerator: 100,
      denominator: 200,
    });

    expect(
      convertedMeasurementTransitionSchema.parse(
        transition,
      ),
    ).toEqual(transition);
  });

  it("rejects unexpected conversion fields", () => {
    expect(
      convertedMeasurementTransitionSchema.safeParse(
        createConversion({
          initialState: increaseState,
        }),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   F. Explicit reset transitions
   ========================================================= */

describe("explicit reset transitions", () => {
  it.each(validMeasurementFixtures)(
    "accepts a reset containing $name state",
    ({ state }) => {
      expect(
        resetMeasurementTransitionSchema.safeParse({
          type: "explicit_reset",
          initialState: state,
        }).success,
      ).toBe(true);
    },
  );

  it("rejects a missing reset state", () => {
    expect(
      resetMeasurementTransitionSchema.safeParse({
        type: "explicit_reset",
      }).success,
    ).toBe(false);
  });

  it("rejects a null reset state", () => {
    expect(
      resetMeasurementTransitionSchema.safeParse({
        type: "explicit_reset",
        initialState: null,
      }).success,
    ).toBe(false);
  });

  it("rejects a negative accumulation reset", () => {
    expect(
      resetMeasurementTransitionSchema.safeParse({
        type: "explicit_reset",

        initialState: {
          type: "numerical",
          mode: "accumulate",
          currentValue: -1,
        },
      }).success,
    ).toBe(false);
  });

  it("rejects a reset containing a source revision", () => {
    expect(
      resetMeasurementTransitionSchema.safeParse({
        type: "explicit_reset",
        initialState: completionState,
        sourceRevision: 1,
      }).success,
    ).toBe(false);
  });

  it("rejects an incompatible reset state", () => {
    expectInvalidRevision(
      createSubsequentRevision({
        configuration: percentageConfiguration,

        transition: {
          type: "explicit_reset",
          initialState: completionState,
        },
      }),
      ["transition", "initialState"],
    );
  });
});

/* =========================================================
   G. Structurally derived transitions
   ========================================================= */

describe("structurally derived transitions", () => {
  it.each([
    1,
    2,
    100,
    Number.MAX_SAFE_INTEGER,
  ])(
    "accepts structural version %i",
    (structuralVersion) => {
      expect(
        derivedMeasurementTransitionSchema.safeParse({
          type: "derived",
          structuralVersion,
        }).success,
      ).toBe(true);
    },
  );

  const invalidStructuralVersions = [
    0,
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.MAX_SAFE_INTEGER + 1,
    null,
    undefined,
    "1",
  ];

  it.each(
    invalidStructuralVersions.map((value) => ({
      value,
    })),
  )(
    "rejects invalid structural version $value",
    ({ value }) => {
      expect(
        derivedMeasurementTransitionSchema.safeParse({
          type: "derived",
          structuralVersion: value,
        }).success,
      ).toBe(false);
    },
  );

  const validDestinations = [
    {
      configuration: equalMilestoneConfiguration,
      milestoneAllocation: equalAllocation,
    },
    {
      configuration: customMilestoneConfiguration,
      milestoneAllocation: customAllocation,
    },
    {
      configuration: hybridNumericalConfiguration,
      milestoneAllocation: equalAllocation,
    },
    {
      configuration: hybridPercentageConfiguration,
      milestoneAllocation: customAllocation,
    },
  ];

  it.each(validDestinations)(
    "accepts a derived $configuration.type revision",
    (destination) => {
      expect(
        goalMeasurementRevisionSchema.safeParse(
          createSubsequentRevision({
            ...destination,

            structuralVersion: 2,

            transition: {
              type: "derived",
              structuralVersion: 2,
            },
          }),
        ).success,
      ).toBe(true);
    },
  );

  const invalidDestinations = [
    completionConfiguration,
    increaseConfiguration,
    decreaseConfiguration,
    accumulateConfiguration,
    maintainRangeConfiguration,
    percentageConfiguration,
    qualitativeConfiguration,
  ];

  it.each(invalidDestinations)(
    "rejects a derived transition for $type",
    (configuration) => {
      expectInvalidRevision(
        createSubsequentRevision({
          configuration,

          structuralVersion: 2,

          transition: {
            type: "derived",
            structuralVersion: 2,
          },
        }),
        ["transition", "type"],
      );
    },
  );

  it.each([
    1,
    3,
    100,
  ])(
    "rejects mismatched structural version %i",
    (structuralVersion) => {
      expectInvalidRevision(
        createSubsequentRevision({
          configuration: equalMilestoneConfiguration,

          milestoneAllocation: equalAllocation,

          structuralVersion: 2,

          transition: {
            type: "derived",
            structuralVersion,
          },
        }),
        ["transition", "structuralVersion"],
      );
    },
  );

  it("rejects unexpected derived transition fields", () => {
    expect(
      derivedMeasurementTransitionSchema.safeParse({
        type: "derived",
        structuralVersion: 1,
        sourceRevision: 1,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   H. Configuration and state compatibility
   ========================================================= */

describe("configuration and state compatibility", () => {
  const incompatiblePairs: Array<{
    name: string;
    configuration: GoalMeasurementConfig;
    state: GoalMeasurementState;
    allocation?: MilestoneAllocationSnapshot;
  }> = [
    {
      name: "completion with percentage state",
      configuration: completionConfiguration,
      state: percentageState,
    },
    {
      name: "percentage with completion state",
      configuration: percentageConfiguration,
      state: completionState,
    },
    {
      name: "increase with decrease state",
      configuration: increaseConfiguration,
      state: decreaseState,
    },
    {
      name: "increase with accumulation state",
      configuration: increaseConfiguration,
      state: accumulateState,
    },
    {
      name: "decrease with increase state",
      configuration: decreaseConfiguration,
      state: increaseState,
    },
    {
      name: "accumulation with maintain-range state",
      configuration: accumulateConfiguration,
      state: maintainRangeState,
    },
    {
      name: "maintain-range with numerical increase state",
      configuration: maintainRangeConfiguration,
      state: increaseState,
    },
    {
      name: "qualitative with percentage state",
      configuration: qualitativeConfiguration,
      state: percentageState,
    },
    {
      name: "equal milestone with weighted state",
      configuration: equalMilestoneConfiguration,
      state: customMilestoneState,
      allocation: equalAllocation,
    },
    {
      name: "custom milestone with unweighted state",
      configuration: customMilestoneConfiguration,
      state: equalMilestoneState,
      allocation: customAllocation,
    },
    {
      name: "hybrid numerical with percentage secondary state",
      configuration: hybridNumericalConfiguration,

      state: {
        type: "hybrid",
        milestoneComponent: equalMilestoneState,
        secondaryComponent: percentageState,
      },

      allocation: equalAllocation,
    },
    {
      name: "hybrid numerical with incompatible numerical mode",
      configuration: hybridNumericalConfiguration,

      state: {
        type: "hybrid",
        milestoneComponent: equalMilestoneState,
        secondaryComponent: decreaseState,
      },

      allocation: equalAllocation,
    },
    {
      name: "hybrid percentage with numerical secondary state",
      configuration: hybridPercentageConfiguration,

      state: {
        type: "hybrid",
        milestoneComponent: customMilestoneState,
        secondaryComponent: increaseState,
      },

      allocation: customAllocation,
    },
    {
      name: "hybrid with incompatible milestone weighting",
      configuration: hybridNumericalConfiguration,

      state: {
        type: "hybrid",
        milestoneComponent: customMilestoneState,
        secondaryComponent: increaseState,
      },

      allocation: equalAllocation,
    },
  ];

  it.each(incompatiblePairs)(
    "rejects initial $name",
    ({ configuration, state, allocation }) => {
      expectInvalidRevision(
        createInitialRevision(
          configuration,
          state,
          allocation,
        ),
        ["transition", "initialState"],
      );
    },
  );

  it.each(incompatiblePairs)(
    "rejects reset $name",
    ({ configuration, state, allocation }) => {
      expectInvalidRevision(
        createSubsequentRevision({
          configuration,

          transition: {
            type: "explicit_reset",
            initialState: state,
          },

          ...(allocation !== undefined
            ? { milestoneAllocation: allocation }
            : {}),
        }),
        ["transition", "initialState"],
      );
    },
  );
});

/* =========================================================
   I. Milestone allocation requirements
   ========================================================= */

describe("milestone allocation requirements", () => {
  const milestoneFixtures =
    validMeasurementFixtures.filter(
      (fixture) =>
        fixture.allocation !== undefined,
    );

  it.each(milestoneFixtures)(
    "requires an allocation for $name",
    ({ configuration, state }) => {
      expectInvalidRevision(
        createInitialRevision(
          configuration,
          state,
        ),
        ["milestoneAllocation"],
      );
    },
  );

  const nonMilestoneFixtures =
    validMeasurementFixtures.filter(
      (fixture) =>
        fixture.allocation === undefined,
    );

  it.each(nonMilestoneFixtures)(
    "rejects an equal allocation for $name",
    ({ configuration, state }) => {
      expectInvalidRevision(
        createInitialRevision(
          configuration,
          state,
          equalAllocation,
        ),
        ["milestoneAllocation"],
      );
    },
  );

  it.each(nonMilestoneFixtures)(
    "rejects a custom allocation for $name",
    ({ configuration, state }) => {
      expectInvalidRevision(
        createInitialRevision(
          configuration,
          state,
          customAllocation,
        ),
        ["milestoneAllocation"],
      );
    },
  );

  it("rejects custom allocation for equal milestone weighting", () => {
    expectInvalidRevision(
      createInitialRevision(
        equalMilestoneConfiguration,
        equalMilestoneState,
        customAllocation,
      ),
      ["milestoneAllocation", "type"],
    );
  });

  it("rejects equal allocation for custom milestone weighting", () => {
    expectInvalidRevision(
      createInitialRevision(
        customMilestoneConfiguration,
        customMilestoneState,
        equalAllocation,
      ),
      ["milestoneAllocation", "type"],
    );
  });

  it("rejects incompatible hybrid allocation weighting", () => {
    expectInvalidRevision(
      createInitialRevision(
        hybridNumericalConfiguration,
        hybridNumericalState,
        customAllocation,
      ),
      ["milestoneAllocation", "type"],
    );
  });

  it("requires allocations on inherited milestone revisions", () => {
    expectInvalidRevision(
      createSubsequentRevision({
        configuration: equalMilestoneConfiguration,
      }),
      ["milestoneAllocation"],
    );
  });

  it("requires allocations on derived milestone revisions", () => {
    expectInvalidRevision(
      createSubsequentRevision({
        configuration: equalMilestoneConfiguration,

        transition: {
          type: "derived",
          structuralVersion: 1,
        },
      }),
      ["milestoneAllocation"],
    );
  });

  it("requires allocations on converted hybrid revisions", () => {
    expectInvalidRevision(
      createSubsequentRevision({
        configuration: hybridNumericalConfiguration,

        transition: {
          type: "converted",
          sourceRevision: 1,
          numerator: 1,
          denominator: 2,
          roundingMode: "reject",
        },
      }),
      ["milestoneAllocation"],
    );
  });

  it("preserves nested duplicate identifier validation", () => {
    expectInvalidRevision(
      createInitialRevision(
        equalMilestoneConfiguration,
        equalMilestoneState,
        {
          type: "equal",
          applicableMilestoneIds: [
            "milestone-1",
            "milestone-1",
          ],
        },
      ),
      [
        "milestoneAllocation",
        "applicableMilestoneIds",
        1,
      ],
    );
  });

  it("preserves nested custom weight total validation", () => {
    expectInvalidRevision(
      createInitialRevision(
        customMilestoneConfiguration,
        customMilestoneState,
        {
          type: "custom",
          weights: [
            {
              milestoneId: "milestone-1",
              weight: 5000,
            },
            {
              milestoneId: "milestone-2",
              weight: 4000,
            },
          ],
        },
      ),
      ["milestoneAllocation", "weights"],
    );
  });
});

/* =========================================================
   J. Milestone state and weight consistency
   ========================================================= */

describe("milestone state and weight consistency", () => {
  describe("empty allocations", () => {
    it("accepts empty equal milestone state", () => {
      expect(
        goalMeasurementRevisionSchema.safeParse(
          createInitialRevision(
            equalMilestoneConfiguration,
            emptyMilestoneState,
            {
              type: "equal",
              applicableMilestoneIds: [],
            },
          ),
        ).success,
      ).toBe(true);
    });

    it("accepts empty custom milestone state", () => {
      expect(
        goalMeasurementRevisionSchema.safeParse(
          createInitialRevision(
            customMilestoneConfiguration,
            emptyMilestoneState,
            {
              type: "custom",
              weights: [],
            },
          ),
        ).success,
      ).toBe(true);
    });

    it("rejects nonempty state with an empty allocation", () => {
      expectInvalidRevision(
        createInitialRevision(
          equalMilestoneConfiguration,
          equalMilestoneState,
          {
            type: "equal",
            applicableMilestoneIds: [],
          },
        ),
        [
          "transition",
          "initialState",
          "applicableMilestoneCount",
        ],
      );
    });

    it("rejects empty state with a nonempty allocation", () => {
      expectInvalidRevision(
        createInitialRevision(
          equalMilestoneConfiguration,
          emptyMilestoneState,
          equalAllocation,
        ),
        [
          "transition",
          "initialState",
          "applicableMilestoneCount",
        ],
      );
    });
  });

  describe("applicable milestone counts", () => {
    it.each([
      0,
      1,
      3,
      100,
    ])(
      "rejects equal milestone count %i for a two-milestone allocation",
      (applicableMilestoneCount) => {
        expectInvalidRevision(
          createInitialRevision(
            equalMilestoneConfiguration,
            {
              ...equalMilestoneState,
              applicableMilestoneCount,
            },
            equalAllocation,
          ),
          [
            "transition",
            "initialState",
            "applicableMilestoneCount",
          ],
        );
      },
    );

    it.each([
      1,
      3,
      100,
    ])(
      "rejects custom milestone count %i for a two-milestone allocation",
      (applicableMilestoneCount) => {
        expectInvalidRevision(
          createInitialRevision(
            customMilestoneConfiguration,
            {
              ...customMilestoneState,
              applicableMilestoneCount,
            },
            customAllocation,
          ),
          [
            "transition",
            "initialState",
            "applicableMilestoneCount",
          ],
        );
      },
    );

    it("rejects a mismatched hybrid milestone count", () => {
      expectInvalidRevision(
        createInitialRevision(
          hybridNumericalConfiguration,
          {
            ...hybridNumericalState,

            milestoneComponent: {
              ...equalMilestoneState,
              applicableMilestoneCount: 3,
            },
          },
          equalAllocation,
        ),
        [
          "transition",
          "initialState",
          "milestoneComponent",
          "applicableMilestoneCount",
        ],
      );
    });
  });

  describe("custom weight feasibility", () => {
    const allocation = {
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
    } satisfies MilestoneAllocationSnapshot;

    const validStates = [
      {
        completedMilestoneCount: 0,
        completedWeight: 0,
      },
      {
        completedMilestoneCount: 1,
        completedWeight: 1000,
      },
      {
        completedMilestoneCount: 1,
        completedWeight: 3000,
      },
      {
        completedMilestoneCount: 1,
        completedWeight: 6000,
      },
      {
        completedMilestoneCount: 2,
        completedWeight: 4000,
      },
      {
        completedMilestoneCount: 2,
        completedWeight: 7000,
      },
      {
        completedMilestoneCount: 2,
        completedWeight: 9000,
      },
      {
        completedMilestoneCount: 3,
        completedWeight: 10_000,
      },
    ];

    it.each(validStates)(
      "accepts $completedMilestoneCount completed milestones with weight $completedWeight",
      (state) => {
        expect(
          goalMeasurementRevisionSchema.safeParse(
            createInitialRevision(
              customMilestoneConfiguration,
              {
                type: "milestone",
                applicableMilestoneCount: 3,
                ...state,
              },
              allocation,
            ),
          ).success,
        ).toBe(true);
      },
    );

    const impossibleStates = [
      {
        completedMilestoneCount: 1,
        completedWeight: 1,
      },
      {
        completedMilestoneCount: 1,
        completedWeight: 999,
      },
      {
        completedMilestoneCount: 1,
        completedWeight: 6001,
      },
      {
        completedMilestoneCount: 1,
        completedWeight: 9999,
      },
      {
        completedMilestoneCount: 2,
        completedWeight: 3999,
      },
      {
        completedMilestoneCount: 2,
        completedWeight: 9001,
      },
    ];

    it.each(impossibleStates)(
      "rejects $completedMilestoneCount completed milestones with impossible weight $completedWeight",
      (state) => {
        expectInvalidRevision(
          createInitialRevision(
            customMilestoneConfiguration,
            {
              type: "milestone",
              applicableMilestoneCount: 3,
              ...state,
            },
            allocation,
          ),
          [
            "transition",
            "initialState",
            "completedWeight",
          ],
        );
      },
    );

    it("rejects impossible custom weight inside a hybrid state", () => {
      expectInvalidRevision(
        createInitialRevision(
          hybridPercentageConfiguration,
          {
            type: "hybrid",

            milestoneComponent: {
              type: "milestone",
              applicableMilestoneCount: 2,
              completedMilestoneCount: 1,
              completedWeight: 3000,
            },

            secondaryComponent: percentageState,
          },
          customAllocation,
        ),
        [
          "transition",
          "initialState",
          "milestoneComponent",
          "completedWeight",
        ],
      );
    });

    it("applies weight feasibility checks to explicit resets", () => {
      expectInvalidRevision(
        createSubsequentRevision({
          configuration: customMilestoneConfiguration,

          milestoneAllocation: customAllocation,

          transition: {
            type: "explicit_reset",

            initialState: {
              type: "milestone",
              applicableMilestoneCount: 2,
              completedMilestoneCount: 1,
              completedWeight: 7000,
            },
          },
        }),
        [
          "transition",
          "initialState",
          "completedWeight",
        ],
      );
    });

    it("does not require the allocation to be sorted by weight", () => {
      const unsortedAllocation = {
        type: "custom",

        weights: [
          allocation.weights[2],
          allocation.weights[0],
          allocation.weights[1],
        ],
      } satisfies MilestoneAllocationSnapshot;

      expect(
        goalMeasurementRevisionSchema.safeParse(
          createInitialRevision(
            customMilestoneConfiguration,
            {
              type: "milestone",
              applicableMilestoneCount: 3,
              completedMilestoneCount: 2,
              completedWeight: 4000,
            },
            unsortedAllocation,
          ),
        ).success,
      ).toBe(true);
    });
  });
});

/* =========================================================
   K. Strict document validation
   ========================================================= */

describe("strict measurement revision validation", () => {
  const requiredFields = [
    "id",
    "userId",
    "goalId",
    "revision",
    "previousRevision",
    "operationId",
    "effectiveDateKey",
    "createdAt",
    "type",
    "configuration",
    "transition",
    "structuralVersion",
    "historyVersion",
  ] as const;

  it.each(requiredFields)(
    "rejects missing field %s",
    (field) => {
      const revision: Partial<GoalMeasurementRevision> =
        createRevision();

      delete revision[field];

      expectInvalidRevision(revision);
    },
  );

  it.each([
    "updatedAt",
    "archivedAt",
    "version",
    "ownerId",
    "unknownField",
    "measurementProjection",
    "planningRevision",
    "configurationRevision",
  ])(
    "rejects unexpected field %s",
    (field) => {
      expectInvalidRevision({
        ...createRevision(),
        [field]: true,
      });
    },
  );

  it.each([
    "planning",
    "configuration",
    "structure",
    "unknown",
    "",
  ])(
    "rejects incorrect revision type %s",
    (type) => {
      expectInvalidRevision({
        ...createRevision(),
        type,
      });
    },
  );

  const invalidDocuments = [
    null,
    undefined,
    "",
    123,
    true,
    [],
    {},
  ];

  it.each(
    invalidDocuments.map((value) => ({
      value,
    })),
  )(
    "rejects invalid document $value",
    ({ value }) => {
      expectInvalidRevision(value);
    },
  );

  it("rejects malformed measurement configuration", () => {
    expectInvalidRevision({
      ...createRevision(),

      configuration: {
        type: "numerical",
        mode: "increase",
        unit: "kilometers",
        decimalPlaces: 2,
        baseline: 100,
        target: 50,
      },
    });
  });

  it("rejects unknown nested configuration fields", () => {
    expectInvalidRevision({
      ...createRevision(),

      configuration: {
        ...completionConfiguration,
        unexpected: true,
      },
    });
  });

  it("rejects unknown nested measurement state fields", () => {
    expectInvalidRevision({
      ...createRevision(),

      transition: {
        type: "initial",

        initialState: {
          ...completionState,
          unexpected: true,
        },
      },
    });
  });

  it("rejects a null milestone allocation", () => {
    expectInvalidRevision({
      ...createRevision(),
      milestoneAllocation: null,
    });
  });
});

/* =========================================================
   Combined transition schema
   ========================================================= */

describe("goalMeasurementTransitionSchema", () => {
  const validTransitions: GoalMeasurementTransition[] = [
    {
      type: "initial",
      initialState: completionState,
    },
    {
      type: "inherited",
      sourceRevision: 1,
    },
    {
      type: "converted",
      sourceRevision: 1,
      numerator: 1000,
      denominator: 1,
      roundingMode: "reject",
    },
    {
      type: "explicit_reset",
      initialState: percentageState,
    },
    {
      type: "derived",
      structuralVersion: 2,
    },
  ];

  it.each(validTransitions)(
    "accepts the $type transition",
    (transition) => {
      expect(
        goalMeasurementTransitionSchema.parse(
          transition,
        ),
      ).toEqual(transition);
    },
  );

  it.each([
    "",
    "reset",
    "inherit",
    "convert",
    "automatic",
    "unknown",
  ])(
    "rejects unsupported transition type %s",
    (type) => {
      expect(
        goalMeasurementTransitionSchema.safeParse({
          type,
        }).success,
      ).toBe(false);
    },
  );

  const invalidTransitions = [
    null,
    undefined,
    "",
    123,
    true,
    [],
    {},
  ];

  it.each(
    invalidTransitions.map((value) => ({
      value,
    })),
  )(
    "rejects malformed transition $value",
    ({ value }) => {
      expect(
        goalMeasurementTransitionSchema.safeParse(
          value,
        ).success,
      ).toBe(false);
    },
  );

  it("preserves nested conversion validation", () => {
    expect(
      goalMeasurementTransitionSchema.safeParse({
        type: "converted",
        sourceRevision: 1,
        numerator: 1,
        denominator: 0,
        roundingMode: "reject",
      }).success,
    ).toBe(false);
  });

  it("rejects fields belonging to another transition type", () => {
    expect(
      goalMeasurementTransitionSchema.safeParse({
        type: "inherited",
        sourceRevision: 1,
        structuralVersion: 1,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   L. Immutability and regression safeguards
   ========================================================= */

describe("measurement revision immutability", () => {
  it("does not mutate the supplied revision", () => {
    const revision = structuredClone(
      createInitialRevision(
        customMilestoneConfiguration,
        customMilestoneState,
        customAllocation,
      ),
    );

    const original = structuredClone(revision);

    goalMeasurementRevisionSchema.parse(
      revision,
    );

    expect(revision).toEqual(original);
  });

  it("does not reorder custom milestone allocations", () => {
    const allocation = {
      type: "custom",

      weights: [
        {
          milestoneId: "milestone-2",
          weight: 6000,
        },
        {
          milestoneId: "milestone-1",
          weight: 4000,
        },
      ],
    } satisfies MilestoneAllocationSnapshot;

    const revision = createInitialRevision(
      customMilestoneConfiguration,
      {
        ...customMilestoneState,
        completedMilestoneCount: 1,
        completedWeight: 4000,
      },
      allocation,
    );

    const parsed =
      goalMeasurementRevisionSchema.parse(
        revision,
      );

    expect(
      parsed.milestoneAllocation,
    ).toEqual(allocation);

    expect(
      allocation.weights[0].milestoneId,
    ).toBe("milestone-2");
  });

  it("does not normalize conversion ratios", () => {
    const revision =
      createSubsequentRevision({
        configuration: increaseConfiguration,

        transition: {
          type: "converted",
          sourceRevision: 1,
          numerator: 100,
          denominator: 200,
          roundingMode: "reject",
        },
      });

    expect(
      goalMeasurementRevisionSchema.parse(
        revision,
      ).transition,
    ).toEqual(revision.transition);
  });

  it("accepts frozen nested allocation data", () => {
    const revision = structuredClone(
      createInitialRevision(
        customMilestoneConfiguration,
        customMilestoneState,
        customAllocation,
      ),
    );

    if (
      revision.milestoneAllocation?.type ===
      "custom"
    ) {
      revision.milestoneAllocation.weights.forEach(
        (entry) => Object.freeze(entry),
      );

      Object.freeze(
        revision.milestoneAllocation.weights,
      );

      Object.freeze(
        revision.milestoneAllocation,
      );
    }

    Object.freeze(revision.configuration);

    Object.freeze(revision.transition);

    Object.freeze(revision);

    expect(
      goalMeasurementRevisionSchema.safeParse(
        revision,
      ).success,
    ).toBe(true);
  });

  it("preserves valid recording timestamp offsets", () => {
    const revision = createRevision({
      createdAt:
        "2026-12-07T13:00:00+01:00",
    });

    expect(
      goalMeasurementRevisionSchema.parse(
        revision,
      ).createdAt,
    ).toBe(revision.createdAt);
  });
});

/* =========================================================
   Additional measurement revision regression coverage
   ========================================================= */

describe("measurement revision boundary regressions", () => {
  it("accepts the maximum safe consecutive measurement revision", () => {
    const revision = createSubsequentRevision({
      revision: Number.MAX_SAFE_INTEGER,
      previousRevision: Number.MAX_SAFE_INTEGER - 1,

      transition: {
        type: "inherited",
        sourceRevision: Number.MAX_SAFE_INTEGER - 1,
      },
    });

    expect(
      goalMeasurementRevisionSchema.parse(revision),
    ).toEqual(revision);
  });

  it("preserves independent structural and history versions", () => {
    const revision = createSubsequentRevision({
      revision: 5,
      previousRevision: 4,
      structuralVersion: 12,
      historyVersion: 47,

      transition: {
        type: "inherited",
        sourceRevision: 4,
      },
    });

    expect(
      goalMeasurementRevisionSchema.parse(revision),
    ).toEqual(revision);
  });

  it("rejects a reset with a mismatched applicable milestone count", () => {
    const revision = createSubsequentRevision({
      configuration: equalMilestoneConfiguration,

      transition: {
        type: "explicit_reset",

        initialState: {
          type: "milestone",
          applicableMilestoneCount: 3,
          completedMilestoneCount: 0,
          completedWeight: null,
        },
      },

      milestoneAllocation: equalAllocation,
    });

    expectInvalidRevision(revision, [
      "transition",
      "initialState",
      "applicableMilestoneCount",
    ]);
  });

  it("accepts an empty equal hybrid milestone allocation", () => {
    const revision = createInitialRevision(
      hybridNumericalConfiguration,
      {
        ...hybridNumericalState,
        milestoneComponent: emptyMilestoneState,
      },
      {
        type: "equal",
        applicableMilestoneIds: [],
      },
    );

    expect(
      goalMeasurementRevisionSchema.parse(revision),
    ).toEqual(revision);
  });

  it("accepts an empty custom hybrid milestone allocation", () => {
    const revision = createInitialRevision(
      hybridPercentageConfiguration,
      {
        ...hybridPercentageState,
        milestoneComponent: emptyMilestoneState,
      },
      {
        type: "custom",
        weights: [],
      },
    );

    expect(
      goalMeasurementRevisionSchema.parse(revision),
    ).toEqual(revision);
  });

  it("accepts a maximum-capacity custom milestone allocation", () => {
    const allocation = {
      type: "custom",

      weights: Array.from(
        { length: 10_000 },
        (_, index) => ({
          milestoneId: `milestone-${index + 1}`,
          weight: 1,
        }),
      ),
    } satisfies MilestoneAllocationSnapshot;

    const revision = createInitialRevision(
      customMilestoneConfiguration,
      {
        type: "milestone",
        applicableMilestoneCount: 10_000,
        completedMilestoneCount: 5000,
        completedWeight: 5000,
      },
      allocation,
    );

    expect(
      goalMeasurementRevisionSchema.safeParse(revision)
        .success,
    ).toBe(true);
  });

  it("rejects an incorrect completed weight at maximum allocation capacity", () => {
    const allocation = {
      type: "custom",

      weights: Array.from(
        { length: 10_000 },
        (_, index) => ({
          milestoneId: `milestone-${index + 1}`,
          weight: 1,
        }),
      ),
    } satisfies MilestoneAllocationSnapshot;

    const revision = createInitialRevision(
      customMilestoneConfiguration,
      {
        type: "milestone",
        applicableMilestoneCount: 10_000,
        completedMilestoneCount: 5000,
        completedWeight: 5001,
      },
      allocation,
    );

    expectInvalidRevision(revision, [
      "transition",
      "initialState",
      "completedWeight",
    ]);
  });

  describe("repeated identical milestone weights", () => {
    const allocation = {
      type: "custom",

      weights: [
        { milestoneId: "milestone-1", weight: 2500 },
        { milestoneId: "milestone-2", weight: 2500 },
        { milestoneId: "milestone-3", weight: 2500 },
        { milestoneId: "milestone-4", weight: 2500 },
      ],
    } satisfies MilestoneAllocationSnapshot;

    it.each([
      { count: 0, weight: 0 },
      { count: 1, weight: 2500 },
      { count: 2, weight: 5000 },
      { count: 3, weight: 7500 },
      { count: 4, weight: 10_000 },
    ])(
      "accepts $count completed milestones with weight $weight",
      ({ count, weight }) => {
        const revision = createInitialRevision(
          customMilestoneConfiguration,
          {
            type: "milestone",
            applicableMilestoneCount: 4,
            completedMilestoneCount: count,
            completedWeight: weight,
          },
          allocation,
        );

        expect(
          goalMeasurementRevisionSchema.safeParse(revision)
            .success,
        ).toBe(true);
      },
    );

    it.each([
      { count: 1, weight: 2499 },
      { count: 1, weight: 2501 },
      { count: 2, weight: 4999 },
      { count: 2, weight: 5001 },
      { count: 3, weight: 7499 },
      { count: 3, weight: 7501 },
    ])(
      "rejects $count completed milestones with weight $weight",
      ({ count, weight }) => {
        const revision = createInitialRevision(
          customMilestoneConfiguration,
          {
            type: "milestone",
            applicableMilestoneCount: 4,
            completedMilestoneCount: count,
            completedWeight: weight,
          },
          allocation,
        );

        expectInvalidRevision(revision, [
          "transition",
          "initialState",
          "completedWeight",
        ]);
      },
    );
  });
});

/* =========================================================
   Independent revision validation issue coverage
   ========================================================= */

describe("multiple measurement revision validation issues", () => {
  it("reports an invalid predecessor and an invalid source revision", () => {
    const revision = createSubsequentRevision({
      revision: 5,
      previousRevision: 2,

      transition: {
        type: "inherited",
        sourceRevision: 3,
      },
    });

    const result =
      goalMeasurementRevisionSchema.safeParse(revision);

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.path))
        .toEqual(
          expect.arrayContaining([
            ["previousRevision"],
            ["transition", "sourceRevision"],
          ]),
        );
    }
  });

  it("reports an invalid predecessor and an invalid derived structural version", () => {
    const revision = createSubsequentRevision({
      revision: 5,
      previousRevision: 2,
      configuration: equalMilestoneConfiguration,
      milestoneAllocation: equalAllocation,
      structuralVersion: 8,

      transition: {
        type: "derived",
        structuralVersion: 7,
      },
    });

    const result =
      goalMeasurementRevisionSchema.safeParse(revision);

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.path))
        .toEqual(
          expect.arrayContaining([
            ["previousRevision"],
            ["transition", "structuralVersion"],
          ]),
        );
    }
  });
});