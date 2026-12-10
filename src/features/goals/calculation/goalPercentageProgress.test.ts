import { describe, expect, it } from "vitest";

import {
  calculateGoalPercentageProgress,
} from "./goalPercentageProgress";

import {
  initializeGoalMeasurement,
} from "./goalMeasurementInitialization";

/* =========================================================
   Test fixtures
   ========================================================= */

const configuration = {
  type: "percentage",
  startingPercentage: 0,
} as const;

function percentageState(currentPercentage: number) {
  return {
    type: "percentage",
    currentPercentage,
  } as const;
}

function expectedProgress(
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
   Percentage calculation
   ========================================================= */

describe("percentage progress calculation", () => {
  it.each([
    [0, 0, false],
    [1, 0.01, false],
    [10, 0.1, false],
    [99, 0.99, false],
    [100, 1, false],
    [101, 1.01, false],
    [1234, 12.34, false],
    [2500, 25, false],
    [3333, 33.33, false],
    [5000, 50, false],
    [6667, 66.67, false],
    [7500, 75, false],
    [9998, 99.98, false],
    [9999, 99.99, false],
    [10000, 100, true],
  ] as const)(
    "calculates progress from %s basis points",
    (
      currentPercentage,
      percentage,
      targetReached,
    ) => {
      expect(
        calculateGoalPercentageProgress(
          configuration,
          percentageState(currentPercentage),
        ),
      ).toEqual(
        expectedProgress(
          percentage,
          targetReached,
        ),
      );
    },
  );

  it("normalizes negative zero", () => {
    const result =
      calculateGoalPercentageProgress(
        configuration,
        percentageState(-0),
      );

    expect(result).toEqual(expectedProgress(0));

    expect(
      Object.is(result.rawPercentage, -0),
    ).toBe(false);

    expect(
      Object.is(result.displayPercentage, -0),
    ).toBe(false);
  });

  it("never reports overachievement", () => {
    for (const value of [
      0,
      1,
      5000,
      9999,
      10000,
    ]) {
      const result =
        calculateGoalPercentageProgress(
          configuration,
          percentageState(value),
        );

      expect(result.status).toBe("available");
      expect(result.targetExceeded).toBe(false);
    }
  });

  it("does not report achievement below 100%", () => {
    const result =
      calculateGoalPercentageProgress(
        configuration,
        percentageState(9999),
      );

    expect(result.targetReached).toBe(false);
    expect(result.targetExceeded).toBe(false);
  });
});

/* =========================================================
   Starting percentage semantics
   ========================================================= */

describe("percentage starting value semantics", () => {
  const startingConfiguration = {
    ...configuration,
    startingPercentage: 2500,
  };

  it("counts the starting percentage toward progress", () => {
    expect(
      calculateGoalPercentageProgress(
        startingConfiguration,
        percentageState(2500),
      ),
    ).toEqual(expectedProgress(25));
  });

  it("does not subtract the starting percentage", () => {
    expect(
      calculateGoalPercentageProgress(
        startingConfiguration,
        percentageState(5000),
      ),
    ).toEqual(expectedProgress(50));
  });

  it("supports regression below the starting percentage", () => {
    expect(
      calculateGoalPercentageProgress(
        startingConfiguration,
        percentageState(1000),
      ),
    ).toEqual(expectedProgress(10));
  });

  it("supports regression to zero", () => {
    expect(
      calculateGoalPercentageProgress(
        startingConfiguration,
        percentageState(0),
      ),
    ).toEqual(expectedProgress(0));
  });

  it("supports starting at complete progress", () => {
    expect(
      calculateGoalPercentageProgress(
        {
          ...configuration,
          startingPercentage: 10000,
        },
        percentageState(10000),
      ),
    ).toEqual(expectedProgress(100, true));
  });

  it("supports regression after reaching the target", () => {
    expect(
      calculateGoalPercentageProgress(
        startingConfiguration,
        percentageState(10000),
      ),
    ).toEqual(expectedProgress(100, true));

    expect(
      calculateGoalPercentageProgress(
        startingConfiguration,
        percentageState(9999),
      ),
    ).toEqual(expectedProgress(99.99));
  });

  it("calculates progress independently of the starting value", () => {
    for (const startingPercentage of [
      0,
      2500,
      5000,
      7500,
      10000,
    ]) {
      expect(
        calculateGoalPercentageProgress(
          {
            ...configuration,
            startingPercentage,
          },
          percentageState(5000),
        ),
      ).toEqual(expectedProgress(50));
    }
  });
});

/* =========================================================
   Configuration validation
   ========================================================= */

describe("percentage configuration validation", () => {
  it.each([
    null,
    undefined,
    {},
    [],
    "percentage",
    { type: "completion" },
    { type: "numerical" },
    { type: "percentage" },
    {
      ...configuration,
      startingPercentage: -1,
    },
    {
      ...configuration,
      startingPercentage: 10001,
    },
    {
      ...configuration,
      startingPercentage: 1.5,
    },
    {
      ...configuration,
      startingPercentage: NaN,
    },
    {
      ...configuration,
      startingPercentage: Infinity,
    },
    {
      ...configuration,
      startingPercentage: -Infinity,
    },
    {
      ...configuration,
      startingPercentage: "2500",
    },
    {
      ...configuration,
      startingPercentage: null,
    },
    {
      ...configuration,
      startingPercentage: undefined,
    },
    {
      ...configuration,
      unexpectedField: true,
    },
  ])("rejects invalid configuration %#", (input) => {
    expect(
      calculateGoalPercentageProgress(
        input,
        percentageState(5000),
      ),
    ).toEqual(
      expectedInvalid("invalid_configuration"),
    );
  });

  it("validates configuration before state", () => {
    expect(
      calculateGoalPercentageProgress(null, null),
    ).toEqual(
      expectedInvalid("invalid_configuration"),
    );
  });
});

/* =========================================================
   State validation
   ========================================================= */

describe("percentage state validation", () => {
  it.each([
    null,
    undefined,
    {},
    [],
    5000,
    "5000",
    { type: "percentage" },
    percentageState(-1),
    percentageState(10001),
    percentageState(1.5),
    percentageState(NaN),
    percentageState(Infinity),
    percentageState(-Infinity),
    percentageState(Number.MAX_SAFE_INTEGER),
    percentageState(Number.MAX_SAFE_INTEGER + 1),
    {
      type: "percentage",
      currentPercentage: "5000",
    },
    {
      type: "percentage",
      currentPercentage: null,
    },
    {
      type: "percentage",
      currentPercentage: undefined,
    },
    {
      type: "percentage",
      currentPercentage: true,
    },
    {
      type: "completion",
      isComplete: true,
    },
    {
      type: "numerical",
      mode: "increase",
      currentValue: 5000,
    },
    {
      ...percentageState(5000),
      unexpectedField: true,
    },
  ])("rejects invalid state %#", (input) => {
    expect(
      calculateGoalPercentageProgress(
        configuration,
        input,
      ),
    ).toEqual(
      expectedInvalid("invalid_measurement_state"),
    );
  });
});

/* =========================================================
   Initialization integration
   ========================================================= */

describe("percentage initialization integration", () => {
  it.each([
    [0, 0, false],
    [1, 0.01, false],
    [2500, 25, false],
    [5000, 50, false],
    [9999, 99.99, false],
    [10000, 100, true],
  ] as const)(
    "preserves initialized progress of %s basis points",
    (
      startingPercentage,
      percentage,
      targetReached,
    ) => {
      const initialConfiguration = {
        ...configuration,
        startingPercentage,
      };

      const initialization =
        initializeGoalMeasurement(
          initialConfiguration,
        );

      expect(initialization.status).toBe("success");

      if (initialization.status !== "success") {
        throw new Error(
          "Expected successful initialization.",
        );
      }

      expect(
        calculateGoalPercentageProgress(
          initialConfiguration,
          initialization.state,
        ),
      ).toEqual(
        expectedProgress(
          percentage,
          targetReached,
        ),
      );
    },
  );
});

/* =========================================================
   Exhaustive basis-point verification
   ========================================================= */

describe("percentage exhaustive precision verification", () => {
  it("correctly calculates every supported basis-point value", () => {
    for (
      let basisPoints = 0;
      basisPoints <= 10000;
      basisPoints += 1
    ) {
      const result =
        calculateGoalPercentageProgress(
          configuration,
          percentageState(basisPoints),
        );

      expect(result).toEqual(
        expectedProgress(
          basisPoints / 100,
          basisPoints === 10000,
        ),
      );
    }
  });

  it("produces strictly increasing progress across the supported range", () => {
    let previousPercentage = -1;

    for (
      let basisPoints = 0;
      basisPoints <= 10000;
      basisPoints += 1
    ) {
      const result =
        calculateGoalPercentageProgress(
          configuration,
          percentageState(basisPoints),
        );

      if (
        result.status !== "available" ||
        result.rawPercentage === null
      ) {
        throw new Error(
          `Expected available progress at ${basisPoints}.`,
        );
      }

      expect(
        result.rawPercentage,
      ).toBeGreaterThan(previousPercentage);

      previousPercentage = result.rawPercentage;
    }
  });
});

/* =========================================================
   Purity and immutability
   ========================================================= */

describe("percentage calculation purity", () => {
  it("accepts frozen inputs without mutation", () => {
    const frozenConfiguration = Object.freeze({
      ...configuration,
      startingPercentage: 2500,
    });

    const frozenState = Object.freeze(
      percentageState(5000),
    );

    const originalConfiguration = {
      ...frozenConfiguration,
    };

    const originalState = {
      ...frozenState,
    };

    expect(
      calculateGoalPercentageProgress(
        frozenConfiguration,
        frozenState,
      ),
    ).toEqual(expectedProgress(50));

    expect(frozenConfiguration).toEqual(
      originalConfiguration,
    );

    expect(frozenState).toEqual(originalState);
  });

  it("produces deterministic independent results", () => {
    const state = percentageState(3333);

    const first =
      calculateGoalPercentageProgress(
        configuration,
        state,
      );

    const second =
      calculateGoalPercentageProgress(
        configuration,
        state,
      );

    expect(second).toEqual(first);
    expect(second).not.toBe(first);
  });

  it("does not retain state between calculations", () => {
    for (const value of [
      10000,
      0,
      7500,
      2500,
      9999,
      10000,
    ]) {
      expect(
        calculateGoalPercentageProgress(
          configuration,
          percentageState(value),
        ),
      ).toEqual(
        expectedProgress(
          value / 100,
          value === 10000,
        ),
      );
    }
  });
});