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
  createGoalProgressFromExactRatio,
  createInvalidGoalProgress,
  createUnavailableGoalProgress,
} from "./goalProgressResult";

/* =========================================================
   Qualitative progress calculation
   ========================================================= */

/**
 * Calculates progress for a qualitative measurement.
 *
 * Supported semantics:
 *
 * - Increasing directional assessments.
 * - Decreasing directional assessments.
 * - Equal initial and target assessments.
 * - Target assessments without an initial assessment.
 * - Assessments without a target.
 * - Measurements without a current assessment.
 *
 * Guarantees:
 *
 * - Runtime validation of configuration and state.
 * - Exact directional ratio arithmetic.
 * - Achievement independent of percentage rounding.
 * - No fabricated direction or baseline.
 * - No fabricated assessment dates.
 * - No mutation of caller-supplied objects.
 * - No persistence or lifecycle changes.
 */
export function calculateGoalQualitativeProgress(
  configurationInput: unknown,
  stateInput: unknown,
): GoalProgressResult {
  /* -----------------------------------------------------
     Configuration validation
     ----------------------------------------------------- */

  const configurationResult =
    qualitativeMeasurementConfigSchema.safeParse(
      configurationInput,
    );

  if (!configurationResult.success) {
    return createInvalidGoalProgress(
      "invalid_configuration",
    );
  }

  /* -----------------------------------------------------
     Measurement state validation
     ----------------------------------------------------- */

  const stateResult =
    qualitativeMeasurementStateSchema.safeParse(
      stateInput,
    );

  if (!stateResult.success) {
    return createInvalidGoalProgress(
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

  /* -----------------------------------------------------
     Missing assessment
     ----------------------------------------------------- */

  if (currentAssessment === null) {
    return createUnavailableGoalProgress(
      "no_assessment",
    );
  }

  /* -----------------------------------------------------
     Assessment without an achievement target
     ----------------------------------------------------- */

  if (targetAssessment === undefined) {
    return createGoalProgressFromExactRatio({
      ratio: null,

      targetReached: null,

      targetExceeded: null,
    });
  }

  /* -----------------------------------------------------
     Nondirectional target matching
     ----------------------------------------------------- */

  if (
    initialAssessment === undefined ||
    initialAssessment === targetAssessment
  ) {
    return createGoalProgressFromExactRatio({
      ratio: null,

      targetReached:
        currentAssessment === targetAssessment,

      targetExceeded: false,
    });
  }

  /* -----------------------------------------------------
     Directional assessment calculation
     ----------------------------------------------------- */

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

  /* -----------------------------------------------------
     Exact ratio construction
     ----------------------------------------------------- */

  const ratio = createGoalExactRatioFromIntegers(
    numerator,
    denominator,
  );

  if (ratio.status === "error") {
    return createInvalidGoalProgress(
      ratio.errorCode === "arithmetic_overflow"
        ? "arithmetic_overflow"
        : "integrity_error",
    );
  }

  /* -----------------------------------------------------
     Public progress result
     ----------------------------------------------------- */

  return createGoalProgressFromExactRatio({
    ratio: ratio.value,

    targetReached,

    targetExceeded,
  });
}