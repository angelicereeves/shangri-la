/* =========================================================
   Pure habit record identity operations

   These functions intentionally do not depend on runtime
   validation schemas, Firebase, or application services.

   Composition and comparison do not replace identifier
   validation. Callers must validate identifier components
   before treating a matching identity as valid.
========================================================= */

/**
 * Composes a deterministic record identifier from its
 * habit identifier and calendar date.
 *
 * This is a pure composition operation. It does not
 * validate the supplied identifier or calendar date.
 */
export function composeHabitRecordId(
  habitId: string,
  dateKey: string
): string {
  return `${habitId}_${dateKey}`;
}

/**
 * Determines whether a record identifier exactly matches
 * its supplied habit identifier and calendar date.
 *
 * No trimming, normalization, case conversion, or
 * implicit runtime type coercion is permitted.
 *
 * A matching identity does not establish that the
 * individual identifier components are valid.
 */
export function matchesHabitRecordIdentity(
  recordId: unknown,
  habitId: unknown,
  dateKey: unknown
): boolean {
  if (
    typeof recordId !== "string" ||
    typeof habitId !== "string" ||
    typeof dateKey !== "string"
  ) {
    return false;
  }

  return (
    recordId === composeHabitRecordId(habitId, dateKey)
  );
}