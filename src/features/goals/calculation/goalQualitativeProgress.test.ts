import { describe, expect, it } from "vitest";

import {
  initializeGoalMeasurement,
} from "./goalMeasurementInitialization";

import {
  calculateGoalQualitativeProgress,
} from "./goalQualitativeProgress";

/* =========================================================
   Shared test helpers
   ========================================================= */

type Rating = 1 | 2 | 3 | 4 | 5;

const RATINGS = [1, 2, 3, 4, 5] as const;

const OPTIONAL_RATINGS = [
  undefined,
  ...RATINGS,
] as const;

const NULLABLE_RATINGS = [
  null,
  ...RATINGS,
] as const;

const ASSESSMENT_DATE = "2026-12-08";

function createConfiguration(
  initialAssessment?: Rating,
  targetAssessment?: Rating,
) {
  return {
    type: "qualitative" as const,

    ...(initialAssessment !== undefined
      ? { initialAssessment }
      : {}),

    ...(targetAssessment !== undefined
      ? { targetAssessment }
      : {}),
  };
}

function createState(
  currentAssessment: Rating | null,
  latestAssessmentDateKey: string | null = null,
) {
  return {
    type: "qualitative" as const,

    currentAssessment,

    latestAssessmentDateKey,
  };
}

function availableProgress(
  rawPercentage: number | null,
  targetReached: boolean | null,
  targetExceeded: boolean | null,
) {
  return {
    status: "available",

    rawPercentage,

    displayPercentage:
      rawPercentage === null
        ? null
        : Math.min(
            100,
            Math.max(0, rawPercentage),
          ),

    targetReached,

    targetExceeded,
  };
}

function unavailableProgress() {
  return {
    status: "unavailable",

    reason: "no_assessment",

    rawPercentage: null,
    displayPercentage: null,

    targetReached: null,
    targetExceeded: null,
  };
}

function invalidProgress(
  errorCode:
    | "invalid_configuration"
    | "invalid_measurement_state",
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

/* =========================================================
   Increasing assessments
   ========================================================= */

describe("increasing qualitative progress", () => {
  it.each([
    [1, -50, false, false],
    [2, 0, false, false],
    [3, 50, false, false],
    [4, 100, true, false],
    [5, 150, true, true],
  ] as const)(
    "calculates rating %s as %s percent",
    (
      currentAssessment,
      percentage,
      targetReached,
      targetExceeded,
    ) => {
      expect(
        calculateGoalQualitativeProgress(
          createConfiguration(2, 4),
          createState(
            currentAssessment,
            ASSESSMENT_DATE,
          ),
        ),
      ).toEqual(
        availableProgress(
          percentage,
          targetReached,
          targetExceeded,
        ),
      );
    },
  );

  it("supports the complete rating scale", () => {
    expect(
      calculateGoalQualitativeProgress(
        createConfiguration(1, 5),
        createState(3),
      ),
    ).toEqual(
      availableProgress(50, false, false),
    );
  });

  it("supports fractional percentages", () => {
    const result =
      calculateGoalQualitativeProgress(
        createConfiguration(1, 4),
        createState(2),
      );

    expect(result.status).toBe("available");

    expect(result.rawPercentage).toBeCloseTo(
      100 / 3,
      12,
    );

    expect(result.targetReached).toBe(false);
    expect(result.targetExceeded).toBe(false);
  });
});

/* =========================================================
   Decreasing assessments
   ========================================================= */

describe("decreasing qualitative progress", () => {
  it.each([
    [5, -50, false, false],
    [4, 0, false, false],
    [3, 50, false, false],
    [2, 100, true, false],
    [1, 150, true, true],
  ] as const)(
    "calculates rating %s as %s percent",
    (
      currentAssessment,
      percentage,
      targetReached,
      targetExceeded,
    ) => {
      expect(
        calculateGoalQualitativeProgress(
          createConfiguration(4, 2),
          createState(
            currentAssessment,
            ASSESSMENT_DATE,
          ),
        ),
      ).toEqual(
        availableProgress(
          percentage,
          targetReached,
          targetExceeded,
        ),
      );
    },
  );

  it("supports the complete decreasing rating scale", () => {
    expect(
      calculateGoalQualitativeProgress(
        createConfiguration(5, 1),
        createState(3),
      ),
    ).toEqual(
      availableProgress(50, false, false),
    );
  });

  it("supports fractional decreasing percentages", () => {
    const result =
      calculateGoalQualitativeProgress(
        createConfiguration(5, 2),
        createState(4),
      );

    expect(result.status).toBe("available");

    expect(result.rawPercentage).toBeCloseTo(
      100 / 3,
      12,
    );

    expect(result.targetReached).toBe(false);
    expect(result.targetExceeded).toBe(false);
  });
});

/* =========================================================
   Equal initial and target assessments
   ========================================================= */

describe("equal initial and target assessments", () => {
  const cases = RATINGS.flatMap(
    (targetAssessment) =>
      RATINGS.map((currentAssessment) => ({
        targetAssessment,
        currentAssessment,
      })),
  );

  it.each(cases)(
    "matches target $targetAssessment against rating $currentAssessment",
    ({
      targetAssessment,
      currentAssessment,
    }) => {
      expect(
        calculateGoalQualitativeProgress(
          createConfiguration(
            targetAssessment,
            targetAssessment,
          ),
          createState(currentAssessment),
        ),
      ).toEqual(
        availableProgress(
          null,
          currentAssessment === targetAssessment,
          false,
        ),
      );
    },
  );
});

/* =========================================================
   Target without initial assessment
   ========================================================= */

describe("qualitative targets without initial assessments", () => {
  const cases = RATINGS.flatMap(
    (targetAssessment) =>
      RATINGS.map((currentAssessment) => ({
        targetAssessment,
        currentAssessment,
      })),
  );

  it.each(cases)(
    "matches target $targetAssessment against rating $currentAssessment without inventing direction",
    ({
      targetAssessment,
      currentAssessment,
    }) => {
      expect(
        calculateGoalQualitativeProgress(
          createConfiguration(
            undefined,
            targetAssessment,
          ),
          createState(currentAssessment),
        ),
      ).toEqual(
        availableProgress(
          null,
          currentAssessment === targetAssessment,
          false,
        ),
      );
    },
  );
});

/* =========================================================
   Assessment without a target
   ========================================================= */

describe("qualitative assessments without targets", () => {
  const cases = OPTIONAL_RATINGS.flatMap(
    (initialAssessment) =>
      RATINGS.map((currentAssessment) => ({
        initialAssessment,
        currentAssessment,
      })),
  );

  it.each(cases)(
    "preserves assessment $currentAssessment without inventing achievement",
    ({
      initialAssessment,
      currentAssessment,
    }) => {
      expect(
        calculateGoalQualitativeProgress(
          createConfiguration(initialAssessment),
          createState(currentAssessment),
        ),
      ).toEqual(
        availableProgress(null, null, null),
      );
    },
  );
});

/* =========================================================
   Missing current assessment
   ========================================================= */

describe("missing qualitative assessments", () => {
  const cases = OPTIONAL_RATINGS.flatMap(
    (initialAssessment) =>
      OPTIONAL_RATINGS.map(
        (targetAssessment) => ({
          initialAssessment,
          targetAssessment,
        }),
      ),
  );

  it.each(cases)(
    "reports unavailable progress with initial $initialAssessment and target $targetAssessment",
    ({
      initialAssessment,
      targetAssessment,
    }) => {
      expect(
        calculateGoalQualitativeProgress(
          createConfiguration(
            initialAssessment,
            targetAssessment,
          ),
          createState(null),
        ),
      ).toEqual(unavailableProgress());
    },
  );
});

/* =========================================================
   Assessment date behavior
   ========================================================= */

describe("qualitative assessment dates", () => {
  it.each(RATINGS)(
    "produces identical progress for dated and undated rating %s",
    (currentAssessment) => {
      const configuration =
        createConfiguration(2, 4);

      expect(
        calculateGoalQualitativeProgress(
          configuration,
          createState(
            currentAssessment,
            ASSESSMENT_DATE,
          ),
        ),
      ).toEqual(
        calculateGoalQualitativeProgress(
          configuration,
          createState(currentAssessment),
        ),
      );
    },
  );

  it("rejects a date without an assessment", () => {
    expect(
      calculateGoalQualitativeProgress(
        createConfiguration(),
        createState(null, ASSESSMENT_DATE),
      ),
    ).toEqual(
      invalidProgress("invalid_measurement_state"),
    );
  });

  it.each([
    "",
    "not-a-date",
    "2026-02-29",
    "2026-13-01",
    "2026-04-31",
    "0000-01-01",
    "2026-12-08T12:00:00Z",
  ])(
    "rejects invalid assessment date %s",
    (date) => {
      expect(
        calculateGoalQualitativeProgress(
          createConfiguration(1, 5),
          createState(3, date),
        ),
      ).toEqual(
        invalidProgress(
          "invalid_measurement_state",
        ),
      );
    },
  );

  it("accepts a valid leap-year assessment date", () => {
    expect(
      calculateGoalQualitativeProgress(
        createConfiguration(1, 5),
        createState(3, "2024-02-29"),
      ),
    ).toEqual(
      availableProgress(50, false, false),
    );
  });
});

/* =========================================================
   Invalid configuration handling
   ========================================================= */

describe("invalid qualitative configurations", () => {
  const invalidConfigurations: unknown[] = [
    undefined,
    null,
    true,
    false,
    123,
    "qualitative",
    [],
    {},
    { type: "completion" },
    { type: "unknown" },

    {
      type: "qualitative",
      unexpected: true,
    },

    {
      type: "qualitative",
      assessmentPrompt: "",
    },

    {
      type: "qualitative",
      assessmentPrompt: "   ",
    },

    {
      type: "qualitative",
      assessmentPrompt: 123,
    },

    {
      type: "qualitative",
      assessmentPrompt: "a".repeat(5001),
    },
  ];

  const invalidRatings = [
    null,
    0,
    -1,
    6,
    1.5,
    NaN,
    Infinity,
    -Infinity,
    "3",
    true,
    {},
    [],
  ];

  for (const rating of invalidRatings) {
    invalidConfigurations.push({
      type: "qualitative",
      initialAssessment: rating,
    });

    invalidConfigurations.push({
      type: "qualitative",
      targetAssessment: rating,
    });
  }

  it.each(
    invalidConfigurations.map(
      (configuration) => ({ configuration }),
    ),
  )(
    "rejects malformed configuration %#",
    ({ configuration }) => {
      expect(
        calculateGoalQualitativeProgress(
          configuration,
          createState(3),
        ),
      ).toEqual(
        invalidProgress("invalid_configuration"),
      );
    },
  );

  it("accepts a valid assessment prompt", () => {
    expect(
      calculateGoalQualitativeProgress(
        {
          ...createConfiguration(1, 5),

          assessmentPrompt:
            "How confident do you feel today?",
        },
        createState(3),
      ),
    ).toEqual(
      availableProgress(50, false, false),
    );
  });
});

/* =========================================================
   Invalid measurement state handling
   ========================================================= */

describe("invalid qualitative measurement states", () => {
  const invalidStates: unknown[] = [
    undefined,
    null,
    true,
    false,
    123,
    "qualitative",
    [],
    {},
    { type: "completion" },

    {
      type: "qualitative",
    },

    {
      type: "qualitative",
      currentAssessment: 3,
    },

    {
      type: "qualitative",
      latestAssessmentDateKey: null,
    },

    {
      ...createState(3),
      unexpected: true,
    },

    {
      ...createState(3),
      latestAssessmentDateKey: 123,
    },

    {
      ...createState(3),
      latestAssessmentDateKey: undefined,
    },
  ];

  const invalidRatings = [
    undefined,
    0,
    -1,
    6,
    1.5,
    NaN,
    Infinity,
    -Infinity,
    "3",
    true,
    {},
    [],
  ];

  for (const rating of invalidRatings) {
    invalidStates.push({
      type: "qualitative",

      currentAssessment: rating,

      latestAssessmentDateKey: null,
    });
  }

  it.each(
    invalidStates.map(
      (state) => ({ state }),
    ),
  )(
    "rejects malformed measurement state %#",
    ({ state }) => {
      expect(
        calculateGoalQualitativeProgress(
          createConfiguration(1, 5),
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
   Deterministic validation precedence
   ========================================================= */

describe("qualitative validation precedence", () => {
  it("validates configuration before state", () => {
    expect(
      calculateGoalQualitativeProgress(
        null,
        null,
      ),
    ).toEqual(
      invalidProgress("invalid_configuration"),
    );
  });

  it("validates configuration before missing assessment handling", () => {
    expect(
      calculateGoalQualitativeProgress(
        {
          type: "qualitative",
          targetAssessment: 6,
        },
        createState(null),
      ),
    ).toEqual(
      invalidProgress("invalid_configuration"),
    );
  });

  it("validates state before targetless handling", () => {
    expect(
      calculateGoalQualitativeProgress(
        createConfiguration(),
        {
          type: "qualitative",
          currentAssessment: 6,
          latestAssessmentDateKey: null,
        },
      ),
    ).toEqual(
      invalidProgress("invalid_measurement_state"),
    );
  });
});

/* =========================================================
   Determinism and immutability
   ========================================================= */

describe("qualitative progress determinism and immutability", () => {
  it("supports frozen inputs", () => {
    const configuration = Object.freeze(
      createConfiguration(2, 4),
    );

    const state = Object.freeze(
      createState(3, ASSESSMENT_DATE),
    );

    expect(
      calculateGoalQualitativeProgress(
        configuration,
        state,
      ),
    ).toEqual(
      availableProgress(50, false, false),
    );
  });

  it("does not mutate caller-supplied inputs", () => {
    const configuration =
      createConfiguration(2, 4);

    const state =
      createState(3, ASSESSMENT_DATE);

    const originalConfiguration =
      structuredClone(configuration);

    const originalState =
      structuredClone(state);

    calculateGoalQualitativeProgress(
      configuration,
      state,
    );

    expect(configuration).toEqual(
      originalConfiguration,
    );

    expect(state).toEqual(originalState);
  });

  it("returns deterministic and independent results", () => {
    const configuration =
      createConfiguration(2, 4);

    const state = createState(3);

    const first =
      calculateGoalQualitativeProgress(
        configuration,
        state,
      );

    const second =
      calculateGoalQualitativeProgress(
        configuration,
        state,
      );

    expect(first).toEqual(second);
    expect(first).not.toBe(second);

    if (first.status !== "available") {
      throw new Error(
        "Expected available progress.",
      );
    }

    first.rawPercentage = 999;

    expect(second).toEqual(
      availableProgress(50, false, false),
    );
  });

  it("does not expose negative zero", () => {
    const result =
      calculateGoalQualitativeProgress(
        createConfiguration(4, 2),
        createState(4),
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
   Exhaustive assessment combination verification
   ========================================================= */

describe("exhaustive qualitative assessment combinations", () => {
  const cases = OPTIONAL_RATINGS.flatMap(
    (initialAssessment) =>
      OPTIONAL_RATINGS.flatMap(
        (targetAssessment) =>
          NULLABLE_RATINGS.map(
            (currentAssessment) => ({
              initialAssessment,
              targetAssessment,
              currentAssessment,
            }),
          ),
      ),
  );

  it("covers all 216 possible assessment combinations", () => {
    expect(cases).toHaveLength(216);
  });

  it.each(cases)(
    "verifies initial $initialAssessment, target $targetAssessment, current $currentAssessment",
    ({
      initialAssessment,
      targetAssessment,
      currentAssessment,
    }) => {
      const result =
        calculateGoalQualitativeProgress(
          createConfiguration(
            initialAssessment,
            targetAssessment,
          ),
          createState(currentAssessment),
        );

      if (currentAssessment === null) {
        expect(result).toEqual(
          unavailableProgress(),
        );

        return;
      }

      if (targetAssessment === undefined) {
        expect(result).toEqual(
          availableProgress(null, null, null),
        );

        return;
      }

      if (
        initialAssessment === undefined ||
        initialAssessment === targetAssessment
      ) {
        expect(result).toEqual(
          availableProgress(
            null,
            currentAssessment === targetAssessment,
            false,
          ),
        );

        return;
      }

      const expectedPercentage =
        ((currentAssessment - initialAssessment) *
          100) /
        (targetAssessment - initialAssessment);

      expect(result.status).toBe("available");

      expect(result.rawPercentage).toBeCloseTo(
        expectedPercentage,
        12,
      );

      expect(
        result.displayPercentage,
      ).toBeCloseTo(
        Math.min(
          100,
          Math.max(0, expectedPercentage),
        ),
        12,
      );

      expect(result.targetReached).toBe(
        expectedPercentage >= 100,
      );

      expect(result.targetExceeded).toBe(
        expectedPercentage > 100,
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
   Directional monotonicity
   ========================================================= */

describe("qualitative directional monotonicity", () => {
  const directionalCases = RATINGS.flatMap(
    (initialAssessment) =>
      RATINGS.filter(
        (targetAssessment) =>
          targetAssessment !== initialAssessment,
      ).map((targetAssessment) => ({
        initialAssessment,
        targetAssessment,
      })),
  );

  it.each(directionalCases)(
    "preserves directional ordering from $initialAssessment to $targetAssessment",
    ({
      initialAssessment,
      targetAssessment,
    }) => {
      const configuration =
        createConfiguration(
          initialAssessment,
          targetAssessment,
        );

      const orderedRatings =
        targetAssessment > initialAssessment
          ? [...RATINGS]
          : [...RATINGS].reverse();

      let previousRaw = -Infinity;
      let previousDisplay = -Infinity;

      for (const rating of orderedRatings) {
        const result =
          calculateGoalQualitativeProgress(
            configuration,
            createState(rating),
          );

        if (
          result.status !== "available" ||
          result.rawPercentage === null ||
          result.displayPercentage === null
        ) {
          throw new Error(
            "Expected directional qualitative progress.",
          );
        }

        expect(
          result.rawPercentage,
        ).toBeGreaterThan(previousRaw);

        expect(
          result.displayPercentage,
        ).toBeGreaterThanOrEqual(
          previousDisplay,
        );

        previousRaw = result.rawPercentage;

        previousDisplay =
          result.displayPercentage;
      }
    },
  );
});

/* =========================================================
   Measurement initialization integration
   ========================================================= */

describe("qualitative initialization integration", () => {
  function initializeState(
    configuration: unknown,
  ) {
    const result =
      initializeGoalMeasurement(configuration);

    if (
      result.status !== "success" ||
      result.state.type !== "qualitative"
    ) {
      throw new Error(
        "Expected successful qualitative initialization.",
      );
    }

    return result.state;
  }

  it("reports unavailable progress without an initial assessment", () => {
    const configuration =
      createConfiguration();

    const state =
      initializeState(configuration);

    expect(state).toEqual(
      createState(null),
    );

    expect(
      calculateGoalQualitativeProgress(
        configuration,
        state,
      ),
    ).toEqual(
      unavailableProgress(),
    );
  });

  it.each(RATINGS)(
    "does not fabricate an initial assessment from target %s",
    (targetAssessment) => {
      const configuration =
        createConfiguration(
          undefined,
          targetAssessment,
        );

      const state =
        initializeState(configuration);

      expect(state.currentAssessment).toBeNull();

      expect(
        state.latestAssessmentDateKey,
      ).toBeNull();

      expect(
        calculateGoalQualitativeProgress(
          configuration,
          state,
        ),
      ).toEqual(
        unavailableProgress(),
      );
    },
  );

  const directionalCases = RATINGS.flatMap(
    (initialAssessment) =>
      RATINGS.filter(
        (targetAssessment) =>
          targetAssessment !== initialAssessment,
      ).map((targetAssessment) => ({
        initialAssessment,
        targetAssessment,
      })),
  );

  it.each(directionalCases)(
    "initializes directional progress from $initialAssessment to $targetAssessment at zero percent",
    ({
      initialAssessment,
      targetAssessment,
    }) => {
      const configuration =
        createConfiguration(
          initialAssessment,
          targetAssessment,
        );

      const state =
        initializeState(configuration);

      expect(state).toEqual(
        createState(initialAssessment),
      );

      expect(
        calculateGoalQualitativeProgress(
          configuration,
          state,
        ),
      ).toEqual(
        availableProgress(0, false, false),
      );
    },
  );

  it.each(RATINGS)(
    "recognizes initialized assessment %s equal to its target",
    (assessment) => {
      const configuration =
        createConfiguration(
          assessment,
          assessment,
        );

      const state =
        initializeState(configuration);

      expect(
        state.latestAssessmentDateKey,
      ).toBeNull();

      expect(
        calculateGoalQualitativeProgress(
          configuration,
          state,
        ),
      ).toEqual(
        availableProgress(null, true, false),
      );
    },
  );

  it.each(RATINGS)(
    "preserves initialized assessment %s without inventing a target",
    (initialAssessment) => {
      const configuration =
        createConfiguration(
          initialAssessment,
        );

      const state =
        initializeState(configuration);

      expect(state).toEqual(
        createState(initialAssessment),
      );

      expect(
        calculateGoalQualitativeProgress(
          configuration,
          state,
        ),
      ).toEqual(
        availableProgress(null, null, null),
      );
    },
  );

  it("preserves initialized state during progress calculation", () => {
    const configuration =
      Object.freeze(
        createConfiguration(2, 4),
      );

    const state = Object.freeze(
      initializeState(configuration),
    );

    const originalState =
      structuredClone(state);

    expect(
      calculateGoalQualitativeProgress(
        configuration,
        state,
      ),
    ).toEqual(
      availableProgress(0, false, false),
    );

    expect(state).toEqual(originalState);
  });

  it("produces independent results for initialized and updated assessments", () => {
    const configuration =
      createConfiguration(2, 4);

    const initialState =
      initializeState(configuration);

    const updatedState = {
      ...initialState,

      currentAssessment: 5 as const,

      latestAssessmentDateKey:
        ASSESSMENT_DATE,
    };

    const initialProgress =
      calculateGoalQualitativeProgress(
        configuration,
        initialState,
      );

    const updatedProgress =
      calculateGoalQualitativeProgress(
        configuration,
        updatedState,
      );

    expect(initialProgress).toEqual(
      availableProgress(0, false, false),
    );

    expect(updatedProgress).toEqual(
      availableProgress(150, true, true),
    );

    expect(initialState).toEqual(
      createState(2),
    );
  });
});
