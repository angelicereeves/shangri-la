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
  createGoalProgressFromExactRatio,
  createInvalidGoalProgress,
} from "./goalProgressResult";

/* =========================================================
   Internal numerical calculation
   ========================================================= */

function calculateValidatedNumericalProgress(
  configuration: DirectionalNumericalMeasurementConfig,
  state: DirectionalNumericalMeasurementState,
): GoalProgressResult {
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
    return createInvalidGoalProgress(
      ratio.errorCode === "arithmetic_overflow"
        ? "arithmetic_overflow"
        : "integrity_error",
    );
  }

  return createGoalProgressFromExactRatio({
    ratio: ratio.value,
    targetReached,
    targetExceeded,
  });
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
export function calculateGoalNumericalProgress(
  configurationInput: unknown,
  stateInput: unknown,
): GoalProgressResult {
  const configurationResult =
    directionalNumericalMeasurementConfigSchema.safeParse(
      configurationInput,
    );

  if (!configurationResult.success) {
    return createInvalidGoalProgress(
      "invalid_configuration",
    );
  }

  const stateResult =
    directionalNumericalMeasurementStateSchema.safeParse(
      stateInput,
    );

  if (!stateResult.success) {
    return createInvalidGoalProgress(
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
    return createInvalidGoalProgress(
      "incompatible_measurement",
    );
  }

  return calculateValidatedNumericalProgress(
    configuration,
    state,
  );
}