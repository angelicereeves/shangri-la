import type {
  GoalMeasurementConfig,
} from "@/types/goals";

import type {
  GoalProgressOperation,
  GoalProgressOperationType,
} from "@/types/goalProgress";

/* =========================================================
   Compatibility result
   ========================================================= */

export type GoalProgressCompatibilityError =
  | "measurement_requires_lifecycle_operation"
  | "measurement_requires_milestone_operation"
  | "incompatible_progress_operation"
  | "negative_accumulation_value";

export type GoalProgressCompatibilityResult =
  | {
      compatible: true;
    }
  | {
      compatible: false;

      reason: GoalProgressCompatibilityError;
    };

/* =========================================================
   Supported operation collections
   ========================================================= */

const NO_PROGRESS_OPERATIONS:
  readonly GoalProgressOperationType[] =
  Object.freeze([]);

const ABSOLUTE_NUMERICAL_OPERATIONS:
  readonly GoalProgressOperationType[] =
  Object.freeze([
    "set_value",
  ]);

const ACCUMULATION_OPERATIONS:
  readonly GoalProgressOperationType[] =
  Object.freeze([
    "set_value",
    "add_contribution",
    "subtract_contribution",
  ]);

const OBSERVATION_OPERATIONS:
  readonly GoalProgressOperationType[] =
  Object.freeze([
    "record_observation",
  ]);

const PERCENTAGE_OPERATIONS:
  readonly GoalProgressOperationType[] =
  Object.freeze([
    "set_percentage",
  ]);

const QUALITATIVE_OPERATIONS:
  readonly GoalProgressOperationType[] =
  Object.freeze([
    "record_assessment",
  ]);

/* =========================================================
   Supported progress operations
   ========================================================= */

/**
 * Returns the progress operation types supported by an
 * individually validated measurement configuration.
 *
 * Lifecycle and milestone mutations are intentionally
 * excluded from ordinary progress operations.
 */
export function getSupportedGoalProgressOperations(
  configuration: GoalMeasurementConfig,
): readonly GoalProgressOperationType[] {
  switch (configuration.type) {
    case "completion":
    case "milestone":
      return NO_PROGRESS_OPERATIONS;

    case "numerical":
      switch (configuration.mode) {
        case "increase":
        case "decrease":
          return ABSOLUTE_NUMERICAL_OPERATIONS;

        case "accumulate":
          return ACCUMULATION_OPERATIONS;

        case "maintain_range":
          return OBSERVATION_OPERATIONS;
      }

    case "percentage":
      return PERCENTAGE_OPERATIONS;

    case "qualitative":
      return QUALITATIVE_OPERATIONS;

    case "hybrid":
      return getSupportedGoalProgressOperations(
        configuration.secondaryComponent,
      );
  }
}

/* =========================================================
   Progress operation compatibility
   ========================================================= */

/**
 * Checks whether an individually validated progress
 * operation is compatible with an individually validated
 * measurement configuration.
 *
 * This does not evaluate current measurement state,
 * historical replay, lifecycle eligibility, or concurrency.
 */
export function checkGoalProgressCompatibility(
  configuration: GoalMeasurementConfig,
  operation: GoalProgressOperation,
): GoalProgressCompatibilityResult {
  /* -------------------------------------------------------
     Lifecycle-based measurements
     ------------------------------------------------------- */

  if (configuration.type === "completion") {
    return {
      compatible: false,

      reason:
        "measurement_requires_lifecycle_operation",
    };
  }

  /* -------------------------------------------------------
     Milestone-based measurements
     ------------------------------------------------------- */

  if (configuration.type === "milestone") {
    return {
      compatible: false,

      reason:
        "measurement_requires_milestone_operation",
    };
  }

  /* -------------------------------------------------------
     Hybrid secondary measurement
     ------------------------------------------------------- */

  if (configuration.type === "hybrid") {
    return checkGoalProgressCompatibility(
      configuration.secondaryComponent,
      operation,
    );
  }

  /* -------------------------------------------------------
     Operation discriminator compatibility
     ------------------------------------------------------- */

  const supportedOperations =
    getSupportedGoalProgressOperations(
      configuration,
    );

  if (
    !supportedOperations.includes(
      operation.type,
    )
  ) {
    return {
      compatible: false,

      reason:
        "incompatible_progress_operation",
    };
  }

  /* -------------------------------------------------------
     Nonnegative accumulation values
     ------------------------------------------------------- */

  if (
    configuration.type === "numerical" &&
    configuration.mode === "accumulate" &&
    operation.type === "set_value" &&
    operation.value < 0
  ) {
    return {
      compatible: false,

      reason:
        "negative_accumulation_value",
    };
  }

  /* -------------------------------------------------------
     Compatible operation
     ------------------------------------------------------- */

  return {
    compatible: true,
  };
}