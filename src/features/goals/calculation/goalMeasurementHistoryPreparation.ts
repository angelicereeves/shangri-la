import type {
  GoalMeasurementRevision,
} from "@/types/goalRevision";

import type {
  GoalProgressReplayRecord,
} from "@/types/goalProgress";

import {
  goalMeasurementRevisionSchema,
} from "@/lib/validation/goalMeasurementRevision";

import {
  validateGoalRevisionHistory,
} from "../utils/goalRevisionIntegrity";

import {
  prepareGoalProgressReplayRecords,
} from "./goalProgressReplayPreparation";

import type {
  GoalProgressReplayPreparationErrorCode,
} from "./goalProgressReplayPreparation";

/* =========================================================
   Historical replay preparation contracts
   ========================================================= */

export interface GoalMeasurementHistoryPreparationInput {
  readonly userId: string;
  readonly goalId: string;
  readonly measurementRevisions: unknown;
  readonly records: unknown;
}

export type GoalMeasurementHistoryPreparationErrorCode =
  | "invalid_input"
  | "invalid_context"
  | "invalid_measurement_revisions"
  | "invalid_measurement_revision"
  | "invalid_measurement_revision_history"
  | "missing_record_measurement_revision"
  | GoalProgressReplayPreparationErrorCode;

export interface PreparedGoalMeasurementRevision {
  revision: GoalMeasurementRevision;
  records: GoalProgressReplayRecord[];
}

export interface SuccessfulGoalMeasurementHistoryPreparation {
  status: "success";
  revisions: PreparedGoalMeasurementRevision[];
  recordCount: number;
  effectiveRecordCount: number;
  excludedRecordCount: number;
}

export interface FailedGoalMeasurementHistoryPreparation {
  status: "error";
  errorCode: GoalMeasurementHistoryPreparationErrorCode;
  measurementRevision?: number;
  recordId?: string;
}

export type GoalMeasurementHistoryPreparationResult =
  | SuccessfulGoalMeasurementHistoryPreparation
  | FailedGoalMeasurementHistoryPreparation;

/* =========================================================
   Error construction
   ========================================================= */

function preparationError(
  errorCode: GoalMeasurementHistoryPreparationErrorCode,
  diagnostics?: {
    measurementRevision?: number;
    recordId?: string;
  },
): FailedGoalMeasurementHistoryPreparation {
  return {
    status: "error",
    errorCode,
    ...diagnostics,
  };
}

/* =========================================================
   Historical replay preparation
   ========================================================= */

/**
 * Validates and prepares a complete measurement revision
 * history and its authoritative progress replay records.
 *
 * Measurement revisions are ordered by revision number.
 * Progress records retain deterministic effective-date
 * and sequence ordering within their referenced revision.
 *
 * Effective and voided records are retained so subsequent
 * replay can validate their historical compatibility.
 *
 * This function does not execute measurement transitions,
 * apply progress operations, establish authorization,
 * or prove database history completeness.
 *
 * Supplied records must originate from an independently
 * validated, goal-scoped authoritative collection.
 *
 * No caller-owned collections or documents are mutated.
 */
export function prepareGoalMeasurementHistory(
  input: Readonly<GoalMeasurementHistoryPreparationInput>,
): GoalMeasurementHistoryPreparationResult {
  if (
    typeof input !== "object" ||
    input === null ||
    Array.isArray(input)
  ) {
    return preparationError("invalid_input");
  }

  if (
    typeof input.userId !== "string" ||
    input.userId.trim().length === 0 ||
    typeof input.goalId !== "string" ||
    input.goalId.trim().length === 0
  ) {
    return preparationError("invalid_context");
  }

  if (!Array.isArray(input.measurementRevisions)) {
    return preparationError(
      "invalid_measurement_revisions",
    );
  }

  const revisions: GoalMeasurementRevision[] = [];

  /* -----------------------------------------------------
     Individual revision validation
     ----------------------------------------------------- */

  for (const candidate of input.measurementRevisions) {
    const validation =
      goalMeasurementRevisionSchema.safeParse(candidate);

    if (!validation.success) {
      return preparationError(
        "invalid_measurement_revision",
      );
    }

    revisions.push(validation.data);
  }

  /* -----------------------------------------------------
     Complete revision history validation
     ----------------------------------------------------- */

  const historyIntegrity = validateGoalRevisionHistory(
    "measurement",
    revisions,
    {
      userId: input.userId,
      goalId: input.goalId,
    },
  );

  if (!historyIntegrity.valid) {
    return preparationError(
      "invalid_measurement_revision_history",
    );
  }

  /* -----------------------------------------------------
     Deterministic measurement revision ordering
     ----------------------------------------------------- */

  revisions.sort(
    (left, right) => left.revision - right.revision,
  );

  /* -----------------------------------------------------
     Global progress record preparation
     ----------------------------------------------------- */

  const recordPreparation =
    prepareGoalProgressReplayRecords(input.records);

  if (recordPreparation.status === "error") {
    return preparationError(
      recordPreparation.errorCode,
      recordPreparation.recordId !== undefined
        ? {
            recordId: recordPreparation.recordId,
          }
        : undefined,
    );
  }

  /* -----------------------------------------------------
     Indexed revision partitions
     ----------------------------------------------------- */

  const preparedRevisions:
    PreparedGoalMeasurementRevision[] = [];

  const partitions = new Map<
    number,
    PreparedGoalMeasurementRevision
  >();

  for (const revision of revisions) {
    const partition: PreparedGoalMeasurementRevision = {
      revision,
      records: [],
    };

    partitions.set(revision.revision, partition);

    preparedRevisions.push(partition);
  }

  /* -----------------------------------------------------
     Historical record association
     ----------------------------------------------------- */

  for (const record of recordPreparation.records) {
    const partition = partitions.get(
      record.measurementRevision,
    );

    if (partition === undefined) {
      return preparationError(
        "missing_record_measurement_revision",
        {
          measurementRevision:
            record.measurementRevision,
          recordId: record.id,
        },
      );
    }

    partition.records.push(record);
  }

  /* -----------------------------------------------------
     Prepared historical replay result
     ----------------------------------------------------- */

  return {
    status: "success",

    revisions: preparedRevisions,

    recordCount: recordPreparation.records.length,

    effectiveRecordCount:
      recordPreparation.effectiveRecords.length,

    excludedRecordCount:
      recordPreparation.excludedRecordCount,
  };
}
