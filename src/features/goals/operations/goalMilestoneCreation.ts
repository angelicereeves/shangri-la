import { z } from "zod";

import {
  normalizedCreateGoalMilestoneInputSchema,
  goalMilestoneDocumentSchema,
} from "@/lib/validation/goalMilestone";

import {
  goalDocumentSchema,
} from "@/lib/validation/goalDocument";

import {
  validateGoalDependencyGraph,
} from "../utils/goalDependencyGraph";

import {
  goalChildCreationMetadataSchema,
} from "./goalChildOperations";

export interface GoalMilestoneCreationInput {
  readonly goal: unknown;
  readonly input: unknown;
  readonly metadata: unknown;
  readonly milestones: unknown;
}

export type GoalMilestoneCreationErrorCode =
  | "invalid_creation_request"
  | "invalid_goal"
  | "invalid_milestone_input"
  | "invalid_creation_metadata"
  | "invalid_existing_milestones"
  | "ownership_mismatch"
  | "goal_identity_mismatch"
  | "goal_archived"
  | "goal_reopen_required"
  | "timestamp_conflict"
  | "duplicate_milestone"
  | "invalid_dependency_graph"
  | "invalid_milestone_document";

export type GoalMilestoneCreationResult =
  | {
      status: "success";
      milestone: z.infer<typeof goalMilestoneDocumentSchema>;
    }
  | {
      status: "error";
      errorCode: GoalMilestoneCreationErrorCode;
    };

function failure(
  errorCode: GoalMilestoneCreationErrorCode,
): GoalMilestoneCreationResult {
  return { status: "error", errorCode };
}

export function createGoalMilestone(
  request: Readonly<GoalMilestoneCreationInput>,
): GoalMilestoneCreationResult {
  if (
    request === null ||
    typeof request !== "object" ||
    Array.isArray(request)
  ) {
    return failure("invalid_creation_request");
  }

  const goalResult = goalDocumentSchema.safeParse(request.goal);

  if (!goalResult.success) {
    return failure("invalid_goal");
  }

  const inputResult =
    normalizedCreateGoalMilestoneInputSchema.safeParse(request.input);

  if (!inputResult.success) {
    return failure("invalid_milestone_input");
  }

  const metadataResult =
    goalChildCreationMetadataSchema.safeParse(request.metadata);

  if (!metadataResult.success) {
    return failure("invalid_creation_metadata");
  }

  const milestonesResult =
    z.array(goalMilestoneDocumentSchema).safeParse(request.milestones);

  if (!milestonesResult.success) {
    return failure("invalid_existing_milestones");
  }

  const goal = goalResult.data;
  const input = inputResult.data;
  const metadata = metadataResult.data;
  const milestones = milestonesResult.data;

  if (goal.userId !== metadata.userId) {
    return failure("ownership_mismatch");
  }

  if (
    goal.id !== metadata.goalId ||
    input.goalId !== goal.id
  ) {
    return failure("goal_identity_mismatch");
  }

  if (goal.archivedAt !== undefined) {
    return failure("goal_archived");
  }

  if (
    goal.status === "completed" ||
    goal.status === "abandoned"
  ) {
    return failure("goal_reopen_required");
  }

  if (
    !Number.isFinite(Date.parse(metadata.timestamp)) ||
    Date.parse(metadata.timestamp) < Date.parse(goal.updatedAt)
  ) {
    return failure("timestamp_conflict");
  }

  if (
    milestones.some(
      (milestone) => milestone.id === metadata.entityId,
    )
  ) {
    return failure("duplicate_milestone");
  }

  const candidate = goalMilestoneDocumentSchema.safeParse({
    ...input,
    id: metadata.entityId,
    userId: metadata.userId,
    version: 1,
    createdAt: metadata.timestamp,
    updatedAt: metadata.timestamp,
    status: "not_started",
    statusChangedAt: metadata.timestamp,
    order: metadata.order,
  });

  if (!candidate.success) {
    return failure("invalid_milestone_document");
  }

  const graph = validateGoalDependencyGraph(
    [...milestones, candidate.data],
    {
      userId: metadata.userId,
      goalId: metadata.goalId,
    },
  );

  if (!graph.valid) {
    return failure("invalid_dependency_graph");
  }

  return {
    status: "success",
    milestone: candidate.data,
  };
}
