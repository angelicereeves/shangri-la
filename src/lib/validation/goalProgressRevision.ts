import { z } from "zod";

import {
  goalEntityIdSchema,
  goalUserIdSchema,
  goalOperationIdSchema,
  goalVersionSchema,
  goalDateKeySchema,
  goalTimestampSchema,
} from "./goalPrimitives";

import {
  goalProgressOperationSchema,
} from "./goalProgressOperation";

import {
  goalProgressRecordStatusSchema,
} from "./goalProgressRecord";

/* =========================================================
   Progress revision types
   ========================================================= */

export const goalProgressRevisionTypeSchema =
  z.enum([
    "original",
    "correction",
    "void",
    "restore",
  ]);

/* =========================================================
   Persisted progress record revision
   ========================================================= */

export const goalProgressRecordRevisionSchema =
  z.strictObject({
    id: goalEntityIdSchema,

    userId: goalUserIdSchema,

    goalId: goalEntityIdSchema,

    recordId: goalEntityIdSchema,

    operationId: goalOperationIdSchema,

    revision: goalVersionSchema,

    revisionType: goalProgressRevisionTypeSchema,

    measurementRevision: goalVersionSchema,

    effectiveDateKey: goalDateKeySchema,

    operation: goalProgressOperationSchema,

    status: goalProgressRecordStatusSchema,

    createdAt: goalTimestampSchema,

    notesId: goalEntityIdSchema.optional(),

    reasonId: goalEntityIdSchema.optional(),
  })
  .superRefine((revision, context) => {
    /* -----------------------------------------------------
       Original revision
       ----------------------------------------------------- */

    if (revision.revisionType === "original") {
      if (revision.revision !== 1) {
        context.addIssue({
          code: "custom",

          path: ["revision"],

          message:
            "Original revisions must have revision number 1.",
        });
      }

      if (revision.reasonId !== undefined) {
        context.addIssue({
          code: "custom",

          path: ["reasonId"],

          message:
            "Original revisions cannot contain a mutation reason.",
        });
      }
    }

    /* -----------------------------------------------------
       Subsequent revisions
       ----------------------------------------------------- */

    if (
      revision.revisionType !== "original" &&
      revision.revision < 2
    ) {
      context.addIssue({
        code: "custom",

        path: ["revision"],

        message:
          "Subsequent revisions must have revision number 2 or greater.",
      });
    }

    /* -----------------------------------------------------
       Restoration requires a previous void revision
       ----------------------------------------------------- */

    if (
      revision.revisionType === "restore" &&
      revision.revision < 3
    ) {
      context.addIssue({
        code: "custom",

        path: ["revision"],

        message:
          "Restoration requires revision number 3 or greater.",
      });
    }

    /* -----------------------------------------------------
       Revision status consistency
       ----------------------------------------------------- */

    const expectedStatus =
      revision.revisionType === "void"
        ? "voided"
        : "effective";

    if (revision.status !== expectedStatus) {
      context.addIssue({
        code: "custom",

        path: ["status"],

        message:
          "Record status is inconsistent with the revision type.",
      });
    }
  });