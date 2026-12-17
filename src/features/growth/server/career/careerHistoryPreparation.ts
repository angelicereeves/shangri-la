import "server-only";

import { isDeepStrictEqual } from "node:util";

import type {
  GrowthCareerHistory,
  GrowthCareerHistoryRevision,
} from "@/types/growth/career";

import type {
  GrowthFirestoreObject,
} from "@/lib/firebase/growthSerialization";

import {
  growthCareerHistorySchema,
  growthCareerHistoryRevisionSchema,
} from "@/lib/validation/growth/career";

import {
  createGrowthEntityMetadata,
  resolveGrowthEntityUpdateMetadata,
} from "@/features/growth/persistence/entityMetadata";

import {
  createGrowthInitialRevisionMetadata,
  createGrowthSubsequentRevisionMetadata,
  createGrowthRevisionPointer,
} from "@/features/growth/persistence/revisionMetadata";

import {
  prepareGrowthEntityDocument,
} from "@/features/growth/persistence/immutableMetadata";

import {
  prepareGrowthHistoricalRevisionDocument,
} from "@/features/growth/persistence/historicalDocumentPreparation";

import {
  parseCanonicalGrowthDocument,
} from "@/features/growth/persistence/documentPreparation";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  createGrowthCareerHistorySnapshot,
  applyGrowthCareerHistoryChanges,
  voidGrowthCareerHistory,
  restoreGrowthCareerHistory,
} from "./careerHistoryLogic";

import {
  createGrowthCareerHistoryCandidates,
} from "./careerCandidates";

import type {
  GrowthCareerCandidateContext,
  GrowthCareerHistoryCreationCandidateInput,
} from "./careerCandidates";

import type {
  GrowthCareerHistoryChanges,
} from "@/lib/validation/growth/careerMutations";

import {
  assertGrowthExpectedVersion,
} from "@/features/growth/shared/concurrency";

import {
  assertCanonicalGrowthTimestamp,
} from "@/lib/firebase/growthTimestamps";

/* =========================================================
   Historical preparation contracts
========================================================= */

export interface GrowthPreparedCareerHistoryChange {
  readonly entity: GrowthCareerHistory;

  readonly revision: GrowthCareerHistoryRevision;

  readonly changed: true;

  readonly entityDocument: GrowthFirestoreObject;

  readonly revisionDocument: GrowthFirestoreObject;
}

export interface GrowthUnchangedCareerHistory {
  readonly entity: GrowthCareerHistory;

  readonly revision: null;

  readonly changed: false;

  readonly entityDocument: null;

  readonly revisionDocument: null;
}

export type GrowthPreparedCareerHistoryMutation =
  | GrowthPreparedCareerHistoryChange
  | GrowthUnchangedCareerHistory;

/* =========================================================
   Authoritative revision integrity contracts
========================================================= */

export interface GrowthCareerHistoryRevisionIntegrityInput {
  readonly documentId: string;

  readonly revisionDocumentId: string;

  readonly entity: GrowthCareerHistory;

  readonly revision: GrowthCareerHistoryRevision;
}

/* =========================================================
   Current entity and revision integrity
========================================================= */

/**
 * Verifies that a canonical career history entity and its
 * current immutable revision describe the same authoritative
 * historical state.
 *
 * The document identifiers must originate from authoritative
 * persistence references rather than document contents.
 *
 * This function does not load documents or authorize access.
 */
export function assertGrowthCareerHistoryRevisionIntegrity(
  context: Pick<GrowthCareerCandidateContext, "userId">,
  input: GrowthCareerHistoryRevisionIntegrityInput,
): void {
  const entity = parseCanonicalGrowthDocument(
    input.entity,
    growthCareerHistorySchema,
  );

  const revision = parseCanonicalGrowthDocument(
    input.revision,
    growthCareerHistoryRevisionSchema,
  );

  if (
    entity.id !== input.documentId ||
    entity.userId !== context.userId ||
    revision.id !== input.revisionDocumentId ||
    revision.userId !== context.userId ||
    revision.entityType !== "career-history" ||
    revision.entityId !== entity.id
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Career history entity or revision identity is inconsistent.",
    );
  }

  if (
    entity.currentRevisionId !== revision.id ||
    entity.revisionNumber !== revision.revisionNumber
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Career history revision does not match the current pointer.",
    );
  }

  if (entity.version !== entity.revisionNumber) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Career history version and revision counters are inconsistent.",
    );
  }

  if (
    revision.recordedAt !== entity.updatedAt ||
    revision.recordedAt < entity.createdAt
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Career history revision timestamps are inconsistent.",
    );
  }

  if (
    revision.action === "created" &&
    revision.recordedAt !== entity.createdAt
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Initial career history revision timestamp is inconsistent.",
    );
  }

  if (
    !isDeepStrictEqual(
      revision.snapshot,
      createGrowthCareerHistorySnapshot(entity),
    )
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Career history revision snapshot is inconsistent.",
    );
  }
}

/* =========================================================
   Initial historical preparation
========================================================= */

/**
 * Constructs and prepares a new career history entity and
 * its initial immutable revision.
 *
 * Entity and revision metadata are independently derived
 * from trusted execution inputs.
 *
 * Both complete documents must be prepared successfully
 * before either document can be staged for persistence.
 */
export function prepareGrowthCareerHistoryCreation(
  context: GrowthCareerCandidateContext,
  input: GrowthCareerHistoryCreationCandidateInput,
): GrowthPreparedCareerHistoryChange {
  const candidates =
    createGrowthCareerHistoryCandidates(
      context,
      input,
    );

  const entityMetadata =
    createGrowthEntityMetadata({
      documentId: input.entityId,
      userId: context.userId,
      timestamp: context.timestamp,
    });

  const revisionMetadata =
    createGrowthInitialRevisionMetadata({
      documentId: input.revisionId,
      userId: context.userId,
      entityType: "career-history",
      entityId: input.entityId,
      operationId: input.operationId,
      recordedAt: context.timestamp,
      action: "created",

      ...(input.payload.reason !== undefined
        ? { reason: input.payload.reason }
        : {}),
    });

  const entityDocument =
    prepareGrowthEntityDocument(
      candidates.entity,
      growthCareerHistorySchema,
      entityMetadata,
    );

  const revisionDocument =
    prepareGrowthHistoricalRevisionDocument(
      candidates.revision,
      growthCareerHistoryRevisionSchema,
      revisionMetadata,
    );

  const entity = parseCanonicalGrowthDocument(
    entityDocument,
    growthCareerHistorySchema,
  );

  const revision = parseCanonicalGrowthDocument(
    revisionDocument,
    growthCareerHistoryRevisionSchema,
  );

  assertGrowthCareerHistoryRevisionIntegrity(
    context,
    {
      documentId: input.entityId,
      revisionDocumentId: input.revisionId,
      entity,
      revision,
    },
  );

  return {
    entity,
    revision,
    changed: true,
    entityDocument,
    revisionDocument,
  };
}

/* =========================================================
   Subsequent historical preparation contracts
========================================================= */

export interface GrowthCareerHistoryMutationPreparationInput
  extends GrowthCareerHistoryRevisionIntegrityInput {
  readonly expectedVersion: number;

  readonly newRevisionId: string;

  readonly operationId: string;

  readonly reason?: string;
}

export interface GrowthCareerHistoryCorrectionPreparationInput
  extends GrowthCareerHistoryMutationPreparationInput {
  readonly changes: GrowthCareerHistoryChanges;
}

type GrowthCareerHistorySuccessorAction =
  | "corrected"
  | "voided"
  | "restored";

/* =========================================================
   Authoritative mutation prerequisites
========================================================= */

function assertCareerHistoryMutationPrerequisites(
  context: GrowthCareerCandidateContext,
  input: GrowthCareerHistoryMutationPreparationInput,
): void {
  assertGrowthCareerHistoryRevisionIntegrity(
    context,
    input,
  );

  assertGrowthExpectedVersion(
    input.entity.version,
    input.expectedVersion,
  );

  assertCanonicalGrowthTimestamp(
    context.timestamp,
  );

  if (context.timestamp < input.entity.updatedAt) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Career history mutation timestamp precedes its previous update.",
    );
  }
}

/* =========================================================
   Shared successor revision preparation
========================================================= */

/**
 * Prepares a meaningful historical mutation after its
 * authoritative state and domain transition are validated.
 *
 * The previous revision remains immutable.
 *
 * The resulting entity and successor revision must both
 * pass canonical preparation and cross-document integrity
 * validation before either can be staged for persistence.
 */
function prepareCareerHistorySuccessor(
  context: GrowthCareerCandidateContext,
  input: GrowthCareerHistoryMutationPreparationInput,
  candidate: GrowthCareerHistory,
  action: GrowthCareerHistorySuccessorAction,
): GrowthPreparedCareerHistoryChange {
  const entityMetadata =
    resolveGrowthEntityUpdateMetadata({
      stored: input.entity,
      documentId: input.documentId,
      userId: context.userId,
      expectedVersion: input.expectedVersion,
      changed: true,
      timestamp: context.timestamp,
    });

  const revisionMetadata =
    createGrowthSubsequentRevisionMetadata({
      documentId: input.newRevisionId,
      userId: context.userId,
      entityType: "career-history",
      entityId: input.documentId,
      operationId: input.operationId,
      recordedAt: context.timestamp,
      action,

      previous: input.revision,

      currentPointer: {
        currentRevisionId:
          input.entity.currentRevisionId,

        revisionNumber:
          input.entity.revisionNumber,
      },

      ...(input.reason !== undefined
        ? { reason: input.reason }
        : {}),
    });

  if (
    entityMetadata.version !==
    revisionMetadata.revisionNumber
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Career history successor counters are inconsistent.",
    );
  }

  const pointer =
    createGrowthRevisionPointer(
      revisionMetadata,
    );

  const entityCandidate: GrowthCareerHistory = {
    ...candidate,
    ...entityMetadata,
    ...pointer,
  };

  const revisionCandidate: GrowthCareerHistoryRevision = {
    ...revisionMetadata,

    entityType: "career-history",

    snapshot:
      createGrowthCareerHistorySnapshot(
        entityCandidate,
      ),
  };

  const entityDocument =
    prepareGrowthEntityDocument(
      entityCandidate,
      growthCareerHistorySchema,
      entityMetadata,
    );

  const revisionDocument =
    prepareGrowthHistoricalRevisionDocument(
      revisionCandidate,
      growthCareerHistoryRevisionSchema,
      revisionMetadata,
    );

  const entity =
    parseCanonicalGrowthDocument(
      entityDocument,
      growthCareerHistorySchema,
    );

  const revision =
    parseCanonicalGrowthDocument(
      revisionDocument,
      growthCareerHistoryRevisionSchema,
    );

  assertGrowthCareerHistoryRevisionIntegrity(
    context,
    {
      documentId: input.documentId,
      revisionDocumentId: input.newRevisionId,
      entity,
      revision,
    },
  );

  return {
    entity,
    revision,
    changed: true,
    entityDocument,
    revisionDocument,
  };
}

/* =========================================================
   Historical correction preparation
========================================================= */

/**
 * Applies validated partial historical changes.
 *
 * Unchanged corrections preserve the authoritative entity
 * and produce no persistence documents or successor
 * revision.
 *
 * A revision reason alone does not constitute a meaningful
 * historical change.
 */
export function prepareGrowthCareerHistoryCorrection(
  context: GrowthCareerCandidateContext,
  input: GrowthCareerHistoryCorrectionPreparationInput,
): GrowthPreparedCareerHistoryMutation {
  assertCareerHistoryMutationPrerequisites(
    context,
    input,
  );

  const { candidate, changed } =
    applyGrowthCareerHistoryChanges(
      input.entity,
      input.changes,
    );

  if (!changed) {
    return {
      entity: structuredClone(input.entity),
      revision: null,
      changed: false,
      entityDocument: null,
      revisionDocument: null,
    };
  }

  const validatedCandidate =
    growthCareerHistorySchema.safeParse(
      candidate,
    );

  if (!validatedCandidate.success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Career history correction produces invalid historical state.",
    );
  }

  return prepareCareerHistorySuccessor(
    context,
    input,
    validatedCandidate.data,
    "corrected",
  );
}

/* =========================================================
   Historical void preparation
========================================================= */

/**
 * Voids a recorded career history entity without deleting
 * its historical content or previous revisions.
 *
 * Voiding is a meaningful historical transition and must
 * advance both the entity version and revision number.
 */
export function prepareGrowthCareerHistoryVoid(
  context: GrowthCareerCandidateContext,
  input: GrowthCareerHistoryMutationPreparationInput,
): GrowthPreparedCareerHistoryChange {
  assertCareerHistoryMutationPrerequisites(
    context,
    input,
  );

  const candidate =
    voidGrowthCareerHistory(
      input.entity,
    );

  return prepareCareerHistorySuccessor(
    context,
    input,
    candidate,
    "voided",
  );
}

/* =========================================================
   Historical restoration preparation
========================================================= */

/**
 * Restores a voided career history entity to recorded state.
 *
 * Restoration preserves the existing historical content
 * and creates a new immutable successor revision.
 */
export function prepareGrowthCareerHistoryRestore(
  context: GrowthCareerCandidateContext,
  input: GrowthCareerHistoryMutationPreparationInput,
): GrowthPreparedCareerHistoryChange {
  assertCareerHistoryMutationPrerequisites(
    context,
    input,
  );

  const candidate =
    restoreGrowthCareerHistory(
      input.entity,
    );

  return prepareCareerHistorySuccessor(
    context,
    input,
    candidate,
    "restored",
  );
}
