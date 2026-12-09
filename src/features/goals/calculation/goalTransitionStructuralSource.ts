import type {
  GoalMeasurementRevision,
  GoalStructuralRevision,
} from "@/types/goalRevision";

import {
  goalStructuralRevisionSchema,
} from "@/lib/validation/goalStructuralRevision";

export type GoalTransitionStructuralSourceErrorCode =
  | "missing_structural_revision"
  | "invalid_structural_revision"
  | "structural_ownership_mismatch"
  | "structural_goal_mismatch"
  | "structural_version_mismatch"
  | "missing_structural_allocation"
  | "missing_measurement_allocation"
  | "structural_allocation_mismatch";

export type GoalTransitionStructuralSourceResult =
  | {
      status: "success";
      revision: GoalStructuralRevision;
    }
  | {
      status: "error";
      errorCode: GoalTransitionStructuralSourceErrorCode;
    };

function structuralError(
  errorCode: GoalTransitionStructuralSourceErrorCode,
): GoalTransitionStructuralSourceResult {
  return {
    status: "error",
    errorCode,
  };
}

/**
 * Validates the structural snapshot referenced by a
 * derived measurement transition.
 *
 * Historical mode requires the original structural version.
 * Current mode permits a newer authoritative structural
 * version while preserving exact allocation compatibility.
 *
 * The caller remains responsible for establishing
 * historical authenticity and chronological consistency.
 */
export function validateGoalTransitionStructuralSource(
  destination: Readonly<GoalMeasurementRevision>,
  expectedStructuralVersion: number,
  structuralRevisionInput: unknown,
  mode: "historical" | "current" = "historical",
): GoalTransitionStructuralSourceResult {
  if (structuralRevisionInput === undefined) {
    return structuralError(
      "missing_structural_revision",
    );
  }

  const validation =
    goalStructuralRevisionSchema.safeParse(
      structuralRevisionInput,
    );

  if (!validation.success) {
    return structuralError(
      "invalid_structural_revision",
    );
  }

  const source = validation.data;

  if (source.userId !== destination.userId) {
    return structuralError(
      "structural_ownership_mismatch",
    );
  }

  if (source.goalId !== destination.goalId) {
    return structuralError(
      "structural_goal_mismatch",
    );
  }

  if (
    source.structuralVersion !==
      expectedStructuralVersion ||
    (
      mode === "historical" &&
      source.structuralVersion !==
        destination.structuralVersion
    ) ||
    (
      mode === "current" &&
      source.structuralVersion <
        destination.structuralVersion
    )
  ) {
    return structuralError(
      "structural_version_mismatch",
    );
  }

  const sourceAllocation =
    source.milestoneAllocation;

  const destinationAllocation =
    destination.milestoneAllocation;

  if (sourceAllocation === undefined) {
    return structuralError(
      "missing_structural_allocation",
    );
  }

  if (destinationAllocation === undefined) {
    return structuralError(
      "missing_measurement_allocation",
    );
  }

  if (
    sourceAllocation.type === "equal" &&
    destinationAllocation.type === "equal"
  ) {
    const sourceIds = new Set(
      sourceAllocation.applicableMilestoneIds,
    );

    if (
      sourceIds.size !==
        destinationAllocation.applicableMilestoneIds.length ||
      !destinationAllocation.applicableMilestoneIds.every(
        (id) => sourceIds.has(id),
      )
    ) {
      return structuralError(
        "structural_allocation_mismatch",
      );
    }
  } else if (
    sourceAllocation.type === "custom" &&
    destinationAllocation.type === "custom"
  ) {
    const sourceWeights = new Map(
      sourceAllocation.weights.map(
        (entry) => [
          entry.milestoneId,
          entry.weight,
        ],
      ),
    );

    if (
      sourceWeights.size !==
        destinationAllocation.weights.length ||
      !destinationAllocation.weights.every(
        (entry) =>
          sourceWeights.get(entry.milestoneId) ===
          entry.weight,
      )
    ) {
      return structuralError(
        "structural_allocation_mismatch",
      );
    }
  } else {
    return structuralError(
      "structural_allocation_mismatch",
    );
  }

  return {
    status: "success",
    revision: source,
  };
}
