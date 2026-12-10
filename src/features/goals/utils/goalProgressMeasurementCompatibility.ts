import type {
  EntityId,
  UserId,
} from "@/types/common";

import type {
  GoalProgressCompatibilityError,
} from "./goalProgressCompatibility";

import type {
  GoalMeasurementRevision,
} from "@/types/goalRevision";

import type {
  GoalProgressOperation,
  GoalProgressRecord,
  GoalProgressRecordRevision,
} from "@/types/goalProgress";

import {
  checkGoalProgressCompatibility,
} from "./goalProgressCompatibility";

/* =========================================================
   Trusted compatibility context
   ========================================================= */

/**
 * Independently established ownership context for
 * historical progress compatibility validation.
 *
 * The caller must establish this context through an
 * authenticated and authorized service boundary.
 */
export interface GoalProgressMeasurementCompatibilityContext {
  userId: UserId;
  goalId: EntityId;
}

/* =========================================================
   Measurement reference contracts
   ========================================================= */

/**
 * Identifies the historical measurement configuration
 * governing a progress operation.
 *
 * Measurement revision numbers are scoped to a
 * particular user and goal.
 */
export interface GoalProgressMeasurementReference {
  userId: UserId;
  goalId: EntityId;
  measurementRevision: number;
}

/* =========================================================
   Compatibility issue codes
   ========================================================= */

export type GoalProgressMeasurementCompatibilityIssueCode =
  | "progress_ownership_mismatch"
  | "progress_goal_mismatch"
  | "measurement_revision_ownership_mismatch"
  | "measurement_revision_goal_mismatch"
  | "measurement_revision_number_mismatch"
  | "missing_measurement_revision"
  | "ambiguous_measurement_revision"
  | GoalProgressCompatibilityError;

/* =========================================================
   Compatibility diagnostics
   ========================================================= */

/**
 * Describes a failure to establish historical measurement
 * compatibility.
 *
 * The requested measurement revision is always retained
 * for diagnostic and integrity reporting purposes.
 */
export interface GoalProgressMeasurementCompatibilityIssue {
  code: GoalProgressMeasurementCompatibilityIssueCode;

  measurementRevision: number;

  measurementRevisionId?: EntityId;

  actualMeasurementRevision?: number;

  recordId?: EntityId;

  progressRevisionId?: EntityId;

  progressRevision?: number;
}

/* =========================================================
   Compatibility result contracts
   ========================================================= */

export type GoalProgressMeasurementCompatibilityResult =
  | {
      compatible: true;

      issues: [];
    }
  | {
      compatible: false;

      issues: [
        GoalProgressMeasurementCompatibilityIssue,
        ...GoalProgressMeasurementCompatibilityIssue[],
      ];
    };

    /* =========================================================
   Compatibility result construction
   ========================================================= */

function createCompatibilityResult(
  issues: GoalProgressMeasurementCompatibilityIssue[],
): GoalProgressMeasurementCompatibilityResult {
  const [firstIssue, ...remainingIssues] = issues;

  if (firstIssue === undefined) {
    return {
      compatible: true,
      issues: [],
    };
  }

  return {
    compatible: false,
    issues: [
      firstIssue,
      ...remainingIssues,
    ],
  };
}

/* =========================================================
   Progress reference identity
   ========================================================= */

/**
 * Validates a progress measurement reference against
 * independently established ownership context.
 *
 * This function assumes the reference has already passed
 * its applicable runtime schema validation.
 *
 * It does not establish authentication or authorization.
 */
export function validateGoalProgressMeasurementReferenceIdentity(
  reference: Readonly<GoalProgressMeasurementReference>,
  context: Readonly<GoalProgressMeasurementCompatibilityContext>,
): GoalProgressMeasurementCompatibilityResult {
  const issues:
    GoalProgressMeasurementCompatibilityIssue[] = [];

  if (reference.userId !== context.userId) {
    issues.push({
      code: "progress_ownership_mismatch",
      measurementRevision:
        reference.measurementRevision,
    });
  }

  if (reference.goalId !== context.goalId) {
    issues.push({
      code: "progress_goal_mismatch",
      measurementRevision:
        reference.measurementRevision,
    });
  }

  return createCompatibilityResult(issues);
}

/* =========================================================
   Historical measurement revision identity
   ========================================================= */

/**
 * Validates that a historical measurement revision
 * belongs to the trusted user and goal and matches
 * the explicitly requested revision number.
 *
 * Both the reference and measurement revision must
 * already satisfy their applicable runtime schemas.
 *
 * Configuration compatibility is evaluated separately.
 */
export function validateGoalProgressMeasurementRevisionIdentity(
  reference: Readonly<GoalProgressMeasurementReference>,
  measurementRevision: Readonly<GoalMeasurementRevision>,
  context: Readonly<GoalProgressMeasurementCompatibilityContext>,
): GoalProgressMeasurementCompatibilityResult {
  const issues:
    GoalProgressMeasurementCompatibilityIssue[] = [];

  const referenceResult =
    validateGoalProgressMeasurementReferenceIdentity(
      reference,
      context,
    );

  issues.push(...referenceResult.issues);

  const diagnosticContext = {
    measurementRevision:
      reference.measurementRevision,

    measurementRevisionId:
      measurementRevision.id,
  };

  /* -------------------------------------------------------
     Measurement revision ownership
     ------------------------------------------------------- */

  if (measurementRevision.userId !== context.userId) {
    issues.push({
      code: "measurement_revision_ownership_mismatch",
      ...diagnosticContext,
    });
  }

  /* -------------------------------------------------------
     Measurement revision goal identity
     ------------------------------------------------------- */

  if (measurementRevision.goalId !== context.goalId) {
    issues.push({
      code: "measurement_revision_goal_mismatch",
      ...diagnosticContext,
    });
  }

  /* -------------------------------------------------------
     Exact historical revision number
     ------------------------------------------------------- */

  if (
    measurementRevision.revision !==
    reference.measurementRevision
  ) {
    issues.push({
      code: "measurement_revision_number_mismatch",
      ...diagnosticContext,

      actualMeasurementRevision:
        measurementRevision.revision,
    });
  }

  return createCompatibilityResult(issues);
}

/* =========================================================
   Historical measurement revision resolution contracts
   ========================================================= */

export type GoalProgressMeasurementResolutionResult =
  | {
      resolved: true;

      measurementRevision:
        Readonly<GoalMeasurementRevision>;

      issues: [];
    }
  | {
      resolved: false;

      issues: [
        GoalProgressMeasurementCompatibilityIssue,
        ...GoalProgressMeasurementCompatibilityIssue[],
      ];
    };

    /* =========================================================
   Historical measurement revision resolution
   ========================================================= */

/**
 * Resolves the exact historical measurement revision
 * referenced by an individually validated progress
 * document.
 *
 * The supplied collection must contain individually
 * validated measurement revision documents.
 *
 * Resolution is restricted to the independently
 * established user and goal context.
 *
 * Missing or ambiguous references are rejected.
 * No fallback configuration is permitted.
 *
 * This function does not retrieve documents, establish
 * authorization, validate complete measurement revision
 * history, or execute measurement transitions.
 */
export function resolveGoalProgressMeasurementRevision(
  reference: Readonly<GoalProgressMeasurementReference>,
  measurementRevisions:
    readonly Readonly<GoalMeasurementRevision>[],
  context: Readonly<GoalProgressMeasurementCompatibilityContext>,
): GoalProgressMeasurementResolutionResult {
  /* -------------------------------------------------------
     Validate the progress reference
     ------------------------------------------------------- */

  const referenceResult =
    validateGoalProgressMeasurementReferenceIdentity(
      reference,
      context,
    );

  if (!referenceResult.compatible) {
    return {
      resolved: false,
      issues: referenceResult.issues,
    };
  }

  /* -------------------------------------------------------
     Locate exact revision candidates
     ------------------------------------------------------- */

  const matchingRevisions =
    measurementRevisions.filter(
      (measurementRevision) =>
        measurementRevision.userId ===
          context.userId &&
        measurementRevision.goalId ===
          context.goalId &&
        measurementRevision.revision ===
          reference.measurementRevision,
    );

  /* -------------------------------------------------------
     Missing historical measurement revision
     ------------------------------------------------------- */

  if (matchingRevisions.length === 0) {
    return {
      resolved: false,

      issues: [
        {
          code: "missing_measurement_revision",

          measurementRevision:
            reference.measurementRevision,
        },
      ],
    };
  }

  /* -------------------------------------------------------
     Ambiguous historical measurement revision
     ------------------------------------------------------- */

  if (matchingRevisions.length > 1) {
    return {
      resolved: false,

      issues: [
        {
          code: "ambiguous_measurement_revision",

          measurementRevision:
            reference.measurementRevision,
        },
      ],
    };
  }

  /* -------------------------------------------------------
     Resolve the unique candidate
     ------------------------------------------------------- */

  const [measurementRevision] =
    matchingRevisions;

  const identityResult =
    validateGoalProgressMeasurementRevisionIdentity(
      reference,
      measurementRevision,
      context,
    );

  if (!identityResult.compatible) {
    return {
      resolved: false,
      issues: identityResult.issues,
    };
  }

  /* -------------------------------------------------------
     Successful historical resolution
     ------------------------------------------------------- */

  return {
    resolved: true,

    measurementRevision,

    issues: [],
  };
}

/* =========================================================
   Direct historical operation compatibility
   ========================================================= */

/**
 * Validates a progress operation against a specific
 * historical measurement revision.
 *
 * The reference, operation, and measurement revision
 * must already satisfy their applicable runtime schemas.
 *
 * Identity validation must succeed before the historical
 * configuration can be used to evaluate the operation.
 *
 * This function does not evaluate resulting measurement
 * state, replay arithmetic, lifecycle eligibility,
 * measurement transitions, or mutation concurrency.
 */
export function validateGoalProgressOperationAgainstMeasurementRevision(
  reference: Readonly<GoalProgressMeasurementReference>,
  operation: Readonly<GoalProgressOperation>,
  measurementRevision: Readonly<GoalMeasurementRevision>,
  context: Readonly<GoalProgressMeasurementCompatibilityContext>,
): GoalProgressMeasurementCompatibilityResult {
  /* -------------------------------------------------------
     Establish historical measurement identity
     ------------------------------------------------------- */

  const identityResult =
    validateGoalProgressMeasurementRevisionIdentity(
      reference,
      measurementRevision,
      context,
    );

  if (!identityResult.compatible) {
    return identityResult;
  }

  /* -------------------------------------------------------
     Evaluate historical operation compatibility
     ------------------------------------------------------- */

  const compatibility =
    checkGoalProgressCompatibility(
      measurementRevision.configuration,
      operation,
    );

  if (!compatibility.compatible) {
    return createCompatibilityResult([
      {
        code: compatibility.reason,

        measurementRevision:
          reference.measurementRevision,

        measurementRevisionId:
          measurementRevision.id,
      },
    ]);
  }

  /* -------------------------------------------------------
     Successful compatibility validation
     ------------------------------------------------------- */

  return createCompatibilityResult([]);
}

/* =========================================================
   Resolved historical operation compatibility
   ========================================================= */

/**
 * Resolves the exact historical measurement revision
 * governing a progress operation and validates the
 * operation against that revision's configuration.
 *
 * Missing or ambiguous measurement references are
 * rejected without evaluating an alternative
 * configuration.
 *
 * All supplied documents and operation payloads must
 * already satisfy their applicable runtime schemas.
 *
 * This function does not retrieve historical documents,
 * establish authorization, execute measurement
 * transitions, or calculate resulting progress.
 */
export function validateGoalProgressOperationMeasurementCompatibility(
  reference: Readonly<GoalProgressMeasurementReference>,
  operation: Readonly<GoalProgressOperation>,
  measurementRevisions:
    readonly Readonly<GoalMeasurementRevision>[],
  context: Readonly<GoalProgressMeasurementCompatibilityContext>,
): GoalProgressMeasurementCompatibilityResult {
  /* -------------------------------------------------------
     Resolve the governing historical revision
     ------------------------------------------------------- */

  const resolution =
    resolveGoalProgressMeasurementRevision(
      reference,
      measurementRevisions,
      context,
    );

  if (!resolution.resolved) {
    return {
      compatible: false,

      issues: resolution.issues,
    };
  }

  /* -------------------------------------------------------
     Validate the operation against the resolved revision
     ------------------------------------------------------- */

  return validateGoalProgressOperationAgainstMeasurementRevision(
    reference,
    operation,
    resolution.measurementRevision,
    context,
  );
}

/* =========================================================
   Persisted progress record diagnostics
   ========================================================= */

function enrichProgressRecordCompatibilityResult(
  result: GoalProgressMeasurementCompatibilityResult,
  recordId: EntityId,
): GoalProgressMeasurementCompatibilityResult {
  if (result.compatible) {
    return result;
  }

  return createCompatibilityResult(
    result.issues.map((issue) => ({
      ...issue,

      recordId,
    })),
  );
}

/* =========================================================
   Direct persisted progress record compatibility
   ========================================================= */

/**
 * Validates an individually validated authoritative
 * progress record against a specific historical
 * measurement revision.
 *
 * The record's own measurementRevision determines
 * which historical configuration governs its operation.
 *
 * Effective and voided records are both subject to
 * compatibility validation.
 *
 * This function does not validate complete progress
 * revision history, execute replay, establish
 * authorization, or enforce mutation concurrency.
 */
export function validateGoalProgressRecordAgainstMeasurementRevision(
  record: Readonly<GoalProgressRecord>,
  measurementRevision: Readonly<GoalMeasurementRevision>,
  context: Readonly<GoalProgressMeasurementCompatibilityContext>,
): GoalProgressMeasurementCompatibilityResult {
  const result =
    validateGoalProgressOperationAgainstMeasurementRevision(
      record,
      record.operation,
      measurementRevision,
      context,
    );

  return enrichProgressRecordCompatibilityResult(
    result,
    record.id,
  );
}

/* =========================================================
   Resolved persisted progress record compatibility
   ========================================================= */

/**
 * Resolves the historical measurement revision
 * referenced by an individually validated authoritative
 * progress record and validates its operation against
 * that revision's configuration.
 *
 * Missing or ambiguous historical measurement revisions
 * are rejected without substituting another configuration.
 *
 * Both effective and voided records undergo the same
 * historical compatibility validation.
 *
 * The supplied measurement revision documents must
 * already satisfy their applicable runtime schemas.
 *
 * This function does not retrieve documents, establish
 * authorization, validate complete revision history,
 * or calculate resulting measurement state.
 */
export function validateGoalProgressRecordMeasurementCompatibility(
  record: Readonly<GoalProgressRecord>,
  measurementRevisions:
    readonly Readonly<GoalMeasurementRevision>[],
  context: Readonly<GoalProgressMeasurementCompatibilityContext>,
): GoalProgressMeasurementCompatibilityResult {
  const result =
    validateGoalProgressOperationMeasurementCompatibility(
      record,
      record.operation,
      measurementRevisions,
      context,
    );

  return enrichProgressRecordCompatibilityResult(
    result,
    record.id,
  );
}

/* =========================================================
   Historical progress revision diagnostics
   ========================================================= */

function enrichProgressRevisionCompatibilityResult(
  result: GoalProgressMeasurementCompatibilityResult,
  revision: Readonly<GoalProgressRecordRevision>,
): GoalProgressMeasurementCompatibilityResult {
  if (result.compatible) {
    return result;
  }

  return createCompatibilityResult(
    result.issues.map((issue) => ({
      ...issue,

      recordId: revision.recordId,

      progressRevisionId: revision.id,

      progressRevision: revision.revision,
    })),
  );
}

/* =========================================================
   Direct historical progress revision compatibility
   ========================================================= */

/**
 * Validates an individually validated historical progress
 * revision against a specific historical measurement
 * revision.
 *
 * Original, correction, void, and restore revisions
 * are all subject to measurement compatibility checks.
 *
 * The progress revision's own measurementRevision
 * determines the governing measurement configuration.
 *
 * This function does not validate historical lifecycle
 * transitions, revision continuity, authoritative record
 * consistency, or resulting measurement state.
 */
export function validateGoalProgressRevisionAgainstMeasurementRevision(
  revision: Readonly<GoalProgressRecordRevision>,
  measurementRevision: Readonly<GoalMeasurementRevision>,
  context: Readonly<GoalProgressMeasurementCompatibilityContext>,
): GoalProgressMeasurementCompatibilityResult {
  const result =
    validateGoalProgressOperationAgainstMeasurementRevision(
      revision,
      revision.operation,
      measurementRevision,
      context,
    );

  return enrichProgressRevisionCompatibilityResult(
    result,
    revision,
  );
}

/* =========================================================
   Resolved historical progress revision compatibility
   ========================================================= */

/**
 * Resolves the historical measurement revision governing
 * an individually validated progress revision and
 * validates its stored operation.
 *
 * Missing or ambiguous measurement references are
 * rejected without substituting another configuration.
 *
 * All supplied documents must already satisfy their
 * applicable runtime schemas.
 *
 * Historical lifecycle and revision sequence integrity
 * must be established separately.
 */
export function validateGoalProgressRevisionMeasurementCompatibility(
  revision: Readonly<GoalProgressRecordRevision>,
  measurementRevisions:
    readonly Readonly<GoalMeasurementRevision>[],
  context: Readonly<GoalProgressMeasurementCompatibilityContext>,
): GoalProgressMeasurementCompatibilityResult {
  const result =
    validateGoalProgressOperationMeasurementCompatibility(
      revision,
      revision.operation,
      measurementRevisions,
      context,
    );

  return enrichProgressRevisionCompatibilityResult(
    result,
    revision,
  );
}

/* =========================================================
   Historical measurement revision indexing
   ========================================================= */

/**
 * Builds a context-scoped measurement revision index.
 *
 * At most two matching documents are retained per revision
 * number. Two candidates are sufficient to establish ambiguity.
 * This bounds candidate resolution work even when historical
 * data contains large numbers of duplicate revisions.
 *
 * Unrelated users and goals are excluded.
 *
 * The index is local to the current validation call
 * and does not mutate or cache supplied documents.
 */
function indexGoalMeasurementRevisions(
  measurementRevisions:
    readonly Readonly<GoalMeasurementRevision>[],
  context: Readonly<GoalProgressMeasurementCompatibilityContext>,
): Map<
  number,
  Readonly<GoalMeasurementRevision>[]
> {
  const index = new Map<
    number,
    Readonly<GoalMeasurementRevision>[]
  >();

  for (const measurementRevision of measurementRevisions) {
    if (
      measurementRevision.userId !== context.userId ||
      measurementRevision.goalId !== context.goalId
    ) {
      continue;
    }

    const existing =
      index.get(measurementRevision.revision);

    if (existing === undefined) {
      index.set(
        measurementRevision.revision,
        [measurementRevision],
      );

      continue;
    }

    if (existing.length < 2) {
      existing.push(measurementRevision);
    }
  }

  return index;
}

/* =========================================================
   Historical progress collection compatibility
   ========================================================= */

/**
 * Validates the measurement compatibility of every
 * supplied historical progress revision.
 *
 * Each progress revision is evaluated against its own
 * explicitly referenced measurement configuration.
 *
 * A context-scoped index avoids repeatedly scanning
 * the complete measurement revision collection.
 * Each indexed candidate group contains at most two documents,
 * providing O(M + P) expected time complexity, where M is the
 * number of measurement revisions and P is the number of
 * progress revisions.
 *
 * All applicable compatibility failures are retained
 * in supplied progress revision order.
 *
 * An empty progress revision collection contains no
 * compatibility violations. Historical completeness
 * must be established by the history integrity layer.
 *
 * This function does not establish record membership,
 * revision continuity, lifecycle transitions, document
 * authorization, or transactional consistency.
 */
export function validateGoalProgressRevisionCollectionMeasurementCompatibility(
  revisions:
    readonly Readonly<GoalProgressRecordRevision>[],
  measurementRevisions:
    readonly Readonly<GoalMeasurementRevision>[],
  context: Readonly<GoalProgressMeasurementCompatibilityContext>,
): GoalProgressMeasurementCompatibilityResult {
  const issues:
    GoalProgressMeasurementCompatibilityIssue[] = [];

  const measurementIndex =
    indexGoalMeasurementRevisions(
      measurementRevisions,
      context,
    );

  for (const revision of revisions) {
    const candidates =
      measurementIndex.get(
        revision.measurementRevision,
      ) ?? [];

    const result =
      validateGoalProgressRevisionMeasurementCompatibility(
        revision,
        candidates,
        context,
      );

    for (const issue of result.issues) {
      issues.push(issue);
    }
  }

  return createCompatibilityResult(issues);
}