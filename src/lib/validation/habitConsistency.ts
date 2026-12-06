import { z } from "zod";

/* =========================================================
   Deletion Generation Boundaries
========================================================= */

export const HABIT_DELETION_GENERATION_INITIAL = 0;

export const HABIT_DELETION_GENERATION_MAX =
  Number.MAX_SAFE_INTEGER;

/* =========================================================
   Deletion Generation Validation

   Generations must be non-negative safe integers.

   Values outside the safe integer range cannot reliably
   represent individual generation increments.
========================================================= */

export const habitDeletionGenerationSchema = z
  .number()
  .int()
  .min(HABIT_DELETION_GENERATION_INITIAL)
  .max(HABIT_DELETION_GENERATION_MAX);

/* =========================================================
   Persistent Habit Consistency Metadata

   Unknown fields are rejected to enforce the complete
   persisted document contract.
========================================================= */

export const habitConsistencyMetadataSchema = z
  .object({
    deletionGeneration: habitDeletionGenerationSchema,
  })
  .strict();