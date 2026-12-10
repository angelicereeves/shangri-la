import { describe, expect, it } from "vitest";

import {
  GOAL_VALIDATION_LIMITS,
} from "@/lib/validation/goalPrimitives";

import {
  calculateGoalNumericalProgress,
} from "./goalNumericalProgress";

/* =========================================================
   Test fixtures
   ========================================================= */

const increaseConfiguration = {
  type: "numerical",
  mode: "increase",
  unit: "units",
  decimalPlaces: 0,
  baseline: 20,
  target: 100,
} as const;

const decreaseConfiguration = {
  type: "numerical",
  mode: "decrease",
  unit: "units",
  decimalPlaces: 0,
  baseline: 100,
  target: 20,
} as const;

const accumulateConfiguration = {
  type: "numerical",
  mode: "accumulate",
  unit: "units",
  decimalPlaces: 0,
  startingValue: 25,
  target: 100,
} as const;

function numericalState(
  mode: "increase" | "decrease" | "accumulate",
  currentValue: number,
) {
  return {
    type: "numerical",
    mode,
    currentValue,
  } as const;
}

function expectedProgress(
  rawPercentage: number,
  displayPercentage: number,
  targetReached = false,
  targetExceeded = false,
) {
  return {
    status: "available",
    rawPercentage,
    displayPercentage,
    targetReached,
    targetExceeded,
  };
}

function expectedInvalid(errorCode: string) {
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
   Increasing measurements
   ========================================================= */

describe("increasing numerical progress", () => {
  it.each([
    [20, 0, 0, false, false],
    [40, 25, 25, false, false],
    [60, 50, 50, false, false],
    [80, 75, 75, false, false],
    [100, 100, 100, true, false],
    [120, 125, 100, true, true],
    [0, -25, 0, false, false],
    [-20, -50, 0, false, false],
  ] as const)(
    "calculates progress at current value %s",
    (
      currentValue,
      rawPercentage,
      displayPercentage,
      targetReached,
      targetExceeded,
    ) => {
      expect(
        calculateGoalNumericalProgress(
          increaseConfiguration,
          numericalState("increase", currentValue),
        ),
      ).toEqual(
        expectedProgress(
          rawPercentage,
          displayPercentage,
          targetReached,
          targetExceeded,
        ),
      );
    },
  );

  it("supports negative baselines and targets", () => {
    expect(
      calculateGoalNumericalProgress(
        {
          ...increaseConfiguration,
          baseline: -100,
          target: -20,
        },
        numericalState("increase", -60),
      ),
    ).toEqual(expectedProgress(50, 50));
  });

  it("supports crossing zero", () => {
    expect(
      calculateGoalNumericalProgress(
        {
          ...increaseConfiguration,
          baseline: -100,
          target: 100,
        },
        numericalState("increase", 0),
      ),
    ).toEqual(expectedProgress(50, 50));
  });
});

/* =========================================================
   Decreasing measurements
   ========================================================= */

describe("decreasing numerical progress", () => {
  it.each([
    [100, 0, 0, false, false],
    [80, 25, 25, false, false],
    [60, 50, 50, false, false],
    [40, 75, 75, false, false],
    [20, 100, 100, true, false],
    [0, 125, 100, true, true],
    [120, -25, 0, false, false],
    [140, -50, 0, false, false],
  ] as const)(
    "calculates progress at current value %s",
    (
      currentValue,
      rawPercentage,
      displayPercentage,
      targetReached,
      targetExceeded,
    ) => {
      expect(
        calculateGoalNumericalProgress(
          decreaseConfiguration,
          numericalState("decrease", currentValue),
        ),
      ).toEqual(
        expectedProgress(
          rawPercentage,
          displayPercentage,
          targetReached,
          targetExceeded,
        ),
      );
    },
  );

  it("supports negative baselines and targets", () => {
    expect(
      calculateGoalNumericalProgress(
        {
          ...decreaseConfiguration,
          baseline: -20,
          target: -100,
        },
        numericalState("decrease", -60),
      ),
    ).toEqual(expectedProgress(50, 50));
  });

  it("supports crossing zero", () => {
    expect(
      calculateGoalNumericalProgress(
        {
          ...decreaseConfiguration,
          baseline: 100,
          target: -100,
        },
        numericalState("decrease", 0),
      ),
    ).toEqual(expectedProgress(50, 50));
  });
});

/* =========================================================
   Accumulative measurements
   ========================================================= */

describe("accumulative numerical progress", () => {
  it.each([
    [0, 0, 0, false, false],
    [25, 25, 25, false, false],
    [50, 50, 50, false, false],
    [75, 75, 75, false, false],
    [100, 100, 100, true, false],
    [150, 150, 100, true, true],
  ] as const)(
    "calculates progress at accumulated value %s",
    (
      currentValue,
      rawPercentage,
      displayPercentage,
      targetReached,
      targetExceeded,
    ) => {
      expect(
        calculateGoalNumericalProgress(
          accumulateConfiguration,
          numericalState("accumulate", currentValue),
        ),
      ).toEqual(
        expectedProgress(
          rawPercentage,
          displayPercentage,
          targetReached,
          targetExceeded,
        ),
      );
    },
  );

  it("counts the starting value toward the target", () => {
    expect(
      calculateGoalNumericalProgress(
        accumulateConfiguration,
        numericalState("accumulate", 25),
      ),
    ).toEqual(expectedProgress(25, 25));
  });

  it("supports starting at the target", () => {
    expect(
      calculateGoalNumericalProgress(
        {
          ...accumulateConfiguration,
          startingValue: 100,
        },
        numericalState("accumulate", 100),
      ),
    ).toEqual(expectedProgress(100, 100, true));
  });

  it("supports starting above the target", () => {
    expect(
      calculateGoalNumericalProgress(
        {
          ...accumulateConfiguration,
          startingValue: 150,
        },
        numericalState("accumulate", 150),
      ),
    ).toEqual(
      expectedProgress(150, 100, true, true),
    );
  });

  it("does not subtract the starting value twice", () => {
    expect(
      calculateGoalNumericalProgress(
        accumulateConfiguration,
        numericalState("accumulate", 50),
      ),
    ).toEqual(expectedProgress(50, 50));
  });
});

/* =========================================================
   Decimal precision
   ========================================================= */

describe("numerical measurement precision", () => {
  it("calculates progress using scaled decimal values", () => {
    expect(
      calculateGoalNumericalProgress(
        {
          ...increaseConfiguration,
          decimalPlaces: 2,
          baseline: 1250,
          target: 1750,
        },
        numericalState("increase", 1500),
      ),
    ).toEqual(expectedProgress(50, 50));
  });

  it("supports fractional percentages", () => {
    const result = calculateGoalNumericalProgress(
      {
        ...increaseConfiguration,
        baseline: 0,
        target: 3,
      },
      numericalState("increase", 1),
    );

    expect(result.status).toBe("available");

    if (result.status !== "available") {
      throw new Error("Expected available progress.");
    }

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

  it("normalizes negative zero", () => {
    const result = calculateGoalNumericalProgress(
      {
        ...increaseConfiguration,
        baseline: 0,
      },
      numericalState("increase", -0),
    );

    expect(result).toEqual(expectedProgress(0, 0));

    expect(
      Object.is(result.rawPercentage, -0),
    ).toBe(false);

    expect(
      Object.is(result.displayPercentage, -0),
    ).toBe(false);
  });

  it("produces equivalent progress at different scales", () => {
    const integerResult =
      calculateGoalNumericalProgress(
        increaseConfiguration,
        numericalState("increase", 60),
      );

    const decimalResult =
      calculateGoalNumericalProgress(
        {
          ...increaseConfiguration,
          decimalPlaces: 2,
          baseline: 2000,
          target: 10000,
        },
        numericalState("increase", 6000),
      );

    expect(decimalResult).toEqual(integerResult);
  });
});

/* =========================================================
   Arithmetic boundaries
   ========================================================= */

describe("numerical progress arithmetic boundaries", () => {
  const maximum =
    GOAL_VALIDATION_LIMITS.maximumScaledValue;

  it("supports the full signed increasing range", () => {
    expect(
      calculateGoalNumericalProgress(
        {
          ...increaseConfiguration,
          baseline: -maximum,
          target: maximum,
        },
        numericalState("increase", 0),
      ),
    ).toEqual(expectedProgress(50, 50));
  });

  it("supports the full signed decreasing range", () => {
    expect(
      calculateGoalNumericalProgress(
        {
          ...decreaseConfiguration,
          baseline: maximum,
          target: -maximum,
        },
        numericalState("decrease", 0),
      ),
    ).toEqual(expectedProgress(50, 50));
  });

  it("recognizes the maximum supported target", () => {
    expect(
      calculateGoalNumericalProgress(
        {
          ...increaseConfiguration,
          baseline: -maximum,
          target: maximum,
        },
        numericalState("increase", maximum),
      ),
    ).toEqual(expectedProgress(100, 100, true));
  });

  it("does not report achievement one unit below an increasing target", () => {
    const result = calculateGoalNumericalProgress(
      {
        ...increaseConfiguration,
        baseline: -maximum,
        target: maximum,
      },
      numericalState("increase", maximum - 1),
    );

    expect(result.status).toBe("available");
    expect(result.targetReached).toBe(false);
    expect(result.targetExceeded).toBe(false);
  });

  it("does not report achievement one unit above a decreasing target", () => {
    const result = calculateGoalNumericalProgress(
      {
        ...decreaseConfiguration,
        baseline: maximum,
        target: -maximum,
      },
      numericalState("decrease", -maximum + 1),
    );

    expect(result.status).toBe("available");
    expect(result.targetReached).toBe(false);
    expect(result.targetExceeded).toBe(false);
  });

  it("recognizes exact overachievement by one unit", () => {
    const result = calculateGoalNumericalProgress(
      {
        ...increaseConfiguration,
        baseline: -maximum,
        target: maximum - 1,
      },
      numericalState("increase", maximum),
    );

    expect(result.status).toBe("available");
    expect(result.targetReached).toBe(true);
    expect(result.targetExceeded).toBe(true);
  });

  it("supports maximum accumulated values", () => {
    expect(
      calculateGoalNumericalProgress(
        {
          ...accumulateConfiguration,
          target: maximum,
        },
        numericalState("accumulate", maximum),
      ),
    ).toEqual(expectedProgress(100, 100, true));
  });
});

/* =========================================================
   Invalid configurations
   ========================================================= */

describe("numerical progress configuration validation", () => {
  it.each([
    null,
    undefined,
    {},
    { type: "completion" },
    {
      ...increaseConfiguration,
      target: 20,
    },
    {
      ...increaseConfiguration,
      target: 10,
    },
    {
      ...decreaseConfiguration,
      target: 100,
    },
    {
      ...decreaseConfiguration,
      target: 120,
    },
    {
      ...accumulateConfiguration,
      target: 0,
    },
    {
      ...accumulateConfiguration,
      target: -100,
    },
    {
      ...accumulateConfiguration,
      startingValue: -1,
    },
    {
      ...increaseConfiguration,
      baseline: 1.5,
    },
    {
      ...increaseConfiguration,
      target: Infinity,
    },
    {
      ...increaseConfiguration,
      decimalPlaces: -1,
    },
    {
      ...increaseConfiguration,
      decimalPlaces: 1.5,
    },
    {
      ...increaseConfiguration,
      unexpectedField: true,
    },
    {
      type: "numerical",
      mode: "maintain_range",
      unit: "units",
      decimalPlaces: 0,
      minimum: 20,
      maximum: 100,
      assessmentFrequency: "daily",
    },
  ])("rejects invalid configuration %#", (configuration) => {
    expect(
      calculateGoalNumericalProgress(
        configuration,
        numericalState("increase", 60),
      ),
    ).toEqual(
      expectedInvalid("invalid_configuration"),
    );
  });
});

/* =========================================================
   Invalid measurement states
   ========================================================= */

describe("numerical progress state validation", () => {
  it.each([
    null,
    undefined,
    {},
    {
      type: "completion",
      isComplete: true,
    },
    numericalState("increase", NaN),
    numericalState("increase", Infinity),
    numericalState("increase", -Infinity),
    numericalState("increase", 1.5),
    numericalState(
      "increase",
      Number.MAX_SAFE_INTEGER + 1,
    ),
    numericalState(
      "increase",
      GOAL_VALIDATION_LIMITS.maximumScaledValue + 1,
    ),
    {
      ...numericalState("increase", 60),
      currentValue: "60",
    },
    {
      ...numericalState("increase", 60),
      unexpectedField: true,
    },
    {
      type: "numerical",
      mode: "maintain_range",
      latestObservation: null,
      latestObservationDateKey: null,
    },
  ])("rejects invalid state %#", (state) => {
    expect(
      calculateGoalNumericalProgress(
        increaseConfiguration,
        state,
      ),
    ).toEqual(
      expectedInvalid("invalid_measurement_state"),
    );
  });

  it("rejects negative accumulation totals", () => {
    expect(
      calculateGoalNumericalProgress(
        accumulateConfiguration,
        numericalState("accumulate", -1),
      ),
    ).toEqual(
      expectedInvalid("invalid_measurement_state"),
    );
  });
});

/* =========================================================
   Configuration and state compatibility
   ========================================================= */

describe("numerical progress compatibility", () => {
  it.each([
    [increaseConfiguration, "decrease"],
    [increaseConfiguration, "accumulate"],
    [decreaseConfiguration, "increase"],
    [decreaseConfiguration, "accumulate"],
    [accumulateConfiguration, "increase"],
    [accumulateConfiguration, "decrease"],
  ] as const)(
    "rejects mismatched numerical modes %#",
    (configuration, stateMode) => {
      expect(
        calculateGoalNumericalProgress(
          configuration,
          numericalState(stateMode, 60),
        ),
      ).toEqual(
        expectedInvalid("incompatible_measurement"),
      );
    },
  );

  it("validates configuration before state", () => {
    expect(
      calculateGoalNumericalProgress(null, null),
    ).toEqual(
      expectedInvalid("invalid_configuration"),
    );
  });
});

/* =========================================================
   Purity and immutability
   ========================================================= */

describe("numerical progress calculation purity", () => {
  it("accepts frozen inputs without mutation", () => {
    const configuration = Object.freeze({
      ...increaseConfiguration,
    });

    const state = Object.freeze({
      ...numericalState("increase", 60),
    });

    const originalConfiguration = {
      ...configuration,
    };

    const originalState = {
      ...state,
    };

    expect(
      calculateGoalNumericalProgress(
        configuration,
        state,
      ),
    ).toEqual(expectedProgress(50, 50));

    expect(configuration).toEqual(
      originalConfiguration,
    );

    expect(state).toEqual(originalState);
  });

  it("produces deterministic results", () => {
    const state = numericalState("increase", 60);

    const first = calculateGoalNumericalProgress(
      increaseConfiguration,
      state,
    );

    const second = calculateGoalNumericalProgress(
      increaseConfiguration,
      state,
    );

    expect(second).toEqual(first);
    expect(second).not.toBe(first);
  });

  it("does not retain state between calculations", () => {
    expect(
      calculateGoalNumericalProgress(
        increaseConfiguration,
        numericalState("increase", 120),
      ),
    ).toEqual(
      expectedProgress(125, 100, true, true),
    );

    expect(
      calculateGoalNumericalProgress(
        increaseConfiguration,
        numericalState("increase", 20),
      ),
    ).toEqual(expectedProgress(0, 0));
  });
});