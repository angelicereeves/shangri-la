import "server-only";

import { COLLECTIONS } from "@/config/database";

import type {
  GrowthPath,
} from "@/types/growth/paths";

import type {
  GrowthPathEntityOperationType,
} from "@/types/growth/pathOperations";

import type {
  GrowthPathRequestFor,
} from "@/lib/validation/growth/pathMutations";

import {
  growthPathSchema,
} from "@/lib/validation/growth/paths";

import {
  isAllowedGrowthPathStatusTransition,
} from "@/lib/validation/growth/pathEventTransitions";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  stageGrowthEntityCreation,
  type GrowthPersistenceContext,
} from "../entityPersistence";

import {
  createGrowthPathCandidate,
  createGrowthPathUpdateCandidate,
} from "./pathCandidates";

import {
  loadGrowthPathAggregateMutationTarget,
} from "./pathAggregateLoader";

import {
  assertGrowthPathAssociations,
} from "./pathAssociations";

import {
  prepareGrowthPathMutation,
} from "./pathMutationPreparation";

import {
  assertGrowthPathAggregateHistory,
  stageGrowthPathEvent,
} from "./pathHistory";

type PathEntityRequest = {
  [Operation in GrowthPathEntityOperationType]:
    GrowthPathRequestFor<Operation>;
}[GrowthPathEntityOperationType];

export interface GrowthPathExecutionIdentifiers {
  readonly entityId: string;
  readonly eventId: string;
}

type PathLifecycleEvent =
  | "status-changed"
  | "path-archived"
  | "path-restored";

function invalidTransition(message: string): never {
  throw new GrowthDomainError(
    "INVALID_TRANSITION",
    message,
  );
}

function mutationResult(
  path: GrowthPath,
  changed: boolean,
) {
  return {
    entityId: path.id,
    version: path.version,
    changed,
  };
}

export async function executeGrowthPathCreation(
  context: GrowthPersistenceContext,
  request: GrowthPathRequestFor<"path.createPath">,
  identifiers: GrowthPathExecutionIdentifiers,
) {
  const candidate = createGrowthPathCandidate(
    context,
    {
      entityId: identifiers.entityId,
      payload: request.payload,
    },
  );

  await assertGrowthPathAssociations(
    context,
    candidate,
  );

  const resulting = stageGrowthEntityCreation(
    context,
    COLLECTIONS.GROWTH_PATHS,
    candidate,
    growthPathSchema,
  );

  stageGrowthPathEvent(context, {
    type: "path-created",
    eventId: identifiers.eventId,
    operationId: request.operationId,
    resulting,
  });

  return mutationResult(resulting, true);
}

function applyPathStatus(
  context: GrowthPersistenceContext,
  candidate: GrowthPath,
  status: GrowthPath["status"],
): boolean {
  if (candidate.status === status) {
    return false;
  }

  if (
    !isAllowedGrowthPathStatusTransition(
      candidate.status,
      status,
    )
  ) {
    invalidTransition(
      "Invalid development path status transition.",
    );
  }

  if (
    status === "completed" &&
    (
      candidate.totalSteps === 0 ||
      candidate.completedSteps !== candidate.totalSteps
    )
  ) {
    invalidTransition(
      "All active development path steps must be completed.",
    );
  }

  candidate.status = status;

  if (status === "active") {
    candidate.startedAt ??= context.timestamp;
  }

  if (status === "completed") {
    candidate.completedAt = context.timestamp;
  } else {
    delete candidate.completedAt;
  }

  return true;
}

export async function executeGrowthPathEntityMutation(
  context: GrowthPersistenceContext,
  request: PathEntityRequest,
  identifiers: GrowthPathExecutionIdentifiers,
) {
  if (request.operationType === "path.createPath") {
    return executeGrowthPathCreation(
      context,
      request,
      identifiers,
    );
  }

  const { payload } = request;

  const aggregate =
    await loadGrowthPathAggregateMutationTarget(
      context,
      {
        entityId: payload.entityId,
        expectedVersion: payload.expectedVersion,
      },
      request.operationType === "path.restorePath"
        ? "archived"
        : "active",
    );

  const loaded = aggregate.documents.path;
  const previous = loaded.entity;

  await assertGrowthPathAggregateHistory(
    context,
    previous,
    aggregate.documents.steps.map(
      (step) => step.entity,
    ),
  );

  let candidate: GrowthPath = structuredClone(previous);
  let eventType: PathLifecycleEvent | undefined;

  switch (request.operationType) {
    case "path.updatePath": {
      candidate = createGrowthPathUpdateCandidate(
        previous,
        request.payload.changes,
      );

      await assertGrowthPathAssociations(
        context,
        candidate,
        previous,
      );

      break;
    }

    case "path.setStatus": {
      const changed = applyPathStatus(
        context,
        candidate,
        request.payload.status,
      );

      if (changed) {
        eventType = "status-changed";
      }

      break;
    }

    case "path.archivePath": {
      candidate.archivedAt = context.timestamp;
      eventType = "path-archived";
      break;
    }

    case "path.restorePath": {
      delete candidate.archivedAt;
      eventType = "path-restored";
      break;
    }
  }

  if (eventType !== undefined) {
    if (
      previous.eventSequence ===
      Number.MAX_SAFE_INTEGER
    ) {
      throw new GrowthDomainError(
        "LIMIT_EXCEEDED",
        "Development path event sequence is exhausted.",
      );
    }

    candidate.eventSequence =
      previous.eventSequence + 1;
  }

  const prepared = prepareGrowthPathMutation(
    context,
    {
      loaded,
      candidate,
      expectedVersion: payload.expectedVersion,
    },
  );

  if (!prepared.changed) {
    return mutationResult(previous, false);
  }

  if (prepared.document === null) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Changed development path has no prepared document.",
    );
  }

  if (eventType !== undefined) {
    stageGrowthPathEvent(context, {
      type: eventType,
      eventId: identifiers.eventId,
      operationId: request.operationId,
      previous,
      resulting: prepared.entity,
    });
  }

  context.transaction.set(
    loaded.reference,
    prepared.document,
  );

  return mutationResult(
    prepared.entity,
    true,
  );
}
