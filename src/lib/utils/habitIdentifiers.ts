import {
  habitDateKeySchema,
  habitEntityIdSchema,
  habitRecordIdSchema,
} from "@/lib/validation/habits";

import {
  composeHabitRecordId,
} from "./habitRecordIdentity";

import type {
  DateKey,
  EntityId,
} from "@/types/common";

/* =========================================================
   Deterministic habit record identifier
========================================================= */

/**
 * Constructs the canonical identifier for a habit record.
 *
 * Each habit may have exactly one record per calendar date.
 *
 * Identifier values are preserved exactly without trimming,
 * normalization, case conversion, or truncation.
 *
 * The resulting identifier is validated independently from
 * the habit identifier because composite record identifiers
 * have a larger permitted maximum length.
 */
export function createHabitRecordId(
  habitId: EntityId,
  dateKey: DateKey
): EntityId {
  const validatedHabitId =
    habitEntityIdSchema.parse(habitId);

  const validatedDateKey =
    habitDateKeySchema.parse(dateKey);

  const recordId = composeHabitRecordId(
    validatedHabitId,
    validatedDateKey
  );

  return habitRecordIdSchema.parse(recordId);
}