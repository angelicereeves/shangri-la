import type {
  GoalMeasurementDraft,
} from "../components/GoalMeasurementFields";

function scaledValue(
  value: string,
  decimalPlaces: number,
): number {
  if (!value.trim()) {
    throw new Error("Please complete all measurement values.");
  }

  const number = Number(value);

  if (!Number.isFinite(number)) {
    throw new Error("Please enter a valid numerical value.");
  }

  const scaled = number * 10 ** decimalPlaces;
  const rounded = Math.round(scaled);

  if (
    !Number.isSafeInteger(rounded) ||
    Math.abs(scaled - rounded) > 0.000001
  ) {
    throw new Error(
      "A measurement value exceeds the selected decimal precision or supported range.",
    );
  }

  return rounded;
}

export function buildGoalMeasurement(
  draft: GoalMeasurementDraft,
): unknown {
  function percentage() {
    const startingPercentage = scaledValue(
      draft.startingPercentage,
      2,
    );

    if (
      startingPercentage < 0 ||
      startingPercentage > 10000
    ) {
      throw new Error(
        "Starting percentage must be between 0 and 100.",
      );
    }

    return {
      type: "percentage",
      startingPercentage,
    };
  }

  function numerical(hybrid = false) {
    const decimalPlaces = Number(draft.decimalPlaces);

    const base = {
      type: "numerical",
      unit: draft.unit.trim(),
      decimalPlaces,
    };

    if (!base.unit) {
      throw new Error("Please enter a unit of measurement.");
    }

    const mode =
      hybrid && draft.mode === "maintain_range"
        ? "increase"
        : draft.mode;

    if (mode === "maintain_range") {
      return {
        ...base,
        mode,
        minimum: scaledValue(
          draft.minimum,
          decimalPlaces,
        ),
        maximum: scaledValue(
          draft.maximum,
          decimalPlaces,
        ),
        assessmentFrequency:
          draft.assessmentFrequency,
      };
    }

    const baseline = scaledValue(
      draft.baseline,
      decimalPlaces,
    );

    const target = scaledValue(
      draft.target,
      decimalPlaces,
    );

    if (mode === "accumulate") {
      return {
        ...base,
        mode,
        startingValue: baseline,
        target,
      };
    }

    return {
      ...base,
      mode,
      baseline,
      target,
    };
  }

  const milestone = {
    type: "milestone",
    weightingMode: "equal",
  };

  switch (draft.type) {
    case "completion":
      return { type: "completion" };

    case "numerical":
      return numerical();

    case "percentage":
      return percentage();

    case "milestone":
      return milestone;

    case "qualitative":
      return {
        type: "qualitative",

        ...(draft.assessmentPrompt.trim()
          ? {
              assessmentPrompt:
                draft.assessmentPrompt.trim(),
            }
          : {}),

        ...(draft.initialAssessment
          ? {
              initialAssessment:
                Number(draft.initialAssessment),
            }
          : {}),

        ...(draft.targetAssessment
          ? {
              targetAssessment:
                Number(draft.targetAssessment),
            }
          : {}),
      };

    case "hybrid": {
      const milestoneWeight = scaledValue(
        draft.milestoneWeight,
        2,
      );

      if (
        milestoneWeight <= 0 ||
        milestoneWeight >= 10000
      ) {
        throw new Error(
          "Both hybrid components must contribute to progress.",
        );
      }

      return {
        type: "hybrid",
        milestoneComponent: milestone,

        secondaryComponent:
          draft.secondaryType === "numerical"
            ? numerical(true)
            : percentage(),

        milestoneWeight,
        secondaryWeight: 10000 - milestoneWeight,
      };
    }
  }
}
