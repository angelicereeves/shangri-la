import type {
  GrowthLearningItem,
  GrowthLearningUnit,
  GrowthLearningProgressEvent,
  GrowthLearningProgressSnapshot,
} from "@/types/growth/learning";

import type {
  GrowthArchiveFilter,
} from "@/types/growth/queries";

import {
  growthLearningItemSchema,
  growthLearningUnitSchema,
  growthLearningProgressEventSchema,
  calculateGrowthUnitProgress,
} from "@/lib/validation/growth/learning";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  parseGrowthReadDocuments,
  compareGrowthReadText,
} from "./readDocuments";

import type {
  GrowthReadDocument,
} from "./readDocuments";

/* =========================================================
   Snapshot integrity
========================================================= */

function integrityError(message: string): never {
  throw new GrowthDomainError(
    "INTEGRITY_ERROR",
    message,
  );
}

export function assertGrowthLearningArchiveFilter(
  archive: GrowthArchiveFilter,
): void {
  if (
    archive !== "all" &&
    archive !== "active" &&
    archive !== "archived"
  ) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid Growth archive filter.",
    );
  }
}

function matchesArchiveFilter(
  entity: { archivedAt?: string },
  archive: GrowthArchiveFilter,
): boolean {
  return (
    archive === "all" ||
    (
      archive === "active"
        ? entity.archivedAt === undefined
        : entity.archivedAt !== undefined
    )
  );
}

/* =========================================================
   Learning item snapshots
========================================================= */

export function buildGrowthLearningItemsSnapshot(
  userId: string,
  documents: readonly GrowthReadDocument[],
  archive: GrowthArchiveFilter = "all",
): GrowthLearningItem[] {
  assertGrowthLearningArchiveFilter(archive);

  const items = parseGrowthReadDocuments(
    userId,
    documents,
    growthLearningItemSchema,
  );

  for (const item of items) {
    if (item.progressSequence === 0) {
      return integrityError(
        "Stored learning item has no progress history.",
      );
    }
  }

  return items
    .filter((item) =>
      matchesArchiveFilter(item, archive),
    )
    .sort((first, second) =>
      Number(second.favorite) -
        Number(first.favorite) ||
      compareGrowthReadText(
        first.normalizedTitle,
        second.normalizedTitle,
      ) ||
      compareGrowthReadText(
        first.id,
        second.id,
      ),
    );
}

/* =========================================================
   Learning unit snapshots
========================================================= */

export function buildGrowthLearningUnitsSnapshot(
  userId: string,
  learningItemId: string,
  documents: readonly GrowthReadDocument[],
  archive: GrowthArchiveFilter = "all",
): GrowthLearningUnit[] {
  assertGrowthLearningArchiveFilter(archive);

  const units = parseGrowthReadDocuments(
    userId,
    documents,
    growthLearningUnitSchema,
  );

  for (const unit of units) {
    if (unit.learningItemId !== learningItemId) {
      return integrityError(
        "Learning unit belongs to another item.",
      );
    }
  }

  return units
    .filter((unit) =>
      matchesArchiveFilter(unit, archive),
    )
    .sort((first, second) =>
      first.order - second.order ||
      compareGrowthReadText(
        first.id,
        second.id,
      ),
    );
}

/* =========================================================
   Authoritative unit projection validation
========================================================= */

export function assertGrowthLearningUnitConsistency(
  item: GrowthLearningItem,
  units: readonly GrowthLearningUnit[],
): void {
  const identifiers = new Set<string>();

  let totalUnits = 0;
  let completedUnits = 0;

  for (const unit of units) {
    if (
      unit.learningItemId !== item.id ||
      unit.userId !== item.userId ||
      identifiers.has(unit.id)
    ) {
      return integrityError(
        "Invalid learning unit collection.",
      );
    }

    identifiers.add(unit.id);

    if (unit.archivedAt !== undefined) {
      continue;
    }

    totalUnits++;

    if (unit.status === "completed") {
      completedUnits++;
    }
  }

  if (
    item.totalUnits !== totalUnits ||
    item.completedUnits !== completedUnits ||
    (
      item.progressMode === "units" &&
      item.progressBasisPoints !==
        calculateGrowthUnitProgress(
          completedUnits,
          totalUnits,
        )
    )
  ) {
    return integrityError(
      "Stored learning progress is inconsistent.",
    );
  }
}

/* =========================================================
   Historical progress snapshot comparison
========================================================= */

function progressSnapshotsEqual(
  first: GrowthLearningProgressSnapshot | undefined,
  second: GrowthLearningProgressSnapshot,
): boolean {
  return (
    first !== undefined &&
    first.status === second.status &&
    first.progressMode === second.progressMode &&
    first.progressBasisPoints ===
      second.progressBasisPoints &&
    first.totalUnits === second.totalUnits &&
    first.completedUnits === second.completedUnits
  );
}

/* =========================================================
   Learning progress history
========================================================= */

export function buildGrowthLearningProgressSnapshot(
  userId: string,
  learningItemId: string,
  documents: readonly GrowthReadDocument[],
): GrowthLearningProgressEvent[] {
  const identifiers = new Set<string>();

  const events = documents.map((document) => {
    const parsed =
      growthLearningProgressEventSchema.safeParse(
        document.data,
      );

    if (!parsed.success) {
      return integrityError(
        "Invalid stored learning progress event.",
      );
    }

    const event = parsed.data;

    if (
      event.id !== document.id ||
      event.userId !== userId ||
      event.entityId !== learningItemId ||
      identifiers.has(event.id)
    ) {
      return integrityError(
        "Invalid learning progress event identity.",
      );
    }

    identifiers.add(event.id);

    return event;
  });

  events.sort(
    (first, second) =>
      first.sequence - second.sequence,
  );

  for (let index = 0; index < events.length; index++) {
    const event = events[index];

    if (event.sequence !== index + 1) {
      return integrityError(
        "Learning progress history is incomplete.",
      );
    }

    if (index === 0) {
      if (
        event.type !== "item-created" ||
        event.previous !== undefined
      ) {
        return integrityError(
          "Invalid initial learning progress event.",
        );
      }

      continue;
    }

    const previous = events[index - 1];

    if (
      event.type === "item-created" ||
      event.recordedAt < previous.recordedAt ||
      !progressSnapshotsEqual(
        event.previous,
        previous.resulting,
      )
    ) {
      return integrityError(
        "Learning progress history is inconsistent.",
      );
    }
  }

  return events.reverse();
}

/* =========================================================
   Current learning item and history consistency
========================================================= */

export function assertGrowthLearningProgressConsistency(
  item: GrowthLearningItem,
  events: readonly GrowthLearningProgressEvent[],
): void {
  // Progress history is returned newest first.
  const latest = events[0];

  if (
    !latest ||
    events.length !== item.progressSequence ||
    latest.sequence !== item.progressSequence
  ) {
    return integrityError(
      "Learning progress history is incomplete.",
    );
  }

  for (let index = 0; index < events.length; index++) {
    const event = events[index];
    const predecessor = events[index + 1];

    if (
      event.entityId !== item.id ||
      event.userId !== item.userId ||
      event.sequence !== item.progressSequence - index ||
      event.recordedAt < item.createdAt ||
      event.recordedAt > item.updatedAt
    ) {
      return integrityError(
        "Invalid learning progress event metadata.",
      );
    }

    if (
      predecessor &&
      (
        event.recordedAt < predecessor.recordedAt ||
        !progressSnapshotsEqual(
          event.previous,
          predecessor.resulting,
        )
      )
    ) {
      return integrityError(
        "Learning progress history is inconsistent.",
      );
    }
  }

  if (!progressSnapshotsEqual(latest.resulting, item)) {
    return integrityError(
      "Learning progress does not match its history.",
    );
  }
}
