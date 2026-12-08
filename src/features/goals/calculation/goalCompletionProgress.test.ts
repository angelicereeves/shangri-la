import { describe, expect, it } from "vitest";

import {
  calculateGoalCompletionProgress,
} from "./goalCompletionProgress";

import {
  initializeGoalMeasurement,
} from "./goalMeasurementInitialization";

/* =========================================================
   Test fixtures
   ========================================================= */

const configuration = {
  type: "completion",
} as const;

const incompleteState = {
  type: "completion",
  isComplete: false,
} as const;

const completeState = {
  type: "completion",
  isComplete: true,
} as const;

function expectedProgress(isComplete: boolean) {
  return {
    status: "available",
    rawPercentage: isComplete ? 100 : 0,
    displayPercentage: isComplete ? 100 : 0,
    targetReached: isComplete,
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
   Completion calculation
   ========================================================= */

describe("completion progress calculation", () => {
  it("reports zero progress for incomplete measurements", () => {
    expect(
      calculateGoalCompletionProgress(
        configuration,
        incompleteState,
      ),
    ).toEqual(expectedProgress(false));
  });

  it("reports complete progress for completed measurements", () => {
    expect(
      calculateGoalCompletionProgress(
        configuration,
        completeState,
      ),
    ).toEqual(expectedProgress(true));
  });

  it("never reports overachievement", () => {
    for (const state of [
      incompleteState,
      completeState,
    ]) {
      const result =
        calculateGoalCompletionProgress(
          configuration,
          state,
        );

      expect(result.status).toBe("available");
      expect(result.targetExceeded).toBe(false);
    }
  });

  it("supports returning to an incomplete state", () => {
    expect(
      calculateGoalCompletionProgress(
        configuration,
        completeState,
      ),
    ).toEqual(expectedProgress(true));

    expect(
      calculateGoalCompletionProgress(
        configuration,
        incompleteState,
      ),
    ).toEqual(expectedProgress(false));
  });

  it("normalizes zero progress", () => {
    const result =
      calculateGoalCompletionProgress(
        configuration,
        incompleteState,
      );

    expect(
      Object.is(result.rawPercentage, -0),
    ).toBe(false);

    expect(
      Object.is(result.displayPercentage, -0),
    ).toBe(false);
  });
});

/* =========================================================
   Configuration validation
   ========================================================= */

describe("completion configuration validation", () => {
  it.each([
    null,
    undefined,
    {},
    [],
    "completion",
    { type: "percentage" },
    { type: "numerical" },
    { type: "milestone" },
    { type: "qualitative" },
    { type: "hybrid" },
    {
      type: "completion",
      unexpectedField: true,
    },
  ])("rejects invalid configuration %#", (input) => {
    expect(
      calculateGoalCompletionProgress(
        input,
        incompleteState,
      ),
    ).toEqual(
      expectedInvalid("invalid_configuration"),
    );
  });

  it("validates configuration before state", () => {
    expect(
      calculateGoalCompletionProgress(null, null),
    ).toEqual(
      expectedInvalid("invalid_configuration"),
    );
  });
});

/* =========================================================
   State validation
   ========================================================= */

describe("completion state validation", () => {
  it.each([
    null,
    undefined,
    {},
    [],
    true,
    false,
    { type: "completion" },
    {
      type: "completion",
      isComplete: null,
    },
    {
      type: "completion",
      isComplete: undefined,
    },
    {
      type: "completion",
      isComplete: 1,
    },
    {
      type: "completion",
      isComplete: 0,
    },
    {
      type: "completion",
      isComplete: "true",
    },
    {
      type: "completion",
      isComplete: "false",
    },
    {
      type: "percentage",
      currentPercentage: 10_000,
    },
    {
      ...completeState,
      unexpectedField: true,
    },
  ])("rejects invalid state %#", (input) => {
    expect(
      calculateGoalCompletionProgress(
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

describe("completion initialization integration", () => {
  it("reports zero progress for newly initialized measurements", () => {
    const initialization =
      initializeGoalMeasurement(configuration);

    expect(initialization.status).toBe("success");

    if (initialization.status !== "success") {
      throw new Error(
        "Expected successful initialization.",
      );
    }

    expect(
      calculateGoalCompletionProgress(
        configuration,
        initialization.state,
      ),
    ).toEqual(expectedProgress(false));
  });
});

/* =========================================================
   Purity and immutability
   ========================================================= */

describe("completion calculation purity", () => {
  it("accepts frozen inputs without mutation", () => {
    const frozenConfiguration = Object.freeze({
      ...configuration,
    });

    const frozenState = Object.freeze({
      ...completeState,
    });

    expect(
      calculateGoalCompletionProgress(
        frozenConfiguration,
        frozenState,
      ),
    ).toEqual(expectedProgress(true));

    expect(frozenConfiguration).toEqual(
      configuration,
    );

    expect(frozenState).toEqual(completeState);
  });

  it("produces deterministic independent results", () => {
    const first =
      calculateGoalCompletionProgress(
        configuration,
        completeState,
      );

    const second =
      calculateGoalCompletionProgress(
        configuration,
        completeState,
      );

    expect(second).toEqual(first);
    expect(second).not.toBe(first);
  });

  it("does not retain state between calculations", () => {
    const states = [
      incompleteState,
      completeState,
      incompleteState,
      completeState,
    ];

    for (const state of states) {
      expect(
        calculateGoalCompletionProgress(
          configuration,
          state,
        ),
      ).toEqual(
        expectedProgress(state.isComplete),
      );
    }
  });
});