import type {
  EntityId,
} from "@/types/common";

import type {
  GoalProgressReplayRecord,
} from "@/types/goalProgress";

import {
  goalProgressReplayRecordSchema,
} from "@/lib/validation/goalProgressRecord";

/* =========================================================
   Replay preparation contracts
   ========================================================= */

export type GoalProgressReplayPreparationErrorCode =
  | "invalid_record"
  | "duplicate_record"
  | "duplicate_sequence";

export type GoalProgressReplayPreparationResult =
  | {
      status: "success";
      records: GoalProgressReplayRecord[];
      effectiveRecords: GoalProgressReplayRecord[];
      excludedRecordCount: number;
    }
  | {
      status: "error";
      errorCode: GoalProgressReplayPreparationErrorCode;
      recordId?: EntityId;
    };

function preparationError(
  errorCode: GoalProgressReplayPreparationErrorCode,
  recordId?: EntityId,
): GoalProgressReplayPreparationResult {
  return {
    status: "error",
    errorCode,
    ...(recordId !== undefined ? { recordId } : {}),
  };
}

/* =========================================================
   Deterministic record ordering
   ========================================================= */

/**
 * Orders progress records by their effective calendar date,
 * followed by their unique sequence number.
 *
 * Recording timestamps and input collection order do not
 * determine historical replay order.
 */
export function compareGoalProgressReplayRecords(
  first: Readonly<GoalProgressReplayRecord>,
  second: Readonly<GoalProgressReplayRecord>,
): number {
  if (first.effectiveDateKey < second.effectiveDateKey) {
    return -1;
  }

  if (first.effectiveDateKey > second.effectiveDateKey) {
    return 1;
  }

  return first.sequence - second.sequence;
}

/* =========================================================
   Safe diagnostic extraction
   ========================================================= */

function extractRecordId(
  input: unknown,
): EntityId | undefined {
  if (
    typeof input !== "object" ||
    input === null ||
    !("id" in input)
  ) {
    return undefined;
  }

  return (
    typeof input.id === "string" &&
    input.id.trim().length > 0
  )
    ? input.id
    : undefined;
}

/* =========================================================
   Public replay preparation
   ========================================================= */

/**
 * Validates and orders authoritative progress records.
 *
 * Guarantees:
 *
 * - Runtime validation of every supplied record.
 * - Duplicate identifier and sequence detection.
 * - Validation of effective and voided records.
 * - Deterministic chronological ordering on success.
 * - Independent output collections.
 * - No mutation of supplied records.
 *
 * Historical measurement compatibility, revision
 * transitions, lifecycle eligibility, and arithmetic
 * remain separate responsibilities.
 *
 * Expected complexity:
 * O(N log N) time and O(N) auxiliary space.
 */
export function prepareGoalProgressReplayRecords(
  input: unknown,
): GoalProgressReplayPreparationResult {
  if (!Array.isArray(input)) {
    return preparationError("invalid_record");
  }

  const records: GoalProgressReplayRecord[] = [];

  const recordIds = new Set<EntityId>();
  const sequences = new Set<number>();

  for (const candidate of input) {
    const validation =
      goalProgressReplayRecordSchema.safeParse(candidate);

    if (!validation.success) {
      return preparationError(
        "invalid_record",
        extractRecordId(candidate),
      );
    }

    const record = validation.data;

    if (recordIds.has(record.id)) {
      return preparationError(
        "duplicate_record",
        record.id,
      );
    }

    if (sequences.has(record.sequence)) {
      return preparationError(
        "duplicate_sequence",
        record.id,
      );
    }

    recordIds.add(record.id);
    sequences.add(record.sequence);

    records.push(record);
  }

  records.sort(compareGoalProgressReplayRecords);

  const effectiveRecords = records.filter(
    (record) => record.status === "effective",
  );

  return {
    status: "success",
    records,
    effectiveRecords,
    excludedRecordCount:
      records.length - effectiveRecords.length,
  };
}
