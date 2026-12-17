import "server-only";

import { COLLECTIONS } from "@/config/database";
import { growthAdminDocument, growthAdminCollection } from "@/lib/firebase/growthAdminReferences";
import { parseCanonicalGrowthDocument } from "@/features/growth/persistence/documentPreparation";
import { hasEqualGrowthPathSnapshots, hasEqualGrowthPathStepSnapshots } from "@/lib/validation/growth/pathEventTransitions";
import type {
  GrowthPath,
  GrowthPathStep,
  GrowthPathEvent,
  GrowthPathProgressSnapshot,
  GrowthPathStepSnapshot,
} from "@/types/growth/paths";

import {
  growthPathEventSchema,
} from "@/lib/validation/growth/pathEvents";

import {
  createGrowthHistoricalEventMetadata,
} from "@/features/growth/persistence/historicalMetadata";

import {
  prepareGrowthHistoricalEventDocument,
} from "@/features/growth/persistence/historicalDocumentPreparation";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import type {
  GrowthPersistenceContext,
} from "../entityPersistence";

export function getGrowthPathSnapshot(
  path: GrowthPath,
): GrowthPathProgressSnapshot {
  return {
    status: path.status,
    totalSteps: path.totalSteps,
    completedSteps: path.completedSteps,
    progressBasisPoints: path.progressBasisPoints,

    ...(path.startedAt !== undefined
      ? { startedAt: path.startedAt }
      : {}),

    ...(path.completedAt !== undefined
      ? { completedAt: path.completedAt }
      : {}),

    ...(path.archivedAt !== undefined
      ? { archivedAt: path.archivedAt }
      : {}),
  };
}

export function getGrowthPathStepSnapshot(
  step: GrowthPathStep,
): GrowthPathStepSnapshot {
  return {
    status: step.status,
    order: step.order,
    dependencyIds: [...step.dependencyIds],

    ...(step.completedAt !== undefined
      ? { completedAt: step.completedAt }
      : {}),

    ...(step.archivedAt !== undefined
      ? { archivedAt: step.archivedAt }
      : {}),
  };
}

type PathLifecycleEventType =
  | "status-changed"
  | "path-archived"
  | "path-restored";

type ExistingStepEventType =
  | "step-status-changed"
  | "step-archived"
  | "step-restored"
  | "step-reordered"
  | "step-dependencies-changed";

type GrowthPathEventInput = {
  eventId: string;
  operationId: string;
  resulting: GrowthPath;
} & (
  | {
      type: "path-created";
      previous?: never;
      previousStep?: never;
      resultingStep?: never;
    }
  | {
      type: PathLifecycleEventType;
      previous: GrowthPath;
      previousStep?: never;
      resultingStep?: never;
    }
  | {
      type: "step-created";
      previous: GrowthPath;
      previousStep?: never;
      resultingStep: GrowthPathStep;
    }
  | {
      type: ExistingStepEventType;
      previous: GrowthPath;
      previousStep: GrowthPathStep;
      resultingStep: GrowthPathStep;
    }
);

export function prepareGrowthPathEvent(
  context: Pick<
    GrowthPersistenceContext,
    "userId" | "timestamp"
  >,
  input: GrowthPathEventInput,
) {
  const {
    resulting,
    previous,
    previousStep,
    resultingStep,
  } = input;

  if (
    resulting.userId !== context.userId ||
    resulting.updatedAt !== context.timestamp ||
    (
      previous !== undefined &&
      (
        previous.id !== resulting.id ||
        previous.userId !== context.userId ||
        previous.updatedAt > context.timestamp
      )
    )
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid development path event ownership or metadata.",
    );
  }

  for (const step of [
    previousStep,
    resultingStep,
  ]) {
    if (
      step !== undefined &&
      (
        step.userId !== context.userId ||
        step.pathId !== resulting.id
      )
    ) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Invalid development path event step ownership.",
      );
    }
  }

  if (
    resultingStep !== undefined &&
    resultingStep.updatedAt !== context.timestamp
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid development path event step timestamp.",
    );
  }

  if (
    previousStep !== undefined &&
    (
      previousStep.id !== resultingStep?.id ||
      previousStep.updatedAt > context.timestamp
    )
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid development path event step identity.",
    );
  }

  const metadata =
    createGrowthHistoricalEventMetadata({
      documentId: input.eventId,
      userId: context.userId,
      entityId: resulting.id,
      operationId: input.operationId,
      occurredAt: context.timestamp,
      recordedAt: context.timestamp,
      previousSequence: previous?.eventSequence,
    });

  if (
    metadata.sequence !== resulting.eventSequence
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Development path event sequence does not match the resulting entity.",
    );
  }

  const candidate = {
    ...metadata,

    type: input.type,

    resulting: getGrowthPathSnapshot(resulting),

    ...(previous !== undefined
      ? {
          previous: getGrowthPathSnapshot(previous),
        }
      : {}),

    ...(resultingStep !== undefined
      ? {
          stepId: resultingStep.id,
          resultingStep:
            getGrowthPathStepSnapshot(resultingStep),
        }
      : {}),

    ...(previousStep !== undefined
      ? {
          previousStep:
            getGrowthPathStepSnapshot(previousStep),
        }
      : {}),
  };

  const document =
    prepareGrowthHistoricalEventDocument(
      candidate,
      growthPathEventSchema,
      metadata,
    );

  const event: GrowthPathEvent =
    growthPathEventSchema.parse(document);

  return {
    event,
    document,
  };
}

export function stageGrowthPathEvent(
  context: GrowthPersistenceContext,
  input: GrowthPathEventInput,
): GrowthPathEvent {
  const { event, document } =
    prepareGrowthPathEvent(context, input);

  const reference = growthAdminDocument(
    context.database,
    context.userId,
    COLLECTIONS.GROWTH_PATH_EVENTS,
    event.id,
  );

  context.transaction.create(reference, document);

  return event;
}

export async function loadGrowthPathHistory(
  context: GrowthPersistenceContext,
  path: GrowthPath,
): Promise<GrowthPathEvent[]> {
  if (path.userId !== context.userId) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Development path history ownership mismatch.",
    );
  }

  const query = growthAdminCollection(
    context.database,
    context.userId,
    COLLECTIONS.GROWTH_PATH_EVENTS,
  ).where("entityId", "==", path.id);

  const snapshot = await context.transaction.get(query);

  const events = snapshot.docs.map((document) => {
    const event = parseCanonicalGrowthDocument(
      document.data(),
      growthPathEventSchema,
    );

    if (
      event.id !== document.id ||
      event.userId !== context.userId ||
      event.entityId !== path.id
    ) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Development path history identity mismatch.",
      );
    }

    return event;
  });

  events.sort((left, right) =>
    left.sequence - right.sequence
  );

  assertGrowthPathHistoryContinuity(path, events);

  return events;
}

export function assertGrowthPathHistoryContinuity(
  path: GrowthPath,
  events: readonly GrowthPathEvent[],
): void {
  const fail = (): never => {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Development path history is inconsistent.",
    );
  };

  if (
    events.length === 0 ||
    events.length !== path.eventSequence
  ) {
    fail();
  }

  const operationIds = new Set<string>();
  const eventIds = new Set<string>();

  for (let index = 0; index < events.length; index++) {
    const event = events[index];
    const previous = events[index - 1];

    if (
      event.sequence !== index + 1 ||
      event.userId !== path.userId ||
      event.entityId !== path.id ||
      event.occurredAt < path.createdAt ||
      event.recordedAt > path.updatedAt ||
      eventIds.has(event.id) ||
      operationIds.has(event.operationId)
    ) {
      fail();
    }

    eventIds.add(event.id);
    operationIds.add(event.operationId);

    if (index === 0) {
      if (
        event.type !== "path-created" ||
        event.occurredAt !== path.createdAt
      ) {
        fail();
      }

      continue;
    }

    if (
      event.type === "path-created" ||
      event.recordedAt < previous.recordedAt ||
      event.occurredAt < previous.occurredAt ||
      event.previous === undefined ||
      !hasEqualGrowthPathSnapshots(
        previous.resulting,
        event.previous,
      )
    ) {
      fail();
    }
  }

  if (
    !hasEqualGrowthPathSnapshots(
      events[events.length - 1].resulting,
      getGrowthPathSnapshot(path),
    )
  ) {
    fail();
  }
}

function failHistoryReplay(message: string): never {
  throw new GrowthDomainError(
    "INTEGRITY_ERROR",
    message,
  );
}

function getActiveHistoricalOrdering(
  steps: ReadonlyMap<string, GrowthPathStepSnapshot>,
) {
  return [...steps.entries()]
    .filter(([, step]) => step.archivedAt === undefined)
    .map(([stepId, step]) => ({
      stepId,
      order: step.order,
    }))
    .sort((left, right) => left.order - right.order);
}

function applyHistoricalSiblingReorder(
  steps: Map<string, GrowthPathStepSnapshot>,
  stepId: string,
  previousOrder: number,
  resultingOrder: number,
): void {
  const ordering = getActiveHistoricalOrdering(steps);

  if (
    !ordering.some(
      (entry) => entry.order === resultingOrder,
    )
  ) {
    return;
  }

  const movingForward =
    previousOrder < resultingOrder;

  const affected = ordering.filter((entry) =>
    entry.stepId !== stepId &&
    (
      movingForward
        ? entry.order > previousOrder &&
          entry.order <= resultingOrder
        : entry.order < previousOrder &&
          entry.order >= resultingOrder
    )
  );

  if (!movingForward) {
    affected.reverse();
  }

  let availableOrder = previousOrder;

  for (const entry of affected) {
    const sibling = steps.get(entry.stepId);

    if (sibling === undefined) {
      failHistoryReplay(
        "Historical reorder sibling is missing.",
      );
    }

    steps.set(entry.stepId, {
      ...sibling,
      order: availableOrder,
    });

    availableOrder = entry.order;
  }
}

function applyHistoricalSiblingRestoration(
  steps: Map<string, GrowthPathStepSnapshot>,
  restorationOrder: number,
): void {
  const ordering = getActiveHistoricalOrdering(steps);

  let occupiedOrder = restorationOrder;

  for (const entry of ordering) {
    if (entry.order < occupiedOrder) {
      continue;
    }

    if (entry.order > occupiedOrder) {
      break;
    }

    if (occupiedOrder === Number.MAX_SAFE_INTEGER) {
      failHistoryReplay(
        "Historical restoration order is exhausted.",
      );
    }

    const sibling = steps.get(entry.stepId);

    if (sibling === undefined) {
      failHistoryReplay(
        "Historical restoration sibling is missing.",
      );
    }

    steps.set(entry.stepId, {
      ...sibling,
      order: entry.order + 1,
    });

    occupiedOrder += 1;
  }
}

export function replayGrowthPathSteps(
  events: readonly GrowthPathEvent[],
): ReadonlyMap<string, GrowthPathStepSnapshot> {
  const steps =
    new Map<string, GrowthPathStepSnapshot>();

  for (const event of events) {
    if (event.stepId === undefined) {
      continue;
    }

    const previous = steps.get(event.stepId);

    if (event.type === "step-created") {
      if (previous !== undefined) {
        failHistoryReplay(
          "Development path step was created more than once.",
        );
      }

      const ordering =
        getActiveHistoricalOrdering(steps);

      const expectedOrder =
        ordering.length === 0
          ? 0
          : ordering[ordering.length - 1].order + 1;

      if (
        !Number.isSafeInteger(expectedOrder) ||
        event.resultingStep.order !== expectedOrder
      ) {
        failHistoryReplay(
          "Invalid historical step creation order.",
        );
      }
    } else {
      if (
        previous === undefined ||
        event.previousStep === undefined ||
        !hasEqualGrowthPathStepSnapshots(
          previous,
          event.previousStep,
        )
      ) {
        failHistoryReplay(
          "Development path step history is discontinuous.",
        );
      }

      if (event.type === "step-reordered") {
        applyHistoricalSiblingReorder(
          steps,
          event.stepId,
          previous.order,
          event.resultingStep.order,
        );
      }

      if (event.type === "step-restored") {
        applyHistoricalSiblingRestoration(
          steps,
          previous.order,
        );
      }
    }

    steps.set(
      event.stepId,
      structuredClone(event.resultingStep),
    );
  }

  return steps;
}

export function assertGrowthPathHistoryReconciliation(
  path: GrowthPath,
  storedSteps: readonly GrowthPathStep[],
  events: readonly GrowthPathEvent[],
): void {
  assertGrowthPathHistoryContinuity(path, events);

  const reconstructed = replayGrowthPathSteps(events);

  if (reconstructed.size !== storedSteps.length) {
    failHistoryReplay(
      "Development path history step membership mismatch.",
    );
  }

  const seen = new Set<string>();

  for (const step of storedSteps) {
    const historical = reconstructed.get(step.id);

    if (
      seen.has(step.id) ||
      step.userId !== path.userId ||
      step.pathId !== path.id ||
      historical === undefined ||
      !hasEqualGrowthPathStepSnapshots(
        historical,
        getGrowthPathStepSnapshot(step),
      )
    ) {
      failHistoryReplay(
        "Development path history does not match the stored step.",
      );
    }

    seen.add(step.id);
  }
}

export async function assertGrowthPathAggregateHistory(
  context: GrowthPersistenceContext,
  path: GrowthPath,
  steps: readonly GrowthPathStep[],
): Promise<void> {
  const events = await loadGrowthPathHistory(
    context,
    path,
  );

  assertGrowthPathHistoryReconciliation(
    path,
    steps,
    events,
  );
}
