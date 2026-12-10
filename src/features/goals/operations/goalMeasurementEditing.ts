import type { Goal } from "@/types/goals";

import type {
  GoalMeasurementRevision,
} from "@/types/goalRevision";

import {
  goalMeasurementConfigSchema,
} from "@/lib/validation/goalMeasurement";

import {
  goalMeasurementRevisionSchema,
} from "@/lib/validation/goalMeasurementRevision";

import {
  checkGoalInheritanceCompatibility,
} from "../calculation/goalInheritanceCompatibility";

import {
  reconstructGoalMeasurementState,
  type GoalStateReconstructionInput,
} from "../calculation/goalStateReconstruction";

interface MeasurementEditingInput {
  goal: Goal;
  configuration: unknown;

  reconstruction: GoalStateReconstructionInput;

  metadata: {
    revisionId: string;
    operationId: string;
    timestamp: string;
    effectiveDateKey: string;
  };
}

export function prepareGoalMeasurementEdit({
  goal,
  configuration,
  reconstruction,
  metadata,
}: MeasurementEditingInput) {
  if (goal.archivedAt) {
    return {
      status: "error" as const,
      errorCode: "archived_goal",
    };
  }

  const parsed =
    goalMeasurementConfigSchema.safeParse(configuration);

  if (!parsed.success) {
    return {
      status: "error" as const,
      errorCode: "invalid_measurement_configuration",
    };
  }

  const source = reconstructGoalMeasurementState({
    ...reconstruction,

    context: {
      userId: goal.userId,
      goalId: goal.id,
      measurementRevision: goal.measurementRevision,
      historyVersion: goal.historyVersion,
    },
  });

  if (source.status === "error") {
    return {
      status: "error" as const,
      errorCode: "measurement_reconstruction_failed",
      cause: source,
    };
  }

  const previous = source.measurementRevision;

  const candidate = goalMeasurementRevisionSchema.safeParse({
    id: metadata.revisionId,

    userId: goal.userId,
    goalId: goal.id,

    operationId: metadata.operationId,

    type: "measurement",

    revision: goal.measurementRevision + 1,
    previousRevision: goal.measurementRevision,

    effectiveDateKey: metadata.effectiveDateKey,
    createdAt: metadata.timestamp,

    configuration: parsed.data,

    transition: {
      type: "inherited",
      sourceRevision: goal.measurementRevision,
    },

    structuralVersion: goal.structuralVersion,
    historyVersion: goal.historyVersion,

    ...(previous.milestoneAllocation === undefined
      ? {}
      : {
          milestoneAllocation:
            structuredClone(previous.milestoneAllocation),
        }),
  });

  if (!candidate.success) {
    return {
      status: "error" as const,
      errorCode: "invalid_measurement_revision",
      cause: candidate.error,
    };
  }

  const revision: GoalMeasurementRevision = candidate.data;

  const compatibility =
    checkGoalInheritanceCompatibility(previous, revision);

  if (!compatibility.compatible) {
    return {
      status: "error" as const,
      errorCode: compatibility.reason,
    };
  }

  return {
    status: "success" as const,
    revision,
    source,
  };
}
