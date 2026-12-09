import { z } from "zod";

import type {
  GoalHistoryEvent,
  GoalHistoryEventBase,
  GoalHistoricalMeasurementChange,
  GoalStructuralOperation,
  MilestoneCompletionRequirements,
} from "@/types/goalHistory";

import type {
  Goal,
  GoalMilestone,
  GoalAction,
} from "@/types/goals";

import {
  goalEntityIdSchema,
  goalOperationIdSchema,
  goalVersionSchema,
  goalTimestampSchema,
  goalDateKeySchema,
} from "@/lib/validation/goalPrimitives";

import {
  calculateGoalMeasurementProgress,
} from "../calculation/goalMeasurementCalculation";

import {
  buildGoalStructureSnapshot,
} from "./goalStructureSnapshot";

import type {
  SuccessfulGoalStructureUpdate,
} from "./goalStructureUpdate";

const metadataSchema = z.strictObject({
  operationId: goalOperationIdSchema,
  historyEventId: goalEntityIdSchema,
  eventSequence: goalVersionSchema,
  timestamp: goalTimestampSchema,
  effectiveDateKey: goalDateKeySchema,
});

interface SharedHistoryInput {
  readonly previousGoal: Goal;

  readonly update: SuccessfulGoalStructureUpdate;

  readonly milestones: readonly GoalMilestone[];
  readonly actions: readonly GoalAction[];

  readonly metadata: unknown;

  readonly structuralOperation?: GoalStructuralOperation;
}

export type GoalChildHistoryInput =
  | (
      SharedHistoryInput & {
        readonly entityType: "milestone";
        readonly previous: GoalMilestone | null;
        readonly current: GoalMilestone;

        readonly completionRequirements?:
          MilestoneCompletionRequirements;
      }
    )
  | (
      SharedHistoryInput & {
        readonly entityType: "action";
        readonly previous: GoalAction | null;
        readonly current: GoalAction;
      }
    )
  | (
      SharedHistoryInput & {
        readonly entityType: "weighting";

        readonly affectedMilestoneIds:
          readonly string[];

        readonly structuralOperation:
          | "milestone_weights_changed"
          | "milestone_weighting_mode_changed";
      }
    );

export interface GoalDerivedRevisionEvidence {
  measurementRevision: number;

  structuralRevision: NonNullable<
    SuccessfulGoalStructureUpdate["structuralRevision"]
  >;

  completionEvidence: {
    milestoneId: string;
    isComplete: boolean;
  }[];
}

export type GoalChildHistoryResult =
  | {
      status: "success";
      historyEvent: GoalHistoryEvent | null;
      derivationEvidence:
        GoalDerivedRevisionEvidence | null;
    }
  | {
      status: "error";
      errorCode:
        | "invalid_metadata"
        | "identity_mismatch"
        | "version_conflict"
        | "projection_not_ready"
        | "measurement_calculation_failure"
        | "missing_completion_requirements"
        | "missing_structural_operation"
        | "invalid_derivation_evidence";
    };

export function buildGoalChildHistory(
  input: Readonly<GoalChildHistoryInput>,
): GoalChildHistoryResult {
  const metadataResult =
    metadataSchema.safeParse(input.metadata);

  if (!metadataResult.success) {
    return {
      status: "error",
      errorCode: "invalid_metadata",
    };
  }

  const metadata = metadataResult.data;

  const before = input.previousGoal;
  const after = input.update.goal;

  if (
    before.id !== after.id ||
    before.userId !== after.userId ||
    (
      input.entityType !== "weighting" &&
      (
        input.current.goalId !== after.id ||
        input.current.userId !== after.userId ||
        (
          input.previous !== null &&
          (
            input.previous.id !== input.current.id ||
            input.previous.goalId !== after.id ||
            input.previous.userId !== after.userId
          )
        )
      )
    )
  ) {
    return {
      status: "error",
      errorCode: "identity_mismatch",
    };
  }

  if (input.entityType === "weighting") {
    const affectedIds = new Set(
      input.affectedMilestoneIds,
    );

    const applicableIds = new Set(
      input.milestones
        .filter(
          (milestone) =>
            milestone.userId === after.userId &&
            milestone.goalId === after.id &&
            milestone.archivedAt === undefined &&
            milestone.status !== "skipped" &&
            milestone.status !== "cancelled",
        )
        .map((milestone) => milestone.id),
    );

    if (
      affectedIds.size !==
        input.affectedMilestoneIds.length ||
      [...affectedIds].some(
        (id) => !applicableIds.has(id),
      )
    ) {
      return {
        status: "error",
        errorCode: "identity_mismatch",
      };
    }
  }

  if (
    after.version !== before.version + 1 ||
    metadata.timestamp !== after.updatedAt
  ) {
    return {
      status: "error",
      errorCode: "version_conflict",
    };
  }

  if (
    before.measurementProjection.status !== "ready" ||
    after.measurementProjection.status !== "ready"
  ) {
    return {
      status: "error",
      errorCode: "projection_not_ready",
    };
  }

  const beforeState =
    before.measurementProjection.state;

  const afterState =
    after.measurementProjection.state;

  const beforeCalculation =
    calculateGoalMeasurementProgress({
      configuration: before.measurement,
      state: beforeState,
    });

  const afterCalculation =
    calculateGoalMeasurementProgress({
      configuration: after.measurement,
      state: afterState,
    });

  if (
    beforeCalculation.progress.status === "invalid" ||
    afterCalculation.progress.status === "invalid"
  ) {
    return {
      status: "error",
      errorCode: "measurement_calculation_failure",
    };
  }

  const measurementChange:
    GoalHistoricalMeasurementChange = {
      before: {
        measurementRevision:
          before.measurementRevision,

        historyVersion:
          before.historyVersion,

        state: structuredClone(beforeState),

        progress:
          structuredClone(beforeCalculation.progress),
      },

      after: {
        measurementRevision:
          after.measurementRevision,

        historyVersion:
          after.historyVersion,

        state: structuredClone(afterState),

        progress:
          structuredClone(afterCalculation.progress),
      },
    };

  const measurementFields =
    input.update.measurementStateChanged ||
    input.update.allocationChanged
      ? { measurementChange }
      : {};

  const eventBase: GoalHistoryEventBase = {
    id: metadata.historyEventId,

    userId: after.userId,
    goalId: after.id,

    operationId: metadata.operationId,
    sequence: metadata.eventSequence,

    effectiveDateKey: metadata.effectiveDateKey,
    recordedAt: metadata.timestamp,

    configurationRevision:
      after.configurationRevision,

    measurementRevision:
      after.measurementRevision,

    planningRevision:
      after.planningRevision,

    structuralVersion:
      after.structuralVersion,

    historyVersion:
      after.historyVersion,
  };

  let historyEvent: GoalHistoryEvent | null = null;

  if (input.entityType === "milestone") {
    const previous = input.previous;
    const current = input.current;

    if (
      previous !== null &&
      previous.status !== current.status
    ) {
      if (
        current.status === "completed" &&
        (
          previous.status === "not_started" ||
          previous.status === "in_progress"
        )
      ) {
        if (input.completionRequirements === undefined) {
          return {
            status: "error",
            errorCode: "missing_completion_requirements",
          };
        }

        historyEvent = {
          ...eventBase,

          type: "milestone_completed",
          category: "achievement",

          milestoneId: current.id,
          previousStatus: previous.status,

          requirements:
            structuredClone(input.completionRequirements),

          targetDateKey: current.targetDate ?? null,

          ...measurementFields,
        };
      } else {
        historyEvent = {
          ...eventBase,

          type: "milestone_status_changed",

          category:
            previous.status === "completed"
              ? "achievement_reversal"
              : current.status === "skipped" ||
                  current.status === "cancelled"
                ? "scope_reduction"
                : previous.status === "skipped" ||
                    previous.status === "cancelled"
                  ? "scope_expansion"
                  : "lifecycle",

          milestoneId: current.id,

          previousStatus: previous.status,
          resultingStatus: current.status,

          ...measurementFields,
        };
      }
    }
  } else if (input.entityType === "action") {
    const previous = input.previous;
    const current = input.current;

    if (
      previous !== null &&
      previous.status !== current.status
    ) {
      historyEvent = {
        ...eventBase,

        type: "action_status_changed",

        category:
          current.status === "completed"
            ? "achievement"
            : previous.status === "completed"
              ? "achievement_reversal"
              : "lifecycle",

        actionId: current.id,
        milestoneId: current.milestoneId ?? null,

        previousStatus: previous.status,
        resultingStatus: current.status,

        wasRequired: previous.isRequired,
      };
    } else if (
      previous !== null &&
      previous.milestoneId !== current.milestoneId
    ) {
      historyEvent = {
        ...eventBase,

        type: "action_moved",
        category: "structure",

        actionId: current.id,

        previousMilestoneId:
          previous.milestoneId ?? null,

        resultingMilestoneId:
          current.milestoneId ?? null,
      };
    }
  }

  if (
    historyEvent === null &&
    input.update.structureChanged
  ) {
    const operation =
      input.structuralOperation ??
      (
        input.previous === null
          ? input.entityType === "milestone"
            ? "milestone_added"
            : "action_added"
          : undefined
      );

    if (operation === undefined) {
      return {
        status: "error",
        errorCode: "missing_structural_operation",
      };
    }

    historyEvent = {
      ...eventBase,

      type: "structure_changed",
      category: "structure",

      structuralOperation: operation,

      previousStructuralVersion:
        before.structuralVersion,

      resultingStructuralVersion:
        after.structuralVersion,

      affectedMilestoneIds:
        input.entityType === "weighting"
          ? [...input.affectedMilestoneIds].sort()
          : input.entityType === "milestone"
            ? [input.current.id]
            : [],

      affectedActionIds:
        input.entityType === "action"
          ? [input.current.id]
          : [],

      ...measurementFields,
    };
  }

  let derivationEvidence:
    GoalDerivedRevisionEvidence | null = null;

  if (input.update.measurementRevision !== null) {
    const revision = input.update.measurementRevision;
    const structure = input.update.structuralRevision;

    const snapshot = buildGoalStructureSnapshot({
      goal: after,
      milestones: input.milestones,
      actions: input.actions,
    });

    if (
      revision.transition.type !== "derived" ||
      structure === null ||
      snapshot.status !== "success" ||
      snapshot.milestoneAllocation === null ||
      JSON.stringify(snapshot.milestoneAllocation) !==
        JSON.stringify(structure.milestoneAllocation) ||
      JSON.stringify(snapshot.milestones) !==
        JSON.stringify(structure.milestones) ||
      JSON.stringify(snapshot.actions) !==
        JSON.stringify(structure.actions)
    ) {
      return {
        status: "error",
        errorCode: "invalid_derivation_evidence",
      };
    }

    const applicableIds = new Set(
      snapshot.milestones
        .filter((milestone) => milestone.isApplicable)
        .map((milestone) => milestone.milestoneId),
    );

    derivationEvidence = {
      measurementRevision: revision.revision,

      structuralRevision:
        structuredClone(structure),

      completionEvidence:
        input.milestones
          .filter((milestone) =>
            applicableIds.has(milestone.id),
          )
          .map((milestone) => ({
            milestoneId: milestone.id,
            isComplete:
              milestone.status === "completed",
          })),
    };
  }

  return {
    status: "success",
    historyEvent,
    derivationEvidence,
  };
}
