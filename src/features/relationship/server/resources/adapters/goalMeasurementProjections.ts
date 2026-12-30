import type {
  SharedResourceValue,
} from "@/types/relationship/sharedResources";

import type {
  StoredGoal,
} from "./goalAdapterUtilities";

type Measurement = StoredGoal["measurement"];

type ReadyProjection = Extract<
  StoredGoal["measurementProjection"],
  { status: "ready" }
>;

type MeasurementState = ReadyProjection["state"];

export function projectGoalMeasurement(
  measurement: Measurement,
): SharedResourceValue {
  switch (measurement.type) {
    case "completion":
      return {
        type: measurement.type,
      };

    case "numerical": {
      const base = {
        type: measurement.type,
        mode: measurement.mode,
        unit: measurement.unit,
        decimalPlaces: measurement.decimalPlaces,
      };

      switch (measurement.mode) {
        case "increase":
        case "decrease":
          return {
            ...base,
            baseline: measurement.baseline,
            target: measurement.target,
          };

        case "accumulate":
          return {
            ...base,
            startingValue: measurement.startingValue,
            target: measurement.target,
          };

        case "maintain_range":
          return {
            ...base,
            minimum: measurement.minimum,
            maximum: measurement.maximum,
            assessmentFrequency:
              measurement.assessmentFrequency,
          };
      }
    }

    case "percentage":
      return {
        type: measurement.type,
        startingPercentage:
          measurement.startingPercentage,
      };

    case "milestone":
      return {
        type: measurement.type,
        weightingMode: measurement.weightingMode,
      };

    case "qualitative":
      return {
        type: measurement.type,
        initialAssessment:
          measurement.initialAssessment ?? null,
        targetAssessment:
          measurement.targetAssessment ?? null,
      };

    case "hybrid":
      return {
        type: measurement.type,
        milestoneComponent: projectGoalMeasurement(
          measurement.milestoneComponent,
        ),
        secondaryComponent: projectGoalMeasurement(
          measurement.secondaryComponent,
        ),
        milestoneWeight: measurement.milestoneWeight,
        secondaryWeight: measurement.secondaryWeight,
      };
  }
}

export function projectGoalMeasurementState(
  state: MeasurementState,
): SharedResourceValue {
  switch (state.type) {
    case "completion":
      return {
        type: state.type,
        isComplete: state.isComplete,
      };

    case "numerical":
      if (state.mode === "maintain_range") {
        return {
          type: state.type,
          mode: state.mode,
          latestObservation:
            state.latestObservation,
          latestObservationDateKey:
            state.latestObservationDateKey,
        };
      }

      return {
        type: state.type,
        mode: state.mode,
        currentValue: state.currentValue,
      };

    case "percentage":
      return {
        type: state.type,
        currentPercentage: state.currentPercentage,
      };

    case "milestone":
      return {
        type: state.type,
        applicableMilestoneCount:
          state.applicableMilestoneCount,
        completedMilestoneCount:
          state.completedMilestoneCount,
        completedWeight: state.completedWeight,
      };

    case "qualitative":
      return {
        type: state.type,
        currentAssessment: state.currentAssessment,
        latestAssessmentDateKey:
          state.latestAssessmentDateKey,
      };

    case "hybrid":
      return {
        type: state.type,
        milestoneComponent:
          projectGoalMeasurementState(
            state.milestoneComponent,
          ),
        secondaryComponent:
          projectGoalMeasurementState(
            state.secondaryComponent,
          ),
      };
  }
}

export function projectGoalProgress(
  goal: StoredGoal,
): SharedResourceValue {
  const projection = goal.measurementProjection;

  if (projection.status !== "ready") {
    return {
      status: projection.status,
      available: false,
      state: null,
      calculatedAt: null,
    };
  }

  return {
    status: projection.status,
    available: true,
    state: projectGoalMeasurementState(
      projection.state,
    ),
    calculatedAt: projection.calculatedAt,
  };
}
