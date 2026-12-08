import type {
  GoalProgressResult,
} from "@/types/goalMeasurement";

import {
  milestoneMeasurementConfigSchema,
} from "@/lib/validation/goalMeasurement";

import {
  milestoneMeasurementStateSchema,
} from "@/lib/validation/goalMeasurementState";

import {
  checkGoalMeasurementCompatibility,
} from "@/lib/validation/goalMeasurementCompatibility";

import {
  createGoalExactRatioFromIntegers,
} from "./goalRatio";

import {
  createAvailableExactGoalProgress,
  createInvalidExactGoalProgress,
  createUnavailableExactGoalProgress,
  toPublicGoalProgress,
  type GoalExactProgressResult,
} from "./goalExactProgress";

/* =========================================================
   Constants
   ========================================================= */

const TOTAL_MILESTONE_WEIGHT = 10_000;

/* =========================================================
   Milestone progress calculation
   ========================================================= */

/**
 * Calculates progress for equal-weight and custom-weight
 * milestone measurements.
 *
 * Equal-weight progress is determined by the proportion
 * of applicable milestones that have been completed.
 *
 * Custom-weight progress is determined by the combined
 * basis-point weight of completed milestones.
 *
 * Empty milestone collections have unavailable progress.
 *
 * This calculator operates exclusively on validated
 * aggregate measurement state. Allocation integrity and
 * milestone eligibility must be established upstream.
 *
 * Neither configuration nor measurement state is mutated.
 */
export function calculateGoalMilestoneExactProgress(
  configurationInput: unknown,
  stateInput: unknown,
): GoalExactProgressResult {
  /* -------------------------------------------------------
     Configuration validation
     ------------------------------------------------------- */

  const configurationResult =
    milestoneMeasurementConfigSchema.safeParse(
      configurationInput,
    );

  if (!configurationResult.success) {
    return createInvalidExactGoalProgress(
      "invalid_configuration",
    );
  }

  /* -------------------------------------------------------
     Measurement state validation
     ------------------------------------------------------- */

  const stateResult =
    milestoneMeasurementStateSchema.safeParse(
      stateInput,
    );

  if (!stateResult.success) {
    return createInvalidExactGoalProgress(
      "invalid_measurement_state",
    );
  }

  const configuration = configurationResult.data;
  const state = stateResult.data;

  /* -------------------------------------------------------
     Configuration and state compatibility
     ------------------------------------------------------- */

  const compatibility =
    checkGoalMeasurementCompatibility(
      configuration,
      state,
    );

  if (!compatibility.compatible) {
    return createInvalidExactGoalProgress(
      "incompatible_measurement",
    );
  }

  const {
    applicableMilestoneCount,
    completedMilestoneCount,
    completedWeight,
  } = state;

  /* -------------------------------------------------------
     Empty milestone collections
     ------------------------------------------------------- */

  if (applicableMilestoneCount === 0) {
    return createUnavailableExactGoalProgress(
      "no_applicable_milestones",
    );
  }

  /* -------------------------------------------------------
     Target evaluation
     ------------------------------------------------------- */

  const targetReached =
    completedMilestoneCount ===
    applicableMilestoneCount;

  /* -------------------------------------------------------
     Exact progress calculation
     ------------------------------------------------------- */

  let numerator: number;
  let denominator: number;

  switch (configuration.weightingMode) {
    case "equal": {
      numerator = completedMilestoneCount;
      denominator = applicableMilestoneCount;

      break;
    }

    case "custom": {
      /*
       * Compatibility validation guarantees that a
       * nonempty custom-weight collection has a weight.
       *
       * Retain a defensive guard rather than using a
       * non-null assertion.
       */
      if (completedWeight === null) {
        return createInvalidExactGoalProgress(
          "integrity_error",
        );
      }

      numerator = completedWeight;
      denominator = TOTAL_MILESTONE_WEIGHT;

      break;
    }
  }

  const ratioResult =
    createGoalExactRatioFromIntegers(
      numerator,
      denominator,
    );

  if (ratioResult.status === "error") {
    return createInvalidExactGoalProgress(
      ratioResult.errorCode === "arithmetic_overflow"
        ? "arithmetic_overflow"
        : "integrity_error",
    );
  }

  /* -------------------------------------------------------
     Standardized progress result
     ------------------------------------------------------- */

  return createAvailableExactGoalProgress(
    ratioResult.value,
    targetReached,
    false,
  );
}

/* =========================================================
   Public progress calculation
   ========================================================= */

/**
 * Converts exact measurement progress into the
 * standardized public result.
 */
export function calculateGoalMilestoneProgress(
  configurationInput: unknown,
  stateInput: unknown,
): GoalProgressResult {
  return toPublicGoalProgress(
    calculateGoalMilestoneExactProgress(
      configurationInput,
      stateInput,
    ),
  );
}
