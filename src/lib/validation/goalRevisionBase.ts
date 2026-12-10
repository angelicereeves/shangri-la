import { z } from "zod";

import {
  goalDateKeySchema,
  goalEntityIdSchema,
  goalOperationIdSchema,
  goalTimestampSchema,
  goalUserIdSchema,
  goalVersionSchema,
} from "./goalPrimitives";

/* =========================================================
   Shared revision fields
   ========================================================= */

export const goalRevisionBaseFields = {
  id: goalEntityIdSchema,

  userId: goalUserIdSchema,

  goalId: goalEntityIdSchema,

  revision: goalVersionSchema,

  previousRevision: goalVersionSchema.nullable(),

  operationId: goalOperationIdSchema,

  effectiveDateKey: goalDateKeySchema,

  createdAt: goalTimestampSchema,

  reasonId: goalEntityIdSchema.optional(),
};

/* =========================================================
   Revision sequence validation
   ========================================================= */

interface GoalRevisionSequence {
  revision: number;
  previousRevision: number | null;
}

/**
 * Validates the local numbering relationship between
 * a revision and its declared predecessor.
 *
 * The existence, ownership, and contents of the predecessor
 * must be verified separately.
 */
export function validateGoalRevisionSequence(
  revision: GoalRevisionSequence,
  context: z.RefinementCtx,
): void {
  if (revision.revision === 1) {
    if (revision.previousRevision !== null) {
      context.addIssue({
        code: "custom",

        path: ["previousRevision"],

        message:
          "The first revision cannot have a predecessor.",
      });
    }

    return;
  }

  if (
    revision.previousRevision !==
    revision.revision - 1
  ) {
    context.addIssue({
      code: "custom",

      path: ["previousRevision"],

      message:
        "The predecessor must be the immediately preceding revision.",
    });
  }
}

/* =========================================================
   Shared revision schema
   ========================================================= */

export const goalRevisionBaseSchema =
  z.strictObject({
    ...goalRevisionBaseFields,
  }).superRefine(validateGoalRevisionSequence);