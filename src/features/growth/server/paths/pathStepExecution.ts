import "server-only";

import {
  resolveGrowthPathStepCreationDependencies,
  resolveGrowthPathStepDependencyChange,
} from "./pathDependencyResolution";
import { COLLECTIONS } from "@/config/database";

import type {
  GrowthPath,
  GrowthPathStep,
} from "@/types/growth/paths";

import type {
  GrowthPathStepOperationType,
} from "@/types/growth/pathOperations";

import type {
  GrowthPathRequestFor,
} from "@/lib/validation/growth/pathMutations";

import {
  isAllowedGrowthPathStepStatusTransition,
  hasEqualGrowthPathDependencies,
} from "@/lib/validation/growth/pathEventTransitions";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  growthAdminDocument,
} from "@/lib/firebase/growthAdminReferences";

import type {
  GrowthPersistenceContext,
} from "../entityPersistence";

import type {
  GrowthPathExecutionIdentifiers,
} from "./pathEntityExecution";

import {
  createGrowthPathStepCandidate,
  createGrowthPathStepUpdateCandidate,
} from "./pathCandidates";

import {
  loadGrowthPathAggregateParentMutationTarget,
  loadGrowthPathAggregateStepMutationTarget,
} from "./pathAggregateLoader";

import {
  assertGrowthPathStepAssociations,
} from "./pathAssociations";

import {
  resolveGrowthPathStepCreationOrder,
} from "./pathOrderingResolution";

import {
  planGrowthPathCoordinatedReorder,
  planGrowthPathCoordinatedRestoration,
  type GrowthPathOrderChange,
} from "./pathCoordinatedOrdering";

import {
  resolveGrowthPathStepCreationProgress,
  resolveGrowthPathStepMutationProgress,
} from "./pathProgressResolution";

import {
  prepareGrowthPathStepCreation,
  prepareGrowthPathStepMutation,
} from "./pathMutationPreparation";

import {
  assertGrowthPathAggregateIntegrity,
} from "./pathAggregateIntegrity";

import {
  assertGrowthPathAggregateHistory,
  stageGrowthPathEvent,
} from "./pathHistory";

import {
  growthPathSchema,
  growthPathStepSchema,
} from "@/lib/validation/growth/paths";

import {
  prepareGrowthEntityDocument,
} from "@/features/growth/persistence/immutableMetadata";

type StepRequest = {
  [Operation in GrowthPathStepOperationType]:
    GrowthPathRequestFor<Operation>;
}[GrowthPathStepOperationType];

type StepEventType =
  | "step-status-changed"
  | "step-archived"
  | "step-restored"
  | "step-reordered"
  | "step-dependencies-changed";

function invalidTransition(message: string): never {
  throw new GrowthDomainError(
    "INVALID_TRANSITION",
    message,
  );
}

function integrityError(message: string): never {
  throw new GrowthDomainError(
    "INTEGRITY_ERROR",
    message,
  );
}

function assertPathEditable(path: GrowthPath): void {
  if (
    path.archivedAt !== undefined ||
    path.status === "completed" ||
    path.status === "abandoned"
  ) {
    invalidTransition(
      "Development path must be reopened before modifying its steps.",
    );
  }
}

function advanceEventSequence(path: GrowthPath): void {
  if (path.eventSequence === Number.MAX_SAFE_INTEGER) {
    throw new GrowthDomainError(
      "LIMIT_EXCEEDED",
      "Development path event sequence is exhausted.",
    );
  }

  path.eventSequence += 1;
}

function stepResult(
  path: GrowthPath,
  step: GrowthPathStep,
  changed: boolean,
) {
  return {
    entityId: step.id,
    version: step.version,
    pathId: path.id,
    pathVersion: path.version,
    changed,
  };
}

function applyStepStatus(
  context: GrowthPersistenceContext,
  path: GrowthPath,
  step: GrowthPathStep,
  status: GrowthPathStep["status"],
): boolean {
  if (step.status === status) {
    return false;
  }

  if (
    path.status !== "active" ||
    !isAllowedGrowthPathStepStatusTransition(
      step.status,
      status,
    )
  ) {
    invalidTransition(
      "Invalid development path step status transition.",
    );
  }

  step.status = status;

  if (status === "completed") {
    step.completedAt = context.timestamp;
  } else {
    delete step.completedAt;
  }

  return true;
}

export async function executeGrowthPathStepCreation(
  context: GrowthPersistenceContext,
  request: GrowthPathRequestFor<"path.createStep">,
  identifiers: GrowthPathExecutionIdentifiers,
) {
  const { payload } = request;

  const aggregate =
    await loadGrowthPathAggregateParentMutationTarget(
      context,
      payload,
    );

  const { documents } = aggregate;
  const previous = documents.path.entity;

  const expectation = {
    userId: context.userId,
    pathId: previous.id,
  };

  assertPathEditable(previous);

  await assertGrowthPathAggregateHistory(
    context,
    previous,
    documents.steps.map((step) => step.entity),
  );

  const candidate = createGrowthPathStepCandidate(
    context,
    {
      entityId: identifiers.entityId,
      pathId: previous.id,
      order: resolveGrowthPathStepCreationOrder(
        documents,
        expectation,
      ),
      payload,
    },
  );

  candidate.dependencyIds = [
    ...resolveGrowthPathStepCreationDependencies(
      documents,
      expectation,
      candidate.id,
      candidate.dependencyIds,
    ),
  ];

  await assertGrowthPathStepAssociations(
    context,
    candidate,
  );

  const progress =
    resolveGrowthPathStepCreationProgress(
      documents,
      expectation,
      candidate.id,
      candidate,
    );

  const pathCandidate: GrowthPath = {
    ...previous,
    ...progress.resulting,
  };

  advanceEventSequence(pathCandidate);

  const prepared = prepareGrowthPathStepCreation(
    context,
    {
      path: documents.path,
      pathCandidate,
      stepId: candidate.id,
      stepCandidate: candidate,
      expectedPathVersion: payload.expectedPathVersion,
    },
  );

  const reference = growthAdminDocument(
    context.database,
    context.userId,
    COLLECTIONS.GROWTH_PATH_STEPS,
    candidate.id,
  );

  assertGrowthPathAggregateIntegrity(
    {
      path: {
        ...documents.path,
        entity: growthPathSchema.parse(prepared.path.entity),
      },
      steps: [
        ...documents.steps,
        {
          reference,
          entity: growthPathStepSchema.parse(prepared.step.entity),
        },
      ],
    },
    expectation,
  );

  stageGrowthPathEvent(context, {
    type: "step-created",
    eventId: identifiers.eventId,
    operationId: request.operationId,
    previous,
    resulting: prepared.path.entity,
    resultingStep: prepared.step.entity,
  });

  context.transaction.create(
    reference,
    prepared.step.document,
  );

  context.transaction.set(
    documents.path.reference,
    prepared.path.document,
  );

  return stepResult(
    prepared.path.entity,
    prepared.step.entity,
    true,
  );
}

export async function executeGrowthPathStepMutation(
  context: GrowthPersistenceContext,
  request: StepRequest,
  identifiers: GrowthPathExecutionIdentifiers,
) {
  if (request.operationType === "path.createStep") {
    return executeGrowthPathStepCreation(
      context,
      request,
      identifiers,
    );
  }

  const { payload } = request;

  const target =
    await loadGrowthPathAggregateStepMutationTarget(
      context,
      payload,
      request.operationType === "path.restoreStep"
        ? "archived"
        : "active",
    );

  const { documents } = target.aggregate;
  const previousPath = documents.path.entity;
  const previousStep = target.step.entity;

  const expectation = {
    userId: context.userId,
    pathId: previousPath.id,
  };

  assertPathEditable(previousPath);

  await assertGrowthPathAggregateHistory(
    context,
    previousPath,
    documents.steps.map((step) => step.entity),
  );

  let candidate: GrowthPathStep =
    structuredClone(previousStep);

  let eventType: StepEventType | undefined;

  let orderChanges:
    readonly GrowthPathOrderChange[] = [];

  switch (request.operationType) {
    case "path.updateStep": {
      candidate = createGrowthPathStepUpdateCandidate(
        previousStep,
        request.payload.changes,
      );

      await assertGrowthPathStepAssociations(
        context,
        candidate,
        previousStep,
      );

      break;
    }

    case "path.setStepStatus": {
      if (
        applyStepStatus(
          context,
          previousPath,
          candidate,
          request.payload.status,
        )
      ) {
        eventType = "step-status-changed";
      }

      break;
    }

    case "path.archiveStep": {
      candidate.archivedAt = context.timestamp;
      eventType = "step-archived";
      break;
    }

    case "path.restoreStep": {
      const plan =
        planGrowthPathCoordinatedRestoration(
          documents,
          expectation,
          candidate.id,
        );

      orderChanges = plan.changes;

      delete candidate.archivedAt;

      eventType = "step-restored";
      break;
    }

    case "path.reorderStep": {
      const plan = planGrowthPathCoordinatedReorder(
        documents,
        expectation,
        candidate.id,
        request.payload.order,
      );

      if (plan.changed) {
        candidate.order = plan.resultingOrder;
        orderChanges = plan.changes;
        eventType = "step-reordered";
      }

      break;
    }

    case "path.setStepDependencies": {
      resolveGrowthPathStepDependencyChange(
        documents,
        expectation,
        candidate.id,
        request.payload.dependencyIds,
      );

      if (
        !hasEqualGrowthPathDependencies(
          candidate.dependencyIds,
          request.payload.dependencyIds,
        )
      ) {
        candidate.dependencyIds = [
          ...request.payload.dependencyIds,
        ];

        eventType = "step-dependencies-changed";
      }

      break;
    }
  }

  const progress =
    resolveGrowthPathStepMutationProgress(
      documents,
      expectation,
      previousStep.id,
      {
        ...candidate,
        updatedAt:
          Date.parse(context.timestamp) >=
          Date.parse(previousStep.updatedAt)
            ? context.timestamp
            : previousStep.updatedAt,
      },
    );

  const pathCandidate: GrowthPath = {
    ...previousPath,
    ...progress.resulting,
  };

  if (eventType !== undefined) {
    advanceEventSequence(pathCandidate);
  }

  const prepared = prepareGrowthPathStepMutation(
    context,
    {
      path: documents.path,
      step: target.step,
      pathCandidate,
      stepCandidate: candidate,
      expectedPathVersion: payload.expectedPathVersion,
      expectedStepVersion: payload.expectedVersion,
    },
  );

  if (!prepared.changed) {
    return stepResult(
      previousPath,
      previousStep,
      false,
    );
  }

  const siblingUpdates = orderChanges
    .filter((change) => change.stepId !== candidate.id)
    .map((change) => {
      const loaded = documents.steps.find(
        (step) => step.entity.id === change.stepId,
      );

      if (
        loaded === undefined ||
        loaded.entity.order !== change.previousOrder
      ) {
        integrityError(
          "Coordinated development path sibling is inconsistent.",
        );
      }

      if (
        loaded.entity.version === Number.MAX_SAFE_INTEGER
      ) {
        throw new GrowthDomainError(
          "LIMIT_EXCEEDED",
          "Development path sibling version is exhausted.",
        );
      }

      const entity = growthPathStepSchema.parse({
        ...loaded.entity,
        order: change.resultingOrder,
        version: loaded.entity.version + 1,
        updatedAt: context.timestamp,
      });

      const document = prepareGrowthEntityDocument(
        entity,
        growthPathStepSchema,
        entity,
      );

      return {
        reference: loaded.reference,
        entity,
        document,
      };
    });

  const siblingsById = new Map(
    siblingUpdates.map((step) => [
      step.entity.id,
      step,
    ]),
  );

  assertGrowthPathAggregateIntegrity(
    {
      path: {
        ...documents.path,
        entity: growthPathSchema.parse(prepared.path.entity),
      },
      steps: documents.steps.map((loaded) => {
        if (loaded.entity.id === candidate.id) {
          return {
            ...loaded,
            entity: growthPathStepSchema.parse(prepared.step.entity),
          };
        }

        const sibling = siblingsById.get(loaded.entity.id);

      return sibling === undefined
        ? loaded
        : {
            reference: sibling.reference,
            entity: sibling.entity,
          };
      }),
    },
    expectation,
  );

  if (
    prepared.path.document === null ||
    prepared.step.document === null
  ) {
    integrityError(
      "Changed development path step has missing prepared documents.",
    );
  }

  if (eventType !== undefined) {
    stageGrowthPathEvent(context, {
      type: eventType,
      eventId: identifiers.eventId,
      operationId: request.operationId,
      previous: previousPath,
      resulting: prepared.path.entity,
      previousStep,
      resultingStep: prepared.step.entity,
    });
  }

  context.transaction.set(
    documents.path.reference,
    prepared.path.document,
  );

  context.transaction.set(
    target.step.reference,
    prepared.step.document,
  );

  for (const sibling of siblingUpdates) {
    context.transaction.set(
      sibling.reference,
      sibling.document,
    );
  }

  return stepResult(
    prepared.path.entity,
    prepared.step.entity,
    true,
  );
}
