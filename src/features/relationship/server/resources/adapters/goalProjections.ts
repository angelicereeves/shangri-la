import type {
  SharedResourceValue,
} from "@/types/relationship/sharedResources";

import type {
  StoredGoal,
} from "./goalAdapterUtilities";

import {
  projectGoalMeasurement,
  projectGoalProgress,
} from "./goalMeasurementProjections";

import {
  projectGoalPlanning,
} from "./goalPlanningProjections";

import {
  projectGoalCalculatedProgress,
} from "./goalCalculatedProgress";

export function projectGoalSharedContent(
  goal: StoredGoal,
): Record<string, SharedResourceValue> {
  return {
    goal: {
      title: goal.title,
      description: goal.description ?? null,
      status: goal.status,
      priority: goal.priority ?? null,
      measurementType: goal.measurement.type,
      planningType: goal.planning.type,
    },

    measurement: projectGoalMeasurement(
      goal.measurement,
    ),

    progress: projectGoalProgress(goal),

    calculatedProgress:
      projectGoalCalculatedProgress(goal),

    planning: projectGoalPlanning(
      goal.planning,
    ),

    concurrency: {
      version: goal.version,
      configurationRevision:
        goal.configurationRevision,
      measurementRevision:
        goal.measurementRevision,
      planningRevision:
        goal.planningRevision,
      structuralVersion:
        goal.structuralVersion,
      historyVersion:
        goal.historyVersion,
    },
  };
}
