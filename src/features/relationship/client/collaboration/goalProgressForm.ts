import {
  buildGoalProgressOperation,
  type ProgressFormInput,
} from "@/features/goals/utils/goalProgressForm";

import {
  goalDateKeySchema,
} from "@/lib/validation/goalPrimitives";

import type {
  SharedGoalMeasurement,
} from "@/lib/validation/relationship/projections/goalMeasurement";

import type {
  SharedGoalProgressRecord,
} from "@/lib/validation/relationship/projections/goalChildren";

export function getSharedRecordableMeasurement(
  measurement: SharedGoalMeasurement,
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

export function buildSharedGoalProgressOperation(
  measurement: SharedGoalMeasurement,
  input: ProgressFormInput,
) {
  goalDateKeySchema.parse(input.effectiveDateKey);

  if (measurement.type === "qualitative") {
    return buildGoalProgressOperation(
      {
        type: "qualitative",
        ...(measurement.initialAssessment === null
          ? {}
          : {
              initialAssessment:
                measurement.initialAssessment,
            }),
        ...(measurement.targetAssessment === null
          ? {}
          : {
              targetAssessment:
                measurement.targetAssessment,
            }),
      },
      input,
    );
  }

  return buildGoalProgressOperation(measurement, input);
}

export function createInitialGoalProgressForm(
  measurement: SharedGoalMeasurement,
  record?: SharedGoalProgressRecord | null,
): ProgressFormInput {
  const initial: ProgressFormInput = {
    value: "",
    direction: "add",
    effectiveDateKey: record?.effectiveDateKey ?? "",
  };

  if (!record) {
    return initial;
  }

  const configuration =
    getSharedRecordableMeasurement(measurement);

  const decimalPlaces =
    configuration?.type === "numerical"
      ? configuration.decimalPlaces
      : 0;

  const operation = record.operation;

  switch (operation.type) {
    case "set_value":
    case "record_observation":
      return {
        ...initial,
        value: String(
          operation.value / 10 ** decimalPlaces,
        ),
      };

    case "add_contribution":
    case "subtract_contribution":
      return {
        ...initial,
        direction:
          operation.type === "subtract_contribution"
            ? "subtract"
            : "add",
        value: String(
          operation.amount / 10 ** decimalPlaces,
        ),
      };

    case "set_percentage":
      return {
        ...initial,
        value: String(operation.percentage / 100),
      };

    case "record_assessment":
      return {
        ...initial,
        value: String(operation.assessment),
      };
  }
}

export function validateSharedGoalProgressForm(
  measurement: SharedGoalMeasurement,
  input: ProgressFormInput,
) {
  try {
    return {
      valid: true as const,
      operation: buildSharedGoalProgressOperation(
        measurement,
        input,
      ),
      error: null,
    };
  } catch (error) {
    return {
      valid: false as const,
      operation: null,
      error:
        error instanceof Error
          ? error.message
          : "Invalid progress value.",
    };
  }
}
