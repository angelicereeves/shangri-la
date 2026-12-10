import { describe, expect, it } from "vitest";

import type {
  GoalMeasurementRevision,
} from "@/types/goalRevision";

import {
  createAllMeasurementConfigurations,
  createMeasurementRevision,
  createInitialMeasurementState,
} from "../testing/measurementCompatibilityFixtures";

import {
  checkGoalConversionCompatibility,
  checkGoalInheritanceCompatibility,
} from "./goalInheritanceCompatibility";

import {
  convertGoalScaledValue,
} from "./goalTransitionArithmetic";

import type {
  GoalTransitionRoundingMode,
} from "./goalTransitionArithmetic";

import {
  validateGoalTransitionSource,
} from "./goalTransitionSource";

import {
  deriveGoalMilestoneState,
} from "./goalMilestoneDerivation";

/* =========================================================
   Standalone conversion eligibility
   ========================================================= */

const configurations =
  createAllMeasurementConfigurations();

describe("defensive conversion eligibility", () => {
  it.each(configurations)(
    "enforces numerical conversion eligibility for %j",
    (configuration) => {
      const source = createMeasurementRevision({ configuration });

      const destination = createMeasurementRevision({ configuration, revision: 2 });

      const eligible =
        configuration.type === "numerical" ||
        (
          configuration.type === "hybrid" &&
          configuration.secondaryComponent.type === "numerical"
        );

      expect(
        checkGoalConversionCompatibility(
          source,
          destination,
        ),
      ).toEqual(
        eligible
          ? { compatible: true }
          : {
              compatible: false,
              reason: "unsupported_conversion_configuration",
            },
      );

      expect(
        checkGoalInheritanceCompatibility(
          source,
          destination,
        ),
      ).toEqual({
        compatible: true,
      });
    },
  );
});

/* =========================================================
   Runtime rounding mode validation
   ========================================================= */

describe("defensive rounding mode validation", () => {
  it.each([
    "",
    "floor",
    "ceil",
    "half_even",
    "round",
    null,
    undefined,
    123,
    {},
    [],
  ])(
    "rejects unsupported rounding mode %j",
    (roundingMode) => {
      expect(
        convertGoalScaledValue(
          10,
          1,
          1,
          roundingMode as GoalTransitionRoundingMode,
        ),
      ).toEqual({
        status: "error",
        errorCode: "invalid_rounding_mode",
      });
    },
  );
});

/* =========================================================
   Historical milestone source validation
   ========================================================= */

const milestoneConfigurations = configurations.filter(
  (configuration) =>
    configuration.type === "milestone" ||
    configuration.type === "hybrid",
);

describe("historical milestone allocation consistency", () => {
  it.each(milestoneConfigurations)(
    "rejects incorrect historical allocation counts for %j",
    (configuration) => {
      const source = createMeasurementRevision({ configuration });

      const destination = createMeasurementRevision({ configuration, revision: 2 });

      const state = createInitialMeasurementState(
        configuration,
        source.milestoneAllocation,
      );

      if (state.type === "milestone") {
        state.applicableMilestoneCount += 1;
      } else if (state.type === "hybrid") {
        state.milestoneComponent.applicableMilestoneCount += 1;
      } else {
        throw new Error("Expected milestone measurement state.");
      }

      expect(
        validateGoalTransitionSource(
          destination,
          1,
          source,
          state,
        ),
      ).toEqual({
        status: "error",
        errorCode: "incompatible_source_state",
      });
    },
  );
});

/* =========================================================
   Custom historical weight feasibility
   ========================================================= */

describe("historical custom milestone weight boundaries", () => {
  const configuration = configurations.find(
    (candidate) =>
      candidate.type === "milestone" &&
      candidate.weightingMode === "custom",
  );

  if (!configuration) {
    throw new Error("Custom milestone fixture not found.");
  }

  const allocation = {
    type: "custom",
    weights: [
      { milestoneId: "milestone-1", weight: 6000 },
      { milestoneId: "milestone-2", weight: 4000 },
    ],
  } as const;

  const createOverrides = (
    revision: number,
  ): Partial<GoalMeasurementRevision> => ({
    revision,
    milestoneAllocation: {
      type: "custom",
      weights: allocation.weights.map(
        (entry) => ({ ...entry }),
      ),
    },
  });

  it.each([
    4000,
    6000,
  ])(
    "accepts feasible completed weight %i",
    (completedWeight) => {
      const source = createMeasurementRevision({ configuration, ...createOverrides(1) });

      const destination = createMeasurementRevision({ configuration, ...createOverrides(2) });

      const result = validateGoalTransitionSource(
        destination,
        1,
        source,
        {
          type: "milestone",
          applicableMilestoneCount: 2,
          completedMilestoneCount: 1,
          completedWeight,
        },
      );

      expect(result.status).toBe("success");
    },
  );

  it.each([
    1,
    3999,
    6001,
    9999,
  ])(
    "rejects infeasible completed weight %i",
    (completedWeight) => {
      const source = createMeasurementRevision({ configuration, ...createOverrides(1) });

      const destination = createMeasurementRevision({ configuration, ...createOverrides(2) });

      expect(
        validateGoalTransitionSource(
          destination,
          1,
          source,
          {
            type: "milestone",
            applicableMilestoneCount: 2,
            completedMilestoneCount: 1,
            completedWeight,
          },
        ),
      ).toEqual({
        status: "error",
        errorCode: "incompatible_source_state",
      });
    },
  );
});

/* =========================================================
   Empty historical milestone allocations
   ========================================================= */

describe("empty historical milestone allocation boundaries", () => {
  it.each([
    {
      type: "equal",
      applicableMilestoneIds: [],
    },
    {
      type: "custom",
      weights: [],
    },
  ])(
    "preserves unavailable progress for %j",
    (allocation) => {
      expect(
        deriveGoalMilestoneState(allocation, []),
      ).toEqual({
        status: "success",
        state: {
          type: "milestone",
          applicableMilestoneCount: 0,
          completedMilestoneCount: 0,
          completedWeight: null,
        },
      });
    },
  );
});
