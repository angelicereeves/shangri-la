import {
  rebuildGoalProjection,
} from "@/features/goals/calculation/goalProjectionRebuilding";

import {
  goalDocumentSchema,
} from "@/lib/validation/goalDocument";

import {
  GoalOperationError,
} from "./goalService";

import type {
  GoalProgressHistory,
} from "./goalHistoryService";

import type {
  Goal,
  GoalMilestone,
} from "@/types/goals";

import type {
  GoalProgressRecord,
  GoalProgressRecordRevision,
} from "@/types/goalProgress";

import type {
  GoalProgressRecalculationInput,
} from "@/features/goals/calculation/goalProgressRecalculation";

export interface GoalProjectionUpdateInput {
  goal: Goal;

  history: GoalProgressHistory;

  records: readonly GoalProgressRecord[];

  revisions: readonly GoalProgressRecordRevision[];

  milestones: readonly GoalMilestone[];

  timestamp: string;

  assessmentEvidence?:
    GoalProgressRecalculationInput["assessmentEvidence"];
}

export function rebuildPersistedGoalProjection(
  input: Readonly<GoalProjectionUpdateInput>,
): Goal {
  const {
    goal,
    history,
    records,
    revisions,
    milestones,
    timestamp,
  } = input;

  if (
    history.goal.id !== goal.id ||
    history.goal.userId !== goal.userId ||
    history.goal.version !== goal.version
  ) {
    throw new GoalOperationError(
      "history_version_conflict",
    );
  }

  if (
    !Number.isFinite(Date.parse(timestamp)) ||
    Date.parse(timestamp) <
      Date.parse(goal.updatedAt)
  ) {
    throw new GoalOperationError(
      "timestamp_conflict",
    );
  }

  const historyVersion = goal.historyVersion + 1;

  let milestoneEvidence:
    GoalProgressRecalculationInput["milestoneEvidence"];

  if (
    goal.measurement.type === "milestone" ||
    goal.measurement.type === "hybrid"
  ) {
    const structuralRevision =
      history.structuralRevisions.find(
        (revision) =>
          revision.structuralVersion ===
          goal.structuralVersion,
      );

    if (
      !structuralRevision ||
      !structuralRevision.milestoneAllocation
    ) {
      throw new GoalOperationError(
        "missing_current_structural_revision",
      );
    }

    const milestoneMap = new Map(
      milestones.map((milestone) => [
        milestone.id,
        milestone,
      ]),
    );

    const completionEvidence =
      structuralRevision.milestones
        .filter((milestone) => milestone.isApplicable)
        .map((milestone) => {
          const current = milestoneMap.get(
            milestone.milestoneId,
          );

          if (!current) {
            throw new GoalOperationError(
              "missing_current_milestone",
            );
          }

          return {
            milestoneId: current.id,
            isComplete:
              current.status === "completed",
          };
        });

    milestoneEvidence = {
      structuralRevision,
      completionEvidence,
    };
  }

  const result = rebuildGoalProjection({
    calculatedAt: timestamp,

    recalculation: {
      reconstruction: {
        context: {
          userId: goal.userId,
          goalId: goal.id,
          measurementRevision:
            goal.measurementRevision,
          historyVersion,
        },

        records,
        revisions,

        measurementRevisions:
          history.measurementRevisions,

        derivationEvidence:
          history.derivationEvidence,
      },

      lifecycleStatus: goal.status,

      ...(milestoneEvidence !== undefined
        ? {
            milestoneEvidence,
            currentStructuralVersion:
              goal.structuralVersion,
          }
        : {}),

      ...(input.assessmentEvidence !== undefined
        ? {
            assessmentEvidence:
              input.assessmentEvidence,
          }
        : {}),
    },
  });

  if (result.status !== "success") {
    throw new GoalOperationError(
      result.errorCode,
    );
  }

  return goalDocumentSchema.parse({
    ...goal,

    version: goal.version + 1,

    historyVersion,

    updatedAt: timestamp,

    measurementProjection: result.projection,
  });
}
