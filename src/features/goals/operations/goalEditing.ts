import { z } from "zod";

import {
  goalDescriptionSchema,
  goalTitleSchema,
  goalPrioritySchema,
  goalVersionSchema,
  goalUserIdSchema,
  goalEntityIdSchema,
  goalOperationIdSchema,
  goalTimestampSchema,
  goalDateKeySchema,
  goalOrderSchema,
} from "@/lib/validation/goalPrimitives";

import {
  goalAssociationInputSchema,
  supportsGoalLinearPacing,
} from "@/lib/validation/goals";

import {
  goalDocumentSchema,
} from "@/lib/validation/goalDocument";

import {
  goalConfigurationRevisionSchema,
} from "@/lib/validation/goalConfigurationRevision";

import {
  goalPlanningConfigSchema,
} from "@/lib/validation/goalPlanning";

import {
  goalPlanningRevisionSchema,
} from "@/lib/validation/goalPlanningRevision";

export const editGoalInputSchema = z.strictObject({
  title: goalTitleSchema.optional(),

  description: goalDescriptionSchema.nullable().optional(),
  motivation: goalDescriptionSchema.nullable().optional(),
  successCriteria: goalDescriptionSchema.nullable().optional(),

  priority: goalPrioritySchema.nullable().optional(),

  associations: goalAssociationInputSchema.optional(),

  isFavorite: z.boolean().optional(),
  isPinned: z.boolean().optional(),

  order: goalOrderSchema.optional(),
  planning: goalPlanningConfigSchema.optional(),
}).refine(
  (input) => Object.keys(input).length > 0,
  "At least one editable field is required.",
);

const goalEditingMetadataSchema = z.strictObject({
  userId: goalUserIdSchema,
  goalId: goalEntityIdSchema,
  operationId: goalOperationIdSchema,

  configurationRevisionId: goalEntityIdSchema,
  planningRevisionId: goalEntityIdSchema.optional(),

  expectedVersion: goalVersionSchema,

  timestamp: goalTimestampSchema,
  effectiveDateKey: goalDateKeySchema,
});

export interface GoalEditingInput {
  readonly goal: unknown;
  readonly input: unknown;
  readonly metadata: unknown;
}

export interface SuccessfulGoalEditing {
  status: "success";
  changed: boolean;

  goal: z.infer<typeof goalDocumentSchema>;

  configurationRevision:
    z.infer<typeof goalConfigurationRevisionSchema> | null;

  planningRevision?:
    z.infer<typeof goalPlanningRevisionSchema> | null;
}

export type GoalEditingErrorCode =
  | "invalid_edit_request"
  | "invalid_existing_goal"
  | "invalid_edit_input"
  | "invalid_edit_metadata"
  | "ownership_mismatch"
  | "goal_identity_mismatch"
  | "goal_archived"
  | "version_conflict"
  | "timestamp_conflict"
  | "invalid_updated_goal"
  | "invalid_configuration_revision"
  | "invalid_planning_revision"
  | "unsupported_linear_pacing"
  | "assessment_planning_change_not_supported";

export interface FailedGoalEditing {
  status: "error";
  errorCode: GoalEditingErrorCode;
}

export type GoalEditingResult =
  | SuccessfulGoalEditing
  | FailedGoalEditing;

function editingError(
  errorCode: GoalEditingErrorCode,
): FailedGoalEditing {
  return {
    status: "error",
    errorCode,
  };
}

function equalValues(
  left: unknown,
  right: unknown,
): boolean {
  if (Object.is(left, right)) {
    return true;
  }

  if (
    left === null ||
    right === null ||
    typeof left !== "object" ||
    typeof right !== "object"
  ) {
    return false;
  }

  if (Array.isArray(left) !== Array.isArray(right)) {
    return false;
  }

  const leftObject = left as Record<string, unknown>;
  const rightObject = right as Record<string, unknown>;

  const keys = Object.keys(leftObject);

  return (
    keys.length === Object.keys(rightObject).length &&
    keys.every(
      (key) =>
        Object.prototype.hasOwnProperty.call(
          rightObject,
          key,
        ) &&
        equalValues(leftObject[key], rightObject[key]),
    )
  );
}

export function editGoal(
  request: Readonly<GoalEditingInput>,
): GoalEditingResult {
  if (
    request === null ||
    typeof request !== "object" ||
    Array.isArray(request)
  ) {
    return editingError("invalid_edit_request");
  }

  const existingResult =
    goalDocumentSchema.safeParse(request.goal);

  if (!existingResult.success) {
    return editingError("invalid_existing_goal");
  }

  const inputResult =
    editGoalInputSchema.safeParse(request.input);

  if (!inputResult.success) {
    return editingError("invalid_edit_input");
  }

  const metadataResult =
    goalEditingMetadataSchema.safeParse(request.metadata);

  if (!metadataResult.success) {
    return editingError("invalid_edit_metadata");
  }

  const existing = existingResult.data;
  const input = inputResult.data;
  const metadata = metadataResult.data;

  if (existing.userId !== metadata.userId) {
    return editingError("ownership_mismatch");
  }

  if (existing.id !== metadata.goalId) {
    return editingError("goal_identity_mismatch");
  }

  if (existing.version !== metadata.expectedVersion) {
    return editingError("version_conflict");
  }

  const timestamp = Date.parse(metadata.timestamp);

  if (
    !Number.isFinite(timestamp) ||
    timestamp < Date.parse(existing.updatedAt)
  ) {
    return editingError("timestamp_conflict");
  }

  if (existing.archivedAt !== undefined) {
    return editingError("goal_archived");
  }

  const candidate = structuredClone(existing);

  if (input.title !== undefined) {
    candidate.title = input.title;
  }

  if (input.isFavorite !== undefined) {
    candidate.isFavorite = input.isFavorite;
  }

  if (input.isPinned !== undefined) {
    candidate.isPinned = input.isPinned;
  }

  if (input.order !== undefined) {
    candidate.order = input.order;
  }

  const optionalFields = [
    "description",
    "motivation",
    "successCriteria",
    "priority",
  ] as const;

  for (const field of optionalFields) {
    const value = input[field];

    if (value === undefined) {
      continue;
    }

    if (value === null) {
      delete candidate[field];
    } else {
      Object.assign(candidate, {
        [field]: value,
      });
    }
  }

  if (input.associations !== undefined) {
    candidate.associations = {
      ...candidate.associations,
      ...input.associations,
    };
  }

  if (input.planning !== undefined) {
    candidate.planning = input.planning;
  }

  const planningChanged = !equalValues(
    existing.planning,
    candidate.planning,
  );

  if (
    planningChanged &&
    existing.measurement.type === "numerical" &&
    existing.measurement.mode === "maintain_range"
  ) {
    return editingError(
      "assessment_planning_change_not_supported",
    );
  }

  if (
    candidate.planning.linearPacingEnabled &&
    !supportsGoalLinearPacing(candidate.measurement)
  ) {
    return editingError("unsupported_linear_pacing");
  }

  if (equalValues(existing, candidate)) {
    return {
      status: "success",
      changed: false,
      goal: candidate,
      configurationRevision: null,
    };
  }

  const configurationChanged =
    planningChanged ||
    existing.title !== candidate.title ||
    !equalValues(
      existing.associations,
      candidate.associations,
    );

  if (planningChanged) {
    candidate.planningRevision += 1;
  }

  candidate.version += 1;
  candidate.updatedAt = metadata.timestamp;

  if (configurationChanged) {
    candidate.configurationRevision += 1;
  }

  const updatedResult =
    goalDocumentSchema.safeParse(candidate);

  if (!updatedResult.success) {
    return editingError("invalid_updated_goal");
  }

  if (!configurationChanged) {
    return {
      status: "success",
      changed: true,
      goal: updatedResult.data,
      configurationRevision: null,
    };
  }

  let planningRevision:
    SuccessfulGoalEditing["planningRevision"] = null;

  if (planningChanged) {
    const result = goalPlanningRevisionSchema.safeParse({
      id: metadata.planningRevisionId,
      userId: existing.userId,
      goalId: existing.id,
      operationId: metadata.operationId,
      type: "planning",
      revision: candidate.planningRevision,
      previousRevision: existing.planningRevision,
      effectiveDateKey: metadata.effectiveDateKey,
      createdAt: metadata.timestamp,
      configuration: candidate.planning,
    });

    if (!result.success) {
      return editingError("invalid_planning_revision");
    }

    planningRevision = result.data;
  }

  const revisionResult =
    goalConfigurationRevisionSchema.safeParse({
      id: metadata.configurationRevisionId,

      userId: existing.userId,
      goalId: existing.id,

      operationId: metadata.operationId,

      type: "configuration",

      revision: candidate.configurationRevision,
      previousRevision: existing.configurationRevision,

      effectiveDateKey: metadata.effectiveDateKey,
      createdAt: metadata.timestamp,

      title: candidate.title,
      associations: candidate.associations,

      measurementRevision: candidate.measurementRevision,
      planningRevision: candidate.planningRevision,
      structuralVersion: candidate.structuralVersion,
    });

  if (!revisionResult.success) {
    return editingError("invalid_configuration_revision");
  }

  return {
    status: "success",
    changed: true,
    goal: updatedResult.data,
    configurationRevision: revisionResult.data,
    planningRevision,
  };
}
