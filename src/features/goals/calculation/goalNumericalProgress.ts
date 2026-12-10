import type {
  DirectionalNumericalMeasurementConfig,
} from "@/types/goals";

import type {
  DirectionalNumericalMeasurementState,
  GoalProgressResult,
} from "@/types/goalMeasurement";

import {
  directionalNumericalMeasurementConfigSchema,
} from "@/lib/validation/goalMeasurement";

import {
  directionalNumericalMeasurementStateSchema,
} from "@/lib/validation/goalMeasurementState";

import {
  checkGoalMeasurementCompatibility,
} from "@/lib/validation/goalMeasurementCompatibility";

import {
  createGoalExactRatio,
} from "./goalRatio";

import {
  createAvailableExactGoalProgress,
  createInvalidExactGoalProgress,
  toPublicGoalProgress,
  type GoalExactProgressResult,
} from "./goalExactProgress";

/* =========================================================
   Internal numerical calculation
   ========================================================= */

function calculateValidatedNumericalProgress(
  configuration: DirectionalNumericalMeasurementConfig,
  state: DirectionalNumericalMeasurementState,
): GoalExactProgressResult {
  const current = BigInt(state.currentValue);
  const target = BigInt(configuration.target);

  let numerator: bigint;
  let denominator: bigint;

  let targetReached: boolean;
  let targetExceeded: boolean;

  switch (configuration.mode) {
    case "increase": {
      const baseline = BigInt(configuration.baseline);

      numerator = current - baseline;
      denominator = target - baseline;

      targetReached = current >= target;
      targetExceeded = current > target;

      break;
    }

    case "decrease": {
      const baseline = BigInt(configuration.baseline);

      numerator = baseline - current;
      denominator = baseline - target;

      targetReached = current <= target;
      targetExceeded = current < target;

      break;
    }

    case "accumulate": {
      numerator = current;
      denominator = target;

      targetReached = current >= target;
      targetExceeded = current > target;

      break;
    }
  }

  const ratio = createGoalExactRatio(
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
   Public numerical progress calculation
   ========================================================= */

/**
 * Calculates progress for increasing, decreasing, and
 * accumulative numerical measurements.
 *
 * Guarantees:
 *
 * - Runtime validation of configuration and state.
 * - Configuration and state compatibility.
 * - Exact integer arithmetic before public conversion.
 * - Support for regression and overachievement.
 * - Achievement independent of rounded percentages.
 * - No mutation of caller-supplied objects.
 * - No persistence or lifecycle changes.
 *
 * Maintain-range measurements require a separate
 * observation-based assessment calculation.
 */
export function calculateGoalNumericalExactProgress(
  configurationInput: unknown,
  stateInput: unknown,
): GoalExactProgressResult {
  const configurationResult =
    directionalNumericalMeasurementConfigSchema.safeParse(
      configurationInput,
    );

  if (!configurationResult.success) {
    return createInvalidExactGoalProgress(
      "invalid_configuration",
    );
  }

  const stateResult =
    directionalNumericalMeasurementStateSchema.safeParse(
      stateInput,
    );

  if (!stateResult.success) {
    return createInvalidExactGoalProgress(
      "invalid_measurement_state",
    );
  }

  const configuration: DirectionalNumericalMeasurementConfig =
    configurationResult.data;

  const state: DirectionalNumericalMeasurementState =
    stateResult.data;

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

  return calculateValidatedNumericalProgress(
    configuration,
    state,
  );
}

/* =========================================================
   Public progress calculation
   ========================================================= */

/**
 * Converts exact measurement progress into the
 * standardized public result.
 */
export function calculateGoalNumericalProgress(
  configurationInput: unknown,
  stateInput: unknown,
): GoalProgressResult {
  return toPublicGoalProgress(
    calculateGoalNumericalExactProgress(
      configurationInput,
      stateInput,
    ),
  );
}
