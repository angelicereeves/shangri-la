import type {
  GoalProgressResult,
} from "@/types/goalMeasurement";

import {
  percentageMeasurementConfigSchema,
} from "@/lib/validation/goalMeasurement";

import {
  percentageMeasurementStateSchema,
} from "@/lib/validation/goalMeasurementState";

import {
  createGoalExactRatioFromIntegers,
} from "./goalRatio";

import {
  createAvailableExactGoalProgress,
  createInvalidExactGoalProgress,
  toPublicGoalProgress,
  type GoalExactProgressResult,
} from "./goalExactProgress";

/* =========================================================
   Percentage measurement constants
   ========================================================= */

const COMPLETE_BASIS_POINTS = 10_000;

/* =========================================================
   Percentage progress calculation
   ========================================================= */

/**
 * Calculates absolute progress for a percentage measurement.
 *
 * Percentage measurements are stored as integer basis points:
 *
 * - 0 basis points = 0%
 * - 100 basis points = 1%
 * - 10,000 basis points = 100%
 *
 * Guarantees:
 *
 * - Runtime validation of configuration and state.
 * - Exact ratio construction before public conversion.
 * - Preservation of fractional percentages.
 * - Achievement independent of floating-point rounding.
 * - Starting percentage is not subtracted from progress.
 * - No overachievement.
 * - No mutation of caller-supplied objects.
 * - No persistence or lifecycle changes.
 */
export function calculateGoalPercentageExactProgress(
  configurationInput: unknown,
  stateInput: unknown,
): GoalExactProgressResult {
  const configurationResult =
    percentageMeasurementConfigSchema.safeParse(
      configurationInput,
    );

  if (!configurationResult.success) {
    return createInvalidExactGoalProgress(
      "invalid_configuration",
    );
  }

  const stateResult =
    percentageMeasurementStateSchema.safeParse(
      stateInput,
    );

  if (!stateResult.success) {
    return createInvalidExactGoalProgress(
      "invalid_measurement_state",
    );
  }

  const { currentPercentage } = stateResult.data;

  const ratio = createGoalExactRatioFromIntegers(
    currentPercentage,
    COMPLETE_BASIS_POINTS,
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
    currentPercentage === COMPLETE_BASIS_POINTS,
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
export function calculateGoalPercentageProgress(
  configurationInput: unknown,
  stateInput: unknown,
): GoalProgressResult {
  return toPublicGoalProgress(
    calculateGoalPercentageExactProgress(
      configurationInput,
      stateInput,
    ),
  );
}
