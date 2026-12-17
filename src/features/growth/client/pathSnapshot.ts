import {
  calculateGrowthPathProgress,
} from "@/lib/validation/growth/pathProgress";

import {
  GROWTH_PATH_LIMITS,
} from "@/config/growthPaths";

import {
  assertGrowthPathHistoryContinuity,
} from "../shared/pathHistoryReconciliation";

import type {
  GrowthPath,
  GrowthPathStep,
  GrowthPathEvent,
} from "@/types/growth/paths";

import type {
  GrowthArchiveFilter,
} from "@/types/growth/queries";

import {
  growthPathSchema,
  growthPathStepSchema,
} from "@/lib/validation/growth/paths";

import {
  growthPathEventSchema,
} from "@/lib/validation/growth/pathEvents";

import {
  hasEqualGrowthPathSnapshots,
} from "@/lib/validation/growth/pathEventTransitions";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  parseGrowthReadDocuments,
  compareGrowthReadText,
  type GrowthReadDocument,
} from "./readDocuments";

function integrityError(message: string): never {
  throw new GrowthDomainError(
    "INTEGRITY_ERROR",
    message,
  );
}

export function assertGrowthPathArchiveFilter(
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

export function buildGrowthPathsSnapshot(
  userId: string,
  documents: readonly GrowthReadDocument[],
  archive: GrowthArchiveFilter = "all",
): GrowthPath[] {
  assertGrowthPathArchiveFilter(archive);

  return parseGrowthReadDocuments(
    userId,
    documents,
    growthPathSchema,
  )
    .filter((path) =>
      matchesArchiveFilter(path, archive),
    )
    .sort((first, second) =>
      Number(second.favorite) -
        Number(first.favorite) ||
      compareGrowthReadText(
        first.normalizedTitle,
        second.normalizedTitle,
      ) ||
      compareGrowthReadText(first.id, second.id),
    );
}

export function buildGrowthPathStepsSnapshot(
  userId: string,
  pathId: string,
  documents: readonly GrowthReadDocument[],
  archive: GrowthArchiveFilter = "all",
): GrowthPathStep[] {
  assertGrowthPathArchiveFilter(archive);

  const steps = parseGrowthReadDocuments(
    userId,
    documents,
    growthPathStepSchema,
  );

  for (const step of steps) {
    if (step.pathId !== pathId) {
      integrityError(
        "Development path step belongs to another path.",
      );
    }
  }

  return steps
    .filter((step) =>
      matchesArchiveFilter(step, archive),
    )
    .sort((first, second) =>
      first.order - second.order ||
      compareGrowthReadText(first.id, second.id),
    );
}

export function buildGrowthPathEventsSnapshot(
  userId: string,
  pathId: string,
  documents: readonly GrowthReadDocument[],
): GrowthPathEvent[] {
  const identifiers = new Set<string>();
  const operations = new Set<string>();

  const events = documents.map((document) => {
    const parsed =
      growthPathEventSchema.safeParse(document.data);

    if (!parsed.success) {
      integrityError(
        "Invalid stored development path event.",
      );
    }

    const event = parsed.data;

    if (
      event.id !== document.id ||
      event.userId !== userId ||
      event.entityId !== pathId ||
      identifiers.has(event.id) ||
      operations.has(event.operationId)
    ) {
      integrityError(
        "Invalid development path event identity.",
      );
    }

    identifiers.add(event.id);
    operations.add(event.operationId);

    return event;
  });

  events.sort(
    (first, second) =>
      first.sequence - second.sequence,
  );

  for (let index = 0; index < events.length; index++) {
    const event = events[index];
    const previous = events[index - 1];

    if (event.sequence !== index + 1) {
      integrityError(
        "Development path history is incomplete.",
      );
    }

    if (index === 0) {
      if (event.type !== "path-created") {
        integrityError(
          "Invalid initial development path event.",
        );
      }

      continue;
    }

    if (
      event.type === "path-created" ||
      event.recordedAt < previous.recordedAt ||
      event.occurredAt < previous.occurredAt ||
      !hasEqualGrowthPathSnapshots(
        previous.resulting,
        event.previous,
      )
    ) {
      integrityError(
        "Development path history is inconsistent.",
      );
    }
  }

  return events.reverse();
}

export function assertGrowthPathStepConsistency(
  path: GrowthPath,
  steps: readonly GrowthPathStep[],
): void {
  const identifiers = new Set<string>();
  const activeOrders = new Set<number>();

  let totalSteps = 0;
  let completedSteps = 0;

  for (const step of steps) {
    if (
      step.userId !== path.userId ||
      step.pathId !== path.id ||
      identifiers.has(step.id)
    ) {
      integrityError(
        "Invalid development path step membership.",
      );
    }

    identifiers.add(step.id);

    if (step.archivedAt !== undefined) {
      continue;
    }

    if (activeOrders.has(step.order)) {
      integrityError(
        "Duplicate active development path step order.",
      );
    }

    activeOrders.add(step.order);
    totalSteps++;

    if (step.status === "completed") {
      completedSteps++;
    }
  }

  if (
    steps.length > GROWTH_PATH_LIMITS.maximumSteps
  ) {
    integrityError(
      "Development path step capacity exceeded.",
    );
  }

  const progressBasisPoints =
    calculateGrowthPathProgress(
      completedSteps,
      totalSteps,
    );

  if (
    path.totalSteps !== totalSteps ||
    path.completedSteps !== completedSteps ||
    path.progressBasisPoints !== progressBasisPoints
  ) {
    integrityError(
      "Stored development path progress is inconsistent.",
    );
  }
}

export function assertGrowthPathEventConsistency(
  path: GrowthPath,
  events: readonly GrowthPathEvent[],
): void {
  assertGrowthPathHistoryContinuity(
    path,
    [...events].reverse(),
  );
}
