import "server-only";

import {
  GROWTH_INITIAL_ENTITY_VERSION,
} from "@/config/growth";

import {
  assertGrowthExpectedVersion,
  resolveGrowthMutationVersion,
} from "@/features/growth/shared/concurrency";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

/* =========================================================
   Version resolution contracts
========================================================= */

export interface GrowthPathVersionInput {
  readonly currentVersion: number;
  readonly expectedVersion: number;
  readonly changed: boolean;
}

export interface GrowthPathVersionResolution {
  readonly pathVersion: number;
  readonly pathChanged: boolean;
}

export interface GrowthPathStepCreationVersionInput {
  readonly currentPathVersion: number;
  readonly expectedPathVersion: number;
}

export interface GrowthPathStepMutationVersionInput {
  readonly currentPathVersion: number;
  readonly expectedPathVersion: number;
  readonly currentStepVersion: number;
  readonly expectedStepVersion: number;
  readonly pathChanged: boolean;
  readonly stepChanged: boolean;
}

export interface GrowthPathStepVersionResolution
  extends GrowthPathVersionResolution {
  readonly stepVersion: number;
  readonly stepChanged: boolean;
  readonly changed: boolean;
}

/* =========================================================
   Change indicator integrity
========================================================= */

function assertChangeIndicator(
  value: unknown,
): asserts value is boolean {
  if (typeof value !== "boolean") {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid development path change indicator.",
    );
  }
}

/* =========================================================
   Standalone path version resolution
========================================================= */

export function resolveGrowthPathMutationVersion(
  input: GrowthPathVersionInput,
): GrowthPathVersionResolution {
  const pathVersion = resolveGrowthMutationVersion(
    input.currentVersion,
    input.expectedVersion,
    input.changed,
  );

  return {
    pathVersion,
    pathChanged: input.changed,
  };
}

/* =========================================================
   Step creation version resolution
========================================================= */

export function resolveGrowthPathStepCreationVersions(
  input: GrowthPathStepCreationVersionInput,
): GrowthPathStepVersionResolution {
  const pathVersion = resolveGrowthMutationVersion(
    input.currentPathVersion,
    input.expectedPathVersion,
    true,
  );

  return {
    pathVersion,
    pathChanged: true,
    stepVersion: GROWTH_INITIAL_ENTITY_VERSION,
    stepChanged: true,
    changed: true,
  };
}

/* =========================================================
   Existing step aggregate version resolution
========================================================= */

export function resolveGrowthPathStepMutationVersions(
  input: GrowthPathStepMutationVersionInput,
): GrowthPathStepVersionResolution {
  /*
   * Verify both optimistic concurrency requirements
   * before attempting either version advancement.
   */

  assertGrowthExpectedVersion(
    input.currentPathVersion,
    input.expectedPathVersion,
  );

  assertGrowthExpectedVersion(
    input.currentStepVersion,
    input.expectedStepVersion,
  );

  assertChangeIndicator(input.pathChanged);
  assertChangeIndicator(input.stepChanged);

  /*
   * A meaningful child mutation advances the parent
   * aggregate revision even when its domain fields
   * remain unchanged.
   */

  const pathChanged =
    input.pathChanged || input.stepChanged;

  const pathVersion = resolveGrowthMutationVersion(
    input.currentPathVersion,
    input.expectedPathVersion,
    pathChanged,
  );

  const stepVersion = resolveGrowthMutationVersion(
    input.currentStepVersion,
    input.expectedStepVersion,
    input.stepChanged,
  );

  return {
    pathVersion,
    pathChanged,
    stepVersion,
    stepChanged: input.stepChanged,
    changed: pathChanged,
  };
}
