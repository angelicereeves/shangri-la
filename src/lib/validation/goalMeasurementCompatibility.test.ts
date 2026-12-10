import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  GoalMeasurementConfig,
} from "@/types/goals";

import type {
  GoalMeasurementState,
} from "@/types/goalMeasurement";

import {
  checkGoalMeasurementCompatibility,
} from "./goalMeasurementCompatibility";

/* =========================================================
   Fixtures
   ========================================================= */

const completionConfig = {
  type: "completion",
} as const;

const completionState = {
  type: "completion",
  isComplete: false,
} as const;

const increaseConfig = {
  type: "numerical",
  mode: "increase",
  unit: "hours",
  decimalPlaces: 0,
  baseline: 0,
  target: 100,
} as const;

const increaseState = {
  type: "numerical",
  mode: "increase",
  currentValue: 25,
} as const;

const decreaseConfig = {
  ...increaseConfig,
  mode: "decrease",
  baseline: 100,
  target: 0,
} as const;

const decreaseState = {
  ...increaseState,
  mode: "decrease",
} as const;

const accumulateConfig = {
  type: "numerical",
  mode: "accumulate",
  unit: "hours",
  decimalPlaces: 0,
  startingValue: 0,
  target: 100,
} as const;

const accumulateState = {
  ...increaseState,
  mode: "accumulate",
} as const;

const rangeConfig = {
  type: "numerical",
  mode: "maintain_range",
  unit: "hours",
  decimalPlaces: 0,
  minimum: 7,
  maximum: 9,
  assessmentFrequency: "daily",
} as const;

const rangeState = {
  type: "numerical",
  mode: "maintain_range",
  latestObservation: null,
  latestObservationDateKey: null,
} as const;

const percentageConfig = {
  type: "percentage",
  startingPercentage: 0,
} as const;

const percentageState = {
  type: "percentage",
  currentPercentage: 2500,
} as const;

const milestoneConfig = {
  type: "milestone",
  weightingMode: "equal",
} as const;

const milestoneState = {
  type: "milestone",
  applicableMilestoneCount: 4,
  completedMilestoneCount: 1,
  completedWeight: null,
} as const;

const customMilestoneConfig = {
  ...milestoneConfig,
  weightingMode: "custom",
} as const;

const customMilestoneState = {
  ...milestoneState,
  completedWeight: 2500,
} as const;

const emptyMilestoneState = {
  ...milestoneState,
  applicableMilestoneCount: 0,
  completedMilestoneCount: 0,
} as const;

const qualitativeConfig = {
  type: "qualitative",
} as const;

const qualitativeState = {
  type: "qualitative",
  currentAssessment: null,
  latestAssessmentDateKey: null,
} as const;

const hybridConfig = {
  type: "hybrid",
  milestoneComponent: milestoneConfig,
  secondaryComponent: increaseConfig,
  milestoneWeight: 5000,
  secondaryWeight: 5000,
} as const;

const hybridState = {
  type: "hybrid",
  milestoneComponent: milestoneState,
  secondaryComponent: increaseState,
} as const;

/* =========================================================
   Compatible measurement pairs
   ========================================================= */

const compatiblePairs: {
  name: string;
  configuration: GoalMeasurementConfig;
  state: GoalMeasurementState;
}[] = [
  {
    name: "completion",
    configuration: completionConfig,
    state: completionState,
  },
  {
    name: "increase",
    configuration: increaseConfig,
    state: increaseState,
  },
  {
    name: "decrease",
    configuration: decreaseConfig,
    state: decreaseState,
  },
  {
    name: "accumulation",
    configuration: accumulateConfig,
    state: accumulateState,
  },
  {
    name: "maintain range",
    configuration: rangeConfig,
    state: rangeState,
  },
  {
    name: "percentage",
    configuration: percentageConfig,
    state: percentageState,
  },
  {
    name: "equal milestones",
    configuration: milestoneConfig,
    state: milestoneState,
  },
  {
    name: "custom milestones",
    configuration: customMilestoneConfig,
    state: customMilestoneState,
  },
  {
    name: "empty equal milestones",
    configuration: milestoneConfig,
    state: emptyMilestoneState,
  },
  {
    name: "empty custom milestones",
    configuration: customMilestoneConfig,
    state: emptyMilestoneState,
  },
  {
    name: "qualitative",
    configuration: qualitativeConfig,
    state: qualitativeState,
  },
  {
    name: "hybrid",
    configuration: hybridConfig,
    state: hybridState,
  },
];

describe("Compatible measurement configurations", () => {
  it.each(compatiblePairs)(
    "accepts $name",
    ({ configuration, state }) => {
      expect(
        checkGoalMeasurementCompatibility(
          configuration,
          state,
        ),
      ).toEqual({
        compatible: true,
      });
    },
  );
});

/* =========================================================
   Cross-type compatibility matrix
   ========================================================= */

const representativePairs = [
  {
    configuration: completionConfig,
    state: completionState,
  },
  {
    configuration: increaseConfig,
    state: increaseState,
  },
  {
    configuration: percentageConfig,
    state: percentageState,
  },
  {
    configuration: milestoneConfig,
    state: milestoneState,
  },
  {
    configuration: qualitativeConfig,
    state: qualitativeState,
  },
  {
    configuration: hybridConfig,
    state: hybridState,
  },
];

describe("Measurement type compatibility matrix", () => {
  for (const { configuration } of representativePairs) {
    for (const { state } of representativePairs) {
      if (configuration.type === state.type) {
        continue;
      }

      it(
        `rejects ${configuration.type} with ${state.type}`,
        () => {
          expect(
            checkGoalMeasurementCompatibility(
              configuration,
              state,
            ),
          ).toEqual({
            compatible: false,
            reason: "measurement_type_mismatch",
          });
        },
      );
    }
  }
});

/* =========================================================
   Numerical mode compatibility matrix
   ========================================================= */

const numericalPairs = [
  {
    configuration: increaseConfig,
    state: increaseState,
  },
  {
    configuration: decreaseConfig,
    state: decreaseState,
  },
  {
    configuration: accumulateConfig,
    state: accumulateState,
  },
  {
    configuration: rangeConfig,
    state: rangeState,
  },
];

describe("Numerical mode compatibility matrix", () => {
  for (const { configuration } of numericalPairs) {
    for (const { state } of numericalPairs) {
      if (configuration.mode === state.mode) {
        continue;
      }

      it(
        `rejects ${configuration.mode} with ${state.mode}`,
        () => {
          expect(
            checkGoalMeasurementCompatibility(
              configuration,
              state,
            ),
          ).toEqual({
            compatible: false,
            reason: "numerical_mode_mismatch",
          });
        },
      );
    }
  }
});

/* =========================================================
   Milestone weighting compatibility
   ========================================================= */

describe("Milestone weighting compatibility", () => {
  it("rejects custom weights for equal-weight goals", () => {
    expect(
      checkGoalMeasurementCompatibility(
        milestoneConfig,
        customMilestoneState,
      ),
    ).toEqual({
      compatible: false,
      reason: "milestone_weighting_mismatch",
    });
  });

  it("requires custom weights when milestones exist", () => {
    expect(
      checkGoalMeasurementCompatibility(
        customMilestoneConfig,
        milestoneState,
      ),
    ).toEqual({
      compatible: false,
      reason: "milestone_weighting_mismatch",
    });
  });

  it("supports zero completed custom weight", () => {
    expect(
      checkGoalMeasurementCompatibility(
        customMilestoneConfig,
        {
          ...customMilestoneState,
          completedMilestoneCount: 0,
          completedWeight: 0,
        },
      ),
    ).toEqual({
      compatible: true,
    });
  });

  it("supports fully completed custom weight", () => {
    expect(
      checkGoalMeasurementCompatibility(
        customMilestoneConfig,
        {
          ...customMilestoneState,
          completedMilestoneCount: 4,
          completedWeight: 10000,
        },
      ),
    ).toEqual({
      compatible: true,
    });
  });
});

/* =========================================================
   Hybrid component compatibility
   ========================================================= */

describe("Hybrid measurement compatibility", () => {
  it("supports percentage secondary components", () => {
    expect(
      checkGoalMeasurementCompatibility(
        {
          ...hybridConfig,
          secondaryComponent: percentageConfig,
        },
        {
          ...hybridState,
          secondaryComponent: percentageState,
        },
      ),
    ).toEqual({
      compatible: true,
    });
  });

  it("supports custom milestone components", () => {
    expect(
      checkGoalMeasurementCompatibility(
        {
          ...hybridConfig,
          milestoneComponent: customMilestoneConfig,
        },
        {
          ...hybridState,
          milestoneComponent: customMilestoneState,
        },
      ),
    ).toEqual({
      compatible: true,
    });
  });

  it("rejects mismatched milestone weighting", () => {
    expect(
      checkGoalMeasurementCompatibility(
        hybridConfig,
        {
          ...hybridState,
          milestoneComponent: customMilestoneState,
        },
      ),
    ).toEqual({
      compatible: false,
      reason: "milestone_weighting_mismatch",
    });
  });

  it("rejects mismatched secondary measurement types", () => {
    expect(
      checkGoalMeasurementCompatibility(
        hybridConfig,
        {
          ...hybridState,
          secondaryComponent: percentageState,
        },
      ),
    ).toEqual({
      compatible: false,
      reason: "secondary_component_mismatch",
    });
  });

  it("rejects mismatched secondary numerical modes", () => {
    expect(
      checkGoalMeasurementCompatibility(
        hybridConfig,
        {
          ...hybridState,
          secondaryComponent: decreaseState,
        },
      ),
    ).toEqual({
      compatible: false,
      reason: "secondary_component_mismatch",
    });
  });

  it("supports an empty milestone component", () => {
    expect(
      checkGoalMeasurementCompatibility(
        hybridConfig,
        {
          ...hybridState,
          milestoneComponent: emptyMilestoneState,
        },
      ),
    ).toEqual({
      compatible: true,
    });
  });

  it("does not mutate configuration or state", () => {
    const configuration =
      structuredClone(hybridConfig);

    const state =
      structuredClone(hybridState);

    const originalConfiguration =
      structuredClone(configuration);

    const originalState =
      structuredClone(state);

    checkGoalMeasurementCompatibility(
      configuration,
      state,
    );

    expect(configuration).toEqual(
      originalConfiguration,
    );

    expect(state).toEqual(originalState);
  });
});