import {
  assertGrowthPathHistoryReconciliation,
} from "../shared/pathHistoryReconciliation";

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
  GrowthArchiveFilter,
} from "@/types/growth/queries";

import type {
  GrowthPath,
  GrowthPathStep,
  GrowthPathEvent,
} from "@/types/growth/paths";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  assertGrowthPathArchiveFilter,
  assertGrowthPathStepConsistency,
  buildGrowthPathsSnapshot,
  buildGrowthPathStepsSnapshot,
  buildGrowthPathEventsSnapshot,
} from "./pathSnapshot";

/* =========================================================
   Read contracts
========================================================= */

export interface GrowthPathReadOptions
  extends RequestCancellationOptions {
  readonly archive?: GrowthArchiveFilter;
}

export interface GrowthPathDetailReadOptions
  extends RequestCancellationOptions {
  readonly stepArchive?: GrowthArchiveFilter;
}

export interface GrowthPathDetailSnapshot {
  readonly path: GrowthPath;

  readonly steps: readonly GrowthPathStep[];

  readonly events:
    readonly GrowthPathEvent[];
}

export const GROWTH_PATH_DETAIL_MAX_ATTEMPTS = 3;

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
   Development path collection
========================================================= */

export async function readGrowthPaths(
  userId: string,
  options: GrowthPathReadOptions = {},
): Promise<GrowthPath[]> {
  const {
    archive = "all",
    signal,
  } = options;

  throwIfRequestCancelled(signal);

  validateUserId(userId);
  assertGrowthPathArchiveFilter(archive);

  const snapshot = await getDocsFromServer(
    growthCollection(
      userId,
      COLLECTIONS.GROWTH_PATHS,
    ),
  );

  throwIfRequestCancelled(signal);

  const result = buildGrowthPathsSnapshot(
    userId,
    snapshot.docs.map((document) => ({
      id: document.id,
      data: document.data(),
    })),
    archive,
  );

  throwIfRequestCancelled(signal);

  return result;
}

/* =========================================================
   Scoped development path step retrieval
========================================================= */

export async function readGrowthPathSteps(
  userId: string,
  pathId: string,
  options: GrowthPathReadOptions = {},
): Promise<GrowthPathStep[]> {
  const {
    archive = "all",
    signal,
  } = options;

  throwIfRequestCancelled(signal);

  validateUserId(userId);
  validateEntityId(pathId);
  assertGrowthPathArchiveFilter(archive);

  const reference = query(
    growthCollection(
      userId,
      COLLECTIONS.GROWTH_PATH_STEPS,
    ),
    where(
      "pathId",
      "==",
      pathId,
    ),
  );

  const snapshot =
    await getDocsFromServer(reference);

  throwIfRequestCancelled(signal);

  const result = buildGrowthPathStepsSnapshot(
    userId,
    pathId,
    snapshot.docs.map((document) => ({
      id: document.id,
      data: document.data(),
    })),
    archive,
  );

  throwIfRequestCancelled(signal);

  return result;
}

/* =========================================================
   Scoped progress history retrieval
========================================================= */

export async function readGrowthPathEvents(
  userId: string,
  pathId: string,
  options: RequestCancellationOptions = {},
): Promise<GrowthPathEvent[]> {
  const { signal } = options;

  throwIfRequestCancelled(signal);

  validateUserId(userId);
  validateEntityId(pathId);

  const reference = query(
    growthCollection(
      userId,
      COLLECTIONS.GROWTH_PATH_EVENTS,
    ),
    where(
      "entityId",
      "==",
      pathId,
    ),
  );

  const snapshot =
    await getDocsFromServer(reference);

  throwIfRequestCancelled(signal);

  const result =
    buildGrowthPathEventsSnapshot(
      userId,
      pathId,
      snapshot.docs.map((document) => ({
        id: document.id,
        data: document.data(),
      })),
    );

  throwIfRequestCancelled(signal);

  return result;
}

/* =========================================================
   Individual development path retrieval
========================================================= */

async function readPath(
  userId: string,
  pathId: string,
  signal?: AbortSignal,
): Promise<GrowthPath | null> {
  throwIfRequestCancelled(signal);

  const snapshot = await getDocFromServer(
    growthDocument(
      userId,
      COLLECTIONS.GROWTH_PATHS,
      pathId,
    ),
  );

  throwIfRequestCancelled(signal);

  if (!snapshot.exists()) {
    return null;
  }

  if (snapshot.id !== pathId) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid development path document identity.",
    );
  }

  const [path] = buildGrowthPathsSnapshot(
    userId,
    [{
      id: snapshot.id,
      data: snapshot.data(),
    }],
  );

  throwIfRequestCancelled(signal);

  return path;
}

/* =========================================================
   Stable path version comparison
========================================================= */

function hasSamePathVersion(
  first: GrowthPath,
  second: GrowthPath,
): boolean {
  return (
    first.id === second.id &&
    first.userId === second.userId &&
    first.version === second.version &&
    first.createdAt === second.createdAt &&
    first.updatedAt === second.updatedAt &&
    first.eventSequence === second.eventSequence
  );
}

/* =========================================================
   Development path detail archive filtering
========================================================= */

function filterPathSteps(
  steps: readonly GrowthPathStep[],
  archive: GrowthArchiveFilter,
): GrowthPathStep[] {
  return steps.filter((step) =>
    archive === "all" ||
    (
      archive === "active"
        ? step.archivedAt === undefined
        : step.archivedAt !== undefined
    ),
  );
}

/* =========================================================
   Consistent development path detail retrieval
========================================================= */

/**
 * Brackets step and history reads with two server-backed
 * parent reads. Every meaningful step mutation advances
 * the parent version atomically.
 *
 * Retry concurrent parent changes rather than integrity
 * errors or arbitrary Firestore failures.
 */
export async function readGrowthPathDetail(
  userId: string,
  pathId: string,
  options: GrowthPathDetailReadOptions = {},
): Promise<GrowthPathDetailSnapshot | null> {
  const {
    stepArchive = "all",
    signal,
  } = options;

  throwIfRequestCancelled(signal);

  validateUserId(userId);
  validateEntityId(pathId);
  assertGrowthPathArchiveFilter(stepArchive);

  for (
    let attempt = 0;
    attempt < GROWTH_PATH_DETAIL_MAX_ATTEMPTS;
    attempt++
  ) {
    throwIfRequestCancelled(signal);

    const before = await readPath(
      userId,
      pathId,
      signal,
    );

    throwIfRequestCancelled(signal);

    if (!before) {
      return null;
    }

    const [steps, events] = await Promise.all([
      readGrowthPathSteps(
        userId,
        pathId,
        {
          archive: "all",
          signal,
        },
      ),

      readGrowthPathEvents(
        userId,
        pathId,
        { signal },
      ),
    ]);

    throwIfRequestCancelled(signal);

    const after = await readPath(
      userId,
      pathId,
      signal,
    );

    throwIfRequestCancelled(signal);

    if (!after) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Development path disappeared during retrieval.",
      );
    }

    if (!hasSamePathVersion(before, after)) {
      continue;
    }

    assertGrowthPathStepConsistency(
      after,
      steps,
    );

    assertGrowthPathHistoryReconciliation(
      after,
      steps,
      [...events].reverse(),
    );

    const result: GrowthPathDetailSnapshot = {
      path: after,

      steps: filterPathSteps(
        steps,
        stepArchive,
      ),

      events,
    };

    throwIfRequestCancelled(signal);

    return result;
  }

  throwIfRequestCancelled(signal);

  throw new GrowthDomainError(
    "TEMPORARILY_UNAVAILABLE",
    "Development path changed during retrieval. Please retry.",
  );
}
