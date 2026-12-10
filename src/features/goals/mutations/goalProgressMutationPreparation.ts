import {
  goalEntityIdSchema,
  goalTimestampSchema,
} from "@/lib/validation/goalPrimitives";

import {
  goalProgressRecordSchema,
} from "@/lib/validation/goalProgressRecord";

import {
  goalProgressRecordRevisionSchema,
} from "@/lib/validation/goalProgressRevision";

import type {
  GoalProgressRecord,
  GoalProgressRecordRevision,
  GoalProgressRevisionType,
} from "@/types/goalProgress";

import {
  validateGoalProgressRecordRevisionConsistency,
} from "../utils/goalProgressIntegrity";

import {
  validateGoalProgressMutationEligibility,
} from "./goalProgressMutationEligibility";

import type {
  GoalProgressMutationEligibilityErrorCode,
} from "./goalProgressMutationEligibility";

/* =========================================================
   Mutation preparation contracts
   ========================================================= */

export interface GoalProgressMutationPreparationInput {
  readonly type: unknown;
  readonly input: unknown;
  readonly context: unknown;
  readonly record: unknown;
  readonly currentRevision: unknown;

  readonly metadata: unknown;
}

export interface GoalProgressMutationMetadata {
  readonly revisionId: string;
  readonly timestamp: string;

  readonly notesId?: string;
  readonly reasonId?: string;
}

export type GoalProgressMutationPreparationErrorCode =
  | GoalProgressMutationEligibilityErrorCode
  | "invalid_preparation_input"
  | "invalid_current_revision"
  | "inconsistent_current_revision"
  | "invalid_mutation_metadata"
  | "duplicate_revision_id"
  | "duplicate_operation_id"
  | "invalid_mutation_timestamp"
  | "missing_notes_reference"
  | "unexpected_notes_reference"
  | "missing_reason_reference"
  | "unexpected_reason_reference"
  | "invalid_prepared_record"
  | "invalid_prepared_revision"
  | "inconsistent_prepared_revision";

export type GoalProgressMutationPreparationResult =
  | {
      status: "success";

      record: GoalProgressRecord;

      revision: GoalProgressRecordRevision;

      previousHistoryVersion: number;

      historyVersion: number;
    }
  | {
      status: "error";

      errorCode:
        GoalProgressMutationPreparationErrorCode;
    };

/* =========================================================
   Internal helpers
   ========================================================= */

function failure(
  errorCode: GoalProgressMutationPreparationErrorCode,
): GoalProgressMutationPreparationResult {
  return {
    status: "error",
    errorCode,
  };
}

function parseMetadata(
  input: unknown,
): GoalProgressMutationMetadata | null {
  if (
    typeof input !== "object" ||
    input === null ||
    Array.isArray(input)
  ) {
    return null;
  }

  const candidate =
    input as Record<string, unknown>;

  const revisionId =
    goalEntityIdSchema.safeParse(candidate.revisionId);

  const timestamp =
    goalTimestampSchema.safeParse(candidate.timestamp);

  const notesId =
    goalEntityIdSchema.optional().safeParse(
      candidate.notesId,
    );

  const reasonId =
    goalEntityIdSchema.optional().safeParse(
      candidate.reasonId,
    );

  if (
    !revisionId.success ||
    !timestamp.success ||
    !notesId.success ||
    !reasonId.success
  ) {
    return null;
  }

  return {
    revisionId: revisionId.data,
    timestamp: timestamp.data,

    ...(notesId.data !== undefined
      ? { notesId: notesId.data }
      : {}),

    ...(reasonId.data !== undefined
      ? { reasonId: reasonId.data }
      : {}),
  };
}

/* =========================================================
   Unified mutation preparation
   ========================================================= */

/**
 * Prepares a correction, void, or restoration without
 * modifying the supplied authoritative record or its
 * existing immutable revision.
 *
 * The caller supplies trusted identity context,
 * revision identifiers, timestamps, and references
 * for separately managed notes and reasons.
 *
 * Historical measurement compatibility, complete
 * revision history validation, operation deduplication,
 * recalculation, authorization, and transactional
 * persistence are separate responsibilities.
 */
export function prepareGoalProgressMutation(
  input: GoalProgressMutationPreparationInput,
): GoalProgressMutationPreparationResult {
  if (
    typeof input !== "object" ||
    input === null ||
    Array.isArray(input)
  ) {
    return failure("invalid_preparation_input");
  }

  const eligibility =
    validateGoalProgressMutationEligibility(
      input.type,
      input.input,
      input.context,
      input.record,
    );

  if (eligibility.status === "error") {
    return failure(eligibility.errorCode);
  }

  const {
    request,
    record,
    context,
  } = eligibility;

  const parsedCurrentRevision =
    goalProgressRecordRevisionSchema.safeParse(
      input.currentRevision,
    );

  if (!parsedCurrentRevision.success) {
    return failure("invalid_current_revision");
  }

  const currentRevision =
    parsedCurrentRevision.data;

  const integrityContext = {
    userId: context.userId,
    goalId: context.goalId,
    recordId: record.id,
  };

  const currentIntegrity =
    validateGoalProgressRecordRevisionConsistency(
      record,
      currentRevision,
      integrityContext,
    );

  if (!currentIntegrity.valid) {
    return failure("inconsistent_current_revision");
  }

  const metadata = parseMetadata(input.metadata);

  if (metadata === null) {
    return failure("invalid_mutation_metadata");
  }

  if (metadata.revisionId === currentRevision.id) {
    return failure("duplicate_revision_id");
  }

  if (
    request.input.operationId === record.operationId ||
    request.input.operationId === currentRevision.operationId
  ) {
    return failure("duplicate_operation_id");
  }

  if (
    Date.parse(metadata.timestamp) <
    Date.parse(record.updatedAt)
  ) {
    return failure("invalid_mutation_timestamp");
  }

  /* -------------------------------------------------------
     Validate separately managed text references
     ------------------------------------------------------- */

  const hasNotes =
    request.type === "correct" &&
    request.input.notes !== undefined;

  const hasReason =
    request.input.reason !== undefined;

  if (hasNotes && metadata.notesId === undefined) {
    return failure("missing_notes_reference");
  }

  if (!hasNotes && metadata.notesId !== undefined) {
    return failure("unexpected_notes_reference");
  }

  if (hasReason && metadata.reasonId === undefined) {
    return failure("missing_reason_reference");
  }

  if (!hasReason && metadata.reasonId !== undefined) {
    return failure("unexpected_reason_reference");
  }

  /* -------------------------------------------------------
     Prepare independent authoritative record
     ------------------------------------------------------- */

  const updatedRecord =
    structuredClone(record);

  updatedRecord.version += 1;

  updatedRecord.currentRevision += 1;

  updatedRecord.updatedAt = metadata.timestamp;

  let revisionType: GoalProgressRevisionType;

  switch (request.type) {
    case "correct": {
      revisionType = "correction";

      updatedRecord.operation =
        structuredClone(
          request.input.correctedOperation,
        );

      if (
        request.input.correctedEffectiveDateKey !==
        undefined
      ) {
        updatedRecord.effectiveDateKey =
          request.input.correctedEffectiveDateKey;
      }

      if (metadata.notesId !== undefined) {
        updatedRecord.notesId = metadata.notesId;
      }

      break;
    }

    case "void": {
      revisionType = "void";

      updatedRecord.status = "voided";

      updatedRecord.voidedAt =
        metadata.timestamp;

      break;
    }

    case "restore": {
      revisionType = "restore";

      updatedRecord.status = "effective";

      delete updatedRecord.voidedAt;

      break;
    }
  }

  /* -------------------------------------------------------
     Generate immutable historical revision
     ------------------------------------------------------- */

  const revision: GoalProgressRecordRevision = {
    id: metadata.revisionId,

    userId: updatedRecord.userId,
    goalId: updatedRecord.goalId,
    recordId: updatedRecord.id,

    operationId: request.input.operationId,

    revision: updatedRecord.currentRevision,

    revisionType,

    measurementRevision:
      updatedRecord.measurementRevision,

    effectiveDateKey:
      updatedRecord.effectiveDateKey,

    operation:
      structuredClone(updatedRecord.operation),

    status: updatedRecord.status,

    createdAt: metadata.timestamp,

    ...(updatedRecord.notesId !== undefined
      ? { notesId: updatedRecord.notesId }
      : {}),

    ...(metadata.reasonId !== undefined
      ? { reasonId: metadata.reasonId }
      : {}),
  };

  /* -------------------------------------------------------
     Validate prepared documents
     ------------------------------------------------------- */

  const parsedRecord =
    goalProgressRecordSchema.safeParse(updatedRecord);

  if (!parsedRecord.success) {
    return failure("invalid_prepared_record");
  }

  const parsedRevision =
    goalProgressRecordRevisionSchema.safeParse(revision);

  if (!parsedRevision.success) {
    return failure("invalid_prepared_revision");
  }

  const preparedIntegrity =
    validateGoalProgressRecordRevisionConsistency(
      parsedRecord.data,
      parsedRevision.data,
      integrityContext,
    );

  if (!preparedIntegrity.valid) {
    return failure("inconsistent_prepared_revision");
  }

  return {
    status: "success",

    record: parsedRecord.data,

    revision: parsedRevision.data,

    previousHistoryVersion:
      context.historyVersion,

    historyVersion:
      context.historyVersion + 1,
  };
}
