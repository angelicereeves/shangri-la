import type {
  EntityId,
  UserId,
} from "@/types/common";

import type {
  GoalMeasurementRevision,
} from "@/types/goalRevision";

import type {
  GoalProgressReplayRecord,
} from "@/types/goalProgress";

/* =========================================================
   Authoritative history expectations
   ========================================================= */

export interface GoalAssessmentHistoryExpectation {
  readonly userId: UserId;
  readonly goalId: EntityId;

  readonly measurementRevision: number;
  readonly progressRecordCount: number;
}

/* =========================================================
   Completeness validation contracts
   ========================================================= */

export type GoalAssessmentHistoryCompletenessErrorCode =
  | "invalid_history_expectation"
  | "incomplete_revision_history"
  | "unexpected_revision_history"
  | "invalid_revision_history"
  | "incomplete_progress_history"
  | "unexpected_progress_history";

export type GoalAssessmentHistoryCompletenessResult =
  | {
      status: "success";
    }
  | {
      status: "error";
      errorCode:
        GoalAssessmentHistoryCompletenessErrorCode;
    };

/* =========================================================
   Error construction
   ========================================================= */

function createCompletenessError(
  errorCode:
    GoalAssessmentHistoryCompletenessErrorCode,
): GoalAssessmentHistoryCompletenessResult {
  return {
    status: "error",
    errorCode,
  };
}

/* =========================================================
   Authoritative history completeness
   ========================================================= */

/**
 * Verifies supplied calculation history against an
 * independently established authoritative expectation.
 *
 * The expected progress record count must include effective,
 * voided, and non-observation progress records.
 *
 * This utility does not establish database retrieval
 * completeness, authenticated ownership of replay records,
 * or snapshot consistency.
 *
 * Those guarantees belong to the persistence integration.
 */
export function validateGoalAssessmentHistoryCompleteness(
  expectation:
    Readonly<GoalAssessmentHistoryExpectation>,

  revisions:
    readonly Readonly<GoalMeasurementRevision>[],

  records:
    readonly Readonly<GoalProgressReplayRecord>[],
): GoalAssessmentHistoryCompletenessResult {
  /* ---------------------------------------------------------
     Validate authoritative expectations
     --------------------------------------------------------- */

  if (
    !expectation ||
    typeof expectation.userId !== "string" ||
    expectation.userId.trim().length === 0 ||
    typeof expectation.goalId !== "string" ||
    expectation.goalId.trim().length === 0 ||
    !Number.isSafeInteger(
      expectation.measurementRevision,
    ) ||
    expectation.measurementRevision < 1 ||
    !Number.isSafeInteger(
      expectation.progressRecordCount,
    ) ||
    expectation.progressRecordCount < 0
  ) {
    return createCompletenessError(
      "invalid_history_expectation",
    );
  }

  /* ---------------------------------------------------------
     Validate measurement revision count
     --------------------------------------------------------- */

  if (
    revisions.length <
      expectation.measurementRevision
  ) {
    return createCompletenessError(
      "incomplete_revision_history",
    );
  }

  if (
    revisions.length >
      expectation.measurementRevision
  ) {
    return createCompletenessError(
      "unexpected_revision_history",
    );
  }

  /* ---------------------------------------------------------
     Validate revision identity and sequence coverage
     --------------------------------------------------------- */

  const seenRevisions = new Set<number>();

  for (const revision of revisions) {
    if (
      revision.type !== "measurement" ||
      revision.userId !== expectation.userId ||
      revision.goalId !== expectation.goalId ||
      !Number.isSafeInteger(revision.revision) ||
      revision.revision < 1 ||
      revision.revision >
        expectation.measurementRevision ||
      seenRevisions.has(revision.revision)
    ) {
      return createCompletenessError(
        "invalid_revision_history",
      );
    }

    const expectedPreviousRevision =
      revision.revision === 1
        ? null
        : revision.revision - 1;

    if (
      revision.previousRevision !==
        expectedPreviousRevision
    ) {
      return createCompletenessError(
        "invalid_revision_history",
      );
    }

    seenRevisions.add(revision.revision);
  }

  /* ---------------------------------------------------------
     Validate progress record collection size
     --------------------------------------------------------- */

  if (
    records.length <
      expectation.progressRecordCount
  ) {
    return createCompletenessError(
      "incomplete_progress_history",
    );
  }

  if (
    records.length >
      expectation.progressRecordCount
  ) {
    return createCompletenessError(
      "unexpected_progress_history",
    );
  }

  return {
    status: "success",
  };
}