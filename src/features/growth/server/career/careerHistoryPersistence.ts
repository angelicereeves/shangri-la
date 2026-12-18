import "server-only";

import { isDeepStrictEqual } from "node:util";

import type {
  DocumentReference,
} from "firebase-admin/firestore";

import {
  COLLECTIONS,
} from "@/config/database";

import type {
  GrowthCareerHistory,
  GrowthCareerHistoryRevision,
} from "@/types/growth/career";

import {
  growthCareerHistorySchema,
  growthCareerHistoryRevisionSchema,
} from "@/lib/validation/growth/career";

import {
  growthAdminDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  parseCanonicalGrowthDocument,
} from "@/features/growth/persistence/documentPreparation";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  assertGrowthExpectedVersion,
} from "@/features/growth/shared/concurrency";

import {
  loadGrowthEntity,
} from "../entityPersistence";

import type {
  GrowthPersistenceContext,
} from "../entityPersistence";

import {
  assertGrowthCareerHistoryRevisionIntegrity,
} from "./careerHistoryPreparation";

import type {
  GrowthPreparedCareerHistoryChange,
  GrowthPreparedCareerHistoryMutation,
} from "./careerHistoryPreparation";

/* =========================================================
   Authoritative historical persistence contracts
========================================================= */

export interface GrowthLoadedCareerHistory {
  readonly reference: DocumentReference;

  readonly revisionReference: DocumentReference;

  readonly entity: GrowthCareerHistory;

  readonly revision: GrowthCareerHistoryRevision;
}

export interface GrowthCareerHistoryLoadPolicy {
  readonly purpose?: "target" | "reference";

  readonly expectedVersion?: number;

  readonly status?: "recorded" | "voided" | "any";
}

/* =========================================================
   Authoritative current revision retrieval
========================================================= */

/**
 * Loads the current immutable revision referenced by a
 * career history entity.
 *
 * The revision must belong to the same user and historical
 * entity, match the current revision pointer, and describe
 * the exact authoritative historical snapshot.
 */
export async function loadGrowthCareerHistoryRevision(
  context: GrowthPersistenceContext,
  entityReference: DocumentReference,
  entity: GrowthCareerHistory,
): Promise<{
  reference: DocumentReference;
  revision: GrowthCareerHistoryRevision;
}> {
  const expectedEntityReference =
    growthAdminDocument(
      context.database,
      context.userId,
      COLLECTIONS.GROWTH_CAREER_HISTORY,
      entity.id,
    );

  if (
    entityReference.path !==
      expectedEntityReference.path ||
    entityReference.id !== entity.id ||
    entity.userId !== context.userId
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Career history entity reference is inconsistent.",
    );
  }

  const reference =
    growthAdminDocument(
      context.database,
      context.userId,
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
      entity.currentRevisionId,
    );

  const snapshot =
    await context.transaction.get(
      reference,
    );

  if (!snapshot.exists) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Current career history revision is missing.",
    );
  }

  if (
    snapshot.id !== reference.id ||
    snapshot.ref.path !== reference.path
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Career history revision reference is inconsistent.",
    );
  }

  const revision =
    parseCanonicalGrowthDocument(
      snapshot.data(),
      growthCareerHistoryRevisionSchema,
    );

  assertGrowthCareerHistoryRevisionIntegrity(
    context,
    {
      documentId: entityReference.id,

      revisionDocumentId: reference.id,

      entity,

      revision,
    },
  );

  return {
    reference,
    revision,
  };
}

/* =========================================================
   Historical retrieval policy
========================================================= */

function assertCareerHistoryLoadPolicy(
  entity: GrowthCareerHistory,
  policy: GrowthCareerHistoryLoadPolicy,
): void {
  if (policy.expectedVersion !== undefined) {
    assertGrowthExpectedVersion(
      entity.version,
      policy.expectedVersion,
    );
  }

  if (
    policy.status === "recorded" &&
    entity.status !== "recorded"
  ) {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "Career history entity is voided.",
    );
  }

  if (
    policy.status === "voided" &&
    entity.status !== "voided"
  ) {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "Career history entity is already recorded.",
    );
  }
}

/* =========================================================
   Authoritative historical entity retrieval
========================================================= */

/**
 * Loads a career history entity and its current immutable
 * revision within the same transaction.
 *
 * Authoritative document integrity is established before
 * concurrency and lifecycle policies are evaluated.
 *
 * No persistence writes are performed.
 */
export async function loadGrowthCareerHistory(
  context: GrowthPersistenceContext,
  entityId: string,
  policy: GrowthCareerHistoryLoadPolicy = {},
): Promise<GrowthLoadedCareerHistory> {
  const loaded =
    await loadGrowthEntity(
      context,
      COLLECTIONS.GROWTH_CAREER_HISTORY,
      entityId,
      growthCareerHistorySchema,
      {
        ...(policy.purpose !== undefined
          ? { purpose: policy.purpose }
          : {}),
      },
    );

  const current =
    await loadGrowthCareerHistoryRevision(
      context,
      loaded.reference,
      loaded.entity,
    );

  assertCareerHistoryLoadPolicy(
    loaded.entity,
    policy,
  );

  return {
    reference: loaded.reference,

    revisionReference: current.reference,

    entity: loaded.entity,

    revision: current.revision,
  };
}


/* =========================================================
   Historical staging contracts
========================================================= */

export interface GrowthCareerHistoryCreationStagingInput {
  readonly entityId: string;

  readonly revisionId: string;

  readonly operationId: string;

  readonly prepared: GrowthPreparedCareerHistoryChange;
}

export interface GrowthCareerHistoryMutationStagingInput {
  readonly loaded: GrowthLoadedCareerHistory;

  readonly newRevisionId: string;

  readonly operationId: string;

  readonly prepared: GrowthPreparedCareerHistoryMutation;
}

/* =========================================================
   Canonical staging integrity
========================================================= */

function assertCareerHistoryPreparedDocuments(
  context: GrowthPersistenceContext,
  prepared: GrowthPreparedCareerHistoryChange,
  entityId: string,
  revisionId: string,
  operationId: string,
): void {
  if (prepared.changed !== true) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Historical write requires a changed preparation.",
    );
  }

  const entity =
    parseCanonicalGrowthDocument(
      prepared.entityDocument,
      growthCareerHistorySchema,
    );

  const revision =
    parseCanonicalGrowthDocument(
      prepared.revisionDocument,
      growthCareerHistoryRevisionSchema,
    );

  if (
    !isDeepStrictEqual(entity, prepared.entity) ||
    !isDeepStrictEqual(revision, prepared.revision)
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Prepared career history documents are inconsistent.",
    );
  }

  assertGrowthCareerHistoryRevisionIntegrity(
    context,
    {
      documentId: entityId,
      revisionDocumentId: revisionId,
      entity,
      revision,
    },
  );

  if (
    revision.operationId !== operationId ||
    revision.recordedAt !== context.timestamp ||
    entity.updatedAt !== context.timestamp
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Prepared career history execution metadata is inconsistent.",
    );
  }
}

/* =========================================================
   Authoritative reference integrity
========================================================= */

function assertCareerHistoryLoadedReferences(
  context: GrowthPersistenceContext,
  loaded: GrowthLoadedCareerHistory,
): void {
  const entityReference =
    growthAdminDocument(
      context.database,
      context.userId,
      COLLECTIONS.GROWTH_CAREER_HISTORY,
      loaded.entity.id,
    );

  const revisionReference =
    growthAdminDocument(
      context.database,
      context.userId,
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
      loaded.revision.id,
    );

  if (
    loaded.reference.id !== entityReference.id ||
    loaded.reference.path !== entityReference.path ||
    loaded.revisionReference.id !== revisionReference.id ||
    loaded.revisionReference.path !== revisionReference.path
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Loaded career history references are inconsistent.",
    );
  }

  assertGrowthCareerHistoryRevisionIntegrity(
    context,
    {
      documentId: loaded.reference.id,

      revisionDocumentId:
        loaded.revisionReference.id,

      entity: loaded.entity,

      revision: loaded.revision,
    },
  );
}

/* =========================================================
   Initial historical staging
========================================================= */

/**
 * Stages a new historical entity and its initial immutable
 * revision within the supplied transaction.
 *
 * Both documents must be validated before either write
 * is staged.
 */
export function stageGrowthCareerHistoryCreation(
  context: GrowthPersistenceContext,
  input: GrowthCareerHistoryCreationStagingInput,
): void {
  const { prepared } = input;

  assertCareerHistoryPreparedDocuments(
    context,
    prepared,
    input.entityId,
    input.revisionId,
    input.operationId,
  );

  if (
    prepared.entity.version !== 1 ||
    prepared.entity.revisionNumber !== 1 ||
    prepared.revision.revisionNumber !== 1 ||
    prepared.revision.action !== "created" ||
    prepared.entity.status !== "recorded" ||
    prepared.entity.createdAt !== context.timestamp ||
    Object.hasOwn(
      prepared.revision,
      "previousRevisionId",
    )
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid initial career history persistence state.",
    );
  }

  const entityReference =
    growthAdminDocument(
      context.database,
      context.userId,
      COLLECTIONS.GROWTH_CAREER_HISTORY,
      input.entityId,
    );

  const revisionReference =
    growthAdminDocument(
      context.database,
      context.userId,
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
      input.revisionId,
    );

  context.transaction.create(
    entityReference,
    structuredClone(prepared.entityDocument),
  );

  context.transaction.create(
    revisionReference,
    structuredClone(prepared.revisionDocument),
  );
}

/* =========================================================
   Successor transition integrity
========================================================= */

function assertCareerHistorySuccessorTransition(
  loaded: GrowthLoadedCareerHistory,
  prepared: GrowthPreparedCareerHistoryChange,
): void {
  const previous = loaded.entity;
  const next = prepared.entity;
  const revision = prepared.revision;

  if (
    next.id !== previous.id ||
    next.userId !== previous.userId ||
    next.schemaVersion !== previous.schemaVersion ||
    next.createdAt !== previous.createdAt ||
    next.updatedAt < previous.updatedAt ||
    next.version !== previous.version + 1 ||
    next.revisionNumber !== previous.revisionNumber + 1 ||
    revision.revisionNumber !== loaded.revision.revisionNumber + 1 ||
    revision.id === loaded.revision.id ||
    revision.action === "created" ||
    revision.previousRevisionId !== loaded.revision.id
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid career history successor relationship.",
    );
  }

  switch (revision.action) {
    case "corrected": {
      if (
        previous.status !== "recorded" ||
        next.status !== "recorded" ||
        isDeepStrictEqual(
          loaded.revision.snapshot,
          revision.snapshot,
        )
      ) {
        throw new GrowthDomainError(
          "INTEGRITY_ERROR",
          "Invalid historical correction transition.",
        );
      }

      break;
    }

    case "voided": {
      if (
        previous.status !== "recorded" ||
        next.status !== "voided" ||
        !isDeepStrictEqual(
          {
            ...loaded.revision.snapshot,
            status: "voided",
          },
          revision.snapshot,
        )
      ) {
        throw new GrowthDomainError(
          "INTEGRITY_ERROR",
          "Invalid historical void transition.",
        );
      }

      break;
    }

    case "restored": {
      if (
        previous.status !== "voided" ||
        next.status !== "recorded" ||
        !isDeepStrictEqual(
          {
            ...loaded.revision.snapshot,
            status: "recorded",
          },
          revision.snapshot,
        )
      ) {
        throw new GrowthDomainError(
          "INTEGRITY_ERROR",
          "Invalid historical restoration transition.",
        );
      }

      break;
    }

    default: {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Unexpected career history successor action.",
      );
    }
  }
}

/* =========================================================
   Historical successor staging
========================================================= */

/**
 * Stages a prepared historical mutation without advancing
 * metadata a second time.
 *
 * Unchanged corrections produce no writes.
 *
 * Meaningful mutations replace the complete current entity
 * and create exactly one immutable successor revision.
 */
export function stageGrowthCareerHistoryMutation(
  context: GrowthPersistenceContext,
  input: GrowthCareerHistoryMutationStagingInput,
): void {
  const { loaded, prepared } = input;

  assertCareerHistoryLoadedReferences(
    context,
    loaded,
  );

  if (!prepared.changed) {
    if (
      prepared.revision !== null ||
      prepared.entityDocument !== null ||
      prepared.revisionDocument !== null ||
      loaded.entity.status !== "recorded" ||
      !isDeepStrictEqual(
        prepared.entity,
        loaded.entity,
      )
    ) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Invalid unchanged career history preparation.",
      );
    }

    return;
  }

  assertCareerHistoryPreparedDocuments(
    context,
    prepared,
    loaded.reference.id,
    input.newRevisionId,
    input.operationId,
  );

  assertCareerHistorySuccessorTransition(
    loaded,
    prepared,
  );

  const revisionReference =
    growthAdminDocument(
      context.database,
      context.userId,
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
      input.newRevisionId,
    );

  context.transaction.set(
    loaded.reference,
    structuredClone(prepared.entityDocument),
  );

  context.transaction.create(
    revisionReference,
    structuredClone(prepared.revisionDocument),
  );
}
