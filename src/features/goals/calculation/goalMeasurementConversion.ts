import type {
  GoalMeasurementState,
  NumericalMeasurementState,
  DirectionalNumericalMeasurementState,
} from "@/types/goalMeasurement";

import {
  goalMeasurementStateSchema,
} from "@/lib/validation/goalMeasurementState";

import {
  convertGoalScaledValue,
} from "./goalTransitionArithmetic";

import type {
  GoalTransitionRoundingMode,
  GoalTransitionArithmeticResult,
} from "./goalTransitionArithmetic";

export interface GoalMeasurementConversionFactors {
  readonly numerator: number;
  readonly denominator: number;
  readonly roundingMode: GoalTransitionRoundingMode;
}

export type GoalMeasurementConversionErrorCode =
  | Extract<
      GoalTransitionArithmeticResult,
      { status: "error" }
    >["errorCode"]
  | "unsupported_conversion_state"
  | "invalid_converted_state";

export type GoalMeasurementConversionResult =
  | {
      status: "success";
      state: GoalMeasurementState;
    }
  | {
      status: "error";
      errorCode: GoalMeasurementConversionErrorCode;
    };

type NumericalConversionResult =
  | {
      status: "success";
      state: NumericalMeasurementState;
    }
  | {
      status: "error";
      errorCode: GoalMeasurementConversionErrorCode;
    };

function convertValue(
  value: number,
  factors: GoalMeasurementConversionFactors,
): GoalTransitionArithmeticResult {
  return convertGoalScaledValue(
    value,
    factors.numerator,
    factors.denominator,
    factors.roundingMode,
  );
}

function convertNumericalState(
  state: Readonly<NumericalMeasurementState>,
  factors: GoalMeasurementConversionFactors,
): NumericalConversionResult {
  if (state.mode === "maintain_range") {
    if (state.latestObservation === null) {
      return {
        status: "success",
        state: {
          ...state,
        },
      };
    }

    const converted = convertValue(
      state.latestObservation,
      factors,
    );

    if (converted.status === "error") {
      return converted;
    }

    return {
      status: "success",
      state: {
        ...state,
        latestObservation: converted.value,
      },
    };
  }

  const converted = convertValue(
    state.currentValue,
    factors,
  );

  if (converted.status === "error") {
    return converted;
  }

  return {
    status: "success",
    state: {
      ...state,
      currentValue: converted.value,
    },
  };
}

/**
 * Converts a previously validated historical measurement
 * state using a ratio expressed in stored integer units.
 *
 * This function does not infer unit conversion factors
 * or modify historical progress records.
 */
export function convertGoalMeasurementState(
  state: Readonly<GoalMeasurementState>,
  factors: GoalMeasurementConversionFactors,
): GoalMeasurementConversionResult {
  /*
   * Validate factors even when no observation exists.
   */
  const factorValidation = convertValue(0, factors);

  if (factorValidation.status === "error") {
    return factorValidation;
  }

  let convertedState: GoalMeasurementState;

  switch (state.type) {
    case "numerical": {
      const converted = convertNumericalState(
        state,
        factors,
      );

      if (converted.status === "error") {
        return converted;
      }

      convertedState = converted.state;
      break;
    }

    case "hybrid": {
      if (
        state.secondaryComponent.type !== "numerical"
      ) {
        return {
          status: "error",
          errorCode: "unsupported_conversion_state",
        };
      }

      const converted = convertNumericalState(
        state.secondaryComponent,
        factors,
      );

      if (converted.status === "error") {
        return converted;
      }

      if (converted.state.mode === "maintain_range") {
        return {
          status: "error",
          errorCode: "unsupported_conversion_state",
        };
      }

      const secondaryComponent:
        DirectionalNumericalMeasurementState =
          converted.state;

      convertedState = {
        type: "hybrid",

        milestoneComponent: {
          ...state.milestoneComponent,
        },

        secondaryComponent,
      };

      break;
    }

    default:
      return {
        status: "error",
        errorCode: "unsupported_conversion_state",
      };
  }

  const validation =
    goalMeasurementStateSchema.safeParse(
      convertedState,
    );

  if (!validation.success) {
    return {
      status: "error",
      errorCode: "invalid_converted_state",
    };
  }

  return {
    status: "success",
    state: validation.data,
  };
}
