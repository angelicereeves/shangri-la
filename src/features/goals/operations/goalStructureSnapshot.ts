import { z } from "zod";

import {
  goalDocumentSchema,
} from "@/lib/validation/goalDocument";

import {
  goalMilestoneDocumentSchema,
} from "@/lib/validation/goalMilestone";

import {
  goalActionDocumentSchema,
} from "@/lib/validation/goalAction";

import {
  milestoneAllocationSnapshotSchema,
} from "@/lib/validation/goalMilestoneAllocation";

import {
  milestoneStructureSnapshotSchema,
  actionStructureSnapshotSchema,
} from "@/lib/validation/goalStructuralRevision";

import {
  validateGoalStructuralIntegrity,
} from "../utils/goalStructuralIntegrity";

import {
  deriveGoalMilestoneState,
} from "../calculation/goalMilestoneDerivation";

import type {
  MilestoneMeasurementState,
} from "@/types/goalMeasurement";

type MilestoneAllocation = z.infer<
  typeof milestoneAllocationSnapshotSchema
>;

type MilestoneSnapshot = z.infer<
  typeof milestoneStructureSnapshotSchema
>;

type ActionSnapshot = z.infer<
  typeof actionStructureSnapshotSchema
>;

export interface GoalStructureSnapshotInput {
  readonly goal: unknown;
  readonly milestones: unknown;
  readonly actions: unknown;
  readonly weightingMode?: "equal" | "custom";
}

export type GoalStructureSnapshotErrorCode =
  | "invalid_request"
  | "invalid_goal"
  | "invalid_milestones"
  | "invalid_actions"
  | "invalid_structure"
  | "missing_milestone_weight"
  | "invalid_milestone_allocation"
  | "milestone_derivation_failure";

export interface SuccessfulGoalStructureSnapshot {
  status: "success";

  milestones: MilestoneSnapshot[];
  actions: ActionSnapshot[];

  milestoneAllocation: MilestoneAllocation | null;
  milestoneState: MilestoneMeasurementState | null;
}

export interface FailedGoalStructureSnapshot {
  status: "error";
  errorCode: GoalStructureSnapshotErrorCode;
}

export type GoalStructureSnapshotResult =
  | SuccessfulGoalStructureSnapshot
  | FailedGoalStructureSnapshot;

function failure(
  errorCode: GoalStructureSnapshotErrorCode,
): FailedGoalStructureSnapshot {
  return { status: "error", errorCode };
}

export function buildGoalStructureSnapshot(
  request: Readonly<GoalStructureSnapshotInput>,
): GoalStructureSnapshotResult {
  if (
    request === null ||
    typeof request !== "object" ||
    Array.isArray(request)
  ) {
    return failure("invalid_request");
  }

  const goalResult =
    goalDocumentSchema.safeParse(request.goal);

  const milestonesResult =
    z.array(goalMilestoneDocumentSchema)
      .safeParse(request.milestones);

  const actionsResult =
    z.array(goalActionDocumentSchema)
      .safeParse(request.actions);

  if (!goalResult.success) {
    return failure("invalid_goal");
  }

  if (!milestonesResult.success) {
    return failure("invalid_milestones");
  }

  if (!actionsResult.success) {
    return failure("invalid_actions");
  }

  const goal = goalResult.data;
  const milestones = milestonesResult.data;
  const actions = actionsResult.data;

  const integrity = validateGoalStructuralIntegrity(
    { goal, milestones, actions },
    {
      userId: goal.userId,
      goalId: goal.id,
    },
  );

  if (!integrity.valid) {
    return failure("invalid_structure");
  }

  const milestoneSnapshots: MilestoneSnapshot[] =
    milestones.map((milestone) => ({
      milestoneId: milestone.id,

      dependencyIds: [
        ...milestone.dependencyIds,
      ].sort(),

      isApplicable:
        milestone.archivedAt === undefined &&
        milestone.status !== "skipped" &&
        milestone.status !== "cancelled",

      isArchived:
        milestone.archivedAt !== undefined,
    }));

  const applicableMilestoneIds = new Set(
    milestoneSnapshots
      .filter((milestone) => milestone.isApplicable)
      .map((milestone) => milestone.milestoneId),
  );

  const actionSnapshots: ActionSnapshot[] =
    actions.map((action) => ({
      actionId: action.id,

      milestoneId: action.milestoneId ?? null,

      isRequired: action.isRequired,

      isApplicable:
        action.archivedAt === undefined &&
        action.status !== "skipped" &&
        action.status !== "cancelled" &&
        (
          action.milestoneId === undefined ||
          applicableMilestoneIds.has(action.milestoneId)
        ),

      isArchived:
        action.archivedAt !== undefined,
    }));

  milestoneSnapshots.sort((a, b) =>
    a.milestoneId.localeCompare(b.milestoneId),
  );

  actionSnapshots.sort((a, b) =>
    a.actionId.localeCompare(b.actionId),
  );

  const configuration =
    goal.measurement.type === "milestone"
      ? goal.measurement
      : goal.measurement.type === "hybrid"
        ? goal.measurement.milestoneComponent
        : null;

  if (configuration === null) {
    return {
      status: "success",
      milestones: milestoneSnapshots,
      actions: actionSnapshots,
      milestoneAllocation: null,
      milestoneState: null,
    };
  }

  const applicableMilestones = milestones
    .filter((milestone) =>
      applicableMilestoneIds.has(milestone.id),
    )
    .sort((a, b) => a.id.localeCompare(b.id));

  let allocation: MilestoneAllocation;

  const weightingMode = request.weightingMode ?? configuration.weightingMode;

  if (weightingMode === "equal") {
    allocation = {
      type: "equal",
      applicableMilestoneIds:
        applicableMilestones.map(
          (milestone) => milestone.id,
        ),
    };
  } else {
    const weights: {
      milestoneId: string;
      weight: number;
    }[] = [];

    for (const milestone of applicableMilestones) {
      if (milestone.weight === undefined) {
        return failure("missing_milestone_weight");
      }

      weights.push({
        milestoneId: milestone.id,
        weight: milestone.weight,
      });
    }

    allocation = {
      type: "custom",
      weights,
    };
  }

  const allocationResult =
    milestoneAllocationSnapshotSchema.safeParse(
      allocation,
    );

  if (!allocationResult.success) {
    return failure("invalid_milestone_allocation");
  }

  const completionEvidence =
    applicableMilestones.map((milestone) => ({
      milestoneId: milestone.id,
      isComplete: milestone.status === "completed",
    }));

  const derivation = deriveGoalMilestoneState(
    allocationResult.data,
    completionEvidence,
  );

  if (derivation.status === "error") {
    return failure("milestone_derivation_failure");
  }

  return {
    status: "success",

    milestones: milestoneSnapshots,
    actions: actionSnapshots,

    milestoneAllocation: allocationResult.data,
    milestoneState: derivation.state,
  };
}
