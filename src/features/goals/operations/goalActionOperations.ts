import { z } from "zod";

import {
  normalizedCreateGoalActionInputSchema,
  goalActionDocumentSchema,
  goalActionDurationSchema,
} from "@/lib/validation/goalAction";

import {
  goalDocumentSchema,
} from "@/lib/validation/goalDocument";

import {
  goalMilestoneDocumentSchema,
} from "@/lib/validation/goalMilestone";

import {
  goalTitleSchema,
  goalDescriptionSchema,
  goalNotesSchema,
  goalPrioritySchema,
  goalDateKeySchema,
  goalEntityIdSchema,
  goalOrderSchema,
} from "@/lib/validation/goalPrimitives";

import {
  validateGoalStructuralIntegrity,
} from "../utils/goalStructuralIntegrity";

import {
  goalChildCreationMetadataSchema,
  goalChildMutationMetadataSchema,
  checkGoalChildMutation,
  updateGoalChildLifecycleDates,
  type GoalChildConflict,
} from "./goalChildOperations";

type Action = z.infer<typeof goalActionDocumentSchema>;

export const editGoalActionInputSchema = z.strictObject({
  title: goalTitleSchema.optional(),
  description: goalDescriptionSchema.nullable().optional(),
  notes: goalNotesSchema.nullable().optional(),
  priority: goalPrioritySchema.nullable().optional(),
  targetDate: goalDateKeySchema.nullable().optional(),
  estimatedDurationMinutes:
    goalActionDurationSchema.nullable().optional(),
  milestoneId: goalEntityIdSchema.nullable().optional(),
  isRequired: z.boolean().optional(),
  order: goalOrderSchema.optional(),
}).refine(
  (input) => Object.keys(input).length > 0,
  "At least one editable field is required.",
);

export const goalActionMutationInputSchema =
  z.discriminatedUnion("operation", [
    z.strictObject({
      operation: z.literal("edit"),
      changes: editGoalActionInputSchema,
    }),
    z.strictObject({ operation: z.literal("start") }),
    z.strictObject({ operation: z.literal("complete") }),
    z.strictObject({ operation: z.literal("skip") }),
    z.strictObject({ operation: z.literal("cancel") }),
    z.strictObject({ operation: z.literal("reopen") }),
    z.strictObject({ operation: z.literal("reinstate") }),
    z.strictObject({ operation: z.literal("archive") }),
    z.strictObject({ operation: z.literal("restore") }),
  ]);

export interface GoalActionOperationInput {
  readonly goal: unknown;
  readonly milestones: unknown;
  readonly actions: unknown;
  readonly input: unknown;
  readonly metadata: unknown;
}

export type GoalActionOperationErrorCode =
  | GoalChildConflict
  | "invalid_request"
  | "invalid_goal"
  | "invalid_milestones"
  | "invalid_actions"
  | "invalid_input"
  | "invalid_metadata"
  | "invalid_structure"
  | "goal_archived"
  | "goal_reopen_required"
  | "goal_activation_required"
  | "goal_resume_required"
  | "milestone_not_found"
  | "milestone_archived"
  | "milestone_reopen_required"
  | "duplicate_action"
  | "action_not_found"
  | "action_archived"
  | "already_archived"
  | "not_archived"
  | "invalid_transition"
  | "invalid_action_document";

export type GoalActionOperationResult =
  | {
      status: "success";
      changed: boolean;
      action: Action;
    }
  | {
      status: "error";
      errorCode: GoalActionOperationErrorCode;
    };

function failure(
  errorCode: GoalActionOperationErrorCode,
): GoalActionOperationResult {
  return { status: "error", errorCode };
}

function prepareStructure(
  request: Readonly<GoalActionOperationInput>,
) {
  const goal = goalDocumentSchema.safeParse(request.goal);

  const milestones = z.array(goalMilestoneDocumentSchema)
    .safeParse(request.milestones);

  const actions = z.array(goalActionDocumentSchema)
    .safeParse(request.actions);

  if (!goal.success) {
    return { status: "error", errorCode: "invalid_goal" } as const;
  }

  if (!milestones.success) {
    return { status: "error", errorCode: "invalid_milestones" } as const;
  }

  if (!actions.success) {
    return { status: "error", errorCode: "invalid_actions" } as const;
  }

  const context = {
    userId: goal.data.userId,
    goalId: goal.data.id,
  };

  const structure = {
    goal: goal.data,
    milestones: milestones.data,
    actions: actions.data,
  };

  if (!validateGoalStructuralIntegrity(structure, context).valid) {
    return { status: "error", errorCode: "invalid_structure" } as const;
  }

  return {
    status: "success",
    ...structure,
    context,
  } as const;
}

type PreparedStructure = Extract<
  ReturnType<typeof prepareStructure>,
  { status: "success" }
>;

function checkParent(
  structure: PreparedStructure,
  metadata: {
    userId: string;
    goalId: string;
    timestamp: string;
  },
): GoalActionOperationErrorCode | null {
  const { goal } = structure;

  if (goal.userId !== metadata.userId) {
    return "ownership_mismatch";
  }

  if (goal.id !== metadata.goalId) {
    return "goal_identity_mismatch";
  }

  if (goal.archivedAt !== undefined) {
    return "goal_archived";
  }

  if (
    goal.status === "completed" ||
    goal.status === "abandoned"
  ) {
    return "goal_reopen_required";
  }

  if (
    !Number.isFinite(Date.parse(metadata.timestamp)) ||
    Date.parse(metadata.timestamp) < Date.parse(goal.updatedAt)
  ) {
    return "timestamp_conflict";
  }

  return null;
}

function checkMilestone(
  structure: PreparedStructure,
  milestoneId: string | undefined,
): GoalActionOperationErrorCode | null {
  if (milestoneId === undefined) {
    return null;
  }

  const milestone = structure.milestones.find(
    (entry) => entry.id === milestoneId,
  );

  if (milestone === undefined) {
    return "milestone_not_found";
  }

  if (milestone.archivedAt !== undefined) {
    return "milestone_archived";
  }

  if (
    milestone.status === "completed" ||
    milestone.status === "skipped" ||
    milestone.status === "cancelled"
  ) {
    return "milestone_reopen_required";
  }

  return null;
}

export function createGoalAction(
  request: Readonly<GoalActionOperationInput>,
): GoalActionOperationResult {
  if (
    request === null ||
    typeof request !== "object" ||
    Array.isArray(request)
  ) {
    return failure("invalid_request");
  }

  const structure = prepareStructure(request);

  if (structure.status === "error") {
    return failure(structure.errorCode);
  }

  const inputResult =
    normalizedCreateGoalActionInputSchema.safeParse(request.input);

  const metadataResult =
    goalChildCreationMetadataSchema.safeParse(request.metadata);

  if (!inputResult.success) {
    return failure("invalid_input");
  }

  if (!metadataResult.success) {
    return failure("invalid_metadata");
  }

  const input = inputResult.data;
  const metadata = metadataResult.data;

  const parentConflict = checkParent(structure, metadata);

  if (parentConflict !== null) {
    return failure(parentConflict);
  }

  if (input.goalId !== structure.goal.id) {
    return failure("goal_identity_mismatch");
  }

  const milestoneConflict = checkMilestone(
    structure,
    input.milestoneId,
  );

  if (milestoneConflict !== null) {
    return failure(milestoneConflict);
  }

  if (
    structure.actions.some(
      (action) => action.id === metadata.entityId,
    )
  ) {
    return failure("duplicate_action");
  }

  const candidate = goalActionDocumentSchema.safeParse({
    ...input,

    id: metadata.entityId,
    userId: metadata.userId,

    version: 1,
    createdAt: metadata.timestamp,
    updatedAt: metadata.timestamp,

    status: "pending",
    statusChangedAt: metadata.timestamp,

    order: metadata.order,
  });

  if (!candidate.success) {
    return failure("invalid_action_document");
  }

  const integrity = validateGoalStructuralIntegrity(
    {
      goal: structure.goal,
      milestones: structure.milestones,
      actions: [...structure.actions, candidate.data],
    },
    structure.context,
  );

  if (!integrity.valid) {
    return failure("invalid_structure");
  }

  return {
    status: "success",
    changed: true,
    action: candidate.data,
  };
}

export function mutateGoalAction(
  request: Readonly<GoalActionOperationInput>,
): GoalActionOperationResult {
  if (
    request === null ||
    typeof request !== "object" ||
    Array.isArray(request)
  ) {
    return failure("invalid_request");
  }

  const structure = prepareStructure(request);

  if (structure.status === "error") {
    return failure(structure.errorCode);
  }

  const inputResult =
    goalActionMutationInputSchema.safeParse(request.input);

  const metadataResult =
    goalChildMutationMetadataSchema.safeParse(request.metadata);

  if (!inputResult.success) {
    return failure("invalid_input");
  }

  if (!metadataResult.success) {
    return failure("invalid_metadata");
  }

  const input = inputResult.data;
  const metadata = metadataResult.data;

  const parentConflict = checkParent(structure, metadata);

  if (parentConflict !== null) {
    return failure(parentConflict);
  }

  const original = structure.actions.find(
    (action) => action.id === metadata.entityId,
  );

  if (original === undefined) {
    return failure("action_not_found");
  }

  const conflict = checkGoalChildMutation(original, metadata);

  if (conflict !== null) {
    return failure(conflict);
  }

  if (
    original.archivedAt !== undefined &&
    input.operation !== "archive" &&
    input.operation !== "restore"
  ) {
    return failure("action_archived");
  }

  const milestoneConflict = checkMilestone(
    structure,
    original.milestoneId,
  );

  if (milestoneConflict !== null) {
    return failure(milestoneConflict);
  }

  const candidate = structuredClone(original);
  const { timestamp, effectiveDateKey } = metadata;

  switch (input.operation) {
    case "edit": {
      const changes = input.changes;

      if (changes.title !== undefined) {
        candidate.title = changes.title;
      }

      if (changes.isRequired !== undefined) {
        candidate.isRequired = changes.isRequired;
      }

      if (changes.order !== undefined) {
        candidate.order = changes.order;
      }

      const optionalFields = [
        "description",
        "notes",
        "priority",
        "targetDate",
        "estimatedDurationMinutes",
        "milestoneId",
      ] as const;

      for (const field of optionalFields) {
        const value = changes[field];

        if (value === null) {
          delete candidate[field];
        } else if (value !== undefined) {
          Object.assign(candidate, { [field]: value });
        }
      }

      const destinationConflict = checkMilestone(
        structure,
        candidate.milestoneId,
      );

      if (destinationConflict !== null) {
        return failure(destinationConflict);
      }

      break;
    }

    case "archive":
      if (candidate.archivedAt !== undefined) {
        return failure("already_archived");
      }

      candidate.archivedAt = timestamp;
      break;

    case "restore":
      if (candidate.archivedAt === undefined) {
        return failure("not_archived");
      }

      delete candidate.archivedAt;
      break;

    case "start":
    case "complete":
      if (structure.goal.status === "not_started") {
        return failure("goal_activation_required");
      }

      if (structure.goal.status === "paused") {
        return failure("goal_resume_required");
      }

      if (
        candidate.status !== "pending" &&
        candidate.status !== "in_progress"
      ) {
        return failure("invalid_transition");
      }

      if (
        input.operation === "start" &&
        candidate.status !== "pending"
      ) {
        return failure("invalid_transition");
      }

      candidate.status =
        input.operation === "start"
          ? "in_progress"
          : "completed";

      break;

    case "skip":
    case "cancel":
      if (
        candidate.status !== "pending" &&
        candidate.status !== "in_progress"
      ) {
        return failure("invalid_transition");
      }

      candidate.status =
        input.operation === "skip"
          ? "skipped"
          : "cancelled";

      break;

    case "reopen":
      if (candidate.status !== "completed") {
        return failure("invalid_transition");
      }

      candidate.status = "pending";
      break;

    case "reinstate":
      if (
        candidate.status !== "skipped" &&
        candidate.status !== "cancelled"
      ) {
        return failure("invalid_transition");
      }

      candidate.status = "pending";
      break;
  }

  if (candidate.status !== original.status) {
    updateGoalChildLifecycleDates(
      candidate,
      candidate.status,
      timestamp,
      effectiveDateKey,
    );
  }

  if (JSON.stringify(candidate) === JSON.stringify(original)) {
    return {
      status: "success",
      changed: false,
      action: candidate,
    };
  }

  candidate.version += 1;
  candidate.updatedAt = timestamp;

  const validation =
    goalActionDocumentSchema.safeParse(candidate);

  if (!validation.success) {
    return failure("invalid_action_document");
  }

  const updatedActions = structure.actions.map(
    (action) =>
      action.id === original.id
        ? validation.data
        : action,
  );

  const integrity = validateGoalStructuralIntegrity(
    {
      goal: structure.goal,
      milestones: structure.milestones,
      actions: updatedActions,
    },
    structure.context,
  );

  if (!integrity.valid) {
    return failure("invalid_structure");
  }

  return {
    status: "success",
    changed: true,
    action: validation.data,
  };
}
