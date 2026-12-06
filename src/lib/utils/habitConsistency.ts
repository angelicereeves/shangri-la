import type { HabitConsistencyMetadata } from "@/types/habitConsistency";

import {
  HABIT_DELETION_GENERATION_INITIAL,
  HABIT_DELETION_GENERATION_MAX,
  habitDeletionGenerationSchema,
  habitConsistencyMetadataSchema,
} from "@/lib/validation/habitConsistency";

/* =========================================================
   Initial Metadata
========================================================= */

export function createInitialHabitConsistencyMetadata():
  HabitConsistencyMetadata {
  return {
    deletionGeneration: HABIT_DELETION_GENERATION_INITIAL,
  };
}

/* =========================================================
   Persisted Metadata Validation
========================================================= */

export function parseHabitConsistencyMetadata(
  value: unknown,
): HabitConsistencyMetadata {
  return habitConsistencyMetadataSchema.parse(value);
}

/* =========================================================
   Metadata Resolution

   A nonexistent document represents an account that has
   not yet established persistent consistency metadata.

   An existing malformed document must never be treated
   as an uninitialized document.
========================================================= */

export function resolveHabitConsistencyMetadata(
  documentExists: boolean,
  value: unknown,
): HabitConsistencyMetadata {
  if (!documentExists) {
    if (value !== undefined) {
      throw new Error(
        "A nonexistent habit consistency document cannot contain data.",
      );
    }

    return createInitialHabitConsistencyMetadata();
  }

  return parseHabitConsistencyMetadata(value);
}

/* =========================================================
   Safe Generation Increment
========================================================= */

export function incrementHabitDeletionGeneration(
  generation: unknown,
): number {
  const validatedGeneration =
    habitDeletionGenerationSchema.parse(generation);

  if (
    validatedGeneration >= HABIT_DELETION_GENERATION_MAX
  ) {
    throw new Error(
      "The habit deletion generation cannot be incremented beyond the maximum safe integer.",
    );
  }

  return validatedGeneration + 1;
}

/* =========================================================
   Metadata Advancement

   Returns a new validated metadata object.

   The original metadata object is never mutated.
========================================================= */

export function advanceHabitConsistencyMetadata(
  metadata: unknown,
): HabitConsistencyMetadata {
  const validatedMetadata =
    parseHabitConsistencyMetadata(metadata);

  return {
    deletionGeneration:
      incrementHabitDeletionGeneration(
        validatedMetadata.deletionGeneration,
      ),
  };
}

/* =========================================================
   Generation Comparison

   Both generations must satisfy the persisted generation
   contract before they can be compared.
========================================================= */

export function hasHabitDeletionGenerationChanged(
  previousGeneration: unknown,
  currentGeneration: unknown,
): boolean {
  const previous = habitDeletionGenerationSchema.parse(
    previousGeneration,
  );

  const current = habitDeletionGenerationSchema.parse(
    currentGeneration,
  );

  return previous !== current;
}