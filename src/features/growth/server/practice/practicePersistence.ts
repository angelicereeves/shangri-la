import "server-only";

import { isDeepStrictEqual } from "node:util";

import { COLLECTIONS } from "@/config/database";

import type {
  GrowthPracticeActivityFields,
  GrowthPracticeSession,
  GrowthPracticeSessionSnapshot,
} from "@/types/growth/practice";

import {
  growthPracticeSessionSchema,
  growthPracticeSessionSnapshotSchema,
  growthPracticeSessionRevisionSchema,
} from "@/lib/validation/growth/practice";

import {
  growthLearningItemSchema,
} from "@/lib/validation/growth/learning";

import {
  growthAdminDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  parseCanonicalGrowthDocument,
} from "@/features/growth/persistence/documentPreparation";

import {
  prepareGrowthHistoricalRevisionDocument,
} from "@/features/growth/persistence/historicalDocumentPreparation";

import type {
  GrowthPreparedRevisionMetadata,
} from "@/features/growth/persistence/revisionMetadata";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  loadGrowthEntity,
} from "../entityPersistence";

import type {
  GrowthPersistenceContext,
  GrowthEntityLoadPolicy,
} from "../entityPersistence";

import {
  assertGrowthOrganizationAssociations,
  assertGrowthAssociatedSkills,
} from "../associationValidation";

/* =========================================================
   Practice activity snapshots
========================================================= */

export function getGrowthPracticeActivity(
  activity: GrowthPracticeActivityFields,
): GrowthPracticeActivityFields {
  return {
    title: activity.title,

    tagIds: [...activity.tagIds],
    skillIds: [...activity.skillIds],

    ...(activity.organization !== undefined
      ? {
          organization: {
            ...activity.organization,
          },
        }
      : {}),

    ...(activity.learningItemId !== undefined
      ? { learningItemId: activity.learningItemId }
      : {}),

    ...(activity.notes !== undefined
      ? { notes: activity.notes }
      : {}),

    ...(activity.reflection !== undefined
      ? { reflection: activity.reflection }
      : {}),
  };
}

/* =========================================================
   Practice session snapshots
========================================================= */

export function getGrowthPracticeSessionSnapshot(
  session: GrowthPracticeSessionSnapshot,
): GrowthPracticeSessionSnapshot {
  return {
    ...getGrowthPracticeActivity(session),

    source: session.source,

    ...(session.timerId !== undefined
      ? { timerId: session.timerId }
      : {}),

    startedAt: session.startedAt,
    endedAt: session.endedAt,
    durationMs: session.durationMs,
    status: session.status,
  };
}

/* =========================================================
   Association validation
========================================================= */

export async function assertGrowthPracticeAssociations(
  context: GrowthPersistenceContext,
  candidate: GrowthPracticeActivityFields,
  previous?: GrowthPracticeActivityFields,
): Promise<void> {
  await assertGrowthOrganizationAssociations(
    context,
    candidate,
    previous,
  );

  await assertGrowthAssociatedSkills(
    context,
    candidate.skillIds,
    previous?.skillIds,
  );

  if (
    candidate.learningItemId !== undefined &&
    candidate.learningItemId !== previous?.learningItemId
  ) {
    await loadGrowthEntity(
      context,
      COLLECTIONS.GROWTH_LEARNING_ITEMS,
      candidate.learningItemId,
      growthLearningItemSchema,
      {
        purpose: "reference",
        archive: "active",
      },
    );
  }
}

/* =========================================================
   Session validation
========================================================= */

export function assertGrowthPracticeSessionTime(
  session: GrowthPracticeSessionSnapshot,
  timestamp: string,
): void {
  const snapshot =
    getGrowthPracticeSessionSnapshot(session);

  if (
    !growthPracticeSessionSnapshotSchema
      .safeParse(snapshot).success
  ) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid practice session interval or duration.",
    );
  }

  if (session.endedAt > timestamp) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Practice cannot end in the future.",
    );
  }
}

/* =========================================================
   Authoritative session retrieval
========================================================= */

export function loadGrowthPracticeSession(
  context: GrowthPersistenceContext,
  entityId: string,
  policy: GrowthEntityLoadPolicy = {},
) {
  return loadGrowthEntity(
    context,
    COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
    entityId,
    growthPracticeSessionSchema,
    policy,
  );
}

/* =========================================================
   Current revision integrity
========================================================= */

export async function loadGrowthPracticeSessionRevision(
  context: GrowthPersistenceContext,
  session: GrowthPracticeSession,
) {
  const reference = growthAdminDocument(
    context.database,
    context.userId,
    COLLECTIONS.GROWTH_RECORD_REVISIONS,
    session.currentRevisionId,
  );

  const snapshot =
    await context.transaction.get(reference);

  if (!snapshot.exists) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Current practice session revision is missing.",
    );
  }

  const revision = parseCanonicalGrowthDocument(
    snapshot.data(),
    growthPracticeSessionRevisionSchema,
  );

  if (
    revision.id !== reference.id ||
    revision.userId !== context.userId ||
    revision.entityId !== session.id ||
    revision.revisionNumber !== session.revisionNumber ||
    revision.recordedAt !== session.updatedAt ||
    !isDeepStrictEqual(
      revision.snapshot,
      getGrowthPracticeSessionSnapshot(session),
    )
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Current practice session revision is inconsistent.",
    );
  }

  return revision;
}

/* =========================================================
   Immutable revision persistence
========================================================= */

export function stageGrowthPracticeSessionRevision(
  context: GrowthPersistenceContext,
  session: GrowthPracticeSession,
  metadata: GrowthPreparedRevisionMetadata,
): void {
  if (
    metadata.userId !== context.userId ||
    metadata.entityType !== "practice-session" ||
    metadata.entityId !== session.id ||
    metadata.id !== session.currentRevisionId ||
    metadata.revisionNumber !== session.revisionNumber ||
    metadata.recordedAt !== context.timestamp ||
    session.userId !== context.userId ||
    session.updatedAt !== context.timestamp
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Practice session revision metadata is inconsistent.",
    );
  }

  const candidate = {
    ...metadata,
    snapshot: getGrowthPracticeSessionSnapshot(session),
  };

  const document =
    prepareGrowthHistoricalRevisionDocument(
      candidate,
      growthPracticeSessionRevisionSchema,
      metadata,
    );

  const reference = growthAdminDocument(
    context.database,
    context.userId,
    COLLECTIONS.GROWTH_RECORD_REVISIONS,
    metadata.id,
  );

  context.transaction.create(
    reference,
    document,
  );
}
