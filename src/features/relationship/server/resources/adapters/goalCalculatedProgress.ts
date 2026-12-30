import type {
  SharedResourceValue,
} from "@/types/relationship/sharedResources";

import {
  calculateGoalMeasurementProgress,
} from "@/features/goals/calculation/goalMeasurementCalculation";

import type {
  StoredGoal,
} from "./goalAdapterUtilities";

export function projectGoalCalculatedProgress(
  goal: StoredGoal,
): SharedResourceValue {
  const projection = goal.measurementProjection;

  if (projection.status !== "ready") {
    return {
      status: "unavailable",
      reason: "projection_unavailable",
      rawPercentage: null,
      displayPercentage: null,
      targetReached: null,
      targetExceeded: null,
    };
  }

  if (
    goal.measurement.type === "numerical" &&
    goal.measurement.mode === "maintain_range"
  ) {
    return {
      status: "unavailable",
      reason: "assessment_history_required",
      rawPercentage: null,
      displayPercentage: null,
      targetReached: null,
      targetExceeded: null,
    };
  }

  const result = calculateGoalMeasurementProgress({
    configuration: goal.measurement,
    state: projection.state,
  });

  const progress = result.progress;

  if (progress.status === "invalid") {
    return {
      status: "unavailable",
      reason: "calculation_unavailable",
      rawPercentage: null,
      displayPercentage: null,
      targetReached: null,
      targetExceeded: null,
    };
  }

  return {
    status: progress.status,
    reason:
      progress.status === "unavailable"
        ? progress.reason
        : null,
    rawPercentage: progress.rawPercentage,
    displayPercentage: progress.displayPercentage,
    targetReached: progress.targetReached,
    targetExceeded: progress.targetExceeded,
  };
}
