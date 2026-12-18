import type {
  GrowthPath,
  GrowthPathStep,
  GrowthPathEvent,
  GrowthPathProgressSnapshot,
  GrowthPathStepSnapshot,
} from "@/types/growth/paths";

import {
  hasEqualGrowthPathSnapshots,
  hasEqualGrowthPathStepSnapshots,
} from "@/lib/validation/growth/pathEventTransitions";

import {
  GrowthDomainError,
} from "./mutationError";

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

