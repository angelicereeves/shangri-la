import { z } from "zod";

import {
  goalUserIdSchema,
  goalEntityIdSchema,
  goalTimestampSchema,
  goalDateKeySchema,
  goalVersionSchema,
  goalOrderSchema,
} from "@/lib/validation/goalPrimitives";

export const goalChildCreationMetadataSchema = z.strictObject({
  userId: goalUserIdSchema,
  goalId: goalEntityIdSchema,
  entityId: goalEntityIdSchema,
  timestamp: goalTimestampSchema,
  order: goalOrderSchema,
});

export const goalChildMutationMetadataSchema = z.strictObject({
  userId: goalUserIdSchema,
  goalId: goalEntityIdSchema,
  entityId: goalEntityIdSchema,
  expectedVersion: goalVersionSchema,
  timestamp: goalTimestampSchema,
  effectiveDateKey: goalDateKeySchema,
});

export type GoalChildMutationMetadata = z.infer<
  typeof goalChildMutationMetadataSchema
>;

export interface GoalChildIdentity {
  id: string;
  userId: string;
  goalId: string;
  version: number;
  updatedAt: string;
}

export type GoalChildConflict =
  | "ownership_mismatch"
  | "goal_identity_mismatch"
  | "entity_identity_mismatch"
  | "version_conflict"
  | "timestamp_conflict";

export function checkGoalChildMutation(
  entity: GoalChildIdentity,
  metadata: GoalChildMutationMetadata,
): GoalChildConflict | null {
  if (entity.userId !== metadata.userId) {
    return "ownership_mismatch";
  }

  if (entity.goalId !== metadata.goalId) {
    return "goal_identity_mismatch";
  }

  if (entity.id !== metadata.entityId) {
    return "entity_identity_mismatch";
  }

  if (entity.version !== metadata.expectedVersion) {
    return "version_conflict";
  }

  if (
    !Number.isFinite(Date.parse(metadata.timestamp)) ||
    Date.parse(metadata.timestamp) < Date.parse(entity.updatedAt)
  ) {
    return "timestamp_conflict";
  }

  return null;
}

export interface GoalChildLifecycleFields {
  statusChangedAt: string;
  firstActivatedAt?: string;
  completedAt?: string;
  completionDateKey?: string;
  skippedAt?: string;
  cancelledAt?: string;
}

export function updateGoalChildLifecycleDates(
  entity: GoalChildLifecycleFields,
  status: string,
  timestamp: string,
  effectiveDateKey: string,
): void {
  entity.statusChangedAt = timestamp;

  delete entity.completedAt;
  delete entity.completionDateKey;
  delete entity.skippedAt;
  delete entity.cancelledAt;

  switch (status) {
    case "in_progress":
      entity.firstActivatedAt ??= timestamp;
      break;

    case "completed":
      entity.completedAt = timestamp;
      entity.completionDateKey = effectiveDateKey;
      break;

    case "skipped":
      entity.skippedAt = timestamp;
      break;

    case "cancelled":
      entity.cancelledAt = timestamp;
      break;
  }
}
