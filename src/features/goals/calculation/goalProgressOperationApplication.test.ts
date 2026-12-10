import { describe, expect, it } from "vitest";

import {
  applyGoalProgressOperation,
} from "./goalProgressOperationApplication";

import {
  createCompletionConfiguration,
  createIncreaseConfiguration,
  createDecreaseConfiguration,
  createAccumulationConfiguration,
  createMaintainRangeConfiguration,
  createPercentageConfiguration,
  createQualitativeConfiguration,
  createEqualMilestoneConfiguration,
  createHybridPercentageConfiguration,
  createHybridAccumulationConfiguration,
} from "../testing/measurementCompatibilityFixtures";

const DATE = "2026-12-08";
const MAXIMUM_VALUE = 1_000_000_000_000;

function apply(
  configuration: unknown,
  state: unknown,
  operation: unknown,
  effectiveDateKey: unknown = DATE,
) {
  return applyGoalProgressOperation({
    configuration,
    state,
    operation,
    effectiveDateKey,
  });
}

function numericalState(
  mode: string,
  currentValue: number,
) {
  return {
    type: "numerical",
    mode,
    currentValue,
  };
}

function accumulationState(currentValue: number) {
  return numericalState("accumulate", currentValue);
}

function percentageState(currentPercentage: number) {
  return {
    type: "percentage",
    currentPercentage,
  };
}

const milestoneState = {
  type: "milestone",
  applicableMilestoneCount: 3,
  completedMilestoneCount: 1,
  completedWeight: null,
};

/* =========================================================
   Absolute numerical operations
   ========================================================= */

describe("absolute numerical operations", () => {
  it.each([
    {
      configuration: createIncreaseConfiguration(),
      mode: "increase",
    },
    {
      configuration: createDecreaseConfiguration(),
      mode: "decrease",
    },
    {
      configuration: createAccumulationConfiguration(),
      mode: "accumulate",
    },
  ])("replaces a $mode numerical value", ({
    configuration,
    mode,
  }) => {
    expect(
      apply(
        configuration,
        numericalState(mode, 25),
        { type: "set_value", value: 150 },
      ),
    ).toEqual({
      status: "success",
      state: numericalState(mode, 150),
    });
  });

  it.each([
    -MAXIMUM_VALUE,
    -100,
    0,
    100,
    MAXIMUM_VALUE,
  ])("preserves valid numerical value %s", (value) => {
    expect(
      apply(
        createIncreaseConfiguration(),
        numericalState("increase", 25),
        { type: "set_value", value },
      ),
    ).toEqual({
      status: "success",
      state: numericalState("increase", value),
    });
  });

  it("normalizes negative zero", () => {
    expect(
      apply(
        createAccumulationConfiguration(),
        accumulationState(25),
        { type: "set_value", value: -0 },
      ),
    ).toEqual({
      status: "success",
      state: accumulationState(0),
    });
  });
});

/* =========================================================
   Accumulation operations
   ========================================================= */

describe("accumulation operations", () => {
  it.each([
    [0, 25, 25],
    [100, 25, 125],
    [999_999_999_999, 1, MAXIMUM_VALUE],
  ])("adds %s and %s exactly", (currentValue, amount, expected) => {
    expect(
      apply(
        createAccumulationConfiguration(),
        accumulationState(currentValue),
        { type: "add_contribution", amount },
      ),
    ).toEqual({
      status: "success",
      state: accumulationState(expected),
    });
  });

  it.each([
    [100, 25, 75],
    [100, 100, 0],
    [MAXIMUM_VALUE, 1, 999_999_999_999],
  ])("subtracts %s minus %s exactly", (currentValue, amount, expected) => {
    expect(
      apply(
        createAccumulationConfiguration(),
        accumulationState(currentValue),
        { type: "subtract_contribution", amount },
      ),
    ).toEqual({
      status: "success",
      state: accumulationState(expected),
    });
  });

  it("rejects arithmetic overflow", () => {
    expect(
      apply(
        createAccumulationConfiguration(),
        accumulationState(MAXIMUM_VALUE),
        { type: "add_contribution", amount: 1 },
      ),
    ).toEqual({
      status: "error",
      errorCode: "arithmetic_failure",
      arithmeticErrorCode: "arithmetic_overflow",
    });
  });

  it("rejects subtraction below zero", () => {
    expect(
      apply(
        createAccumulationConfiguration(),
        accumulationState(25),
        { type: "subtract_contribution", amount: 26 },
      ),
    ).toEqual({
      status: "error",
      errorCode: "arithmetic_failure",
      arithmeticErrorCode: "negative_total",
    });
  });

  it("rejects negative absolute accumulation", () => {
    expect(
      apply(
        createAccumulationConfiguration(),
        accumulationState(25),
        { type: "set_value", value: -1 },
      ),
    ).toEqual({
      status: "error",
      errorCode: "incompatible_operation",
      compatibilityReason: "negative_accumulation_value",
    });
  });
});

/* =========================================================
   Percentage operations
   ========================================================= */

describe("percentage operations", () => {
  it.each([0, 1, 2500, 5000, 9999, 10000])(
    "replaces percentage with %s basis points",
    (percentage) => {
      expect(
        apply(
          createPercentageConfiguration(),
          percentageState(5000),
          { type: "set_percentage", percentage },
        ),
      ).toEqual({
        status: "success",
        state: percentageState(percentage),
      });
    },
  );
});

/* =========================================================
   Qualitative operations
   ========================================================= */

describe("qualitative operations", () => {
  it.each([1, 2, 3, 4, 5])(
    "records assessment %s",
    (assessment) => {
      expect(
        apply(
          createQualitativeConfiguration(),
          {
            type: "qualitative",
            currentAssessment: null,
            latestAssessmentDateKey: null,
          },
          { type: "record_assessment", assessment },
        ),
      ).toEqual({
        status: "success",
        state: {
          type: "qualitative",
          currentAssessment: assessment,
          latestAssessmentDateKey: DATE,
        },
      });
    },
  );
});

/* =========================================================
   Maintain-range operations
   ========================================================= */

describe("maintain-range operations", () => {
  it.each([
    -MAXIMUM_VALUE,
    -100,
    0,
    100,
    MAXIMUM_VALUE,
  ])("records observation %s without clamping", (value) => {
    expect(
      apply(
        createMaintainRangeConfiguration(),
        {
          type: "numerical",
          mode: "maintain_range",
          latestObservation: null,
          latestObservationDateKey: null,
        },
        {
          type: "record_observation",
          value,
          assessmentSlotKey: DATE,
        },
      ),
    ).toEqual({
      status: "success",
      state: {
        type: "numerical",
        mode: "maintain_range",
        latestObservation: value,
        latestObservationDateKey: DATE,
      },
    });
  });
});

/* =========================================================
   Hybrid operations
   ========================================================= */

describe("hybrid operations", () => {
  it("updates percentage without changing milestones", () => {
    expect(
      apply(
        createHybridPercentageConfiguration(),
        {
          type: "hybrid",
          milestoneComponent: milestoneState,
          secondaryComponent: percentageState(2500),
        },
        { type: "set_percentage", percentage: 7500 },
      ),
    ).toEqual({
      status: "success",
      state: {
        type: "hybrid",
        milestoneComponent: milestoneState,
        secondaryComponent: percentageState(7500),
      },
    });
  });

  it.each([
    {
      operation: { type: "set_value", value: 200 },
      expected: 200,
    },
    {
      operation: { type: "add_contribution", amount: 25 },
      expected: 125,
    },
    {
      operation: { type: "subtract_contribution", amount: 25 },
      expected: 75,
    },
  ])("updates hybrid accumulation independently %#", ({
    operation,
    expected,
  }) => {
    expect(
      apply(
        createHybridAccumulationConfiguration(),
        {
          type: "hybrid",
          milestoneComponent: milestoneState,
          secondaryComponent: accumulationState(100),
        },
        operation,
      ),
    ).toEqual({
      status: "success",
      state: {
        type: "hybrid",
        milestoneComponent: milestoneState,
        secondaryComponent: accumulationState(expected),
      },
    });
  });

  it("propagates hybrid arithmetic failures", () => {
    expect(
      apply(
        createHybridAccumulationConfiguration(),
        {
          type: "hybrid",
          milestoneComponent: milestoneState,
          secondaryComponent: accumulationState(25),
        },
        { type: "subtract_contribution", amount: 26 },
      ),
    ).toEqual({
      status: "error",
      errorCode: "arithmetic_failure",
      arithmeticErrorCode: "negative_total",
    });
  });
});

/* =========================================================
   Runtime validation
   ========================================================= */

describe("runtime validation", () => {
  it("rejects invalid configurations", () => {
    expect(
      apply(
        null,
        percentageState(100),
        { type: "set_percentage", percentage: 200 },
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_configuration",
    });
  });

  it("rejects invalid states", () => {
    expect(
      apply(
        createPercentageConfiguration(),
        percentageState(10001),
        { type: "set_percentage", percentage: 200 },
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_state",
    });
  });

  it.each([
    null,
    {},
    { type: "unknown" },
    { type: "set_percentage", percentage: -1 },
    { type: "set_percentage", percentage: 10001 },
    { type: "set_percentage", percentage: 1.5 },
    { type: "set_percentage", percentage: NaN },
    { type: "set_percentage", percentage: Infinity },
    { type: "add_contribution", amount: 0 },
    { type: "add_contribution", amount: -1 },
    { type: "subtract_contribution", amount: 0 },
    { type: "set_value", value: MAXIMUM_VALUE + 1 },
    { type: "record_assessment", assessment: 6 },
    { type: "record_observation", value: 25 },
    {
      type: "set_percentage",
      percentage: 100,
      unexpected: true,
    },
  ])("rejects malformed operation %#", (operation) => {
    expect(
      apply(
        createPercentageConfiguration(),
        percentageState(100),
        operation,
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_operation",
    });
  });

  it.each([
    null,
    "",
    "invalid",
    "2026-13-01",
    "2026-02-30",
    "2026-12-08T12:00:00Z",
  ])("rejects invalid effective date %s", (date) => {
    expect(
      apply(
        createPercentageConfiguration(),
        percentageState(100),
        { type: "set_percentage", percentage: 200 },
        date,
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_effective_date",
    });
  });

  it("rejects incompatible measurement states", () => {
    expect(
      apply(
        createPercentageConfiguration(),
        accumulationState(100),
        { type: "set_percentage", percentage: 200 },
      ),
    ).toEqual({
      status: "error",
      errorCode: "incompatible_state",
    });
  });
});

/* =========================================================
   Compatibility enforcement
   ========================================================= */

describe("compatibility enforcement", () => {
  it("rejects ordinary completion operations", () => {
    expect(
      apply(
        createCompletionConfiguration(),
        { type: "completion", isComplete: false },
        { type: "set_percentage", percentage: 10000 },
      ),
    ).toEqual({
      status: "error",
      errorCode: "incompatible_operation",
      compatibilityReason:
        "measurement_requires_lifecycle_operation",
    });
  });

  it("rejects ordinary milestone operations", () => {
    expect(
      apply(
        createEqualMilestoneConfiguration(),
        milestoneState,
        { type: "set_percentage", percentage: 10000 },
      ),
    ).toEqual({
      status: "error",
      errorCode: "incompatible_operation",
      compatibilityReason:
        "measurement_requires_milestone_operation",
    });
  });

  it("rejects contributions to percentage measurements", () => {
    expect(
      apply(
        createPercentageConfiguration(),
        percentageState(100),
        { type: "add_contribution", amount: 25 },
      ),
    ).toEqual({
      status: "error",
      errorCode: "incompatible_operation",
      compatibilityReason: "incompatible_progress_operation",
    });
  });

  it("rejects mismatched numerical modes", () => {
    expect(
      apply(
        createIncreaseConfiguration(),
        numericalState("decrease", 100),
        { type: "set_value", value: 200 },
      ),
    ).toEqual({
      status: "error",
      errorCode: "incompatible_state",
    });
  });

  it("rejects contributions to directional measurements", () => {
    expect(
      apply(
        createIncreaseConfiguration(),
        numericalState("increase", 100),
        { type: "add_contribution", amount: 25 },
      ),
    ).toEqual({
      status: "error",
      errorCode: "incompatible_operation",
      compatibilityReason: "incompatible_progress_operation",
    });
  });
});

/* =========================================================
   Determinism and immutability
   ========================================================= */

describe("determinism and immutability", () => {
  it("supports frozen inputs and independent results", () => {
    const configuration = Object.freeze(
      createHybridPercentageConfiguration(),
    );

    const state = Object.freeze({
      type: "hybrid",
      milestoneComponent: Object.freeze({
        ...milestoneState,
      }),
      secondaryComponent: Object.freeze(
        percentageState(2500),
      ),
    });

    const operation = Object.freeze({
      type: "set_percentage",
      percentage: 7500,
    });

    const originalConfiguration = structuredClone(configuration);
    const originalState = structuredClone(state);
    const originalOperation = structuredClone(operation);

    const first = apply(configuration, state, operation);
    const second = apply(configuration, state, operation);

    expect(first).toEqual(second);
    expect(first).not.toBe(second);

    expect(configuration).toEqual(originalConfiguration);
    expect(state).toEqual(originalState);
    expect(operation).toEqual(originalOperation);

    if (
      first.status !== "success" ||
      second.status !== "success" ||
      first.state.type !== "hybrid" ||
      second.state.type !== "hybrid"
    ) {
      throw new Error("Expected successful hybrid results.");
    }

    expect(first.state).not.toBe(second.state);

    expect(first.state.milestoneComponent).not.toBe(
      second.state.milestoneComponent,
    );

    expect(first.state.secondaryComponent).not.toBe(
      second.state.secondaryComponent,
    );

    first.state.milestoneComponent.completedMilestoneCount = 2;

    expect(
      second.state.milestoneComponent.completedMilestoneCount,
    ).toBe(1);

    expect(
      state.milestoneComponent.completedMilestoneCount,
    ).toBe(1);
  });

  it("preserves input state when arithmetic fails", () => {
    const state = Object.freeze(accumulationState(25));

    expect(
      apply(
        createAccumulationConfiguration(),
        state,
        { type: "subtract_contribution", amount: 26 },
      ),
    ).toMatchObject({
      status: "error",
      arithmeticErrorCode: "negative_total",
    });

    expect(state).toEqual(accumulationState(25));
  });

  it("uses deterministic validation precedence", () => {
    expect(
      apply(null, null, null, null),
    ).toEqual({
      status: "error",
      errorCode: "invalid_configuration",
    });
  });
});

/* =========================================================
   Sequential operation integration
   ========================================================= */

describe("sequential accumulation operations", () => {
  it("applies consecutive contributions exactly", () => {
    const configuration = createAccumulationConfiguration();

    let state: unknown = accumulationState(0);

    for (let index = 0; index < 1000; index++) {
      const result = apply(
        configuration,
        state,
        { type: "add_contribution", amount: 1 },
      );

      if (result.status !== "success") {
        throw new Error("Unexpected operation failure.");
      }

      state = result.state;
    }

    expect(state).toEqual(accumulationState(1000));
  });

  it("supports mixed absolute and relative operations", () => {
    const configuration = createAccumulationConfiguration();

    const operations = [
      { type: "add_contribution", amount: 50 },
      { type: "subtract_contribution", amount: 25 },
      { type: "set_value", value: 500 },
      { type: "add_contribution", amount: 75 },
      { type: "subtract_contribution", amount: 100 },
    ];

    let state: unknown = accumulationState(100);

    for (const operation of operations) {
      const result = apply(configuration, state, operation);

      if (result.status !== "success") {
        throw new Error("Unexpected operation failure.");
      }

      state = result.state;
    }

    expect(state).toEqual(accumulationState(475));
  });

  it("preserves the last valid state after a failed operation", () => {
    const configuration = createAccumulationConfiguration();

    const first = apply(
      configuration,
      accumulationState(100),
      { type: "add_contribution", amount: 50 },
    );

    if (first.status !== "success") {
      throw new Error("Expected successful operation.");
    }

    const failed = apply(
      configuration,
      first.state,
      { type: "subtract_contribution", amount: 151 },
    );

    expect(failed).toMatchObject({
      status: "error",
      arithmeticErrorCode: "negative_total",
    });

    expect(first.state).toEqual(accumulationState(150));

    expect(
      apply(
        configuration,
        first.state,
        { type: "subtract_contribution", amount: 50 },
      ),
    ).toEqual({
      status: "success",
      state: accumulationState(100),
    });
  });
});

describe("sequential absolute operations", () => {
  it("supports increasing and decreasing percentages", () => {
    const configuration = createPercentageConfiguration();

    let state: unknown = percentageState(0);

    for (const percentage of [2500, 7500, 5000, 10000, 0]) {
      const result = apply(
        configuration,
        state,
        { type: "set_percentage", percentage },
      );

      if (result.status !== "success") {
        throw new Error("Unexpected operation failure.");
      }

      state = result.state;
    }

    expect(state).toEqual(percentageState(0));
  });

  it("replaces previous qualitative assessments", () => {
    const configuration = createQualitativeConfiguration();

    const first = apply(
      configuration,
      {
        type: "qualitative",
        currentAssessment: null,
        latestAssessmentDateKey: null,
      },
      { type: "record_assessment", assessment: 3 },
      "2026-12-01",
    );

    if (first.status !== "success") {
      throw new Error("Expected successful assessment.");
    }

    expect(
      apply(
        configuration,
        first.state,
        { type: "record_assessment", assessment: 5 },
        "2026-12-08",
      ),
    ).toEqual({
      status: "success",
      state: {
        type: "qualitative",
        currentAssessment: 5,
        latestAssessmentDateKey: "2026-12-08",
      },
    });
  });

  it("replaces previous maintain-range observations", () => {
    const configuration = createMaintainRangeConfiguration();

    const first = apply(
      configuration,
      {
        type: "numerical",
        mode: "maintain_range",
        latestObservation: null,
        latestObservationDateKey: null,
      },
      {
        type: "record_observation",
        value: 50,
        assessmentSlotKey: "2026-12-01",
      },
      "2026-12-01",
    );

    if (first.status !== "success") {
      throw new Error("Expected successful observation.");
    }

    expect(
      apply(
        configuration,
        first.state,
        {
          type: "record_observation",
          value: 75,
          assessmentSlotKey: "2026-12-08",
        },
        "2026-12-08",
      ),
    ).toEqual({
      status: "success",
      state: {
        type: "numerical",
        mode: "maintain_range",
        latestObservation: 75,
        latestObservationDateKey: "2026-12-08",
      },
    });
  });
});

describe("sequential hybrid operations", () => {
  it("preserves custom milestone progress across repeated operations", () => {
    const configuration = createHybridAccumulationConfiguration({
      milestoneComponent: {
        weightingMode: "custom",
      },
    });

    const customMilestoneState = {
      type: "milestone",
      applicableMilestoneCount: 2,
      completedMilestoneCount: 1,
      completedWeight: 6000,
    };

    let state: unknown = {
      type: "hybrid",
      milestoneComponent: customMilestoneState,
      secondaryComponent: accumulationState(0),
    };

    for (let index = 0; index < 100; index++) {
      const result = apply(
        configuration,
        state,
        { type: "add_contribution", amount: 10 },
      );

      if (result.status !== "success") {
        throw new Error("Unexpected hybrid operation failure.");
      }

      expect(result.state).toMatchObject({
        milestoneComponent: customMilestoneState,
      });

      state = result.state;
    }

    expect(state).toEqual({
      type: "hybrid",
      milestoneComponent: customMilestoneState,
      secondaryComponent: accumulationState(1000),
    });
  });

  it("produces identical results when a sequence is repeated", () => {
    const configuration = createAccumulationConfiguration();

    const operations = [
      { type: "add_contribution", amount: 100 },
      { type: "subtract_contribution", amount: 25 },
      { type: "set_value", value: 250 },
      { type: "add_contribution", amount: 50 },
    ];

    function executeSequence() {
      let state: unknown = accumulationState(0);

      for (const operation of operations) {
        const result = apply(configuration, state, operation);

        if (result.status !== "success") {
          throw new Error("Unexpected operation failure.");
        }

        state = result.state;
      }

      return state;
    }

    const first = executeSequence();
    const second = executeSequence();

    expect(first).toEqual(accumulationState(300));
    expect(first).toEqual(second);
    expect(first).not.toBe(second);
  });
});
