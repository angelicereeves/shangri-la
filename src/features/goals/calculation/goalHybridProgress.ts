import type {
  GoalProgressResult,
} from "@/types/goalMeasurement";

import {
  hybridMeasurementConfigSchema,
} from "@/lib/validation/goalMeasurement";

import {
  hybridMeasurementStateSchema,
} from "@/lib/validation/goalMeasurementState";

import {
  checkGoalMeasurementCompatibility,
} from "@/lib/validation/goalMeasurementCompatibility";

import {
  calculateGoalMilestoneExactProgress,
} from "./goalMilestoneProgress";

import {
  calculateGoalNumericalExactProgress,
} from "./goalNumericalProgress";

import {
  calculateGoalPercentageExactProgress,
} from "./goalPercentageProgress";

import {
  createGoalExactRatioFromIntegers,
  clampGoalExactRatioToUnit,
  multiplyGoalExactRatios,
  addGoalExactRatios,
} from "./goalRatio";

import {
  createGoalProgressFromExactRatio,
  createInvalidGoalProgress,
  createUnavailableGoalProgress,
} from "./goalProgressResult";

/* =========================================================
   Constants
   ========================================================= */

const TOTAL_COMPONENT_WEIGHT = 10_000;

/* =========================================================
   Arithmetic error handling
   ========================================================= */

function arithmeticFailure(
  errorCode: string,
): GoalProgressResult {
  return createInvalidGoalProgress(
    errorCode === "arithmetic_overflow"
      ? "arithmetic_overflow"
      : "integrity_error",
  );
}

/* =========================================================
   Hybrid progress calculation
   ========================================================= */

/**
 * Calculates weighted progress across a milestone
 * component and a numerical or percentage component.
 *
 * Guarantees:
 *
 * - Strict configuration and state validation.
 * - Recursive component compatibility validation.
 * - Shared authoritative component calculations.
 * - Exact arithmetic throughout weighted aggregation.
 * - Independent component bounding.
 * - No compensation through component overachievement.
 * - Achievement requires both component targets.
 * - No redistribution of unavailable component weights.
 * - No mutation of caller-supplied objects.
 * - No persistence or lifecycle changes.
 */
export function calculateGoalHybridProgress(
  configurationInput: unknown,
  stateInput: unknown,
): GoalProgressResult {
  /* -------------------------------------------------------
     Configuration validation
     ------------------------------------------------------- */

  const configurationResult =
    hybridMeasurementConfigSchema.safeParse(
      configurationInput,
    );

  if (!configurationResult.success) {
    return createInvalidGoalProgress(
      "invalid_configuration",
    );
  }

  /* -------------------------------------------------------
     Measurement state validation
     ------------------------------------------------------- */

  const stateResult =
    hybridMeasurementStateSchema.safeParse(
      stateInput,
    );

  if (!stateResult.success) {
    return createInvalidGoalProgress(
      "invalid_measurement_state",
    );
  }

  const configuration = configurationResult.data;
  const state = stateResult.data;

  /* -------------------------------------------------------
     Component compatibility
     ------------------------------------------------------- */

  const compatibility =
    checkGoalMeasurementCompatibility(
      configuration,
      state,
    );

  if (!compatibility.compatible) {
    return createInvalidGoalProgress(
      "incompatible_measurement",
    );
  }

  /* -------------------------------------------------------
     Exact milestone progress
     ------------------------------------------------------- */

  const milestoneProgress =
    calculateGoalMilestoneExactProgress(
      configuration.milestoneComponent,
      state.milestoneComponent,
    );

  if (milestoneProgress.status === "invalid") {
    return createInvalidGoalProgress(
      milestoneProgress.errorCode,
    );
  }

  if (milestoneProgress.status === "unavailable") {
    return createUnavailableGoalProgress(
      "missing_component",
    );
  }

  /* -------------------------------------------------------
     Exact secondary progress
     ------------------------------------------------------- */

  const secondaryProgress =
    configuration.secondaryComponent.type === "numerical"
      ? calculateGoalNumericalExactProgress(
          configuration.secondaryComponent,
          state.secondaryComponent,
        )
      : calculateGoalPercentageExactProgress(
          configuration.secondaryComponent,
          state.secondaryComponent,
        );

  if (secondaryProgress.status === "invalid") {
    return createInvalidGoalProgress(
      secondaryProgress.errorCode,
    );
  }

  if (secondaryProgress.status === "unavailable") {
    return createUnavailableGoalProgress(
      "missing_component",
    );
  }

  /* -------------------------------------------------------
     Exact component weights
     ------------------------------------------------------- */

  const milestoneWeight =
    createGoalExactRatioFromIntegers(
      configuration.milestoneWeight,
      TOTAL_COMPONENT_WEIGHT,
    );

  if (milestoneWeight.status === "error") {
    return arithmeticFailure(
      milestoneWeight.errorCode,
    );
  }

  const secondaryWeight =
    createGoalExactRatioFromIntegers(
      configuration.secondaryWeight,
      TOTAL_COMPONENT_WEIGHT,
    );

  if (secondaryWeight.status === "error") {
    return arithmeticFailure(
      secondaryWeight.errorCode,
    );
  }

  /* -------------------------------------------------------
     Independent component bounding
     ------------------------------------------------------- */

  const boundedMilestoneRatio =
    clampGoalExactRatioToUnit(
      milestoneProgress.ratio,
    );

  const boundedSecondaryRatio =
    clampGoalExactRatioToUnit(
      secondaryProgress.ratio,
    );

  /* -------------------------------------------------------
     Weighted milestone contribution
     ------------------------------------------------------- */

  const milestoneContribution =
    multiplyGoalExactRatios(
      boundedMilestoneRatio,
      milestoneWeight.value,
    );

  if (milestoneContribution.status === "error") {
    return arithmeticFailure(
      milestoneContribution.errorCode,
    );
  }

  /* -------------------------------------------------------
     Weighted secondary contribution
     ------------------------------------------------------- */

  const secondaryContribution =
    multiplyGoalExactRatios(
      boundedSecondaryRatio,
      secondaryWeight.value,
    );

  if (secondaryContribution.status === "error") {
    return arithmeticFailure(
      secondaryContribution.errorCode,
    );
  }

  /* -------------------------------------------------------
     Combined exact progress
     ------------------------------------------------------- */

  const combinedProgress =
    addGoalExactRatios(
      milestoneContribution.value,
      secondaryContribution.value,
    );

  if (combinedProgress.status === "error") {
    return arithmeticFailure(
      combinedProgress.errorCode,
    );
  }

  /* -------------------------------------------------------
     Authoritative target evaluation
     ------------------------------------------------------- */

  const targetReached =
    milestoneProgress.targetReached &&
    secondaryProgress.targetReached;

  /* -------------------------------------------------------
     Standardized public result
     ------------------------------------------------------- */

  return createGoalProgressFromExactRatio({
    ratio: combinedProgress.value,
    targetReached,
    targetExceeded: false,
  });
}