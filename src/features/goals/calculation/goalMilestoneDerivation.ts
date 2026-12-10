import type {
  MilestoneMeasurementState,
} from "@/types/goalMeasurement";

import {
  milestoneAllocationSnapshotSchema,
} from "@/lib/validation/goalMilestoneAllocation";

import {
  milestoneMeasurementStateSchema,
} from "@/lib/validation/goalMeasurementState";

export type GoalMilestoneDerivationErrorCode =
  | "invalid_allocation"
  | "invalid_completion_evidence"
  | "duplicate_completion_evidence"
  | "missing_completion_evidence"
  | "unexpected_completion_evidence"
  | "invalid_derived_state";

export interface GoalMilestoneCompletionEvidence {
  readonly milestoneId: string;
  readonly isComplete: boolean;
}

export type GoalMilestoneDerivationResult =
  | {
      status: "success";
      state: MilestoneMeasurementState;
    }
  | {
      status: "error";
      errorCode: GoalMilestoneDerivationErrorCode;
    };

function derivationError(
  errorCode: GoalMilestoneDerivationErrorCode,
): GoalMilestoneDerivationResult {
  return {
    status: "error",
    errorCode,
  };
}

/**
 * Derives aggregate milestone measurement state from a
 * validated allocation and explicit historical completion
 * evidence for every allocated milestone.
 *
 * Completion evidence must be reconstructed independently
 * for the relevant historical boundary.
 *
 * This function does not infer completion from structural
 * definitions, current documents, or missing evidence.
 *
 * Input collections are never mutated.
 */
export function deriveGoalMilestoneState(
  allocationInput: unknown,
  completionEvidenceInput: unknown,
): GoalMilestoneDerivationResult {
  const allocationResult =
    milestoneAllocationSnapshotSchema.safeParse(
      allocationInput,
    );

  if (!allocationResult.success) {
    return derivationError("invalid_allocation");
  }

  if (!Array.isArray(completionEvidenceInput)) {
    return derivationError(
      "invalid_completion_evidence",
    );
  }

  const allocation = allocationResult.data;

  const allocatedIds = new Set(
    allocation.type === "equal"
      ? allocation.applicableMilestoneIds
      : allocation.weights.map(
          (entry) => entry.milestoneId,
        ),
  );

  const completionById = new Map<string, boolean>();

  for (const evidence of completionEvidenceInput) {
    if (
      typeof evidence !== "object" ||
      evidence === null ||
      Array.isArray(evidence) ||
      typeof evidence.milestoneId !== "string" ||
      evidence.milestoneId.length === 0 ||
      typeof evidence.isComplete !== "boolean"
    ) {
      return derivationError(
        "invalid_completion_evidence",
      );
    }

    const {
      milestoneId,
      isComplete,
    } = evidence;

    if (completionById.has(milestoneId)) {
      return derivationError(
        "duplicate_completion_evidence",
      );
    }

    if (!allocatedIds.has(milestoneId)) {
      return derivationError(
        "unexpected_completion_evidence",
      );
    }

    completionById.set(
      milestoneId,
      isComplete,
    );
  }

  if (completionById.size !== allocatedIds.size) {
    return derivationError(
      "missing_completion_evidence",
    );
  }

  let completedMilestoneCount = 0;

  for (const isComplete of completionById.values()) {
    if (isComplete) {
      completedMilestoneCount++;
    }
  }

  let completedWeight: number | null = null;

  if (
    allocation.type === "custom" &&
    allocation.weights.length > 0
  ) {
    completedWeight = 0;

    for (const entry of allocation.weights) {
      if (completionById.get(entry.milestoneId)) {
        completedWeight += entry.weight;
      }
    }
  }

  const stateResult =
    milestoneMeasurementStateSchema.safeParse({
      type: "milestone",
      applicableMilestoneCount: allocatedIds.size,
      completedMilestoneCount,
      completedWeight,
    });

  if (!stateResult.success) {
    return derivationError("invalid_derived_state");
  }

  return {
    status: "success",
    state: stateResult.data,
  };
}
