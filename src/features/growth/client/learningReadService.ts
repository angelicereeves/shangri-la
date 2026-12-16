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
  GrowthLearningItem,
  GrowthLearningUnit,
  GrowthLearningProgressEvent,
} from "@/types/growth/learning";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  assertGrowthLearningArchiveFilter,
  assertGrowthLearningUnitConsistency,
  assertGrowthLearningProgressConsistency,
  buildGrowthLearningItemsSnapshot,
  buildGrowthLearningUnitsSnapshot,
  buildGrowthLearningProgressSnapshot,
} from "./learningSnapshot";

/* =========================================================
   Read contracts
========================================================= */

export interface GrowthLearningReadOptions
  extends RequestCancellationOptions {
  readonly archive?: GrowthArchiveFilter;
}

export interface GrowthLearningDetailReadOptions
  extends RequestCancellationOptions {
  readonly unitArchive?: GrowthArchiveFilter;
}

export interface GrowthLearningDetailSnapshot {
  readonly item: GrowthLearningItem;

  readonly units: readonly GrowthLearningUnit[];

  readonly progressEvents:
    readonly GrowthLearningProgressEvent[];
}

export const GROWTH_LEARNING_DETAIL_MAX_ATTEMPTS = 3;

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
   Learning item collection
========================================================= */

export async function readGrowthLearningItems(
  userId: string,
  options: GrowthLearningReadOptions = {},
): Promise<GrowthLearningItem[]> {
  const {
    archive = "all",
    signal,
  } = options;

  throwIfRequestCancelled(signal);

  validateUserId(userId);
  assertGrowthLearningArchiveFilter(archive);

  const snapshot = await getDocsFromServer(
    growthCollection(
      userId,
      COLLECTIONS.GROWTH_LEARNING_ITEMS,
    ),
  );

  throwIfRequestCancelled(signal);

  const result = buildGrowthLearningItemsSnapshot(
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
   Scoped learning unit retrieval
========================================================= */

export async function readGrowthLearningUnits(
  userId: string,
  learningItemId: string,
  options: GrowthLearningReadOptions = {},
): Promise<GrowthLearningUnit[]> {
  const {
    archive = "all",
    signal,
  } = options;

  throwIfRequestCancelled(signal);

  validateUserId(userId);
  validateEntityId(learningItemId);
  assertGrowthLearningArchiveFilter(archive);

  const reference = query(
    growthCollection(
      userId,
      COLLECTIONS.GROWTH_LEARNING_UNITS,
    ),
    where(
      "learningItemId",
      "==",
      learningItemId,
    ),
  );

  const snapshot =
    await getDocsFromServer(reference);

  throwIfRequestCancelled(signal);

  const result = buildGrowthLearningUnitsSnapshot(
    userId,
    learningItemId,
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

export async function readGrowthLearningProgressEvents(
  userId: string,
  learningItemId: string,
  options: RequestCancellationOptions = {},
): Promise<GrowthLearningProgressEvent[]> {
  const { signal } = options;

  throwIfRequestCancelled(signal);

  validateUserId(userId);
  validateEntityId(learningItemId);

  const reference = query(
    growthCollection(
      userId,
      COLLECTIONS.GROWTH_LEARNING_PROGRESS_EVENTS,
    ),
    where(
      "entityId",
      "==",
      learningItemId,
    ),
  );

  const snapshot =
    await getDocsFromServer(reference);

  throwIfRequestCancelled(signal);

  const result =
    buildGrowthLearningProgressSnapshot(
      userId,
      learningItemId,
      snapshot.docs.map((document) => ({
        id: document.id,
        data: document.data(),
      })),
    );

  throwIfRequestCancelled(signal);

  return result;
}

/* =========================================================
   Individual learning item retrieval
========================================================= */

async function readLearningItem(
  userId: string,
  learningItemId: string,
  signal?: AbortSignal,
): Promise<GrowthLearningItem | null> {
  throwIfRequestCancelled(signal);

  const snapshot = await getDocFromServer(
    growthDocument(
      userId,
      COLLECTIONS.GROWTH_LEARNING_ITEMS,
      learningItemId,
    ),
  );

  throwIfRequestCancelled(signal);

  if (!snapshot.exists()) {
    return null;
  }

  if (snapshot.id !== learningItemId) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid learning item document identity.",
    );
  }

  const [item] = buildGrowthLearningItemsSnapshot(
    userId,
    [{
      id: snapshot.id,
      data: snapshot.data(),
    }],
  );

  throwIfRequestCancelled(signal);

  return item;
}

/* =========================================================
   Stable item version comparison
========================================================= */

function hasSameLearningItemVersion(
  first: GrowthLearningItem,
  second: GrowthLearningItem,
): boolean {
  return (
    first.id === second.id &&
    first.userId === second.userId &&
    first.version === second.version &&
    first.createdAt === second.createdAt &&
    first.updatedAt === second.updatedAt &&
    first.progressSequence === second.progressSequence
  );
}

/* =========================================================
   Learning detail archive filtering
========================================================= */

function filterLearningUnits(
  units: readonly GrowthLearningUnit[],
  archive: GrowthArchiveFilter,
): GrowthLearningUnit[] {
  return units.filter((unit) =>
    archive === "all" ||
    (
      archive === "active"
        ? unit.archivedAt === undefined
        : unit.archivedAt !== undefined
    ),
  );
}

/* =========================================================
   Consistent learning detail retrieval
========================================================= */

/**
 * Brackets related collection reads with two server-backed
 * reads of the learning item.
 *
 * Progress-affecting unit mutations and historical event
 * writes advance the parent version atomically.
 *
 * Descriptive unit changes may advance only the unit version.
 * This boundary guarantees progress consistency rather than
 * full transactional snapshot isolation.
 *
 * Retry parent version changes, not arbitrary integrity errors.
 */
export async function readGrowthLearningDetail(
  userId: string,
  learningItemId: string,
  options: GrowthLearningDetailReadOptions = {},
): Promise<GrowthLearningDetailSnapshot | null> {
  const {
    unitArchive = "all",
    signal,
  } = options;

  throwIfRequestCancelled(signal);

  validateUserId(userId);
  validateEntityId(learningItemId);
  assertGrowthLearningArchiveFilter(unitArchive);

  for (
    let attempt = 0;
    attempt < GROWTH_LEARNING_DETAIL_MAX_ATTEMPTS;
    attempt++
  ) {
    throwIfRequestCancelled(signal);

    const before = await readLearningItem(
      userId,
      learningItemId,
      signal,
    );

    throwIfRequestCancelled(signal);

    if (!before) {
      return null;
    }

    const [units, progressEvents] = await Promise.all([
      readGrowthLearningUnits(
        userId,
        learningItemId,
        {
          archive: "all",
          signal,
        },
      ),

      readGrowthLearningProgressEvents(
        userId,
        learningItemId,
        { signal },
      ),
    ]);

    throwIfRequestCancelled(signal);

    const after = await readLearningItem(
      userId,
      learningItemId,
      signal,
    );

    throwIfRequestCancelled(signal);

    if (!after) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Learning item disappeared during retrieval.",
      );
    }

    if (!hasSameLearningItemVersion(before, after)) {
      continue;
    }

    assertGrowthLearningUnitConsistency(
      after,
      units,
    );

    assertGrowthLearningProgressConsistency(
      after,
      progressEvents,
    );

    const result: GrowthLearningDetailSnapshot = {
      item: after,

      units: filterLearningUnits(
        units,
        unitArchive,
      ),

      progressEvents,
    };

    throwIfRequestCancelled(signal);

    return result;
  }

  throwIfRequestCancelled(signal);

  throw new GrowthDomainError(
    "TEMPORARILY_UNAVAILABLE",
    "Learning changed during retrieval. Please retry.",
  );
}
