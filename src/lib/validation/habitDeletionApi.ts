import { z } from "zod";

import {
  habitEntityIdSchema,
  habitExpectedVersionSchema,
} from "./habits";

import {
  habitDeletionBatchSizeSchema,
  habitDeletionExpectationSchema,
} from "./habitDeletion";

/* =========================================================
   Begin Permanent Deletion
========================================================= */

export const habitDeletionBeginRequestSchema = z
  .object({
    action: z.literal("begin"),

    habitId: habitEntityIdSchema,

    expectation: habitDeletionExpectationSchema,
  })
  .strict();

/* =========================================================
   Retrieve Deletion Status
========================================================= */

export const habitDeletionStatusRequestSchema = z
  .object({
    action: z.literal("status"),

    habitId: habitEntityIdSchema,
  })
  .strict();

/* =========================================================
   Process Cleanup Batch
========================================================= */

export const habitDeletionProcessRequestSchema = z
  .object({
    action: z.literal("process"),

    habitId: habitEntityIdSchema,

    operationId: habitEntityIdSchema,

    expectedVersion: habitExpectedVersionSchema,

    batchSize: habitDeletionBatchSizeSchema.optional(),
  })
  .strict();

/* =========================================================
   Finalize Permanent Deletion
========================================================= */

export const habitDeletionFinalizeRequestSchema = z
  .object({
    action: z.literal("finalize"),

    habitId: habitEntityIdSchema,

    operationId: habitEntityIdSchema,

    expectedVersion: habitExpectedVersionSchema,
  })
  .strict();

/* =========================================================
   Unified API Request
========================================================= */

export const habitDeletionApiRequestSchema =
  z.discriminatedUnion("action", [
    habitDeletionBeginRequestSchema,
    habitDeletionStatusRequestSchema,
    habitDeletionProcessRequestSchema,
    habitDeletionFinalizeRequestSchema,
  ]);

export type HabitDeletionApiRequest = z.infer<
  typeof habitDeletionApiRequestSchema
>;