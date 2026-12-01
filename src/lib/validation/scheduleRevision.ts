import { z } from "zod";

import {
  SCHEDULE_REVISION_LIMITS,
} from "@/config/scheduleRevision";

import {
  scheduleEntityIdSchema,
  scheduleTimestampSchema,
} from "@/lib/validation/schedule";

/* =========================================================
   Revision number validation
========================================================= */

export const scheduleRevisionNumberSchema = z
  .number()
  .int()
  .min(
    SCHEDULE_REVISION_LIMITS.initialRevision
  )
  .max(
    SCHEDULE_REVISION_LIMITS.maximumRevision
  );

/* =========================================================
   Stored revision number validation
========================================================= */

export const storedScheduleRevisionNumberSchema =
  scheduleRevisionNumberSchema.min(
    SCHEDULE_REVISION_LIMITS.minimumStoredRevision
  );

/* =========================================================
   Schedule revision document validation
========================================================= */

export const scheduleRevisionSchema = z
  .object({
    userId: scheduleEntityIdSchema,

    revision:
      storedScheduleRevisionNumberSchema,

    createdAt: scheduleTimestampSchema,

    updatedAt: scheduleTimestampSchema,
  })
  .strict();

/* =========================================================
   Schedule revision snapshot validation
========================================================= */

export const scheduleRevisionSnapshotSchema = z
  .object({
    exists: z.boolean(),

    revision: scheduleRevisionNumberSchema,
  })
  .strict()
  .superRefine((snapshot, context) => {
    if (
      !snapshot.exists &&
      snapshot.revision !==
        SCHEDULE_REVISION_LIMITS.initialRevision
    ) {
      context.addIssue({
        code: "custom",

        path: ["revision"],

        message:
          "An uninitialized schedule must have revision zero.",
      });
    }

    if (
      snapshot.exists &&
      snapshot.revision <
        SCHEDULE_REVISION_LIMITS.minimumStoredRevision
    ) {
      context.addIssue({
        code: "custom",

        path: ["revision"],

        message:
          "An initialized schedule must have a positive revision.",
      });
    }
  });

/* =========================================================
   Expected revision validation
========================================================= */

export const scheduleRevisionExpectationSchema = z
  .object({
    expectedRevision:
      scheduleRevisionNumberSchema,
  })
  .strict();