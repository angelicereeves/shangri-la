import type {
  GoalMeasurementRevision,
} from "@/types/goalRevision";

import type {
  GoalMeasurementState,
} from "@/types/goalMeasurement";

import {
  goalMeasurementRevisionSchema,
} from "@/lib/validation/goalMeasurementRevision";

import {
  goalMeasurementStateSchema,
} from "@/lib/validation/goalMeasurementState";

import {
  checkGoalMeasurementCompatibility,
} from "@/lib/validation/goalMeasurementCompatibility";

export type GoalTransitionSourceErrorCode =
  | "missing_source_revision"
  | "invalid_source_revision"
  | "source_revision_mismatch"
  | "source_ownership_mismatch"
  | "source_goal_mismatch"
  | "missing_source_state"
  | "invalid_source_state"
  | "incompatible_source_state";

export type GoalTransitionSourceResult =
  | {
      status: "success";
      revision: GoalMeasurementRevision;
      state: GoalMeasurementState;
    }
  | {
      status: "error";
      errorCode: GoalTransitionSourceErrorCode;
    };

function sourceError(
  errorCode: GoalTransitionSourceErrorCode,
): GoalTransitionSourceResult {
  return {
    status: "error",
    errorCode,
  };
}

/**
 * Validates the historical source supplied to a
 * measurement transition.
 *
 * The caller remains responsible for reconstructing
 * the authoritative historical source state.
 *
 * This function does not establish authentication,
 * authorization, or complete historical integrity.
 */
export function validateGoalTransitionSource(
  destination: Readonly<GoalMeasurementRevision>,
  expectedSourceRevision: number,
  sourceRevisionInput: unknown,
  sourceStateInput: unknown,
): GoalTransitionSourceResult {
  if (sourceRevisionInput === undefined) {
    return sourceError("missing_source_revision");
  }

  const revisionResult =
    goalMeasurementRevisionSchema.safeParse(
      sourceRevisionInput,
    );

  if (!revisionResult.success) {
    return sourceError("invalid_source_revision");
  }

  const source = revisionResult.data;

  if (source.userId !== destination.userId) {
    return sourceError("source_ownership_mismatch");
  }

  if (source.goalId !== destination.goalId) {
    return sourceError("source_goal_mismatch");
  }

  if (
    source.revision !== expectedSourceRevision ||
    source.revision !== destination.previousRevision ||
    source.revision !== destination.revision - 1
  ) {
    return sourceError("source_revision_mismatch");
  }

  if (sourceStateInput === undefined) {
    return sourceError("missing_source_state");
  }

  const stateResult =
    goalMeasurementStateSchema.safeParse(
      sourceStateInput,
    );

  if (!stateResult.success) {
    return sourceError("invalid_source_state");
  }

  const state = stateResult.data;

  const compatibility =
    checkGoalMeasurementCompatibility(
      source.configuration,
      state,
    );

  if (!compatibility.compatible) {
    return sourceError("incompatible_source_state");
  }

  const milestoneState =
    state.type === "milestone"
      ? state
      : state.type === "hybrid"
        ? state.milestoneComponent
        : null;

  if (milestoneState !== null) {
    const allocation = source.milestoneAllocation;

    if (allocation === undefined) {
      return sourceError("incompatible_source_state");
    }

    const applicableCount =
      allocation.type === "equal"
        ? allocation.applicableMilestoneIds.length
        : allocation.weights.length;

    if (
      milestoneState.applicableMilestoneCount !==
      applicableCount
    ) {
      return sourceError("incompatible_source_state");
    }

    if (
      allocation.type === "custom" &&
      milestoneState.completedWeight !== null
    ) {
      const weights = allocation.weights
        .map((entry) => entry.weight)
        .sort((left, right) => left - right);

      const completedCount =
        milestoneState.completedMilestoneCount;

      const minimum = weights
        .slice(0, completedCount)
        .reduce((total, weight) => total + weight, 0);

      const maximum = weights
        .slice(weights.length - completedCount)
        .reduce((total, weight) => total + weight, 0);

      if (
        milestoneState.completedWeight < minimum ||
        milestoneState.completedWeight > maximum
      ) {
        return sourceError("incompatible_source_state");
      }
    }
  }

  return {
    status: "success",
    revision: source,
    state,
  };
}
