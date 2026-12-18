import "server-only";

import type {
  GrowthPersistenceContext,
  GrowthEntityLoadPolicy,
} from "../entityPersistence";

import {
  loadGrowthPath,
  loadGrowthPathStep,
} from "./pathPersistence";

import type {
  GrowthLoadedPath,
  GrowthLoadedPathStep,
} from "./pathPersistence";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  assertGrowthExpectedVersion,
} from "@/features/growth/shared/concurrency";

/* =========================================================
   Mutation target contracts
========================================================= */

export interface GrowthPathMutationTarget {
  readonly entityId: string;
  readonly expectedVersion: number;
}

export interface GrowthPathParentMutationTarget {
  readonly pathId: string;
  readonly expectedPathVersion: number;
}

export interface GrowthPathStepMutationTarget
  extends GrowthPathParentMutationTarget {
  readonly entityId: string;
  readonly expectedVersion: number;
}

export interface GrowthLoadedPathStepMutationTarget {
  readonly path: GrowthLoadedPath;
  readonly step: GrowthLoadedPathStep;
}

export type GrowthPathMutationArchivePolicy =
  NonNullable<GrowthEntityLoadPolicy["archive"]>;

/* =========================================================
   Shared path mutation target restrictions
========================================================= */

export function assertMutationTargetRestrictions(
  entity: {
    readonly version: number;
    readonly archivedAt?: string;
  },
  expectedVersion: number,
  archive: GrowthPathMutationArchivePolicy,
): void {
  assertGrowthExpectedVersion(
    entity.version,
    expectedVersion,
  );

  const archived =
    entity.archivedAt !== undefined;

  if (archive === "active" && archived) {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "Growth entity is archived.",
    );
  }

  if (archive === "archived" && !archived) {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "Growth entity is already active.",
    );
  }
}

/* =========================================================
   Versioned development path mutation target
========================================================= */

export async function loadGrowthPathMutationTarget(
  context: GrowthPersistenceContext,
  target: GrowthPathMutationTarget,
  archive: GrowthPathMutationArchivePolicy = "active",
): Promise<GrowthLoadedPath> {
  const loaded = await loadGrowthPath(
    context,
    target.entityId,
    {
      purpose: "target",
      archive: "any",
    },
  );

  assertMutationTargetRestrictions(
    loaded.entity,
    target.expectedVersion,
    archive,
  );

  return loaded;
}

/* =========================================================
   Versioned development path parent target
========================================================= */

export async function loadGrowthPathParentMutationTarget(
  context: GrowthPersistenceContext,
  target: GrowthPathParentMutationTarget,
): Promise<GrowthLoadedPath> {
  return loadGrowthPathMutationTarget(
    context,
    {
      entityId: target.pathId,
      expectedVersion: target.expectedPathVersion,
    },
    "active",
  );
}

/* =========================================================
   Versioned development path step mutation target
========================================================= */

export async function loadGrowthPathStepMutationTarget(
  context: GrowthPersistenceContext,
  target: GrowthPathStepMutationTarget,
  archive: GrowthPathMutationArchivePolicy = "active",
): Promise<GrowthLoadedPathStepMutationTarget> {
  const path =
    await loadGrowthPathParentMutationTarget(
      context,
      target,
    );

  /*
   * Establish authoritative identity and parent membership
   * before evaluating step-specific mutation restrictions.
   */

  const step = await loadGrowthPathStep(
    context,
    target.entityId,
    {
      purpose: "target",
      archive: "any",
    },
  );

  if (step.entity.pathId !== path.entity.id) {
    throw new GrowthDomainError(
      "NOT_FOUND",
      "Development path step does not belong to the requested path.",
    );
  }

  assertMutationTargetRestrictions(
    step.entity,
    target.expectedVersion,
    archive,
  );

  return {
    path,
    step,
  };
}
