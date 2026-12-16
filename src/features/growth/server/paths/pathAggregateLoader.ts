import "server-only";

import {
  loadGrowthPath,
  loadGrowthPathSteps,
} from "./pathPersistence";

import {
  loadGrowthPathMutationTarget,
  assertMutationTargetRestrictions,
} from "./pathMutationTargets";

import {
  growthEntityIdSchema,
} from "@/lib/validation/growth/primitives";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  getGrowthPathAggregateProjections,
} from "./pathAggregateIntegrity";

import type {
  GrowthPersistenceContext,
} from "../entityPersistence";

import type {
  GrowthLoadedPath,
} from "./pathPersistence";

import type {
  GrowthPathMutationTarget,
  GrowthPathParentMutationTarget,
  GrowthPathStepMutationTarget,
  GrowthPathMutationArchivePolicy,
} from "./pathMutationTargets";

import type {
  GrowthPathAggregateDocuments,
  GrowthLoadedPathAggregate,
  GrowthLoadedPathAggregateStepTarget,
} from "./pathAggregateContracts";

/* =========================================================
   Internal authoritative aggregate assembly

   The parent must have been retrieved through the
   supplied transaction by one of this module's public
   retrieval functions.

   Do not expose this function as a public entry point.
========================================================= */

async function loadAggregateFromParent(
  context: GrowthPersistenceContext,
  pathId: string,
  path: GrowthLoadedPath,
): Promise<GrowthLoadedPathAggregate> {
  const steps = await loadGrowthPathSteps(
    context,
    pathId,
  );

  const documents: GrowthPathAggregateDocuments = {
    path,
    steps,
  };

  const projections =
    getGrowthPathAggregateProjections(
      documents,
      {
        userId: context.userId,
        pathId,
      },
    );

  return {
    documents,
    projections,
  };
}

/* =========================================================
   Authoritative transactional aggregate loading

   All documents are retrieved through the supplied
   transaction. No independent transaction is created.

   Archived steps remain part of the aggregate because
   historical dependency integrity requires them.
========================================================= */

export async function loadGrowthPathAggregate(
  context: GrowthPersistenceContext,
  pathId: string,
): Promise<GrowthLoadedPathAggregate> {
  const path = await loadGrowthPath(
    context,
    pathId,
    {
      purpose: "target",
      archive: "any",
    },
  );

  return loadAggregateFromParent(
    context,
    pathId,
    path,
  );
}

/* =========================================================
   Versioned development path aggregate mutation target

   Validate parent concurrency and archive restrictions
   before retrieving the complete step collection.
========================================================= */

export async function loadGrowthPathAggregateMutationTarget(
  context: GrowthPersistenceContext,
  target: GrowthPathMutationTarget,
  archive: GrowthPathMutationArchivePolicy = "active",
): Promise<GrowthLoadedPathAggregate> {
  const pathId = target.entityId;

  const path =
    await loadGrowthPathMutationTarget(
      context,
      {
        entityId: pathId,
        expectedVersion: target.expectedVersion,
      },
      archive,
    );

  return loadAggregateFromParent(
    context,
    pathId,
    path,
  );
}

/* =========================================================
   Versioned development path aggregate parent target

   Step creation and mutation require an unarchived
   parent with the expected aggregate revision.
========================================================= */

export async function loadGrowthPathAggregateParentMutationTarget(
  context: GrowthPersistenceContext,
  target: GrowthPathParentMutationTarget,
): Promise<GrowthLoadedPathAggregate> {
  return loadGrowthPathAggregateMutationTarget(
    context,
    {
      entityId: target.pathId,
      expectedVersion: target.expectedPathVersion,
    },
    "active",
  );
}

/* =========================================================
   Versioned development path aggregate step target

   Resolve the requested step exclusively from the
   validated authoritative aggregate.

   Never perform an independent step document read.
========================================================= */

export async function loadGrowthPathAggregateStepMutationTarget(
  context: GrowthPersistenceContext,
  target: GrowthPathStepMutationTarget,
  archive: GrowthPathMutationArchivePolicy = "active",
): Promise<GrowthLoadedPathAggregateStepTarget> {
  const {
    pathId,
    expectedPathVersion,
    entityId,
    expectedVersion,
  } = target;

  const aggregate =
    await loadGrowthPathAggregateParentMutationTarget(
      context,
      {
        pathId,
        expectedPathVersion,
      },
    );

  const validatedStepId =
    growthEntityIdSchema.safeParse(entityId);

  if (!validatedStepId.success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid development path step identifier.",
    );
  }

  const step = aggregate.documents.steps.find(
    (loaded) =>
      loaded.entity.id === validatedStepId.data,
  );

  if (step === undefined) {
    throw new GrowthDomainError(
      "NOT_FOUND",
      "Development path step does not belong to the requested path.",
    );
  }

  assertMutationTargetRestrictions(
    step.entity,
    expectedVersion,
    archive,
  );

  return {
    aggregate,
    step,
  };
}
