import { z } from "zod";

import {
  goalEntityIdSchema,
  goalUserIdSchema,
  goalOperationIdSchema,
  goalVersionSchema,
  goalSequenceSchema,
  goalDateKeySchema,
  goalTimestampSchema,
} from "./goalPrimitives";

import {
  goalProgressOperationSchema,
} from "./goalProgressOperation";

/* =========================================================
   Progress record status
   ========================================================= */

export const goalProgressRecordStatusSchema =
  z.enum([
    "effective",
    "voided",
  ]);

/* =========================================================
   Persisted progress record
   ========================================================= */

export const goalProgressRecordSchema =
  z.strictObject({
    id: goalEntityIdSchema,

    userId: goalUserIdSchema,

    goalId: goalEntityIdSchema,

    operationId: goalOperationIdSchema,

    sequence: goalSequenceSchema,

    version: goalVersionSchema,

    measurementRevision: goalVersionSchema,

    effectiveDateKey: goalDateKeySchema,

    recordedAt: goalTimestampSchema,

    createdAt: goalTimestampSchema,

    updatedAt: goalTimestampSchema,

    operation: goalProgressOperationSchema,

    status: goalProgressRecordStatusSchema,

    currentRevision: goalVersionSchema,

    notesId: goalEntityIdSchema.optional(),

    voidedAt: goalTimestampSchema.optional(),
  })
  .superRefine((record, context) => {
    /* -----------------------------------------------------
       Timestamp chronology
       ----------------------------------------------------- */

    const createdAt =
      Date.parse(record.createdAt);

    const updatedAt =
      Date.parse(record.updatedAt);

    const recordedAt =
      Date.parse(record.recordedAt);

    if (updatedAt < createdAt) {
      context.addIssue({
        code: "custom",

        path: ["updatedAt"],

        message:
          "Updated timestamp cannot precede creation.",
      });
    }

    if (recordedAt !== createdAt) {
      context.addIssue({
        code: "custom",

        path: ["recordedAt"],

        message:
          "Original recording timestamp must match creation.",
      });
    }

    /* -----------------------------------------------------
       Record revision consistency
       ----------------------------------------------------- */

    if (
      record.currentRevision >
      record.version
    ) {
      context.addIssue({
        code: "custom",

        path: ["currentRevision"],

        message:
          "Current revision cannot exceed record version.",
      });
    }

    /* -----------------------------------------------------
       Effective record consistency
       ----------------------------------------------------- */

    if (
      record.status === "effective" &&
      record.voidedAt !== undefined
    ) {
      context.addIssue({
        code: "custom",

        path: ["voidedAt"],

        message:
          "Effective records cannot have a current void timestamp.",
      });
    }

    /* -----------------------------------------------------
       Voided record consistency
       ----------------------------------------------------- */

    if (record.status === "voided") {
      if (record.voidedAt === undefined) {
        context.addIssue({
          code: "custom",

          path: ["voidedAt"],

          message:
            "Voided records require a void timestamp.",
        });
      }

      if (record.currentRevision < 2) {
        context.addIssue({
          code: "custom",

          path: ["currentRevision"],

          message:
            "Voided records require a revision after the original.",
        });
      }
    }

    /* -----------------------------------------------------
       Void timestamp chronology
       ----------------------------------------------------- */

    if (record.voidedAt !== undefined) {
      const voidedAt =
        Date.parse(record.voidedAt);

      if (
        voidedAt < createdAt ||
        voidedAt > updatedAt
      ) {
        context.addIssue({
          code: "custom",

          path: ["voidedAt"],

          message:
            "Void timestamp must fall between creation and the latest update.",
        });
      }
    }
  });

/* =========================================================
   Replay record
   ========================================================= */

/**
 * Minimal authoritative record representation required
 * by the measurement replay utilities.
 */
export const goalProgressReplayRecordSchema =
  z.strictObject({
    id: goalEntityIdSchema,

    sequence: goalSequenceSchema,

    measurementRevision: goalVersionSchema,

    effectiveDateKey: goalDateKeySchema,

    operation: goalProgressOperationSchema,

    status: goalProgressRecordStatusSchema,
  });