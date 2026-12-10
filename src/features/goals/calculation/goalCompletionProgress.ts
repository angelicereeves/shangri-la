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
  createAvailableExactGoalProgress,
  createInvalidExactGoalProgress,
  toPublicGoalProgress,
  type GoalExactProgressResult,
} from "./goalExactProgress";

/* =========================================================
   Exact completion progress
   ========================================================= */

/**
 * Calculates exact binary completion progress without
 * modifying measurement state or goal lifecycle.
 */
export function calculateGoalCompletionExactProgress(
  configurationInput: unknown,
  stateInput: unknown,
): GoalExactProgressResult {
  const configurationResult =
    completionMeasurementConfigSchema.safeParse(
      configurationInput,
    );

  if (!configurationResult.success) {
    return createInvalidExactGoalProgress(
      "invalid_configuration",
    );
  }

  const stateResult =
    completionMeasurementStateSchema.safeParse(
      stateInput,
    );

  if (!stateResult.success) {
    return createInvalidExactGoalProgress(
      "invalid_measurement_state",
    );
  }

  const { isComplete } = stateResult.data;

  return createAvailableExactGoalProgress(
    isComplete
      ? GOAL_ONE_RATIO
      : GOAL_ZERO_RATIO,

    isComplete,

    false,
  );
}

/* =========================================================
   Public completion progress
   ========================================================= */

export function calculateGoalCompletionProgress(
  configurationInput: unknown,
  stateInput: unknown,
): GoalProgressResult {
  return toPublicGoalProgress(
    calculateGoalCompletionExactProgress(
      configurationInput,
      stateInput,
    ),
  );
}