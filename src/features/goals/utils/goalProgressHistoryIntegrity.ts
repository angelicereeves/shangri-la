import type {
  EntityId,
} from "@/types/common";

import type {
  GoalProgressRecord,
  GoalProgressRecordRevision,
  GoalProgressRecordStatus,
  GoalProgressRevisionType,
} from "@/types/goalProgress";

import type {
  GoalProgressIntegrityIssue,
  GoalProgressIntegrityIssueCode,
  GoalProgressIntegrityContext,
} from "./goalProgressIntegrity";

import {
  areGoalProgressOperationsEqual,
  validateGoalProgressRecordRevisionConsistency,
} from "./goalProgressIntegrity";
/* =========================================================
   Historical progress integrity issue codes
   ========================================================= */

export type GoalProgressHistoryIntegrityIssueCode =
  | GoalProgressIntegrityIssueCode
  | "empty_revision_history"
  | "duplicate_revision_id"
  | "duplicate_revision_number"
  | "duplicate_revision_operation_id"
  | "missing_original_revision"
  | "missing_revision_range"
  | "revision_exceeds_current_revision"
  | "missing_current_revision"
  | "ambiguous_current_revision"
  | "revision_timestamp_regression"
  | "invalid_lifecycle_transition"
  | "historical_measurement_revision_changed"
  | "lifecycle_operation_changed"
  | "lifecycle_effective_date_changed"
  | "lifecycle_notes_changed";

/* =========================================================
   Historical progress integrity issues
   ========================================================= */

/**
 * Describes an integrity violation within a complete
 * historical progress revision chain.
 *
 * Diagnostics contain identifiers, revision numbers,
 * and classifications rather than complete historical
 * document payloads.
 *
 * Missing revision ranges are inclusive and represented
 * without allocating an array of missing revision numbers.
 */
export interface GoalProgressHistoryIntegrityIssue
  extends Omit<GoalProgressIntegrityIssue, "code"> {
  code: GoalProgressHistoryIntegrityIssueCode;

  previousRevisionId?: EntityId;

  previousRevision?: number;

  expectedRevision?: number;

  missingFromRevision?: number;

  missingThroughRevision?: number;
}

/* =========================================================
   Historical progress integrity result
   ========================================================= */

/**
 * Represents the outcome of validating a complete
 * historical progress revision chain.
 *
 * Individual document validation, authenticated ownership,
 * transactional persistence, and operation idempotency
 * remain separate responsibilities.
 */
export type GoalProgressHistoryIntegrityResult =
  | {
      valid: true;

      issues: [];
    }
  | {
      valid: false;

      issues: [
        GoalProgressHistoryIntegrityIssue,
        ...GoalProgressHistoryIntegrityIssue[],
      ];
    };

    /* =========================================================
   Historical integrity result construction
   ========================================================= */

function createHistoryIntegrityResult(
  issues: GoalProgressHistoryIntegrityIssue[],
): GoalProgressHistoryIntegrityResult {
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
   Historical ownership and identity validation
   ========================================================= */

/**
 * Validates the authoritative progress record and every
 * historical revision against independently established
 * identity context.
 *
 * All documents must first pass their individual runtime
 * validation schemas.
 *
 * The supplied context must originate from a trusted,
 * authenticated operation rather than from the documents
 * being validated.
 *
 * Historical revisions are not required to match the
 * authoritative record's current revision number.
 *
 * Duplicate detection, sequence continuity, timestamps,
 * lifecycle transitions, and payload preservation are
 * evaluated separately.
 */
export function validateGoalProgressHistoryIdentity(
  record: Readonly<GoalProgressRecord>,
  revisions: readonly Readonly<GoalProgressRecordRevision>[],
  context: Readonly<GoalProgressIntegrityContext>,
): GoalProgressHistoryIntegrityResult {
  const issues: GoalProgressHistoryIntegrityIssue[] = [];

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
     Historical revision identities
     ------------------------------------------------------- */

  for (const revision of revisions) {
    function addIssue(
      code: GoalProgressHistoryIntegrityIssueCode,
    ): void {
      issues.push({
        code,

        recordId: revision.recordId,

        revisionId: revision.id,

        revision: revision.revision,
      });
    }

    if (revision.recordId !== context.recordId) {
      addIssue("revision_record_mismatch");
    }

    if (revision.userId !== context.userId) {
      addIssue("revision_ownership_mismatch");
    }

    if (revision.goalId !== context.goalId) {
      addIssue("revision_goal_mismatch");
    }
  }

  return createHistoryIntegrityResult(issues);
}

/* =========================================================
   Duplicate historical revision detection
   ========================================================= */

/**
 * Detects duplicate revision document identifiers and
 * duplicate revision numbers within a supplied history.
 *
 * The first occurrence of each identifier or revision
 * number is retained as the diagnostic reference.
 *
 * Every subsequent occurrence is reported independently.
 *
 * Duplicate document identifiers and duplicate revision
 * numbers represent separate integrity violations.
 *
 * This function does not mutate or sort the supplied
 * historical revisions.
 *
 * Mutation operation identifiers are evaluated separately.
 */
export function validateGoalProgressHistoryDuplicates(
  revisions: readonly Readonly<GoalProgressRecordRevision>[],
): GoalProgressHistoryIntegrityResult {
  const issues: GoalProgressHistoryIntegrityIssue[] = [];

  const revisionsById = new Map<
    EntityId,
    Readonly<GoalProgressRecordRevision>
  >();

  const revisionsByNumber = new Map<
    number,
    Readonly<GoalProgressRecordRevision>
  >();

  for (const revision of revisions) {
    /* -----------------------------------------------------
       Duplicate revision document identifier
       ----------------------------------------------------- */

    const previousById = revisionsById.get(
      revision.id,
    );

    if (previousById !== undefined) {
      issues.push({
        code: "duplicate_revision_id",

        recordId: revision.recordId,

        revisionId: revision.id,

        revision: revision.revision,

        previousRevisionId: previousById.id,

        previousRevision: previousById.revision,
      });
    } else {
      revisionsById.set(
        revision.id,
        revision,
      );
    }

    /* -----------------------------------------------------
       Duplicate historical revision number
       ----------------------------------------------------- */

    const previousByNumber = revisionsByNumber.get(
      revision.revision,
    );

    if (previousByNumber !== undefined) {
      issues.push({
        code: "duplicate_revision_number",

        recordId: revision.recordId,

        revisionId: revision.id,

        revision: revision.revision,

        previousRevisionId: previousByNumber.id,

        previousRevision: previousByNumber.revision,
      });
    } else {
      revisionsByNumber.set(
        revision.revision,
        revision,
      );
    }
  }

  return createHistoryIntegrityResult(issues);
}

/* =========================================================
   Historical revision ordering
   ========================================================= */

/**
 * Returns a shallow copy of the supplied history ordered
 * by historical revision number.
 *
 * The supplied array and its historical documents are
 * never modified.
 *
 * Duplicate revision numbers retain their relative input
 * order and are evaluated by duplicate validation.
 */
function sortHistoricalRevisions(
  revisions: readonly Readonly<GoalProgressRecordRevision>[],
): Readonly<GoalProgressRecordRevision>[] {
  return [...revisions].sort(
    (first, second) =>
      first.revision - second.revision,
  );
}

/* =========================================================
   Historical sequence continuity
   ========================================================= */

/**
 * Validates that a complete historical revision sequence
 * exists from revision 1 through the authoritative
 * record's current revision.
 *
 * All documents must first pass their individual runtime
 * validation schemas.
 *
 * Historical documents may be supplied in any order.
 *
 * Missing revisions are represented as inclusive ranges,
 * avoiding allocations proportional to revision numbers.
 *
 * Duplicate revision numbers, original revision semantics,
 * lifecycle transitions, and payload consistency are
 * evaluated separately.
 */
export function validateGoalProgressHistorySequence(
  record: Readonly<GoalProgressRecord>,
  revisions: readonly Readonly<GoalProgressRecordRevision>[],
): GoalProgressHistoryIntegrityResult {
  const issues: GoalProgressHistoryIntegrityIssue[] = [];

  if (revisions.length === 0) {
    return createHistoryIntegrityResult([
      {
        code: "empty_revision_history",

        recordId: record.id,
      },
    ]);
  }

  const orderedRevisions =
    sortHistoricalRevisions(revisions);

  let lastCoveredRevision = 0;

  function addMissingRange(
    fromRevision: number,
    throughRevision: number,
  ): void {
    issues.push({
      code: "missing_revision_range",

      recordId: record.id,

      expectedRevision: fromRevision,

      missingFromRevision: fromRevision,

      missingThroughRevision: throughRevision,
    });
  }

  for (const revision of orderedRevisions) {
    /* -----------------------------------------------------
       Revisions beyond the authoritative boundary
       ----------------------------------------------------- */

    if (revision.revision > record.currentRevision) {
      issues.push({
        code: "revision_exceeds_current_revision",

        recordId: record.id,

        revisionId: revision.id,

        revision: revision.revision,

        expectedRevision: record.currentRevision,
      });

      continue;
    }

    /* -----------------------------------------------------
       Duplicate revision numbers
       ----------------------------------------------------- */

    if (revision.revision <= lastCoveredRevision) {
      continue;
    }

    /* -----------------------------------------------------
       Missing revisions preceding this revision
       ----------------------------------------------------- */

    const expectedRevision =
      lastCoveredRevision + 1;

    if (revision.revision > expectedRevision) {
      addMissingRange(
        expectedRevision,
        revision.revision - 1,
      );
    }

    lastCoveredRevision = revision.revision;
  }

  /* -------------------------------------------------------
     Missing revisions at the end of the history
     ------------------------------------------------------- */

  if (lastCoveredRevision < record.currentRevision) {
    addMissingRange(
      lastCoveredRevision + 1,
      record.currentRevision,
    );
  }

  return createHistoryIntegrityResult(issues);
}

/* =========================================================
   Original historical revision validation
   ========================================================= */

/**
 * Validates the original revision requirements of a
 * complete historical progress record.
 *
 * All documents must first pass their individual runtime
 * validation schemas.
 *
 * The original revision must exist at revision number 1
 * and its creation timestamp must match the authoritative
 * record's creation timestamp.
 *
 * Duplicate original revisions are evaluated separately
 * by duplicate revision validation.
 *
 * The original payload is not required to match the
 * current authoritative payload because subsequent
 * corrections may legitimately change it.
 */
export function validateGoalProgressHistoryOriginal(
  record: Readonly<GoalProgressRecord>,
  revisions: readonly Readonly<GoalProgressRecordRevision>[],
): GoalProgressHistoryIntegrityResult {
  const issues: GoalProgressHistoryIntegrityIssue[] = [];

  const recordCreatedAt = Date.parse(
    record.createdAt,
  );

  let originalRevisionFound = false;

  for (const revision of revisions) {
    if (
      revision.revision !== 1 ||
      revision.revisionType !== "original"
    ) {
      continue;
    }

    originalRevisionFound = true;

    const revisionCreatedAt = Date.parse(
      revision.createdAt,
    );

    if (revisionCreatedAt !== recordCreatedAt) {
      issues.push({
        code: "original_revision_timestamp_mismatch",

        recordId: record.id,

        revisionId: revision.id,

        revision: revision.revision,
      });
    }
  }

  if (!originalRevisionFound) {
    issues.push({
      code: "missing_original_revision",

      recordId: record.id,

      expectedRevision: 1,
    });
  }

  return createHistoryIntegrityResult(issues);
}

/* =========================================================
   Historical revision timestamp chronology
   ========================================================= */

/**
 * Validates creation timestamp chronology throughout
 * a complete historical progress revision chain.
 *
 * All documents must first pass their individual runtime
 * validation schemas.
 *
 * Historical revisions are evaluated in revision order,
 * independently of their supplied array order.
 *
 * Creation timestamps must remain within the authoritative
 * record's lifetime and must not regress between
 * consecutive, unambiguous revisions.
 *
 * Identical creation timestamps are permitted.
 *
 * Effective calendar dates remain independent of
 * historical creation chronology.
 *
 * Missing revisions and duplicate revision numbers are
 * evaluated separately.
 */
export function validateGoalProgressHistoryTimestamps(
  record: Readonly<GoalProgressRecord>,
  revisions: readonly Readonly<GoalProgressRecordRevision>[],
): GoalProgressHistoryIntegrityResult {
  const issues: GoalProgressHistoryIntegrityIssue[] = [];

  const orderedRevisions =
    sortHistoricalRevisions(revisions);

  const recordCreatedAt = Date.parse(
    record.createdAt,
  );

  const recordUpdatedAt = Date.parse(
    record.updatedAt,
  );

  const revisionCounts = new Map<number, number>();

  for (const revision of orderedRevisions) {
    revisionCounts.set(
      revision.revision,
      (revisionCounts.get(revision.revision) ?? 0) + 1,
    );
  }

  let previousRevision:
    | Readonly<GoalProgressRecordRevision>
    | undefined;

  let previousCreatedAt: number | undefined;

  for (const revision of orderedRevisions) {
    const revisionCreatedAt = Date.parse(
      revision.createdAt,
    );

    /* -----------------------------------------------------
       Authoritative record lifetime
       ----------------------------------------------------- */

    if (revisionCreatedAt < recordCreatedAt) {
      issues.push({
        code: "revision_before_record_creation",

        recordId: record.id,

        revisionId: revision.id,

        revision: revision.revision,
      });
    }

    if (revisionCreatedAt > recordUpdatedAt) {
      issues.push({
        code: "revision_after_record_update",

        recordId: record.id,

        revisionId: revision.id,

        revision: revision.revision,
      });
    }

    /* -----------------------------------------------------
       Ambiguous historical revisions
       ----------------------------------------------------- */

    if (revisionCounts.get(revision.revision) !== 1) {
      previousRevision = undefined;

      previousCreatedAt = undefined;

      continue;
    }

    /* -----------------------------------------------------
       Consecutive revision chronology
       ----------------------------------------------------- */

    if (
      previousRevision !== undefined &&
      previousCreatedAt !== undefined &&
      revision.revision - previousRevision.revision === 1 &&
      revisionCreatedAt < previousCreatedAt
    ) {
      issues.push({
        code: "revision_timestamp_regression",

        recordId: record.id,

        revisionId: revision.id,

        revision: revision.revision,

        previousRevisionId: previousRevision.id,

        previousRevision: previousRevision.revision,
      });
    }

    previousRevision = revision;

    previousCreatedAt = revisionCreatedAt;
  }

  return createHistoryIntegrityResult(issues);
}

/* =========================================================
   Historical lifecycle transition policy
   ========================================================= */

/**
 * Determines whether a subsequent historical revision
 * type is permitted by the preceding record status.
 *
 * Original revisions are evaluated separately.
 */
function isValidHistoricalLifecycleTransition(
  previousStatus: GoalProgressRecordStatus,
  revisionType: GoalProgressRevisionType,
): boolean {
  switch (revisionType) {
    case "original":
      return false;

    case "correction":
      return previousStatus === "effective";

    case "void":
      return previousStatus === "effective";

    case "restore":
      return previousStatus === "voided";

    default: {
      const exhaustiveRevisionType: never =
        revisionType;

      void exhaustiveRevisionType;

      return false;
    }
  }
}

/* =========================================================
   Historical lifecycle transition validation
   ========================================================= */

/**
 * Validates lifecycle transitions between consecutive,
 * unambiguous historical progress revisions.
 *
 * All documents must first pass their individual runtime
 * validation schemas.
 *
 * Historical revisions may be supplied in any order.
 *
 * Effective records may be corrected or voided.
 *
 * Voided records must be restored before they can be
 * corrected or voided again.
 *
 * Missing predecessors and ambiguous revision numbers
 * are evaluated by sequence and duplicate validation.
 *
 * Payload preservation, timestamps, and current record
 * reconciliation are evaluated separately.
 */
export function validateGoalProgressHistoryLifecycle(
  revisions: readonly Readonly<GoalProgressRecordRevision>[],
): GoalProgressHistoryIntegrityResult {
  const issues: GoalProgressHistoryIntegrityIssue[] = [];

  const orderedRevisions =
    sortHistoricalRevisions(revisions);

  const revisionCounts = new Map<number, number>();

  for (const revision of orderedRevisions) {
    revisionCounts.set(
      revision.revision,
      (revisionCounts.get(revision.revision) ?? 0) + 1,
    );
  }

  let previousRevision:
    | Readonly<GoalProgressRecordRevision>
    | undefined;

  for (const revision of orderedRevisions) {
    /* -----------------------------------------------------
       Ambiguous historical revisions
       ----------------------------------------------------- */

    if (revisionCounts.get(revision.revision) !== 1) {
      previousRevision = undefined;

      continue;
    }

    /* -----------------------------------------------------
       Consecutive lifecycle transitions
       ----------------------------------------------------- */

    if (
      previousRevision !== undefined &&
      revision.revision - previousRevision.revision === 1
    ) {
      const transitionValid =
        isValidHistoricalLifecycleTransition(
          previousRevision.status,
          revision.revisionType,
        );

      if (!transitionValid) {
        issues.push({
          code: "invalid_lifecycle_transition",

          recordId: revision.recordId,

          revisionId: revision.id,

          revision: revision.revision,

          previousRevisionId: previousRevision.id,

          previousRevision: previousRevision.revision,
        });
      }
    }

    previousRevision = revision;
  }

  return createHistoryIntegrityResult(issues);
}

/* =========================================================
   Historical payload preservation
   ========================================================= */

/**
 * Validates measurement revision consistency and payload
 * preservation throughout a historical progress chain.
 *
 * All documents must first pass their individual runtime
 * validation schemas.
 *
 * A progress record remains associated with the measurement
 * revision under which it was originally created.
 *
 * Corrections may change the progress operation, effective
 * date, and notes reference.
 *
 * Void and restore revisions must preserve those fields
 * from their immediate historical predecessor.
 *
 * Missing predecessors and ambiguous revision numbers
 * are evaluated separately by sequence and duplicate
 * validation.
 *
 * Mutation reasons, operation identifiers, timestamps,
 * lifecycle eligibility, and current record reconciliation
 * are evaluated independently.
 */
export function validateGoalProgressHistoryPayload(
  revisions: readonly Readonly<GoalProgressRecordRevision>[],
): GoalProgressHistoryIntegrityResult {
  const issues: GoalProgressHistoryIntegrityIssue[] = [];

  const orderedRevisions =
    sortHistoricalRevisions(revisions);

  const revisionCounts = new Map<number, number>();

  for (const revision of orderedRevisions) {
    revisionCounts.set(
      revision.revision,
      (revisionCounts.get(revision.revision) ?? 0) + 1,
    );
  }

  /* -------------------------------------------------------
     Establish the original measurement revision
     ------------------------------------------------------- */

  const originalRevision =
    revisionCounts.get(1) === 1
      ? orderedRevisions.find(
          (revision) =>
            revision.revision === 1 &&
            revision.revisionType === "original",
        )
      : undefined;

  let previousRevision:
    | Readonly<GoalProgressRecordRevision>
    | undefined;

  for (const revision of orderedRevisions) {
    /* -----------------------------------------------------
       Historical measurement revision consistency
       ----------------------------------------------------- */

    if (
      originalRevision !== undefined &&
      revision.measurementRevision !==
        originalRevision.measurementRevision
    ) {
      issues.push({
        code: "historical_measurement_revision_changed",

        recordId: revision.recordId,

        revisionId: revision.id,

        revision: revision.revision,
      });
    }

    /* -----------------------------------------------------
       Ambiguous historical revisions
       ----------------------------------------------------- */

    if (revisionCounts.get(revision.revision) !== 1) {
      previousRevision = undefined;

      continue;
    }

    /* -----------------------------------------------------
       Consecutive lifecycle payload preservation
       ----------------------------------------------------- */

    if (
      previousRevision !== undefined &&
      revision.revision - previousRevision.revision === 1 &&
      (
        revision.revisionType === "void" ||
        revision.revisionType === "restore"
      )
    ) {
      const predecessor = previousRevision;

      function addIssue(
        code: GoalProgressHistoryIntegrityIssueCode,
      ): void {
        issues.push({
          code,

          recordId: revision.recordId,

          revisionId: revision.id,

          revision: revision.revision,

          previousRevisionId: predecessor.id,

          previousRevision: predecessor.revision,
        });
      }

      /* ---------------------------------------------------
         Progress operation preservation
         --------------------------------------------------- */

      if (
        !areGoalProgressOperationsEqual(
          predecessor.operation,
          revision.operation,
        )
      ) {
        addIssue(
          "lifecycle_operation_changed",
        );
      }

      /* ---------------------------------------------------
         Effective date preservation
         --------------------------------------------------- */

      if (
        predecessor.effectiveDateKey !==
        revision.effectiveDateKey
      ) {
        addIssue(
          "lifecycle_effective_date_changed",
        );
      }

      /* ---------------------------------------------------
         Notes reference preservation
         --------------------------------------------------- */

      if (
        predecessor.notesId !==
        revision.notesId
      ) {
        addIssue(
          "lifecycle_notes_changed",
        );
      }
    }

    previousRevision = revision;
  }

  return createHistoryIntegrityResult(issues);
}

/* =========================================================
   Historical mutation operation identifiers
   ========================================================= */

/**
 * Detects repeated mutation operation identifiers within
 * a historical progress revision chain.
 *
 * Each historical revision must represent a distinct
 * accepted mutation.
 *
 * The first occurrence of an operation identifier is
 * retained as the diagnostic reference.
 *
 * Every subsequent occurrence is reported independently.
 *
 * This function does not establish cross-record operation
 * identifier uniqueness or transactional idempotency.
 *
 * The relationship between the authoritative record's
 * operation identifier and historical mutation identifiers
 * is intentionally not evaluated here.
 */
export function validateGoalProgressHistoryOperationIds(
  revisions: readonly Readonly<GoalProgressRecordRevision>[],
): GoalProgressHistoryIntegrityResult {
  const issues: GoalProgressHistoryIntegrityIssue[] = [];

  const revisionsByOperationId = new Map<
    EntityId,
    Readonly<GoalProgressRecordRevision>
  >();

  for (const revision of revisions) {
    const previousRevision =
      revisionsByOperationId.get(
        revision.operationId,
      );

    if (previousRevision !== undefined) {
      issues.push({
        code: "duplicate_revision_operation_id",

        recordId: revision.recordId,

        revisionId: revision.id,

        revision: revision.revision,

        previousRevisionId: previousRevision.id,

        previousRevision: previousRevision.revision,
      });

      continue;
    }

    revisionsByOperationId.set(
      revision.operationId,
      revision,
    );
  }

  return createHistoryIntegrityResult(issues);
}

/* =========================================================
   Current historical revision reconciliation
   ========================================================= */

/**
 * Reconciles an authoritative progress record with its
 * uniquely identifiable current historical revision.
 *
 * All documents must first pass their individual runtime
 * validation schemas.
 *
 * The supplied identity context must originate from a
 * trusted, authenticated operation.
 *
 * Exactly one historical revision must match the
 * authoritative record's current revision number.
 *
 * Missing or ambiguous current revisions prevent
 * reliable reconciliation.
 *
 * Earlier historical revisions are not required to match
 * the authoritative record's current payload.
 *
 * Complete sequence continuity, duplicate detection,
 * historical lifecycle transitions, and historical
 * payload preservation are evaluated separately.
 */
export function validateGoalProgressHistoryCurrentRevision(
  record: Readonly<GoalProgressRecord>,
  revisions: readonly Readonly<GoalProgressRecordRevision>[],
  context: Readonly<GoalProgressIntegrityContext>,
): GoalProgressHistoryIntegrityResult {
  const issues: GoalProgressHistoryIntegrityIssue[] = [];

  let currentRevision:
    | Readonly<GoalProgressRecordRevision>
    | undefined;

  let matchingRevisionCount = 0;

  /* -------------------------------------------------------
     Locate the authoritative current revision
     ------------------------------------------------------- */

  for (const revision of revisions) {
    if (
      revision.revision !== record.currentRevision
    ) {
      continue;
    }

    matchingRevisionCount += 1;

    if (currentRevision === undefined) {
      currentRevision = revision;
    }
  }

  /* -------------------------------------------------------
     Missing current revision
     ------------------------------------------------------- */

  if (currentRevision === undefined) {
    issues.push({
      code: "missing_current_revision",

      recordId: record.id,

      expectedRevision: record.currentRevision,
    });

    return createHistoryIntegrityResult(issues);
  }

  /* -------------------------------------------------------
     Ambiguous current revision
     ------------------------------------------------------- */

  if (matchingRevisionCount > 1) {
    issues.push({
      code: "ambiguous_current_revision",

      recordId: record.id,

      expectedRevision: record.currentRevision,
    });

    return createHistoryIntegrityResult(issues);
  }

  /* -------------------------------------------------------
     Authoritative record reconciliation
     ------------------------------------------------------- */

  const consistencyResult =
    validateGoalProgressRecordRevisionConsistency(
      record,
      currentRevision,
      context,
    );

  return createHistoryIntegrityResult([
    ...consistencyResult.issues,
  ]);
}

/* =========================================================
   Canonical historical revision ordering
   ========================================================= */

/**
 * Compares identifiers using deterministic string ordering
 * without relying on the runtime's locale.
 */
function compareHistoricalIdentifiers(
  first: string,
  second: string,
): number {
  if (first < second) {
    return -1;
  }

  if (first > second) {
    return 1;
  }

  return 0;
}

/**
 * Establishes canonical ordering for combined historical
 * integrity validation.
 *
 * Revision numbers remain the primary ordering authority.
 *
 * Identifiers provide deterministic ordering for
 * conflicting historical documents where possible.
 *
 * The supplied array and documents are never modified.
 */
function sortCanonicalHistoricalRevisions(
  revisions: readonly Readonly<GoalProgressRecordRevision>[],
): Readonly<GoalProgressRecordRevision>[] {
  return [...revisions].sort((first, second) => {
    return (
      first.revision - second.revision ||
      compareHistoricalIdentifiers(
        first.id,
        second.id,
      ) ||
      compareHistoricalIdentifiers(
        first.operationId,
        second.operationId,
      ) ||
      compareHistoricalIdentifiers(
        first.userId,
        second.userId,
      ) ||
      compareHistoricalIdentifiers(
        first.goalId,
        second.goalId,
      ) ||
      compareHistoricalIdentifiers(
        first.recordId,
        second.recordId,
      ) ||
      Date.parse(first.createdAt) -
        Date.parse(second.createdAt) ||
      compareHistoricalIdentifiers(
        first.createdAt,
        second.createdAt,
      )
    );
  });
}

/* =========================================================
   Historical integrity diagnostic deduplication
   ========================================================= */

/**
 * Removes identical historical integrity diagnostics
 * while preserving their first occurrence.
 *
 * Distinct violations involving different revisions,
 * predecessors, or missing ranges remain independent.
 *
 * Only diagnostic metadata is serialized. Historical
 * document payloads are not serialized or compared.
 */
function deduplicateHistoryIntegrityIssues(
  issues: readonly GoalProgressHistoryIntegrityIssue[],
): GoalProgressHistoryIntegrityIssue[] {
  const uniqueIssues:
    GoalProgressHistoryIntegrityIssue[] = [];

  const seen = new Set<string>();

  for (const issue of issues) {
    const key = JSON.stringify([
      issue.code,
      issue.recordId,
      issue.revisionId,
      issue.revision,
      issue.previousRevisionId,
      issue.previousRevision,
      issue.expectedRevision,
      issue.missingFromRevision,
      issue.missingThroughRevision,
    ]);

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);

    uniqueIssues.push(issue);
  }

  return uniqueIssues;
}

/* =========================================================
   Combined historical progress integrity validation
   ========================================================= */

/**
 * Validates the contextual integrity of a complete
 * historical progress revision chain.
 *
 * The authoritative record and every historical revision
 * must first pass their individual runtime schemas.
 *
 * The supplied identity context must originate from a
 * trusted, authenticated operation.
 *
 * The supplied history must represent the complete
 * historical chain rather than a paginated subset.
 *
 * Historical documents may be supplied in any order.
 *
 * All validation components are evaluated independently
 * so that multiple integrity violations can be reported
 * together.
 *
 * Identical diagnostics are consolidated while distinct
 * integrity violations remain independent.
 *
 * The supplied record, revision array, and historical
 * documents are never modified.
 *
 * This function does not establish authentication,
 * authorization, historical document immutability,
 * measurement configuration compatibility, cross-record
 * operation idempotency, or transactional persistence.
 */
export function validateGoalProgressHistoryIntegrity(
  record: Readonly<GoalProgressRecord>,
  revisions: readonly Readonly<GoalProgressRecordRevision>[],
  context: Readonly<GoalProgressIntegrityContext>,
): GoalProgressHistoryIntegrityResult {
  const orderedRevisions =
    sortCanonicalHistoricalRevisions(revisions);

  /* -------------------------------------------------------
     Historical ownership and identity
     ------------------------------------------------------- */

  const identityResult =
    validateGoalProgressHistoryIdentity(
      record,
      orderedRevisions,
      context,
    );

  /* -------------------------------------------------------
     Duplicate historical revisions
     ------------------------------------------------------- */

  const duplicateResult =
    validateGoalProgressHistoryDuplicates(
      orderedRevisions,
    );

  /* -------------------------------------------------------
     Historical sequence continuity
     ------------------------------------------------------- */

  const sequenceResult =
    validateGoalProgressHistorySequence(
      record,
      orderedRevisions,
    );

  /* -------------------------------------------------------
     Original revision requirements
     ------------------------------------------------------- */

  const originalResult =
    validateGoalProgressHistoryOriginal(
      record,
      orderedRevisions,
    );

  /* -------------------------------------------------------
     Historical timestamp chronology
     ------------------------------------------------------- */

  const timestampResult =
    validateGoalProgressHistoryTimestamps(
      record,
      orderedRevisions,
    );

  /* -------------------------------------------------------
     Historical lifecycle transitions
     ------------------------------------------------------- */

  const lifecycleResult =
    validateGoalProgressHistoryLifecycle(
      orderedRevisions,
    );

  /* -------------------------------------------------------
     Historical payload preservation
     ------------------------------------------------------- */

  const payloadResult =
    validateGoalProgressHistoryPayload(
      orderedRevisions,
    );

  /* -------------------------------------------------------
     Historical mutation operation identifiers
     ------------------------------------------------------- */

  const operationIdResult =
    validateGoalProgressHistoryOperationIds(
      orderedRevisions,
    );

  /* -------------------------------------------------------
     Current historical revision reconciliation
     ------------------------------------------------------- */

  const currentRevisionResult =
    validateGoalProgressHistoryCurrentRevision(
      record,
      orderedRevisions,
      context,
    );

  /* -------------------------------------------------------
     Combined historical integrity result
     ------------------------------------------------------- */

  const issues =
    deduplicateHistoryIntegrityIssues([
      ...identityResult.issues,
      ...duplicateResult.issues,
      ...sequenceResult.issues,
      ...originalResult.issues,
      ...timestampResult.issues,
      ...lifecycleResult.issues,
      ...payloadResult.issues,
      ...operationIdResult.issues,
      ...currentRevisionResult.issues,
    ]);

  return createHistoryIntegrityResult(issues);
}