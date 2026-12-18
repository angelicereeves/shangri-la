import "server-only";

import { isDeepStrictEqual } from "node:util";

import { COLLECTIONS } from "@/config/database";

import type {
  GrowthLearningItem,
  GrowthLearningUnit,
  GrowthLearningProgressEvent,
  GrowthLearningProgressEventType,
} from "@/types/growth/learning";

import {
  growthLearningItemSchema,
  growthLearningUnitSchema,
  growthLearningProgressEventSchema,
} from "@/lib/validation/growth/learning";

import {
  growthAdminCollection,
  growthAdminDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  parseCanonicalGrowthDocument,
} from "@/features/growth/persistence/documentPreparation";

import {
  assertGrowthStoredEntityIntegrity,
} from "@/features/growth/persistence/entityIntegrity";

import {
  createGrowthHistoricalEventMetadata,
} from "@/features/growth/persistence/historicalMetadata";

import {
  prepareGrowthHistoricalEventDocument,
} from "@/features/growth/persistence/historicalDocumentPreparation";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  loadGrowthEntity,
  stageGrowthEntityUpdate,
} from "../entityPersistence";

import type {
  GrowthPersistenceContext,
  GrowthLoadedEntity,
  GrowthEntityLoadPolicy,
} from "../entityPersistence";

import {
  getGrowthLearningProgressSnapshot,
  assertGrowthLearningUnitProjection,
} from "./learningProgress";

/* =========================================================
   Authoritative learning item retrieval
========================================================= */

export function loadGrowthLearningItem(
  context: GrowthPersistenceContext,
  itemId: string,
  policy: GrowthEntityLoadPolicy = {},
) {
  return loadGrowthEntity(
    context,
    COLLECTIONS.GROWTH_LEARNING_ITEMS,
    itemId,
    growthLearningItemSchema,
    policy,
  );
}

/* =========================================================
   Authoritative learning unit retrieval
========================================================= */

export function loadGrowthLearningUnit(
  context: GrowthPersistenceContext,
  unitId: string,
  policy: GrowthEntityLoadPolicy = {},
) {
  return loadGrowthEntity(
    context,
    COLLECTIONS.GROWTH_LEARNING_UNITS,
    unitId,
    growthLearningUnitSchema,
    policy,
  );
}

/* =========================================================
   Scoped learning unit collection
========================================================= */

export async function loadGrowthLearningUnits(
  context: GrowthPersistenceContext,
  item: GrowthLearningItem,
): Promise<GrowthLearningUnit[]> {
  const reference = growthAdminCollection(
    context.database,
    context.userId,
    COLLECTIONS.GROWTH_LEARNING_UNITS,
  );

  const snapshot = await context.transaction.get(
    reference.where("learningItemId", "==", item.id),
  );

  const units = snapshot.docs.map((document) => {
    const unit = parseCanonicalGrowthDocument(
      document.data(),
      growthLearningUnitSchema,
    );

    assertGrowthStoredEntityIntegrity(unit, {
      documentId: document.id,
      userId: context.userId,
    });

    if (unit.learningItemId !== item.id) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Learning unit belongs to another item.",
      );
    }

    return unit;
  });

  assertGrowthLearningUnitProjection(item, units);

  return units;
}

/* =========================================================
   Authoritative progress history boundary
========================================================= */

export async function assertGrowthLearningProgressHistory(
  context: GrowthPersistenceContext,
  item: GrowthLearningItem,
): Promise<void> {
  const reference = growthAdminCollection(
    context.database,
    context.userId,
    COLLECTIONS.GROWTH_LEARNING_PROGRESS_EVENTS,
  );

  const snapshot = await context.transaction.get(
    reference.where("entityId", "==", item.id),
  );

  const events = snapshot.docs.map((document) => {
    const event = parseCanonicalGrowthDocument(
      document.data(),
      growthLearningProgressEventSchema,
    );

    if (
      event.id !== document.id ||
      event.userId !== context.userId ||
      event.entityId !== item.id
    ) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Invalid learning progress event identity.",
      );
    }

    return event;
  });

  events.sort(
    (left, right) => left.sequence - right.sequence,
  );

  if (
    events.length === 0 ||
    events.length !== item.progressSequence
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Learning progress history is incomplete.",
    );
  }

  for (let index = 0; index < events.length; index++) {
    const event = events[index];
    const previous = events[index - 1];

    if (
      event.sequence !== index + 1 ||
      event.recordedAt < item.createdAt ||
      event.recordedAt > item.updatedAt
    ) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Invalid learning progress event sequence.",
      );
    }

    if (previous) {
      if (
        event.recordedAt < previous.recordedAt ||
        !isDeepStrictEqual(
          event.previous,
          previous.resulting,
        )
      ) {
        throw new GrowthDomainError(
          "INTEGRITY_ERROR",
          "Learning progress history is inconsistent.",
        );
      }
    }
  }

  const latest = events[events.length - 1];

  if (
    !isDeepStrictEqual(
      latest.resulting,
      getGrowthLearningProgressSnapshot(item),
    )
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Learning progress does not match its history.",
    );
  }
}

/* =========================================================
   Learning progress event construction
========================================================= */

export interface GrowthLearningEventInput {
  readonly eventId: string;
  readonly operationId: string;
  readonly type: GrowthLearningProgressEventType;
  readonly previous?: GrowthLearningItem;
  readonly resulting: GrowthLearningItem;
  readonly unitId?: string;
}

export function stageGrowthLearningProgressEvent(
  context: GrowthPersistenceContext,
  input: GrowthLearningEventInput,
): GrowthLearningProgressEvent {
  if (
    input.resulting.userId !== context.userId ||
    (
      input.previous !== undefined &&
      (
        input.previous.id !== input.resulting.id ||
        input.previous.userId !== context.userId
      )
    )
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid learning progress event ownership.",
    );
  }

  if (
    input.previous &&
    context.timestamp < input.previous.updatedAt
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Learning progress timestamp precedes its previous update.",
    );
  }

  const metadata =
    createGrowthHistoricalEventMetadata({
      documentId: input.eventId,
      userId: context.userId,
      entityId: input.resulting.id,
      operationId: input.operationId,
      occurredAt: context.timestamp,
      recordedAt: context.timestamp,
      previousSequence:
        input.previous?.progressSequence,
    });

  const event: GrowthLearningProgressEvent = {
    ...metadata,
    type: input.type,

    ...(input.unitId !== undefined
      ? { unitId: input.unitId }
      : {}),

    ...(input.previous !== undefined
      ? {
          previous:
            getGrowthLearningProgressSnapshot(
              input.previous,
            ),
        }
      : {}),

    resulting:
      getGrowthLearningProgressSnapshot(
        input.resulting,
      ),
  };

  const document =
    prepareGrowthHistoricalEventDocument(
      event,
      growthLearningProgressEventSchema,
      metadata,
    );

  const reference = growthAdminDocument(
    context.database,
    context.userId,
    COLLECTIONS.GROWTH_LEARNING_PROGRESS_EVENTS,
    event.id,
  );

  context.transaction.create(
    reference,
    document,
  );

  return event;
}

/* =========================================================
   Atomic learning progress updates
========================================================= */

export function stageGrowthLearningProgressUpdate(
  context: GrowthPersistenceContext,
  loaded: GrowthLoadedEntity<GrowthLearningItem>,
  candidate: GrowthLearningItem,
  input: {
    readonly eventId: string;
    readonly operationId: string;
    readonly type: GrowthLearningProgressEventType;
    readonly unitId?: string;
    readonly forceEvent?: boolean;
  },
): {
  entity: GrowthLearningItem;
  changed: boolean;
} {
  const previous = loaded.entity;

  if (
    candidate.progressSequence !==
    previous.progressSequence
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Learning progress sequence is server-controlled.",
    );
  }

  const changed = !isDeepStrictEqual(
    previous,
    candidate,
  );

  if (!changed && !input.forceEvent) {
    return {
      entity: previous,
      changed: false,
    };
  }

  const event = stageGrowthLearningProgressEvent(
    context,
    {
      eventId: input.eventId,
      operationId: input.operationId,
      type: input.type,
      unitId: input.unitId,
      previous,
      resulting: candidate,
    },
  );

  return stageGrowthEntityUpdate(
    context,
    loaded,
    {
      ...candidate,
      progressSequence: event.sequence,
    },
    previous.version,
    growthLearningItemSchema,
  );
}

/* =========================================================
   Parent lifecycle restrictions
========================================================= */

export function assertGrowthLearningParentMutable(
  item: GrowthLearningItem,
): void {
  if (item.archivedAt !== undefined) {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "Archived learning cannot be modified.",
    );
  }

  if (item.status === "abandoned") {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "Resume abandoned learning before modifying its units.",
    );
  }
}
