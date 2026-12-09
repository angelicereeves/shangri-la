import type { GoalMeasurementConfig } from "@/types/goals";
import type { GoalProgressOperation } from "@/types/goalProgress";

import {
  getRecordableMeasurement,
  type ProgressDirection,
} from "./goalProgressForm";

export function getProgressOperationFormValues(
  operation: GoalProgressOperation,
  measurement: GoalMeasurementConfig,
): {
  value: string;
  direction: ProgressDirection;
} {
  const configuration =
    getRecordableMeasurement(measurement);

  const divisor =
    configuration?.type === "numerical"
      ? 10 ** configuration.decimalPlaces
      : 1;

  switch (operation.type) {
    case "set_value":
    case "record_observation":
      return {
        value: String(operation.value / divisor),
        direction: "add",
      };

    case "add_contribution":
      return {
        value: String(operation.amount / divisor),
        direction: "add",
      };

    case "subtract_contribution":
      return {
        value: String(operation.amount / divisor),
        direction: "subtract",
      };

    case "set_percentage":
      return {
        value: String(operation.percentage / 100),
        direction: "add",
      };

    case "record_assessment":
      return {
        value: String(operation.assessment),
        direction: "add",
      };
  }
}

export function formatProgressOperation(
  operation: GoalProgressOperation,
  measurement: GoalMeasurementConfig,
): string {
  const configuration =
    getRecordableMeasurement(measurement);

  const { value } =
    getProgressOperationFormValues(
      operation,
      measurement,
    );

  const unit =
    configuration?.type === "numerical"
      ? ` ${configuration.unit}`
      : "";

  switch (operation.type) {
    case "set_value":
      return `${value}${unit}`;

    case "add_contribution":
      return `+${value}${unit}`;

    case "subtract_contribution":
      return `−${value}${unit}`;

    case "set_percentage":
      return `${value}%`;

    case "record_assessment":
      return `${value} / 5`;

    case "record_observation":
      return `${value}${unit}`;
  }
}

export function getProgressOperationLabel(
  operation: GoalProgressOperation,
): string {
  switch (operation.type) {
    case "set_value":
      return "Value update";

    case "add_contribution":
      return "Contribution added";

    case "subtract_contribution":
      return "Contribution subtracted";

    case "set_percentage":
      return "Percentage update";

    case "record_assessment":
      return "Assessment";

    case "record_observation":
      return "Observation";
  }
}
