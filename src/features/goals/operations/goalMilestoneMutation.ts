import { z } from "zod";

import {
  goalMilestoneDocumentSchema,
} from "@/lib/validation/goalMilestone";

import {
  goalDocumentSchema,
} from "@/lib/validation/goalDocument";

import {
  goalActionDocumentSchema,
} from "@/lib/validation/goalAction";

import {
  goalTitleSchema,
  goalDescriptionSchema,
  goalNotesSchema,
  goalPrioritySchema,
  goalDateKeySchema,
  goalPositiveBasisPointsSchema,
  goalAssociationIdsSchema,
  goalOrderSchema,
} from "@/lib/validation/goalPrimitives";

import {
  validateGoalStructuralIntegrity,
} from "../utils/goalStructuralIntegrity";

import {
  evaluateMilestoneReadiness,
} from "../utils/goalMilestoneReadiness";

import {
  goalChildMutationMetadataSchema,
  checkGoalChildMutation,
  updateGoalChildLifecycleDates,
  type GoalChildConflict,
} from "./goalChildOperations";

export const editGoalMilestoneInputSchema = z.strictObject({
  title: goalTitleSchema.optional(),
  description: goalDescriptionSchema.nullable().optional(),
  successCriteria: goalDescriptionSchema.nullable().optional(),
  notes: goalNotesSchema.nullable().optional(),
  priority: goalPrioritySchema.nullable().optional(),
  plannedStartDate: goalDateKeySchema.nullable().optional(),
  targetDate: goalDateKeySchema.nullable().optional(),
  weight: goalPositiveBasisPointsSchema.nullable().optional(),
  dependencyIds: goalAssociationIdsSchema.optional(),
  order: goalOrderSchema.optional(),
}).refine(
  (input) => Object.keys(input).length > 0,
  "At least one editable field is required.",
);

export const goalMilestoneMutationInputSchema =
  z.discriminatedUnion("operation", [
    z.strictObject({
      operation: z.literal("edit"),
      changes: editGoalMilestoneInputSchema,
    }),

    z.strictObject({
      operation: z.literal("start"),
    }),

    z.strictObject({
      operation: z.literal("complete"),
      successCriteriaConfirmed: z.boolean().optional(),
      completionOverride: z.boolean().optional(),
    }),

    z.strictObject({
      operation: z.literal("skip"),
    }),

    z.strictObject({
      operation: z.literal("cancel"),
    }),

    z.strictObject({
      operation: z.literal("reopen"),
    }),

    z.strictObject({
      operation: z.literal("reinstate"),
    }),

    z.strictObject({
      operation: z.literal("archive"),
    }),

    z.strictObject({
      operation: z.literal("restore"),
    }),
  ]);

export interface GoalMilestoneMutationInput {
  readonly goal: unknown;
  readonly milestones: unknown;
  readonly actions: unknown;
  readonly input: unknown;
  readonly metadata: unknown;
}

export type GoalMilestoneMutationErrorCode =
  | GoalChildConflict
  | "invalid_request"
  | "invalid_goal"
  | "invalid_milestones"
  | "invalid_actions"
  | "invalid_input"
  | "invalid_metadata"
  | "invalid_structure"
  | "milestone_not_found"
  | "goal_archived"
  | "goal_reopen_required"
  | "goal_activation_required"
  | "goal_resume_required"
  | "milestone_archived"
  | "already_archived"
  | "not_archived"
  | "invalid_transition"
  | "completion_blocked"
  | "completion_override_required"
  | "invalid_updated_milestone";

type Milestone = z.infer<
  typeof goalMilestoneDocumentSchema
>;

export type GoalMilestoneMutationResult =
  | {
      status: "success";
      changed: boolean;
      milestone: Milestone;
    }
  | {
      status: "error";
      errorCode: GoalMilestoneMutationErrorCode;
    };

function failure(
  errorCode: GoalMilestoneMutationErrorCode,
): GoalMilestoneMutationResult {
  return { status: "error", errorCode };
}

export function mutateGoalMilestone(
  request: Readonly<GoalMilestoneMutationInput>,
): GoalMilestoneMutationResult {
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

  const inputResult =
    goalMilestoneMutationInputSchema
      .safeParse(request.input);

  const metadataResult =
    goalChildMutationMetadataSchema
      .safeParse(request.metadata);

  if (!goalResult.success) {
    return failure("invalid_goal");
  }

  if (!milestonesResult.success) {
    return failure("invalid_milestones");
  }

  if (!actionsResult.success) {
    return failure("invalid_actions");
  }

  if (!inputResult.success) {
    return failure("invalid_input");
  }

  if (!metadataResult.success) {
    return failure("invalid_metadata");
  }

  const goal = goalResult.data;
  const milestones = milestonesResult.data;
  const actions = actionsResult.data;
  const input = inputResult.data;
  const metadata = metadataResult.data;

  if (goal.userId !== metadata.userId) {
    return failure("ownership_mismatch");
  }

  if (goal.id !== metadata.goalId) {
    return failure("goal_identity_mismatch");
  }

  const context = {
    userId: metadata.userId,
    goalId: metadata.goalId,
  };

  const integrity = validateGoalStructuralIntegrity(
    { goal, milestones, actions },
    context,
  );

  if (!integrity.valid) {
    return failure("invalid_structure");
  }

  const original = milestones.find(
    (milestone) => milestone.id === metadata.entityId,
  );

  if (original === undefined) {
    return failure("milestone_not_found");
  }

  const conflict = checkGoalChildMutation(
    original,
    metadata,
  );

  if (conflict !== null) {
    return failure(conflict);
  }

  if (
    Date.parse(metadata.timestamp) <
    Date.parse(goal.updatedAt)
  ) {
    return failure("timestamp_conflict");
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
    original.archivedAt !== undefined &&
    input.operation !== "restore" &&
    input.operation !== "archive"
  ) {
    return failure("milestone_archived");
  }

  const candidate = structuredClone(original);

  const { timestamp, effectiveDateKey } = metadata;

  switch (input.operation) {
    case "edit": {
      const changes = input.changes;

      if (changes.title !== undefined) {
        candidate.title = changes.title;
      }

      if (changes.order !== undefined) {
        candidate.order = changes.order;
      }

      if (changes.dependencyIds !== undefined) {
        candidate.dependencyIds = [
          ...changes.dependencyIds,
        ];
      }

      const optionalFields = [
        "description",
        "successCriteria",
        "notes",
        "priority",
        "plannedStartDate",
        "targetDate",
        "weight",
      ] as const;

      for (const field of optionalFields) {
        const value = changes[field];

        if (value === null) {
          delete candidate[field];
        } else if (value !== undefined) {
          Object.assign(candidate, {
            [field]: value,
          });
        }
      }

      break;
    }

    case "archive": {
      if (candidate.archivedAt !== undefined) {
        return failure("already_archived");
      }

      candidate.archivedAt = timestamp;
      break;
    }

    case "restore": {
      if (candidate.archivedAt === undefined) {
        return failure("not_archived");
      }

      delete candidate.archivedAt;
      break;
    }

    case "start": {
      if (goal.status === "not_started") {
        return failure("goal_activation_required");
      }

      if (goal.status === "paused") {
        return failure("goal_resume_required");
      }

      if (candidate.status !== "not_started") {
        return failure("invalid_transition");
      }

      candidate.status = "in_progress";
      break;
    }

    case "complete": {
      const readiness = evaluateMilestoneReadiness({
        goal,
        milestones,
        actions,
        milestoneId: original.id,
        context,
        successCriteriaConfirmed:
          input.successCriteriaConfirmed,
      });

      if (readiness.status === "blocked") {
        return failure("completion_blocked");
      }

      if (
        readiness.status === "override_required" &&
        input.completionOverride !== true
      ) {
        return failure("completion_override_required");
      }

      candidate.status = "completed";
      break;
    }

    case "skip":
    case "cancel": {
      if (
        candidate.status !== "not_started" &&
        candidate.status !== "in_progress"
      ) {
        return failure("invalid_transition");
      }

      candidate.status =
        input.operation === "skip"
          ? "skipped"
          : "cancelled";

      break;
    }

    case "reopen": {
      if (candidate.status !== "completed") {
        return failure("invalid_transition");
      }

      candidate.status = "not_started";
      break;
    }

    case "reinstate": {
      if (
        candidate.status !== "skipped" &&
        candidate.status !== "cancelled"
      ) {
        return failure("invalid_transition");
      }

      candidate.status = "not_started";
      break;
    }
  }

  if (candidate.status !== original.status) {
    updateGoalChildLifecycleDates(
      candidate,
      candidate.status,
      timestamp,
      effectiveDateKey,
    );
  }

  if (
    JSON.stringify(candidate) ===
    JSON.stringify(original)
  ) {
    return {
      status: "success",
      changed: false,
      milestone: candidate,
    };
  }

  candidate.version += 1;
  candidate.updatedAt = timestamp;

  const validation =
    goalMilestoneDocumentSchema.safeParse(candidate);

  if (!validation.success) {
    return failure("invalid_updated_milestone");
  }

  const updatedMilestones = milestones.map(
    (milestone) =>
      milestone.id === original.id
        ? validation.data
        : milestone,
  );

  const updatedIntegrity =
    validateGoalStructuralIntegrity(
      {
        goal,
        milestones: updatedMilestones,
        actions,
      },
      context,
    );

  if (!updatedIntegrity.valid) {
    return failure("invalid_structure");
  }

  return {
    status: "success",
    changed: true,
    milestone: validation.data,
  };
}
