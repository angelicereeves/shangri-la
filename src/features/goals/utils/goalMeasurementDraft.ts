import type {
  GoalMeasurementConfig,
} from "@/types/goals";

import {
  initialMeasurementDraft,
  type GoalMeasurementDraft,
} from "../components/GoalMeasurementFields";

export function createGoalMeasurementDraft(
  configuration: GoalMeasurementConfig,
): GoalMeasurementDraft {
  const draft: GoalMeasurementDraft = {
    ...initialMeasurementDraft,
    type: configuration.type,
  };

  const measurement =
    configuration.type === "hybrid"
      ? configuration.secondaryComponent
      : configuration;

  if (configuration.type === "hybrid") {
    draft.secondaryType =
      configuration.secondaryComponent.type;

    draft.milestoneWeight = String(
      configuration.milestoneWeight / 100,
    );
  }

  if (measurement.type === "numerical") {
    draft.mode = measurement.mode;
    draft.unit = measurement.unit;
    draft.decimalPlaces = String(
      measurement.decimalPlaces,
    );

    const scale = 10 ** measurement.decimalPlaces;

    if (measurement.mode === "maintain_range") {
      draft.minimum = String(
        measurement.minimum / scale,
      );

      draft.maximum = String(
        measurement.maximum / scale,
      );

      draft.assessmentFrequency =
        measurement.assessmentFrequency;
    } else {
      draft.baseline = String(
        (
          measurement.mode === "accumulate"
            ? measurement.startingValue
            : measurement.baseline
        ) / scale,
      );

      draft.target = String(
        measurement.target / scale,
      );
    }
  }

  if (measurement.type === "percentage") {
    draft.startingPercentage = String(
      measurement.startingPercentage / 100,
    );
  }

  if (measurement.type === "qualitative") {
    draft.assessmentPrompt =
      measurement.assessmentPrompt ?? "";

    draft.initialAssessment = String(
      measurement.initialAssessment ?? "",
    );

    draft.targetAssessment = String(
      measurement.targetAssessment ?? "",
    );
  }

  return draft;
}
