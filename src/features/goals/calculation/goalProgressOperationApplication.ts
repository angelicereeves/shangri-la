import type { GoalMeasurementState } from "@/types/goalMeasurement";
import type { GoalProgressOperation } from "@/types/goalProgress";

import { goalMeasurementConfigSchema } from "@/lib/validation/goalMeasurement";
import { goalMeasurementStateSchema } from "@/lib/validation/goalMeasurementState";
import { goalProgressOperationSchema } from "@/lib/validation/goalProgressOperation";
import { goalDateKeySchema } from "@/lib/validation/goalPrimitives";
import { checkGoalMeasurementCompatibility } from "@/lib/validation/goalMeasurementCompatibility";

import {
  checkGoalProgressCompatibility,
  type GoalProgressCompatibilityError,
} from "../utils/goalProgressCompatibility";

import {
  addGoalAccumulationContribution,
  subtractGoalAccumulationContribution,
  normalizeGoalNegativeZero,
  type GoalArithmeticErrorCode,
} from "./goalArithmetic";

/* =========================================================
   Operation application contracts
   ========================================================= */

export type GoalProgressOperationApplicationErrorCode =
  | "invalid_configuration"
  | "invalid_state"
  | "invalid_operation"
  | "invalid_effective_date"
  | "incompatible_state"
  | "incompatible_operation"
  | "arithmetic_failure"
  | "invalid_resulting_state";

export interface GoalProgressOperationApplicationInput {
  readonly configuration: unknown;
  readonly state: unknown;
  readonly operation: unknown;
  readonly effectiveDateKey: unknown;
}

export type GoalProgressOperationApplicationResult =
  | {
      status: "success";
      state: GoalMeasurementState;
    }
  | {
      status: "error";
      errorCode: GoalProgressOperationApplicationErrorCode;
      compatibilityReason?: GoalProgressCompatibilityError;
      arithmeticErrorCode?: GoalArithmeticErrorCode;
    };

function failure(
  errorCode: GoalProgressOperationApplicationErrorCode,
): GoalProgressOperationApplicationResult {
  return {
    status: "error",
    errorCode,
  };
}

function success(
  state: GoalMeasurementState,
): GoalProgressOperationApplicationResult {
  return {
    status: "success",
    state,
  };
}

/* =========================================================
   Validated operation application
   ========================================================= */

function applyValidatedOperation(
  state: GoalMeasurementState,
  operation: GoalProgressOperation,
  effectiveDateKey: string,
): GoalProgressOperationApplicationResult {
  switch (operation.type) {
    case "set_value": {
      if (
        state.type !== "numerical" ||
        state.mode === "maintain_range"
      ) {
        return failure("incompatible_operation");
      }

      return success({
        ...state,
        currentValue: normalizeGoalNegativeZero(
          operation.value,
        ),
      });
    }

    case "add_contribution":
    case "subtract_contribution": {
      if (
        state.type !== "numerical" ||
        state.mode !== "accumulate"
      ) {
        return failure("incompatible_operation");
      }

      const result =
        operation.type === "add_contribution"
          ? addGoalAccumulationContribution(
              state.currentValue,
              operation.amount,
            )
          : subtractGoalAccumulationContribution(
              state.currentValue,
              operation.amount,
            );

      if (result.status === "error") {
        return {
          status: "error",
          errorCode: "arithmetic_failure",
          arithmeticErrorCode: result.errorCode,
        };
      }

      return success({
        ...state,
        currentValue: result.value,
      });
    }

    case "set_percentage": {
      if (state.type !== "percentage") {
        return failure("incompatible_operation");
      }

      return success({
        ...state,
        currentPercentage: normalizeGoalNegativeZero(
          operation.percentage,
        ),
      });
    }

    case "record_assessment": {
      if (state.type !== "qualitative") {
        return failure("incompatible_operation");
      }

      return success({
        ...state,
        currentAssessment: operation.assessment,
        latestAssessmentDateKey: effectiveDateKey,
      });
    }

    case "record_observation": {
      if (
        state.type !== "numerical" ||
        state.mode !== "maintain_range"
      ) {
        return failure("incompatible_operation");
      }

      return success({
        ...state,
        latestObservation: normalizeGoalNegativeZero(
          operation.value,
        ),
        latestObservationDateKey: effectiveDateKey,
      });
    }
  }
}

/* =========================================================
   Hybrid operation application
   ========================================================= */

function applyOperationToState(
  state: GoalMeasurementState,
  operation: GoalProgressOperation,
  effectiveDateKey: string,
): GoalProgressOperationApplicationResult {
  if (state.type !== "hybrid") {
    return applyValidatedOperation(
      state,
      operation,
      effectiveDateKey,
    );
  }

  const result = applyValidatedOperation(
    state.secondaryComponent,
    operation,
    effectiveDateKey,
  );

  if (result.status === "error") {
    return result;
  }

  const secondaryComponent = result.state;

  if (
    secondaryComponent.type !== "percentage" &&
    !(
      secondaryComponent.type === "numerical" &&
      secondaryComponent.mode !== "maintain_range"
    )
  ) {
    return failure("invalid_resulting_state");
  }

  return success({
    type: "hybrid",
    milestoneComponent: {
      ...state.milestoneComponent,
    },
    secondaryComponent,
  });
}

/* =========================================================
   Public operation application engine
   ========================================================= */

/**
 * Applies a single ordinary progress operation.
 *
 * Independent of persistence and application state.
 *
 * Historical ordering, revision resolution, lifecycle
 * eligibility, and deduplication are handled externally.
 */
export function applyGoalProgressOperation(
  input: Readonly<GoalProgressOperationApplicationInput>,
): GoalProgressOperationApplicationResult {
  const configurationResult =
    goalMeasurementConfigSchema.safeParse(
      input.configuration,
    );

  if (!configurationResult.success) {
    return failure("invalid_configuration");
  }

  const stateResult =
    goalMeasurementStateSchema.safeParse(
      input.state,
    );

  if (!stateResult.success) {
    return failure("invalid_state");
  }

  const operationResult =
    goalProgressOperationSchema.safeParse(
      input.operation,
    );

  if (!operationResult.success) {
    return failure("invalid_operation");
  }

  const dateResult =
    goalDateKeySchema.safeParse(
      input.effectiveDateKey,
    );

  if (!dateResult.success) {
    return failure("invalid_effective_date");
  }

  const configuration = configurationResult.data;
  const state = stateResult.data;
  const operation = operationResult.data;

  const stateCompatibility =
    checkGoalMeasurementCompatibility(
      configuration,
      state,
    );

  if (!stateCompatibility.compatible) {
    return failure("incompatible_state");
  }

  const operationCompatibility =
    checkGoalProgressCompatibility(
      configuration,
      operation,
    );

  if (!operationCompatibility.compatible) {
    return {
      status: "error",
      errorCode: "incompatible_operation",
      compatibilityReason:
        operationCompatibility.reason,
    };
  }

  const result = applyOperationToState(
    state,
    operation,
    dateResult.data,
  );

  if (result.status === "error") {
    return result;
  }

  const resultingState =
    goalMeasurementStateSchema.safeParse(
      result.state,
    );

  if (!resultingState.success) {
    return failure("invalid_resulting_state");
  }

  const resultingCompatibility =
    checkGoalMeasurementCompatibility(
      configuration,
      resultingState.data,
    );

  if (!resultingCompatibility.compatible) {
    return failure("invalid_resulting_state");
  }

  return success(resultingState.data);
}
