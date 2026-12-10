import type {
  EntityId,
  UserId,
} from "@/types/common";

import type {
  GoalProgressOperation,
  GoalProgressRecord,
  GoalProgressRecordRevision,
} from "@/types/goalProgress";

/* =========================================================
   Progress integrity context
   ========================================================= */

/**
 * Independently established identity context for a
 * progress record integrity check.
 *
 * The ownership context must originate from a trusted,
 * authenticated operation rather than from the record
 * or revision being validated.
 */
export interface GoalProgressIntegrityContext {
  userId: UserId;
  goalId: EntityId;
  recordId: EntityId;
}

/* =========================================================
   Progress integrity issue codes
   ========================================================= */

export type GoalProgressIntegrityIssueCode =
  | "record_identity_mismatch"
  | "record_ownership_mismatch"
  | "record_goal_mismatch"
  | "revision_record_mismatch"
  | "revision_ownership_mismatch"
  | "revision_goal_mismatch"
  | "current_revision_mismatch"
  | "measurement_revision_mismatch"
  | "effective_date_mismatch"
  | "operation_mismatch"
  | "status_mismatch"
  | "notes_mismatch"
  | "original_revision_timestamp_mismatch"
  | "revision_before_record_creation"
  | "revision_after_record_update"
  | "void_timestamp_mismatch";

/* =========================================================
   Progress integrity issues
   ========================================================= */

/**
 * Describes a contextual integrity violation involving
 * an authoritative progress record or historical revision.
 *
 * Diagnostics contain identifiers and classifications
 * rather than complete document payloads.
 */
export interface GoalProgressIntegrityIssue {
  code: GoalProgressIntegrityIssueCode;

  recordId: EntityId;

  revisionId?: EntityId;

  revision?: number;
}

/* =========================================================
   Progress integrity result
   ========================================================= */

/**
 * Represents the outcome of contextual progress
 * integrity validation.
 *
 * Individual document validation, authentication,
 * authorization, and transactional persistence remain
 * separate responsibilities.
 */
export type GoalProgressIntegrityResult =
  | {
      valid: true;

      issues: [];
    }
  | {
      valid: false;

      issues: [
        GoalProgressIntegrityIssue,
        ...GoalProgressIntegrityIssue[],
      ];
    };

/* =========================================================
   Integrity result construction
   ========================================================= */

function createIntegrityResult(
  issues: GoalProgressIntegrityIssue[],
): GoalProgressIntegrityResult {
  const [firstIssue, ...remainingIssues] = issues;

  if (firstIssue === undefined) {
    return {
      valid: true,

      issues: [],
    };
  }

  return {
    valid: false,

    issues: [
      firstIssue,
      ...remainingIssues,
    ],
  };
}

/* =========================================================
   Record and revision identity validation
   ========================================================= */

/**
 * Validates the identity relationships between an
 * individually validated authoritative progress record
 * and its individually validated current revision.
 *
 * The context must be established independently of
 * both documents.
 *
 * This function does not validate payload consistency,
 * timestamps, historical revision sequences, or
 * lifecycle transitions.
 */
export function validateGoalProgressRecordRevisionIdentity(
  record: Readonly<GoalProgressRecord>,
  revision: Readonly<GoalProgressRecordRevision>,
  context: Readonly<GoalProgressIntegrityContext>,
): GoalProgressIntegrityResult {
  const issues: GoalProgressIntegrityIssue[] = [];

  /* -------------------------------------------------------
     Authoritative record identity
     ------------------------------------------------------- */

  if (record.id !== context.recordId) {
    issues.push({
      code: "record_identity_mismatch",

      recordId: record.id,
    });
  }

  if (record.userId !== context.userId) {
    issues.push({
      code: "record_ownership_mismatch",

      recordId: record.id,
    });
  }

  if (record.goalId !== context.goalId) {
    issues.push({
      code: "record_goal_mismatch",

      recordId: record.id,
    });
  }

  /* -------------------------------------------------------
     Historical revision identity
     ------------------------------------------------------- */

  if (revision.recordId !== context.recordId) {
    issues.push({
      code: "revision_record_mismatch",

      recordId: revision.recordId,

      revisionId: revision.id,

      revision: revision.revision,
    });
  }

  if (revision.userId !== context.userId) {
    issues.push({
      code: "revision_ownership_mismatch",

      recordId: revision.recordId,

      revisionId: revision.id,

      revision: revision.revision,
    });
  }

  if (revision.goalId !== context.goalId) {
    issues.push({
      code: "revision_goal_mismatch",

      recordId: revision.recordId,

      revisionId: revision.id,

      revision: revision.revision,
    });
  }

  /* -------------------------------------------------------
     Current revision reference
     ------------------------------------------------------- */

  if (revision.revision !== record.currentRevision) {
    issues.push({
      code: "current_revision_mismatch",

      recordId: record.id,

      revisionId: revision.id,

      revision: revision.revision,
    });
  }

  /* -------------------------------------------------------
     Final integrity result
     ------------------------------------------------------- */

  return createIntegrityResult(issues);
}

/* =========================================================
   Progress operation equality
   ========================================================= */

/**
 * Compares two individually validated progress operations
 * by their discriminator and domain-specific payload.
 *
 * Object identity and property insertion order do not
 * affect equality.
 */
export function areGoalProgressOperationsEqual(
  first: Readonly<GoalProgressOperation>,
  second: Readonly<GoalProgressOperation>,
): boolean {
  switch (first.type) {
    case "set_value":
      return (
        second.type === "set_value" &&
        first.value === second.value
      );

    case "add_contribution":
      return (
        second.type === "add_contribution" &&
        first.amount === second.amount
      );

    case "subtract_contribution":
      return (
        second.type === "subtract_contribution" &&
        first.amount === second.amount
      );

    case "set_percentage":
      return (
        second.type === "set_percentage" &&
        first.percentage === second.percentage
      );

    case "record_assessment":
      return (
        second.type === "record_assessment" &&
        first.assessment === second.assessment
      );

    case "record_observation":
      return (
        second.type === "record_observation" &&
        first.value === second.value &&
        first.assessmentSlotKey ===
          second.assessmentSlotKey
      );

    default: {
      const exhaustiveOperation: never = first;

      void exhaustiveOperation;

      return false;
    }
  }
}

/* =========================================================
   Record and revision payload validation
   ========================================================= */

/**
 * Validates payload consistency between an individually
 * validated authoritative progress record and its
 * individually validated current historical revision.
 *
 * Historical revisions preceding the current revision
 * are not required to match the authoritative payload.
 *
 * Identity, timestamps, historical revision sequences,
 * lifecycle transitions, and measurement configuration
 * compatibility are evaluated separately.
 */
export function validateGoalProgressRecordRevisionPayload(
  record: Readonly<GoalProgressRecord>,
  revision: Readonly<GoalProgressRecordRevision>,
): GoalProgressIntegrityResult {
  const issues: GoalProgressIntegrityIssue[] = [];

  function addIssue(
    code: GoalProgressIntegrityIssueCode,
  ): void {
    issues.push({
      code,

      recordId: record.id,

      revisionId: revision.id,

      revision: revision.revision,
    });
  }

  /* -------------------------------------------------------
     Measurement revision reference
     ------------------------------------------------------- */

  if (
    record.measurementRevision !==
    revision.measurementRevision
  ) {
    addIssue(
      "measurement_revision_mismatch",
    );
  }

  /* -------------------------------------------------------
     Effective date
     ------------------------------------------------------- */

  if (
    record.effectiveDateKey !==
    revision.effectiveDateKey
  ) {
    addIssue(
      "effective_date_mismatch",
    );
  }

  /* -------------------------------------------------------
     Progress operation
     ------------------------------------------------------- */

  if (
    !areGoalProgressOperationsEqual(
      record.operation,
      revision.operation,
    )
  ) {
    addIssue(
      "operation_mismatch",
    );
  }

  /* -------------------------------------------------------
     Record status
     ------------------------------------------------------- */

  if (record.status !== revision.status) {
    addIssue(
      "status_mismatch",
    );
  }

  /* -------------------------------------------------------
     Optional notes reference
     ------------------------------------------------------- */

  if (record.notesId !== revision.notesId) {
    addIssue(
      "notes_mismatch",
    );
  }

  /* -------------------------------------------------------
     Final integrity result
     ------------------------------------------------------- */

  return createIntegrityResult(issues);
}

/* =========================================================
   Record and revision timestamp validation
   ========================================================= */

/**
 * Validates timestamp consistency between an individually
 * validated authoritative progress record and its
 * individually validated current historical revision.
 *
 * Timestamps are compared as absolute moments rather
 * than serialized string representations.
 *
 * Effective calendar dates remain independent of
 * recording and revision creation chronology.
 *
 * Complete historical revision chronology is evaluated
 * separately.
 */
export function validateGoalProgressRecordRevisionTimestamps(
  record: Readonly<GoalProgressRecord>,
  revision: Readonly<GoalProgressRecordRevision>,
): GoalProgressIntegrityResult {
  const issues: GoalProgressIntegrityIssue[] = [];

  const recordCreatedAt = Date.parse(
    record.createdAt,
  );

  const recordUpdatedAt = Date.parse(
    record.updatedAt,
  );

  const revisionCreatedAt = Date.parse(
    revision.createdAt,
  );

  function addIssue(
    code: GoalProgressIntegrityIssueCode,
  ): void {
    issues.push({
      code,

      recordId: record.id,

      revisionId: revision.id,

      revision: revision.revision,
    });
  }

  /* -------------------------------------------------------
     Original revision creation
     ------------------------------------------------------- */

  if (
    revision.revisionType === "original" &&
    revisionCreatedAt !== recordCreatedAt
  ) {
    addIssue(
      "original_revision_timestamp_mismatch",
    );
  }

  /* -------------------------------------------------------
     Revision creation lower boundary
     ------------------------------------------------------- */

  if (
    revisionCreatedAt < recordCreatedAt
  ) {
    addIssue(
      "revision_before_record_creation",
    );
  }

  /* -------------------------------------------------------
     Revision creation upper boundary
     ------------------------------------------------------- */

  if (
    revisionCreatedAt > recordUpdatedAt
  ) {
    addIssue(
      "revision_after_record_update",
    );
  }

  /* -------------------------------------------------------
     Current void timestamp
     ------------------------------------------------------- */

  if (
    record.status === "voided" &&
    revision.revisionType === "void"
  ) {
    if (
      record.voidedAt === undefined ||
      Date.parse(record.voidedAt) !==
        revisionCreatedAt
    ) {
      addIssue(
        "void_timestamp_mismatch",
      );
    }
  }

  /* -------------------------------------------------------
     Final integrity result
     ------------------------------------------------------- */

  return createIntegrityResult(issues);
}

/* =========================================================
   Combined record and current revision consistency
   ========================================================= */

/**
 * Validates contextual consistency between an
 * authoritative progress record and its current
 * historical revision.
 *
 * Both documents must first pass their individual
 * runtime validation schemas.
 *
 * The supplied identity context must originate from
 * a trusted, authenticated operation.
 *
 * All identity, payload, and timestamp checks are
 * evaluated independently so that multiple integrity
 * violations can be reported together.
 *
 * This function does not establish complete historical
 * revision integrity, measurement configuration
 * compatibility, mutation eligibility, authorization,
 * concurrency safety, or transactional persistence.
 */
export function validateGoalProgressRecordRevisionConsistency(
  record: Readonly<GoalProgressRecord>,
  revision: Readonly<GoalProgressRecordRevision>,
  context: Readonly<GoalProgressIntegrityContext>,
): GoalProgressIntegrityResult {
  const identityResult =
    validateGoalProgressRecordRevisionIdentity(
      record,
      revision,
      context,
    );

  const payloadResult =
    validateGoalProgressRecordRevisionPayload(
      record,
      revision,
    );

  const timestampResult =
    validateGoalProgressRecordRevisionTimestamps(
      record,
      revision,
    );

  return createIntegrityResult([
    ...identityResult.issues,
    ...payloadResult.issues,
    ...timestampResult.issues,
  ]);
}