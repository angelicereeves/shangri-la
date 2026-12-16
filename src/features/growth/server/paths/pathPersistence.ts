import "server-only";

import {
  growthAdminCollection,
} from "@/lib/firebase/growthAdminReferences";

import {
  growthEntityIdSchema,
} from "@/lib/validation/growth/primitives";

import {
  parseCanonicalGrowthDocument,
} from "@/features/growth/persistence/documentPreparation";

import {
  assertGrowthStoredEntityIntegrity,
} from "@/features/growth/persistence/entityIntegrity";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";


import {
  COLLECTIONS,
} from "@/config/database";

import {
  growthPathSchema,
  growthPathStepSchema,
} from "@/lib/validation/growth/paths";

import type {
  ParsedGrowthPath,
  ParsedGrowthPathStep,
} from "@/lib/validation/growth/paths";

import {
  loadGrowthEntity,
} from "../entityPersistence";

import type {
  GrowthPersistenceContext,
  GrowthLoadedEntity,
  GrowthEntityLoadPolicy,
} from "../entityPersistence";

/* =========================================================
   Loaded development path contracts
========================================================= */

export type GrowthLoadedPath =
  GrowthLoadedEntity<ParsedGrowthPath>;

export type GrowthLoadedPathStep =
  GrowthLoadedEntity<ParsedGrowthPathStep>;

/* =========================================================
   Authoritative development path retrieval
========================================================= */

export async function loadGrowthPath(
  context: GrowthPersistenceContext,
  pathId: string,
  policy: GrowthEntityLoadPolicy = {},
): Promise<GrowthLoadedPath> {
  return loadGrowthEntity(
    context,
    COLLECTIONS.GROWTH_PATHS,
    pathId,
    growthPathSchema,
    policy,
  );
}

/* =========================================================
   Authoritative development path step retrieval
========================================================= */

export async function loadGrowthPathStep(
  context: GrowthPersistenceContext,
  stepId: string,
  policy: GrowthEntityLoadPolicy = {},
): Promise<GrowthLoadedPathStep> {
  return loadGrowthEntity(
    context,
    COLLECTIONS.GROWTH_PATH_STEPS,
    stepId,
    growthPathStepSchema,
    policy,
  );
}

/* =========================================================
   Authoritative parent-scoped step retrieval
========================================================= */

export async function loadGrowthPathSteps(
  context: GrowthPersistenceContext,
  pathId: string,
): Promise<GrowthLoadedPathStep[]> {
  const validatedPathId =
    growthEntityIdSchema.safeParse(pathId);

  if (!validatedPathId.success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid development path identifier.",
    );
  }

  const collection = growthAdminCollection(
    context.database,
    context.userId,
    COLLECTIONS.GROWTH_PATH_STEPS,
  );

  const query = collection.where(
    "pathId",
    "==",
    validatedPathId.data,
  );

  const snapshot =
    await context.transaction.get(query);

  const steps = snapshot.docs.map((document) => {
    const entity = parseCanonicalGrowthDocument(
      document.data(),
      growthPathStepSchema,
    );

    assertGrowthStoredEntityIntegrity(entity, {
      documentId: document.id,
      userId: context.userId,
    });

    if (entity.pathId !== validatedPathId.data) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Development path step belongs to an unexpected parent.",
      );
    }

    return {
      reference: document.ref,
      entity,
    };
  });

  return steps.sort((left, right) => {
    if (left.entity.order !== right.entity.order) {
      return left.entity.order < right.entity.order
        ? -1
        : 1;
    }

    if (left.entity.id === right.entity.id) {
      return 0;
    }

    return left.entity.id < right.entity.id
      ? -1
      : 1;
  });
}
