import type {
  GoalProgressRecord,
  GoalProgressRecordRevision,
} from "@/types/goalProgress";

import type {
  GoalMeasurementRevision,
} from "@/types/goalRevision";

import {
  goalProgressRecordSchema,
} from "@/lib/validation/goalProgressRecord";

import {
  goalProgressRecordRevisionSchema,
} from "@/lib/validation/goalProgressRevision";

import {
  prepareGoalMeasurementHistory,
} from "../calculation/goalMeasurementHistoryPreparation";

import {
  validateGoalProgressHistoryIntegrity,
} from "../utils/goalProgressHistoryIntegrity";

import {
  validateGoalProgressRecordAgainstMeasurementRevision,
  validateGoalProgressRevisionAgainstMeasurementRevision,
} from "../utils/goalProgressMeasurementCompatibility";

/* =========================================================
   Complete progress history contracts
   ========================================================= */

export interface GoalProgressMutationHistoryInput {
  readonly userId: string;
  readonly goalId: string;

  readonly records: unknown;
  readonly revisions: unknown;
  readonly measurementRevisions: unknown;
}

export type GoalProgressMutationHistoryErrorCode =
  | "invalid_history_input"
  | "invalid_history_context"
  | "invalid_records"
  | "invalid_revisions"
  | "invalid_record"
  | "invalid_revision"
  | "record_ownership_mismatch"
  | "record_goal_mismatch"
  | "revision_ownership_mismatch"
  | "revision_goal_mismatch"
  | "duplicate_record_id"
  | "duplicate_record_sequence"
  | "duplicate_revision_id"
  | "duplicate_operation_id"
  | "orphaned_revision"
  | "missing_record_history"
  | "invalid_record_history"
  | "invalid_measurement_history"
  | "missing_measurement_revision"
  | "incompatible_record_operation"
  | "incompatible_revision_operation";

export interface ValidatedGoalProgressMutationHistory {
  status: "success";

  records: GoalProgressRecord[];
  revisions: GoalProgressRecordRevision[];
  measurementRevisions: GoalMeasurementRevision[];
}

export interface FailedGoalProgressMutationHistory {
  status: "error";

  errorCode: GoalProgressMutationHistoryErrorCode;

  recordId?: string;
  revisionId?: string;
  measurementRevision?: number;
}

export type GoalProgressMutationHistoryResult =
  | ValidatedGoalProgressMutationHistory
  | FailedGoalProgressMutationHistory;

/* =========================================================
   Internal error construction
   ========================================================= */

function failure(
  errorCode: GoalProgressMutationHistoryErrorCode,
  details?: Pick<
    FailedGoalProgressMutationHistory,
    "recordId" | "revisionId" | "measurementRevision"
  >,
): FailedGoalProgressMutationHistory {
  return {
    status: "error",
    errorCode,
    ...details,
  };
}

/* =========================================================
   Complete supplied progress history validation
   ========================================================= */

/**
 * Validates the internal consistency of a supplied goal's
 * authoritative progress records, immutable progress
 * revisions and historical measurement revisions.
 *
 * The caller remains responsible for authorization,
 * database collection completeness and transactional
 * consistency.
 *
 * No caller-owned documents or collections are mutated.
 */
export function validateGoalProgressMutationHistory(
  input: GoalProgressMutationHistoryInput,
): GoalProgressMutationHistoryResult {
  if (
    input === null ||
    typeof input !== "object" ||
    Array.isArray(input)
  ) {
    return failure("invalid_history_input");
  }

  if (
    typeof input.userId !== "string" ||
    input.userId.trim().length === 0 ||
    typeof input.goalId !== "string" ||
    input.goalId.trim().length === 0
  ) {
    return failure("invalid_history_context");
  }

  if (!Array.isArray(input.records)) {
    return failure("invalid_records");
  }

  if (!Array.isArray(input.revisions)) {
    return failure("invalid_revisions");
  }

  const context = {
    userId: input.userId,
    goalId: input.goalId,
  };

  const records: GoalProgressRecord[] = [];
  const revisions: GoalProgressRecordRevision[] = [];

  const recordsById = new Map<
    string,
    GoalProgressRecord
  >();

  const revisionsByRecordId = new Map<
    string,
    GoalProgressRecordRevision[]
  >();

  const recordSequences = new Set<number>();
  const revisionIds = new Set<string>();
  const operationIds = new Set<string>();

  /* -----------------------------------------------------
     Authoritative progress records
     ----------------------------------------------------- */

  for (const candidate of input.records) {
    const validation =
      goalProgressRecordSchema.safeParse(candidate);

    if (!validation.success) {
      return failure("invalid_record");
    }

    const record = validation.data;

    if (record.userId !== context.userId) {
      return failure("record_ownership_mismatch", {
        recordId: record.id,
      });
    }

    if (record.goalId !== context.goalId) {
      return failure("record_goal_mismatch", {
        recordId: record.id,
      });
    }

    if (recordsById.has(record.id)) {
      return failure("duplicate_record_id", {
        recordId: record.id,
      });
    }

    if (recordSequences.has(record.sequence)) {
      return failure("duplicate_record_sequence", {
        recordId: record.id,
      });
    }

    recordsById.set(record.id, record);
    recordSequences.add(record.sequence);

    revisionsByRecordId.set(record.id, []);

    records.push(record);
  }

  /* -----------------------------------------------------
     Immutable progress revisions
     ----------------------------------------------------- */

  for (const candidate of input.revisions) {
    const validation =
      goalProgressRecordRevisionSchema.safeParse(
        candidate,
      );

    if (!validation.success) {
      return failure("invalid_revision");
    }

    const revision = validation.data;

    const details = {
      recordId: revision.recordId,
      revisionId: revision.id,
    };

    if (revision.userId !== context.userId) {
      return failure(
        "revision_ownership_mismatch",
        details,
      );
    }

    if (revision.goalId !== context.goalId) {
      return failure(
        "revision_goal_mismatch",
        details,
      );
    }

    if (revisionIds.has(revision.id)) {
      return failure("duplicate_revision_id", details);
    }

    if (operationIds.has(revision.operationId)) {
      return failure("duplicate_operation_id", details);
    }

    const recordHistory = revisionsByRecordId.get(
      revision.recordId,
    );

    if (recordHistory === undefined) {
      return failure("orphaned_revision", details);
    }

    revisionIds.add(revision.id);
    operationIds.add(revision.operationId);

    recordHistory.push(revision);
    revisions.push(revision);
  }

  /* -----------------------------------------------------
     Complete record revision integrity
     ----------------------------------------------------- */

  for (const record of records) {
    const recordHistory = revisionsByRecordId.get(
      record.id,
    );

    if (
      recordHistory === undefined ||
      recordHistory.length === 0
    ) {
      return failure("missing_record_history", {
        recordId: record.id,
      });
    }

    const integrity =
      validateGoalProgressHistoryIntegrity(
        record,
        recordHistory,
        {
          ...context,
          recordId: record.id,
        },
      );

    if (!integrity.valid) {
      return failure("invalid_record_history", {
        recordId: record.id,
      });
    }
  }

  /* -----------------------------------------------------
     Historical measurement revision preparation
     ----------------------------------------------------- */

  const measurementHistory =
    prepareGoalMeasurementHistory({
      ...context,

      measurementRevisions:
        input.measurementRevisions,

      records: records.map((record) => ({
        id: record.id,
        sequence: record.sequence,
        measurementRevision:
          record.measurementRevision,
        effectiveDateKey:
          record.effectiveDateKey,
        operation: record.operation,
        status: record.status,
      })),
    });

  if (measurementHistory.status === "error") {
    return failure(
      measurementHistory.errorCode ===
        "missing_record_measurement_revision"
        ? "missing_measurement_revision"
        : "invalid_measurement_history",
      {
        ...(measurementHistory.recordId !== undefined
          ? {
              recordId:
                measurementHistory.recordId,
            }
          : {}),

        ...(measurementHistory.measurementRevision !==
        undefined
          ? {
              measurementRevision:
                measurementHistory.measurementRevision,
            }
          : {}),
      },
    );
  }

  const measurementRevisions =
    measurementHistory.revisions.map(
      (partition) => partition.revision,
    );

  const measurementsByRevision = new Map<
    number,
    GoalMeasurementRevision
  >();

  for (const revision of measurementRevisions) {
    measurementsByRevision.set(
      revision.revision,
      revision,
    );
  }

  /* -----------------------------------------------------
     Authoritative record measurement compatibility
     ----------------------------------------------------- */

  for (const record of records) {
    const measurementRevision =
      measurementsByRevision.get(
        record.measurementRevision,
      );

    if (measurementRevision === undefined) {
      return failure("missing_measurement_revision", {
        recordId: record.id,
        measurementRevision:
          record.measurementRevision,
      });
    }

    const compatibility =
      validateGoalProgressRecordAgainstMeasurementRevision(
        record,
        measurementRevision,
        context,
      );

    if (!compatibility.compatible) {
      return failure("incompatible_record_operation", {
        recordId: record.id,
        measurementRevision:
          record.measurementRevision,
      });
    }
  }

  /* -----------------------------------------------------
     Every immutable historical operation must also
     remain compatible with its historical configuration.
     ----------------------------------------------------- */

  for (const revision of revisions) {
    const measurementRevision =
      measurementsByRevision.get(
        revision.measurementRevision,
      );

    const details = {
      recordId: revision.recordId,
      revisionId: revision.id,
      measurementRevision:
        revision.measurementRevision,
    };

    if (measurementRevision === undefined) {
      return failure(
        "missing_measurement_revision",
        details,
      );
    }

    const compatibility =
      validateGoalProgressRevisionAgainstMeasurementRevision(
        revision,
        measurementRevision,
        context,
      );

    if (!compatibility.compatible) {
      return failure(
        "incompatible_revision_operation",
        details,
      );
    }
  }

  /* -----------------------------------------------------
     Independently validated history
     ----------------------------------------------------- */

  return {
    status: "success",
    records,
    revisions,
    measurementRevisions,
  };
}
