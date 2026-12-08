import type {
  EntityId,
  UserId,
} from "@/types/common";

import type { Goal } from "@/types/goals";

import type {
  GoalRevision,
  GoalConfigurationRevision,
  GoalMeasurementRevision,
  GoalPlanningRevision,
  GoalStructuralRevision,
} from "@/types/goalRevision";

/* =========================================================
   Revision contracts
   ========================================================= */

export type GoalRevisionType = GoalRevision["type"];

export interface GoalRevisionTypeMap {
  configuration: GoalConfigurationRevision;
  measurement: GoalMeasurementRevision;
  planning: GoalPlanningRevision;
  structure: GoalStructuralRevision;
}

export interface GoalRevisionIntegrityContext {
  userId: UserId;
  goalId: EntityId;
}

export interface GoalRevisionReference<
  T extends GoalRevisionType = GoalRevisionType,
> {
  type: T;
  revision: number;
}

/* =========================================================
   Integrity diagnostics
   ========================================================= */

export type GoalRevisionIntegrityIssueCode =
  | "revision_ownership_mismatch"
  | "revision_goal_mismatch"
  | "revision_type_mismatch"
  | "revision_number_mismatch"
  | "missing_revision"
  | "ambiguous_revision";

export interface GoalRevisionIntegrityIssue {
  code: GoalRevisionIntegrityIssueCode;

  revisionType: GoalRevisionType;
  expectedRevision: number;

  revisionId?: EntityId;
  actualRevision?: number;
  actualRevisionType?: GoalRevisionType;
}

export type GoalRevisionIntegrityResult =
  | {
      valid: true;
      issues: [];
    }
  | {
      valid: false;
      issues: [
        GoalRevisionIntegrityIssue,
        ...GoalRevisionIntegrityIssue[],
      ];
    };

export type GoalRevisionResolutionResult<
  T extends GoalRevisionType,
> =
  | {
      resolved: true;
      revision: Readonly<GoalRevisionTypeMap[T]>;
      issues: [];
    }
  | {
      resolved: false;
      issues: [
        GoalRevisionIntegrityIssue,
        ...GoalRevisionIntegrityIssue[],
      ];
    };

/* =========================================================
   Internal result construction
   ========================================================= */

function createIntegrityResult(
  issues: GoalRevisionIntegrityIssue[],
): GoalRevisionIntegrityResult {
  const [first, ...remaining] = issues;

  if (first === undefined) {
    return {
      valid: true,
      issues: [],
    };
  }

  return {
    valid: false,
    issues: [first, ...remaining],
  };
}

/* =========================================================
   Revision reference keys
   ========================================================= */

/**
 * Returns the reference key used by authoritative goal
 * documents and historical cross-revision references.
 *
 * Structural snapshots are referenced by structuralVersion,
 * not by their independent historical revision number.
 */
export function getGoalRevisionReferenceNumber(
  revision: Readonly<GoalRevision>,
): number {
  return revision.type === "structure"
    ? revision.structuralVersion
    : revision.revision;
}

/* =========================================================
   Revision identity validation
   ========================================================= */

/**
 * Validates an individually schema-validated revision
 * against an expected reference and independently
 * established ownership context.
 *
 * This function does not establish collection uniqueness,
 * authenticated authorization, or predecessor existence.
 */
export function validateGoalRevisionIdentity(
  reference: Readonly<GoalRevisionReference>,
  revision: Readonly<GoalRevision>,
  context: Readonly<GoalRevisionIntegrityContext>,
): GoalRevisionIntegrityResult {
  const issues: GoalRevisionIntegrityIssue[] = [];

  const diagnostic = {
    revisionType: reference.type,
    expectedRevision: reference.revision,
    revisionId: revision.id,
  };

  if (revision.userId !== context.userId) {
    issues.push({
      ...diagnostic,
      code: "revision_ownership_mismatch",
    });
  }

  if (revision.goalId !== context.goalId) {
    issues.push({
      ...diagnostic,
      code: "revision_goal_mismatch",
    });
  }

  if (revision.type !== reference.type) {
    issues.push({
      ...diagnostic,
      code: "revision_type_mismatch",
      actualRevisionType: revision.type,
    });
  } else {
    const actualRevision =
      getGoalRevisionReferenceNumber(revision);

    if (actualRevision !== reference.revision) {
      issues.push({
        ...diagnostic,
        code: "revision_number_mismatch",
        actualRevision,
      });
    }
  }

  return createIntegrityResult(issues);
}

/* =========================================================
   Exact revision resolution
   ========================================================= */

/**
 * Resolves an exact revision within the supplied
 * ownership scope.
 *
 * Unrelated documents are ignored.
 * Missing and ambiguous references fail explicitly.
 *
 * No latest-revision, nearest-revision, or default
 * configuration fallback is permitted.
 *
 * Inputs must already satisfy their individual schemas.
 * Successful resolution does not establish authorization
 * or complete historical continuity.
 */
export function resolveGoalRevision<
  T extends GoalRevisionType,
>(
  reference: Readonly<GoalRevisionReference<T>>,
  revisions: readonly Readonly<GoalRevision>[],
  context: Readonly<GoalRevisionIntegrityContext>,
): GoalRevisionResolutionResult<T> {
  let candidate:
    | Readonly<GoalRevisionTypeMap[T]>
    | undefined;

  for (const revision of revisions) {
    if (
      revision.userId !== context.userId ||
      revision.goalId !== context.goalId ||
      revision.type !== reference.type ||
      getGoalRevisionReferenceNumber(revision) !==
        reference.revision
    ) {
      continue;
    }

    if (candidate !== undefined) {
      return {
        resolved: false,
        issues: [
          {
            code: "ambiguous_revision",
            revisionType: reference.type,
            expectedRevision: reference.revision,
          },
        ],
      };
    }

    // The discriminator comparison above establishes
    // the relationship between T and the revision type.
    candidate =
      revision as Readonly<GoalRevisionTypeMap[T]>;
  }

  if (candidate === undefined) {
    return {
      resolved: false,
      issues: [
        {
          code: "missing_revision",
          revisionType: reference.type,
          expectedRevision: reference.revision,
        },
      ],
    };
  }

  const identity = validateGoalRevisionIdentity(
    reference,
    candidate,
    context,
  );

  if (!identity.valid) {
    return {
      resolved: false,
      issues: identity.issues,
    };
  }

  return {
    resolved: true,
    revision: candidate,
    issues: [],
  };
}

/* =========================================================
   Complete revision history contracts
   ========================================================= */

export type GoalRevisionHistoryIssueCode =
  | GoalRevisionIntegrityIssueCode
  | "empty_revision_history"
  | "duplicate_revision_id"
  | "duplicate_revision_number"
  | "duplicate_structural_version"
  | "missing_initial_revision"
  | "missing_revision_range"
  | "invalid_predecessor"
  | "revision_timestamp_regression";

export interface GoalRevisionHistoryIssue
  extends Omit<GoalRevisionIntegrityIssue, "code"> {
  code: GoalRevisionHistoryIssueCode;

  previousRevisionId?: EntityId;
  previousRevision?: number;

  missingFromRevision?: number;
  missingThroughRevision?: number;
}

export type GoalRevisionHistoryIntegrityResult =
  | {
      valid: true;
      issues: [];
    }
  | {
      valid: false;
      issues: [
        GoalRevisionHistoryIssue,
        ...GoalRevisionHistoryIssue[],
      ];
    };

/* =========================================================
   History result construction
   ========================================================= */

function createHistoryIntegrityResult(
  issues: GoalRevisionHistoryIssue[],
): GoalRevisionHistoryIntegrityResult {
  const [first, ...remaining] = issues;

  if (first === undefined) {
    return {
      valid: true,
      issues: [],
    };
  }

  return {
    valid: false,
    issues: [first, ...remaining],
  };
}

/* =========================================================
   Complete revision history validation
   ========================================================= */

/**
 * Validates a complete history for one revision type.
 *
 * Inputs must already satisfy their individual schemas.
 * The supplied history must not be a paginated subset.
 *
 * Historical sequence numbers remain independent of
 * structural reference versions.
 *
 * Effective dates are intentionally not required to
 * follow revision creation chronology.
 *
 * This function does not establish database completeness,
 * authenticated authorization, or transactional immutability.
 */
export function validateGoalRevisionHistory(
  revisionType: GoalRevisionType,
  revisions: readonly Readonly<GoalRevision>[],
  context: Readonly<GoalRevisionIntegrityContext>,
): GoalRevisionHistoryIntegrityResult {
  const issues: GoalRevisionHistoryIssue[] = [];

  if (revisions.length === 0) {
    return {
      valid: false,
      issues: [
        {
          code: "empty_revision_history",
          revisionType,
          expectedRevision: 1,
        },
      ],
    };
  }

  const scopedRevisions: Readonly<GoalRevision>[] = [];

  const revisionIds = new Set<EntityId>();

  const revisionNumbers = new Map<number, number>();

  const structuralVersions = new Set<number>();

  /* -----------------------------------------------------
     Identity and duplicate validation
     ----------------------------------------------------- */

  for (const revision of revisions) {
    const referenceNumber =
      getGoalRevisionReferenceNumber(revision);

    const identity = validateGoalRevisionIdentity(
      {
        type: revisionType,
        revision: referenceNumber,
      },
      revision,
      context,
    );

    if (!identity.valid) {
      issues.push(...identity.issues);
      continue;
    }

    scopedRevisions.push(revision);

    const diagnostic = {
      revisionType,
      expectedRevision: revision.revision,
      revisionId: revision.id,
    };

    if (revisionIds.has(revision.id)) {
      issues.push({
        ...diagnostic,
        code: "duplicate_revision_id",
      });
    }

    revisionIds.add(revision.id);

    const count =
      revisionNumbers.get(revision.revision) ?? 0;

    if (count > 0) {
      issues.push({
        ...diagnostic,
        code: "duplicate_revision_number",
      });
    }

    revisionNumbers.set(
      revision.revision,
      count + 1,
    );

    if (revision.type === "structure") {
      if (
        structuralVersions.has(
          revision.structuralVersion,
        )
      ) {
        issues.push({
          ...diagnostic,
          code: "duplicate_structural_version",
          expectedRevision: revision.structuralVersion,
        });
      }

      structuralVersions.add(
        revision.structuralVersion,
      );
    }
  }

  /* -----------------------------------------------------
     Initial revision validation
     ----------------------------------------------------- */

  if (!revisionNumbers.has(1)) {
    issues.push({
      code: "missing_initial_revision",
      revisionType,
      expectedRevision: 1,
    });
  }

  /* -----------------------------------------------------
     Sequence continuity

     Sort a newly constructed collection of distinct
     revision numbers. Never mutate the supplied history.
     ----------------------------------------------------- */

  const sortedNumbers = [
    ...revisionNumbers.keys(),
  ].sort((first, second) => first - second);

  let previousNumber = 0;

  for (const currentNumber of sortedNumbers) {
    if (currentNumber - previousNumber > 1) {
      issues.push({
        code: "missing_revision_range",
        revisionType,
        expectedRevision: previousNumber + 1,
        missingFromRevision: previousNumber + 1,
        missingThroughRevision: currentNumber - 1,
      });
    }

    previousNumber = currentNumber;
  }

  /* -----------------------------------------------------
     Index unambiguous revisions
     ----------------------------------------------------- */

  const uniqueRevisions = new Map<
    number,
    Readonly<GoalRevision>
  >();

  for (const revision of scopedRevisions) {
    if (
      revisionNumbers.get(revision.revision) === 1
    ) {
      uniqueRevisions.set(
        revision.revision,
        revision,
      );
    }
  }

  /* -----------------------------------------------------
     Predecessor and timestamp validation
     ----------------------------------------------------- */

  for (const revision of scopedRevisions) {
    const diagnostic = {
      revisionType,
      expectedRevision: revision.revision,
      revisionId: revision.id,
    };

    const expectedPredecessor =
      revision.revision === 1
        ? null
        : revision.revision - 1;

    if (
      revision.previousRevision !==
      expectedPredecessor
    ) {
      issues.push({
        ...diagnostic,
        code: "invalid_predecessor",
      });
    }

    if (
      expectedPredecessor === null ||
      revisionNumbers.get(revision.revision) !== 1
    ) {
      continue;
    }

    const predecessor =
      uniqueRevisions.get(expectedPredecessor);

    // Missing and ambiguous predecessors have already
    // been reported by the sequence and duplicate checks.
    if (predecessor === undefined) {
      continue;
    }

    if (
      Date.parse(revision.createdAt) <
      Date.parse(predecessor.createdAt)
    ) {
      issues.push({
        ...diagnostic,
        code: "revision_timestamp_regression",
        previousRevisionId: predecessor.id,
        previousRevision: predecessor.revision,
      });
    }
  }

  return createHistoryIntegrityResult(issues);
}

/* =========================================================
   Authoritative goal consistency contracts
   ========================================================= */

export type GoalDocumentIntegrityIssueCode =
  | GoalRevisionIntegrityIssueCode
  | "goal_identity_mismatch"
  | "goal_ownership_mismatch"
  | "goal_title_mismatch"
  | "goal_associations_mismatch"
  | "goal_measurement_configuration_mismatch"
  | "goal_planning_configuration_mismatch";

export interface GoalDocumentIntegrityIssue
  extends Omit<GoalRevisionIntegrityIssue, "code"> {
  code: GoalDocumentIntegrityIssueCode;

  goalId: EntityId;
}

export type GoalDocumentIntegrityResult =
  | {
      valid: true;
      issues: [];
    }
  | {
      valid: false;
      issues: [
        GoalDocumentIntegrityIssue,
        ...GoalDocumentIntegrityIssue[],
      ];
    };

/* =========================================================
   Semantic document equality
   ========================================================= */

/**
 * Compares schema-validated document values.
 *
 * Object property ordering is insignificant.
 * Array ordering is preserved.
 *
 * Missing optional properties and explicitly undefined
 * optional properties are treated equivalently.
 *
 * Intended for acyclic, schema-validated domain documents,
 * not arbitrary JavaScript objects.
 */
function areDocumentValuesEqual(
  first: unknown,
  second: unknown,
): boolean {
  if (first === second) {
    return true;
  }

  if (
    first === null ||
    second === null ||
    typeof first !== "object" ||
    typeof second !== "object"
  ) {
    return false;
  }

  if (
    Array.isArray(first) ||
    Array.isArray(second)
  ) {
    if (
      !Array.isArray(first) ||
      !Array.isArray(second) ||
      first.length !== second.length
    ) {
      return false;
    }

    return first.every((value, index) =>
      areDocumentValuesEqual(
        value,
        second[index],
      ),
    );
  }

  const firstRecord =
    first as Record<string, unknown>;

  const secondRecord =
    second as Record<string, unknown>;

  const firstKeys = Object.keys(firstRecord)
    .filter(
      (key) => firstRecord[key] !== undefined,
    );

  const secondKeys = Object.keys(secondRecord)
    .filter(
      (key) => secondRecord[key] !== undefined,
    );

  if (firstKeys.length !== secondKeys.length) {
    return false;
  }

  return firstKeys.every(
    (key) =>
      Object.prototype.hasOwnProperty.call(
        secondRecord,
        key,
      ) &&
      areDocumentValuesEqual(
        firstRecord[key],
        secondRecord[key],
      ),
  );
}

/* =========================================================
   Document result construction
   ========================================================= */

/**
 * Compares validated association collections independently
 * of their ordering without mutating either collection.
 *
 * Duplicate entries are rejected defensively.
 * String values retain their original case.
 */
function areAssociationCollectionsEqual(
  first: readonly string[],
  second: readonly string[],
): boolean {
  if (first.length !== second.length) {
    return false;
  }

  const firstValues = new Set(first);
  const secondValues = new Set(second);

  if (
    firstValues.size !== first.length ||
    secondValues.size !== second.length
  ) {
    return false;
  }

  return first.every((value) =>
    secondValues.has(value),
  );
}

/**
 * Association membership is significant, but collection
 * ordering is not.
 *
 * Category identity remains a direct comparison.
 */
function areGoalAssociationsEqual(
  first: Readonly<Goal["associations"]>,
  second: Readonly<Goal["associations"]>,
): boolean {
  return (
    first.categoryId === second.categoryId &&
    areAssociationCollectionsEqual(
      first.visionIds,
      second.visionIds,
    ) &&
    areAssociationCollectionsEqual(
      first.valueIds,
      second.valueIds,
    ) &&
    areAssociationCollectionsEqual(
      first.aspirationIds,
      second.aspirationIds,
    ) &&
    areAssociationCollectionsEqual(
      first.tags,
      second.tags,
    )
  );
}

function createDocumentIntegrityResult(
  issues: GoalDocumentIntegrityIssue[],
): GoalDocumentIntegrityResult {
  const [first, ...remaining] = issues;

  if (first === undefined) {
    return {
      valid: true,
      issues: [],
    };
  }

  return {
    valid: false,
    issues: [first, ...remaining],
  };
}

/* =========================================================
   Authoritative goal consistency
   ========================================================= */

/**
 * Validates an authoritative goal against its referenced
 * configuration, measurement, planning, and structural
 * revisions.
 *
 * Inputs must already satisfy their individual schemas.
 *
 * Historical references are resolved exactly within the
 * independently established ownership context.
 *
 * This function does not validate complete revision
 * histories, execute measurement transitions, calculate
 * progress, or establish authenticated authorization.
 */
export function validateGoalDocumentRevisionConsistency(
  goal: Readonly<Goal>,
  revisions: readonly Readonly<GoalRevision>[],
  context: Readonly<GoalRevisionIntegrityContext>,
): GoalDocumentIntegrityResult {
  const issues: GoalDocumentIntegrityIssue[] = [];

  /* -----------------------------------------------------
     Authoritative document identity
     ----------------------------------------------------- */

  if (goal.id !== context.goalId) {
    issues.push({
      code: "goal_identity_mismatch",
      goalId: goal.id,
      revisionType: "configuration",
      expectedRevision: goal.configurationRevision,
    });
  }

  if (goal.userId !== context.userId) {
    issues.push({
      code: "goal_ownership_mismatch",
      goalId: goal.id,
      revisionType: "configuration",
      expectedRevision: goal.configurationRevision,
    });
  }

  // Do not resolve historical documents using references
  // supplied by an incorrectly scoped goal.
  if (issues.length > 0) {
    return createDocumentIntegrityResult(issues);
  }

  /* -----------------------------------------------------
     Configuration revision
     ----------------------------------------------------- */

  const configuration = resolveGoalRevision(
    {
      type: "configuration",
      revision: goal.configurationRevision,
    },
    revisions,
    context,
  );

  if (!configuration.resolved) {
    issues.push(
      ...configuration.issues.map((issue) => ({
        ...issue,
        goalId: goal.id,
      })),
    );
  } else {
    const revision = configuration.revision;

    const diagnostic = {
      goalId: goal.id,
      revisionType: "configuration" as const,
      expectedRevision: goal.configurationRevision,
      revisionId: revision.id,
    };

    if (goal.title !== revision.title) {
      issues.push({
        ...diagnostic,
        code: "goal_title_mismatch",
      });
    }

    if (
      !areGoalAssociationsEqual(
        goal.associations,
        revision.associations,
      )
    ) {
      issues.push({
        ...diagnostic,
        code: "goal_associations_mismatch",
      });
    }
  }

  /* -----------------------------------------------------
     Measurement revision
     ----------------------------------------------------- */

  const measurement = resolveGoalRevision(
    {
      type: "measurement",
      revision: goal.measurementRevision,
    },
    revisions,
    context,
  );

  if (!measurement.resolved) {
    issues.push(
      ...measurement.issues.map((issue) => ({
        ...issue,
        goalId: goal.id,
      })),
    );
  } else if (
    !areDocumentValuesEqual(
      goal.measurement,
      measurement.revision.configuration,
    )
  ) {
    issues.push({
      code: "goal_measurement_configuration_mismatch",
      goalId: goal.id,
      revisionType: "measurement",
      expectedRevision: goal.measurementRevision,
      revisionId: measurement.revision.id,
    });
  }

  /* -----------------------------------------------------
     Planning revision
     ----------------------------------------------------- */

  const planning = resolveGoalRevision(
    {
      type: "planning",
      revision: goal.planningRevision,
    },
    revisions,
    context,
  );

  if (!planning.resolved) {
    issues.push(
      ...planning.issues.map((issue) => ({
        ...issue,
        goalId: goal.id,
      })),
    );
  } else if (
    !areDocumentValuesEqual(
      goal.planning,
      planning.revision.configuration,
    )
  ) {
    issues.push({
      code: "goal_planning_configuration_mismatch",
      goalId: goal.id,
      revisionType: "planning",
      expectedRevision: goal.planningRevision,
      revisionId: planning.revision.id,
    });
  }

  /* -----------------------------------------------------
     Structural revision
     ----------------------------------------------------- */

  const structure = resolveGoalRevision(
    {
      type: "structure",
      revision: goal.structuralVersion,
    },
    revisions,
    context,
  );

  if (!structure.resolved) {
    issues.push(
      ...structure.issues.map((issue) => ({
        ...issue,
        goalId: goal.id,
      })),
    );
  }

  return createDocumentIntegrityResult(issues);
}

/* =========================================================
   Historical cross-revision reference contracts
   ========================================================= */

export type GoalHistoricalReferenceField =
  | "measurementRevision"
  | "planningRevision"
  | "structuralVersion"
  | "transition.sourceRevision"
  | "transition.structuralVersion";

export interface GoalHistoricalReferenceIssue
  extends GoalRevisionIntegrityIssue {
  sourceRevisionId: EntityId;
  sourceRevisionType: GoalRevisionType;
  sourceRevisionNumber: number;
  referenceField?: GoalHistoricalReferenceField;
}

export type GoalHistoricalReferenceIntegrityResult =
  | {
      valid: true;
      issues: [];
    }
  | {
      valid: false;
      issues: [
        GoalHistoricalReferenceIssue,
        ...GoalHistoricalReferenceIssue[],
      ];
    };

/* =========================================================
   Historical revision index
   ========================================================= */

type GoalRevisionIndex = Map<
  GoalRevisionType,
  Map<number, Readonly<GoalRevision>[]>
>;

/**
 * Indexes revisions within the trusted ownership scope.
 *
 * At most two candidates are retained for each reference
 * key because additional candidates cannot change an
 * ambiguous resolution result.
 */
function createGoalRevisionIndex(
  revisions: readonly Readonly<GoalRevision>[],
  context: Readonly<GoalRevisionIntegrityContext>,
): GoalRevisionIndex {
  const index: GoalRevisionIndex = new Map();

  for (const revision of revisions) {
    if (
      revision.userId !== context.userId ||
      revision.goalId !== context.goalId
    ) {
      continue;
    }

    let typeIndex = index.get(revision.type);

    if (typeIndex === undefined) {
      typeIndex = new Map();
      index.set(revision.type, typeIndex);
    }

    const referenceNumber =
      getGoalRevisionReferenceNumber(revision);

    const candidates =
      typeIndex.get(referenceNumber);

    if (candidates === undefined) {
      typeIndex.set(referenceNumber, [revision]);
    } else if (candidates.length < 2) {
      candidates.push(revision);
    }
  }

  return index;
}

/* =========================================================
   Historical reference extraction
   ========================================================= */

interface GoalHistoricalReference
  extends GoalRevisionReference {
  field: GoalHistoricalReferenceField;
}

/**
 * Extracts cross-document references explicitly represented
 * by an individual historical revision.
 *
 * Local predecessor references are handled separately by
 * complete revision history validation.
 *
 * History versions are not goal revision document numbers
 * and are intentionally excluded from this resolver.
 */
function getGoalHistoricalReferences(
  revision: Readonly<GoalRevision>,
): GoalHistoricalReference[] {
  switch (revision.type) {
    case "configuration":
      return [
        {
          type: "measurement",
          revision: revision.measurementRevision,
          field: "measurementRevision",
        },
        {
          type: "planning",
          revision: revision.planningRevision,
          field: "planningRevision",
        },
        {
          type: "structure",
          revision: revision.structuralVersion,
          field: "structuralVersion",
        },
      ];

    case "measurement": {
      const references: GoalHistoricalReference[] = [
        {
          type: "structure",
          revision: revision.structuralVersion,
          field: "structuralVersion",
        },
      ];

      const transition = revision.transition;

      switch (transition.type) {
        case "inherited":
        case "converted":
          references.push({
            type: "measurement",
            revision: transition.sourceRevision,
            field: "transition.sourceRevision",
          });
          break;

        case "derived":
          references.push({
            type: "structure",
            revision: transition.structuralVersion,
            field: "transition.structuralVersion",
          });
          break;

        case "initial":
        case "explicit_reset":
          break;
      }

      return references;
    }

    case "planning":
    case "structure":
      return [];
  }
}

/* =========================================================
   Historical reference result construction
   ========================================================= */

function createHistoricalReferenceResult(
  issues: GoalHistoricalReferenceIssue[],
): GoalHistoricalReferenceIntegrityResult {
  const [first, ...remaining] = issues;

  if (first === undefined) {
    return {
      valid: true,
      issues: [],
    };
  }

  return {
    valid: false,
    issues: [first, ...remaining],
  };
}

/* =========================================================
   Indexed historical reference validation
   ========================================================= */

function validateIndexedHistoricalReferences(
  revision: Readonly<GoalRevision>,
  index: GoalRevisionIndex,
  context: Readonly<GoalRevisionIntegrityContext>,
): GoalHistoricalReferenceIssue[] {
  const issues: GoalHistoricalReferenceIssue[] = [];

  const sourceDiagnostic = {
    sourceRevisionId: revision.id,
    sourceRevisionType: revision.type,
    sourceRevisionNumber: revision.revision,
  };

  const references =
    getGoalHistoricalReferences(revision);

  for (const reference of references) {
    const candidates =
      index
        .get(reference.type)
        ?.get(reference.revision) ?? [];

    const resolution = resolveGoalRevision(
      reference,
      candidates,
      context,
    );

    if (!resolution.resolved) {
      for (const issue of resolution.issues) {
        issues.push({
          ...issue,
          ...sourceDiagnostic,
          referenceField: reference.field,
        });
      }
    }
  }

  return issues;
}

/* =========================================================
   Single historical revision validation
   ========================================================= */

/**
 * Validates the cross-document references belonging to
 * one individually schema-validated historical revision.
 *
 * The source revision must belong to the independently
 * established ownership scope.
 *
 * The supplied collection must contain the referenced
 * documents, including historical rather than merely
 * current revisions.
 */
export function validateGoalHistoricalRevisionReferences(
  revision: Readonly<GoalRevision>,
  revisions: readonly Readonly<GoalRevision>[],
  context: Readonly<GoalRevisionIntegrityContext>,
): GoalHistoricalReferenceIntegrityResult {
  const identity = validateGoalRevisionIdentity(
    {
      type: revision.type,
      revision:
        getGoalRevisionReferenceNumber(revision),
    },
    revision,
    context,
  );

  if (!identity.valid) {
    return createHistoricalReferenceResult(
      identity.issues.map((issue) => ({
        ...issue,
        sourceRevisionId: revision.id,
        sourceRevisionType: revision.type,
        sourceRevisionNumber: revision.revision,
      })),
    );
  }

  const index = createGoalRevisionIndex(
    revisions,
    context,
  );

  return createHistoricalReferenceResult(
    validateIndexedHistoricalReferences(
      revision,
      index,
      context,
    ),
  );
}

/* =========================================================
   Historical revision collection validation
   ========================================================= */

/**
 * Validates cross-document references throughout a
 * supplied collection of historical goal revisions.
 *
 * The index is constructed once and reused for every
 * historical reference.
 *
 * An empty collection contains no invalid references,
 * but does not establish complete historical coverage.
 *
 * This function does not execute measurement transitions,
 * validate allocation equivalence, or establish database
 * completeness or authenticated authorization.
 */
export function validateGoalHistoricalRevisionCollectionReferences(
  revisions: readonly Readonly<GoalRevision>[],
  context: Readonly<GoalRevisionIntegrityContext>,
): GoalHistoricalReferenceIntegrityResult {
  const issues: GoalHistoricalReferenceIssue[] = [];

  const index = createGoalRevisionIndex(
    revisions,
    context,
  );

  for (const revision of revisions) {
    const identity = validateGoalRevisionIdentity(
      {
        type: revision.type,
        revision:
          getGoalRevisionReferenceNumber(revision),
      },
      revision,
      context,
    );

    if (!identity.valid) {
      for (const issue of identity.issues) {
        issues.push({
          ...issue,
          sourceRevisionId: revision.id,
          sourceRevisionType: revision.type,
          sourceRevisionNumber: revision.revision,
        });
      }

      continue;
    }

    const referenceIssues =
      validateIndexedHistoricalReferences(
        revision,
        index,
        context,
      );

    for (const issue of referenceIssues) {
      issues.push(issue);
    }
  }

  return createHistoricalReferenceResult(issues);
}