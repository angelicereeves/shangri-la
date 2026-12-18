import {
  getDocFromServer,
  getDocsFromServer,
  query,
  where,
} from "firebase/firestore";

import { COLLECTIONS } from "@/config/database";

import {
  growthCollection,
  growthDocument,
  growthCurrentTimerDocument,
} from "@/lib/firebase/growthReferences";

import {
  growthUserIdSchema,
  growthEntityIdSchema,
} from "@/lib/validation/growth/primitives";

import {
  throwIfRequestCancelled,
} from "@/lib/utils/requestCancellation";

import type {
  RequestCancellationOptions,
} from "@/lib/utils/requestCancellation";

import type {
  GrowthPracticeSession,
  GrowthPracticeSessionRevision,
  GrowthPracticeTimer,
} from "@/types/growth/practice";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  assertGrowthPracticeSessionFilter,
  buildGrowthPracticeSessionsSnapshot,
  buildGrowthPracticeSessionRevisionSnapshot,
  assertGrowthPracticeSessionRevisionConsistency,
  buildGrowthPracticeTimerSnapshot,
} from "./practiceSnapshot";

import type {
  GrowthPracticeSessionFilter,
} from "./practiceSnapshot";

/* =========================================================
   Read contracts
========================================================= */

export interface GrowthPracticeReadOptions
  extends RequestCancellationOptions {
  readonly status?: GrowthPracticeSessionFilter;
}

export interface GrowthPracticeSessionDetailSnapshot {
  readonly session: GrowthPracticeSession;

  readonly revisions:
    readonly GrowthPracticeSessionRevision[];
}

export const GROWTH_PRACTICE_DETAIL_MAX_ATTEMPTS = 3;

/* =========================================================
   Identifier validation
========================================================= */

function validateUserId(userId: string): void {
  if (!growthUserIdSchema.safeParse(userId).success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid Growth user identifier.",
    );
  }
}

function validateEntityId(entityId: string): void {
  if (!growthEntityIdSchema.safeParse(entityId).success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid Growth entity identifier.",
    );
  }
}

/* =========================================================
   Practice session collection
========================================================= */

export async function readGrowthPracticeSessions(
  userId: string,
  options: GrowthPracticeReadOptions = {},
): Promise<GrowthPracticeSession[]> {
  const {
    status = "all",
    signal,
  } = options;

  throwIfRequestCancelled(signal);

  validateUserId(userId);
  assertGrowthPracticeSessionFilter(status);

  const snapshot = await getDocsFromServer(
    growthCollection(
      userId,
      COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
    ),
  );

  throwIfRequestCancelled(signal);

  const result = buildGrowthPracticeSessionsSnapshot(
    userId,
    snapshot.docs.map((document) => ({
      id: document.id,
      data: document.data(),
    })),
    status,
  );

  throwIfRequestCancelled(signal);

  return result;
}

/* =========================================================
   Individual practice session retrieval
========================================================= */

export async function readGrowthPracticeSession(
  userId: string,
  sessionId: string,
  options: RequestCancellationOptions = {},
): Promise<GrowthPracticeSession | null> {
  const { signal } = options;

  throwIfRequestCancelled(signal);

  validateUserId(userId);
  validateEntityId(sessionId);

  const snapshot = await getDocFromServer(
    growthDocument(
      userId,
      COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
      sessionId,
    ),
  );

  throwIfRequestCancelled(signal);

  if (!snapshot.exists()) {
    return null;
  }

  if (snapshot.id !== sessionId) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid practice session document identity.",
    );
  }

  const [session] =
    buildGrowthPracticeSessionsSnapshot(
      userId,
      [{
        id: snapshot.id,
        data: snapshot.data(),
      }],
    );

  throwIfRequestCancelled(signal);

  return session;
}

/* =========================================================
   Immutable practice session history
========================================================= */

export async function readGrowthPracticeSessionRevisions(
  userId: string,
  sessionId: string,
  options: RequestCancellationOptions = {},
): Promise<GrowthPracticeSessionRevision[]> {
  const { signal } = options;

  throwIfRequestCancelled(signal);

  validateUserId(userId);
  validateEntityId(sessionId);

  const reference = query(
    growthCollection(
      userId,
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
    ),
    where(
      "entityType",
      "==",
      "practice-session",
    ),
    where(
      "entityId",
      "==",
      sessionId,
    ),
  );

  const snapshot =
    await getDocsFromServer(reference);

  throwIfRequestCancelled(signal);

  const result =
    buildGrowthPracticeSessionRevisionSnapshot(
      userId,
      sessionId,
      snapshot.docs.map((document) => ({
        id: document.id,
        data: document.data(),
      })),
    );

  throwIfRequestCancelled(signal);

  return result;
}

/* =========================================================
   Stable session version comparison
========================================================= */

function hasSamePracticeSessionVersion(
  first: GrowthPracticeSession,
  second: GrowthPracticeSession,
): boolean {
  return (
    first.id === second.id &&
    first.userId === second.userId &&
    first.schemaVersion === second.schemaVersion &&
    first.version === second.version &&
    first.createdAt === second.createdAt &&
    first.updatedAt === second.updatedAt &&
    first.revisionNumber === second.revisionNumber &&
    first.currentRevisionId === second.currentRevisionId
  );
}

/* =========================================================
   Consistent session detail retrieval
========================================================= */

/**
 * Brackets immutable revision history retrieval with
 * two server-backed reads of the current session.
 *
 * Session corrections, voids and restorations advance
 * the session version and revision pointer atomically
 * with their corresponding immutable revision.
 *
 * Retry concurrent session changes, not arbitrary
 * integrity errors or Firestore failures.
 */
export async function readGrowthPracticeSessionDetail(
  userId: string,
  sessionId: string,
  options: RequestCancellationOptions = {},
): Promise<GrowthPracticeSessionDetailSnapshot | null> {
  const { signal } = options;

  throwIfRequestCancelled(signal);

  validateUserId(userId);
  validateEntityId(sessionId);

  for (
    let attempt = 0;
    attempt < GROWTH_PRACTICE_DETAIL_MAX_ATTEMPTS;
    attempt++
  ) {
    throwIfRequestCancelled(signal);

    const before = await readGrowthPracticeSession(
      userId,
      sessionId,
      { signal },
    );

    throwIfRequestCancelled(signal);

    if (!before) {
      return null;
    }

    const revisions =
      await readGrowthPracticeSessionRevisions(
        userId,
        sessionId,
        { signal },
      );

    throwIfRequestCancelled(signal);

    const after = await readGrowthPracticeSession(
      userId,
      sessionId,
      { signal },
    );

    throwIfRequestCancelled(signal);

    if (!after) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Practice session disappeared during retrieval.",
      );
    }

    if (!hasSamePracticeSessionVersion(before, after)) {
      continue;
    }

    assertGrowthPracticeSessionRevisionConsistency(
      after,
      revisions,
    );

    const result: GrowthPracticeSessionDetailSnapshot = {
      session: after,
      revisions,
    };

    throwIfRequestCancelled(signal);

    return result;
  }

  throwIfRequestCancelled(signal);

  throw new GrowthDomainError(
    "TEMPORARILY_UNAVAILABLE",
    "Practice session changed during retrieval. Please retry.",
  );
}

/* =========================================================
   Persistent singleton timer retrieval
========================================================= */

export async function readGrowthPracticeTimer(
  userId: string,
  options: RequestCancellationOptions = {},
): Promise<GrowthPracticeTimer | undefined> {
  const { signal } = options;

  throwIfRequestCancelled(signal);

  validateUserId(userId);

  const snapshot = await getDocFromServer(
    growthCurrentTimerDocument(userId),
  );

  throwIfRequestCancelled(signal);

  const result = buildGrowthPracticeTimerSnapshot(
    userId,
    snapshot.exists()
      ? {
          id: snapshot.id,
          data: snapshot.data(),
        }
      : undefined,
  );

  throwIfRequestCancelled(signal);

  return result;
}
