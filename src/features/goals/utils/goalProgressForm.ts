import type {
  GoalMeasurementConfig,
} from "@/types/goals";

import type {
  GoalProgressOperation,
} from "@/types/goalProgress";

import {
  goalProgressOperationSchema,
} from "@/lib/validation/goalProgressOperation";

export type ProgressDirection = "add" | "subtract";

export interface ProgressFormInput {
  value: string;
  direction: ProgressDirection;
  effectiveDateKey: string;
}

export function getRecordableMeasurement(
  measurement: GoalMeasurementConfig,
) {
  const configuration =
    measurement.type === "hybrid"
      ? measurement.secondaryComponent
      : measurement;

  if (
    configuration.type === "completion" ||
    configuration.type === "milestone"
  ) {
    return null;
  }

  return configuration;
}

function scaleValue(
  input: string,
  decimalPlaces: number,
): number {
  if (!input.trim()) {
    throw new Error("Please enter a value.");
  }

  const value = Number(input);

  if (!Number.isFinite(value)) {
    throw new Error("Please enter a valid number.");
  }

  const scaled = value * 10 ** decimalPlaces;
  const rounded = Math.round(scaled);

  if (
    !Number.isSafeInteger(rounded) ||
    Math.abs(scaled - rounded) > 0.000001
  ) {
    throw new Error(
      `Please use no more than ${decimalPlaces} decimal places.`,
    );
  }

  return rounded;
}

export function buildGoalProgressOperation(
  measurement: GoalMeasurementConfig,
  input: ProgressFormInput,
): GoalProgressOperation {
  const configuration =
    getRecordableMeasurement(measurement);

  if (!configuration) {
    throw new Error(
      "This goal does not support manual progress recording.",
    );
  }

  let operation: unknown;

  switch (configuration.type) {
    case "percentage":
      operation = {
        type: "set_percentage",
        percentage: scaleValue(input.value, 2),
      };
      break;

    case "qualitative":
      operation = {
        type: "record_assessment",
        assessment: scaleValue(input.value, 0),
      };
      break;

    case "numerical": {
      const value = scaleValue(
        input.value,
        configuration.decimalPlaces,
      );

      switch (configuration.mode) {
        case "increase":
        case "decrease":
          operation = {
            type: "set_value",
            value,
          };
          break;

        case "accumulate":
          operation = {
            type:
              input.direction === "subtract"
                ? "subtract_contribution"
                : "add_contribution",
            amount: value,
          };
          break;

        case "maintain_range":
          operation = {
            type: "record_observation",
            value,
            assessmentSlotKey: input.effectiveDateKey,
          };
          break;
      }

      break;
    }
  }

  return goalProgressOperationSchema.parse(operation);
}
