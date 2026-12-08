import type {
  GoalProgressResult,
} from "@/types/goalMeasurement";

import {
  completionMeasurementConfigSchema,
} from "@/lib/validation/goalMeasurement";

import {
  completionMeasurementStateSchema,
} from "@/lib/validation/goalMeasurementState";

import {
  GOAL_ONE_RATIO,
  GOAL_ZERO_RATIO,
} from "./goalRatio";

import {
  createGoalProgressFromExactRatio,
  createInvalidGoalProgress,
} from "./goalProgressResult";

/* =========================================================
   Completion progress calculation
   ========================================================= */

/**
 * Calculates progress for a binary completion measurement.
 *
 * Guarantees:
 *
 * - Runtime validation of configuration and state.
 * - Exact zero or complete progress.
 * - Achievement derived directly from completion state.
 * - No overachievement.
 * - No mutation of caller-supplied objects.
 * - No persistence or lifecycle changes.
 */
export function calculateGoalCompletionProgress(
  configurationInput: unknown,
  stateInput: unknown,
): GoalProgressResult {
  const configurationResult =
    completionMeasurementConfigSchema.safeParse(
      configurationInput,
    );

  if (!configurationResult.success) {
    return createInvalidGoalProgress(
      "invalid_configuration",
    );
  }

  const stateResult =
    completionMeasurementStateSchema.safeParse(
      stateInput,
    );

  if (!stateResult.success) {
    return createInvalidGoalProgress(
      "invalid_measurement_state",
    );
  }

  const { isComplete } = stateResult.data;

  return createGoalProgressFromExactRatio({
    ratio: isComplete
      ? GOAL_ONE_RATIO
      : GOAL_ZERO_RATIO,

    targetReached: isComplete,

    targetExceeded: false,
  });
}