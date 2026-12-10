import { z } from "zod";

import {
  goalEntityIdSchema,
  goalTimestampSchema,
  goalUserIdSchema,
  goalVersionSchema,
} from "./goalPrimitives";

/* =========================================================
   Shared owned entity fields
   ========================================================= */

export const goalOwnedEntityFields = {
  id: goalEntityIdSchema,
  userId: goalUserIdSchema,

  version: goalVersionSchema,

  createdAt: goalTimestampSchema,
  updatedAt: goalTimestampSchema,

  archivedAt: goalTimestampSchema.optional(),
};

/* =========================================================
   Shared timestamp consistency
   ========================================================= */

interface GoalEntityTimestamps {
  createdAt: string;
  updatedAt: string;
  archivedAt?: string;
}

export function validateGoalEntityTimestamps(
  entity: GoalEntityTimestamps,
  context: z.RefinementCtx,
): void {
  const createdAt = Date.parse(entity.createdAt);
  const updatedAt = Date.parse(entity.updatedAt);

  if (updatedAt < createdAt) {
    context.addIssue({
      code: "custom",
      path: ["updatedAt"],
      message:
        "Update timestamp cannot precede creation.",
    });
  }

  if (entity.archivedAt === undefined) {
    return;
  }

  const archivedAt = Date.parse(entity.archivedAt);

  if (archivedAt < createdAt) {
    context.addIssue({
      code: "custom",
      path: ["archivedAt"],
      message:
        "Archive timestamp cannot precede creation.",
    });
  }

  if (archivedAt > updatedAt) {
    context.addIssue({
      code: "custom",
      path: ["archivedAt"],
      message:
        "Archive timestamp cannot follow the latest update.",
    });
  }
}

/* =========================================================
   Shared owned entity schema
   ========================================================= */

export const goalOwnedEntitySchema =
  z.strictObject(
    goalOwnedEntityFields,
  ).superRefine(validateGoalEntityTimestamps);