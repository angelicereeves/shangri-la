import {
  HABIT_RECORD_IDENTITY_MISMATCH,
  habitRecordSchema,
} from "./habits";

import {
  HabitRecordIntegrityError,
} from "@/lib/errors/habitRecordErrors";

import type { HabitRecord } from "@/types/habits";

/* =========================================================
   Habit record parsing boundary
========================================================= */

/**
 * Validates a complete habit record while preserving the
 * distinction between malformed data and inconsistent
 * deterministic record identity.
 *
 * Only an isolated cross-field identity mismatch is
 * classified as a domain integrity error.
 *
 * All other validation failures retain their original
 * Zod error, including failures containing both malformed
 * fields and an identity mismatch.
 */
export function parseHabitRecord(
  input: unknown
): HabitRecord {
  const result = habitRecordSchema.safeParse(input);

  if (result.success) {
    return result.data;
  }

  const issues = result.error.issues;

  if (issues.length === 1) {
    const issue = issues[0];

    if (
      issue.code === "custom" &&
      issue.path.length === 1 &&
      issue.path[0] === "id" &&
      issue.params?.reason ===
        HABIT_RECORD_IDENTITY_MISMATCH
    ) {
      throw new HabitRecordIntegrityError(
        issue.message
      );
    }
  }

  throw result.error;
}