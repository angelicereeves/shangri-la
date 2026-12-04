import { z } from "zod";

import {
  HABIT_DELETION_PHASES,
  HABIT_DELETION_LIMITS,
} from "@/config/habitDeletion";

import {
  habitEntityIdSchema,
  habitExpectedVersionSchema,
} from "./habits";

/* =========================================================
   Deletion Phase
========================================================= */

export const habitDeletionPhaseSchema = z.enum(
  HABIT_DELETION_PHASES
);

/* =========================================================
   Deletion Counter
========================================================= */

export const habitDeletionCounterSchema = z
  .number()
  .int()
  .min(0)
  .max(HABIT_DELETION_LIMITS.MAX_COUNTER);

/* =========================================================
   Deletion Batch Size
========================================================= */

export const habitDeletionBatchSizeSchema = z
  .number()
  .int()
  .min(1)
  .max(HABIT_DELETION_LIMITS.MAX_BATCH_SIZE);

/* =========================================================
   Habit Identity Expectation
========================================================= */

export const habitDeletionExpectationSchema = z
  .object({
    version: habitExpectedVersionSchema,

    createdAt: z.iso.datetime(),
  })
  .strict();

/* =========================================================
   Begin Deletion Parameters
========================================================= */

export const beginHabitDeletionSchema = z
  .object({
    habitId: habitEntityIdSchema,

    expectation: habitDeletionExpectationSchema,
  })
  .strict();

/* =========================================================
   Resume Deletion Parameters
========================================================= */

export const resumeHabitDeletionSchema = z
  .object({
    habitId: habitEntityIdSchema,

    operationId: habitEntityIdSchema,
  })
  .strict();

/* =========================================================
   Persistent Deletion Lock
========================================================= */

export const habitDeletionLockSchema = z
  .object({
    id: habitEntityIdSchema,

    userId: habitEntityIdSchema,

    habitId: habitEntityIdSchema,

    operationId: habitEntityIdSchema,

    habitVersion: habitExpectedVersionSchema,

    habitCreatedAt: z.iso.datetime(),

    phase: habitDeletionPhaseSchema,

    deletedRecords: habitDeletionCounterSchema,

    deletedRevisions: habitDeletionCounterSchema,

    version: habitExpectedVersionSchema,

    createdAt: z.iso.datetime(),

    updatedAt: z.iso.datetime(),
  })
  .strict()
  .superRefine((lock, context) => {
    if (lock.id !== lock.habitId) {
      context.addIssue({
        code: "custom",

        path: ["id"],

        message:
          "The deletion lock ID must match its habit ID.",
      });
    }

    if (
      lock.phase === "records" &&
      lock.deletedRevisions !== 0
    ) {
      context.addIssue({
        code: "custom",

        path: ["deletedRevisions"],

        message:
          "Revisions cannot be deleted during the record cleanup phase.",
      });
    }

    if (
      !Number.isSafeInteger(
        lock.deletedRecords +
          lock.deletedRevisions +
          1
      )
    ) {
      context.addIssue({
        code: "custom",

        path: ["deletedRecords"],

        message:
          "The combined deletion count exceeds the supported limit.",
      });
    }

    if (
      Date.parse(lock.createdAt) <
      Date.parse(lock.habitCreatedAt)
    ) {
      context.addIssue({
        code: "custom",

        path: ["createdAt"],

        message:
          "A deletion lock cannot predate its habit.",
      });
    }

    if (
      Date.parse(lock.updatedAt) <
      Date.parse(lock.createdAt)
    ) {
      context.addIssue({
        code: "custom",

        path: ["updatedAt"],

        message:
          "The update timestamp cannot predate the creation timestamp.",
      });
    }

    if (
      lock.version === 1 &&
      (
        lock.phase !== "records" ||
        lock.deletedRecords !== 0 ||
        lock.deletedRevisions !== 0
      )
    ) {
      context.addIssue({
        code: "custom",

        path: ["version"],

        message:
          "A new deletion lock must begin in the record cleanup phase with zero deleted documents.",
      });
    }
  });