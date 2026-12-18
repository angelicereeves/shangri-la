import "server-only";

import {
  getGrowthPathSnapshot,
  getGrowthPathStepSnapshot,
  assertGrowthPathHistoryContinuity,
  assertGrowthPathHistoryReconciliation,
} from "../../shared/pathHistoryReconciliation";

export {
  getGrowthPathSnapshot,
  getGrowthPathStepSnapshot,
  assertGrowthPathHistoryContinuity,
  assertGrowthPathHistoryReconciliation,
  replayGrowthPathSteps,
} from "../../shared/pathHistoryReconciliation";

import { COLLECTIONS } from "@/config/database";
import { growthAdminDocument, growthAdminCollection } from "@/lib/firebase/growthAdminReferences";
import { parseCanonicalGrowthDocument } from "@/features/growth/persistence/documentPreparation";
import type {
  GrowthPath,
  GrowthPathStep,
  GrowthPathEvent,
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
