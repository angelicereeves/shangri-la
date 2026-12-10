import type {
  GoalProgressResult,
} from "@/types/goalMeasurement";

import {
  qualitativeMeasurementConfigSchema,
} from "@/lib/validation/goalMeasurement";

import {
  qualitativeMeasurementStateSchema,
} from "@/lib/validation/goalMeasurementState";

import {
  createGoalExactRatioFromIntegers,
} from "./goalRatio";

import {
  createAvailableExactGoalProgress,
  createNonDirectionalExactGoalProgress,
  createInvalidExactGoalProgress,
  createUnavailableExactGoalProgress,
  toPublicGoalProgress,
  type GoalGeneralExactProgressResult,
} from "./goalExactProgress";

/* =========================================================
   Exact qualitative progress
   ========================================================= */

/**
 * Calculates qualitative progress while preserving
 * nondirectional assessment semantics.
 *
 * No baseline, direction, percentage, or achievement
 * target is fabricated when information is absent.
 */
export function calculateGoalQualitativeExactProgress(
  configurationInput: unknown,
  stateInput: unknown,
): GoalGeneralExactProgressResult {
  const configurationResult =
    qualitativeMeasurementConfigSchema.safeParse(
      configurationInput,
    );

  if (!configurationResult.success) {
    return createInvalidExactGoalProgress(
      "invalid_configuration",
    );
  }

  const stateResult =
    qualitativeMeasurementStateSchema.safeParse(
      stateInput,
    );

  if (!stateResult.success) {
    return createInvalidExactGoalProgress(
      "invalid_measurement_state",
    );
  }

  const {
    initialAssessment,
    targetAssessment,
  } = configurationResult.data;

  const {
    currentAssessment,
  } = stateResult.data;

  /* ---------------------------------------------------------
     Missing assessment
     --------------------------------------------------------- */

  if (currentAssessment === null) {
    return createUnavailableExactGoalProgress(
      "no_assessment",
    );
  }

  /* ---------------------------------------------------------
     Assessment without an achievement target
     --------------------------------------------------------- */

  if (targetAssessment === undefined) {
    return createNonDirectionalExactGoalProgress(
      null,
      null,
    );
  }

  /* ---------------------------------------------------------
     Nondirectional target matching
     --------------------------------------------------------- */

  if (
    initialAssessment === undefined ||
    initialAssessment === targetAssessment
  ) {
    return createNonDirectionalExactGoalProgress(
      currentAssessment === targetAssessment,
      false,
    );
  }

  /* ---------------------------------------------------------
     Directional assessment calculation
     --------------------------------------------------------- */

  const isIncreasing =
    targetAssessment > initialAssessment;

  const numerator = isIncreasing
    ? currentAssessment - initialAssessment
    : initialAssessment - currentAssessment;

  const denominator = isIncreasing
    ? targetAssessment - initialAssessment
    : initialAssessment - targetAssessment;

  const targetReached = isIncreasing
    ? currentAssessment >= targetAssessment
    : currentAssessment <= targetAssessment;

  const targetExceeded = isIncreasing
    ? currentAssessment > targetAssessment
    : currentAssessment < targetAssessment;

  const ratio = createGoalExactRatioFromIntegers(
    numerator,
    denominator,
  );

  if (ratio.status === "error") {
    return createInvalidExactGoalProgress(
      ratio.errorCode === "arithmetic_overflow"
        ? "arithmetic_overflow"
        : "integrity_error",
    );
  }

  return createAvailableExactGoalProgress(
    ratio.value,
    targetReached,
    targetExceeded,
  );
}

/* =========================================================
   Public qualitative progress
   ========================================================= */

export function calculateGoalQualitativeProgress(
  configurationInput: unknown,
  stateInput: unknown,
): GoalProgressResult {
  return toPublicGoalProgress(
    calculateGoalQualitativeExactProgress(
      configurationInput,
      stateInput,
    ),
  );
}