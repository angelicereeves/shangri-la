import "server-only";

import {
  growthEntityIdSchema,
} from "@/lib/validation/growth/primitives";

import {
  growthPathDependencyIdsSchema,
} from "@/lib/validation/growth/paths";

import {
  hasEqualGrowthPathDependencies,
} from "@/lib/validation/growth/pathEventTransitions";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  assertGrowthPathCandidateStructure,
} from "./pathMutationStructure";

import {
  getGrowthPathAggregateDependencyGraph,
} from "./pathAggregateDependencies";

import type {
  GrowthPathDependencyGraph,
} from "./pathAggregateDependencies";

import type {
  GrowthPathAggregateMembershipInput,
  GrowthPathAggregateMembershipExpectation,
} from "./pathAggregateMembership";

import type {
  GrowthPathStep,
} from "@/types/growth/paths";

/* =========================================================
   Dependency resolution contracts
========================================================= */

export interface GrowthPathStepDependencyResolution {
  readonly previousDependencyIds: readonly string[];

  readonly resultingDependencyIds: readonly string[];

  readonly changed: boolean;
}

/* =========================================================
   Candidate identifier validation
========================================================= */

function assertValidStepIdentifier(
  stepId: string,
): void {
  if (
    !growthEntityIdSchema.safeParse(stepId).success
  ) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid development path step identifier.",
    );
  }
}

/* =========================================================
   Candidate dependency validation
========================================================= */

function parseRequestedDependencies(
  requestedDependencyIds: readonly string[],
  stepId: string,
): string[] {
  assertGrowthPathCandidateStructure({
    dependencyIds: requestedDependencyIds,
  });

  const parsed =
    growthPathDependencyIdsSchema.safeParse(
      requestedDependencyIds,
    );

  if (!parsed.success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid development path step dependencies.",
    );
  }

  if (parsed.data.includes(stepId)) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "A development path step cannot depend on itself.",
    );
  }

  return parsed.data;
}

/* =========================================================
   Authoritative step lookup

   Membership has already been validated by the stored
   dependency graph resolver.
========================================================= */

function buildStepLookup(
  input: GrowthPathAggregateMembershipInput,
): ReadonlyMap<string, GrowthPathStep> {
  const steps = new Map<string, GrowthPathStep>();

  for (
    let index = 0;
    index < input.steps.length;
    index += 1
  ) {
    const step = input.steps[index].entity;

    steps.set(step.id, step);
  }

  return steps;
}

/* =========================================================
   Candidate reference availability

   Existing archived dependencies may be retained.
   Newly introduced archived dependencies are forbidden.
========================================================= */

function assertRequestedDependencyReferences(
  steps: ReadonlyMap<string, GrowthPathStep>,
  requestedDependencyIds: readonly string[],
  previousDependencyIds: readonly string[],
): void {
  const previous = new Set(
    previousDependencyIds,
  );

  for (const dependencyId of requestedDependencyIds) {
    const dependency = steps.get(dependencyId);

    if (dependency === undefined) {
      throw new GrowthDomainError(
        "REFERENCE_NOT_FOUND",
        "A development path step dependency was not found.",
      );
    }

    if (
      dependency.archivedAt !== undefined &&
      !previous.has(dependencyId)
    ) {
      throw new GrowthDomainError(
        "REFERENCE_ARCHIVED",
        "An archived development path step cannot be added as a dependency.",
      );
    }
  }
}

/* =========================================================
   Candidate cycle detection

   The authoritative graph is already acyclic.

   Replacing a single vertex's outgoing edges can only
   introduce a cycle containing that vertex.

   Iterative traversal avoids recursion depth limitations.
========================================================= */

function assertNoCandidateDependencyCycle(
  graph: GrowthPathDependencyGraph,
  stepId: string,
  requestedDependencyIds: readonly string[],
): void {
  const visited = new Set<string>();

  const pending: string[] = [
    ...requestedDependencyIds,
  ];

  while (pending.length > 0) {
    const dependencyId = pending.pop()!;

    if (dependencyId === stepId) {
      throw new GrowthDomainError(
        "DEPENDENCY_CYCLE",
        "Development path dependencies would introduce a circular dependency.",
      );
    }

    if (visited.has(dependencyId)) {
      continue;
    }

    visited.add(dependencyId);

    const dependencies = graph.get(
      dependencyId,
    );

    if (dependencies === undefined) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Development path dependency traversal encountered an unknown step.",
      );
    }

    for (const nextDependencyId of dependencies) {
      if (!visited.has(nextDependencyId)) {
        pending.push(nextDependencyId);
      }
    }
  }
}

/* =========================================================
   New step dependency resolution

   A new step cannot introduce a cycle because the
   authoritative graph cannot reference its new identifier.
========================================================= */

export function resolveGrowthPathStepCreationDependencies(
  input: GrowthPathAggregateMembershipInput,
  expectation: GrowthPathAggregateMembershipExpectation,
  stepId: string,
  requestedDependencyIds: readonly string[],
): readonly string[] {
  const graph =
    getGrowthPathAggregateDependencyGraph(
      input,
      expectation,
    );

  assertValidStepIdentifier(stepId);

  if (graph.has(stepId)) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "The allocated development path step identifier is already in use.",
    );
  }

  const dependencies =
    parseRequestedDependencies(
      requestedDependencyIds,
      stepId,
    );

  const steps = buildStepLookup(input);

  assertRequestedDependencyReferences(
    steps,
    dependencies,
    [],
  );

  return [...dependencies];
}

/* =========================================================
   Existing step dependency resolution
========================================================= */

export function resolveGrowthPathStepDependencyChange(
  input: GrowthPathAggregateMembershipInput,
  expectation: GrowthPathAggregateMembershipExpectation,
  stepId: string,
  requestedDependencyIds: readonly string[],
): GrowthPathStepDependencyResolution {
  const graph =
    getGrowthPathAggregateDependencyGraph(
      input,
      expectation,
    );

  assertValidStepIdentifier(stepId);

  const dependencies =
    parseRequestedDependencies(
      requestedDependencyIds,
      stepId,
    );

  const steps = buildStepLookup(input);

  const target = steps.get(stepId);

  if (target === undefined) {
    throw new GrowthDomainError(
      "NOT_FOUND",
      "Development path step was not found.",
    );
  }

  if (target.archivedAt !== undefined) {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "Archived development path step dependencies cannot be changed.",
    );
  }

  const previousDependencyIds =
    target.dependencyIds;

  assertRequestedDependencyReferences(
    steps,
    dependencies,
    previousDependencyIds,
  );

  const changed =
    !hasEqualGrowthPathDependencies(
      previousDependencyIds,
      dependencies,
    );

  if (!changed) {
    return {
      previousDependencyIds: [
        ...previousDependencyIds,
      ],

      resultingDependencyIds: [
        ...previousDependencyIds,
      ],

      changed: false,
    };
  }

  assertNoCandidateDependencyCycle(
    graph,
    stepId,
    dependencies,
  );

  return {
    previousDependencyIds: [
      ...previousDependencyIds,
    ],

    resultingDependencyIds: [
      ...dependencies,
    ],

    changed: true,
  };
}
