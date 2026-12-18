import "server-only";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  assertGrowthPathAggregateMembership,
} from "./pathAggregateMembership";

import type {
  GrowthPathAggregateMembershipInput,
  GrowthPathAggregateMembershipExpectation,
} from "./pathAggregateMembership";

/* =========================================================
   Dependency graph contracts
========================================================= */

export type GrowthPathDependencyGraph = ReadonlyMap<
  string,
  readonly string[]
>;

/* =========================================================
   Stored dependency integrity errors
========================================================= */

function dependencyIntegrityError(
  message: string,
): never {
  throw new GrowthDomainError(
    "INTEGRITY_ERROR",
    message,
  );
}

/* =========================================================
   Dependency graph construction

   Archived steps remain graph members because existing
   historical dependencies must remain valid.
========================================================= */

function buildDependencyGraph(
  input: GrowthPathAggregateMembershipInput,
): Map<string, readonly string[]> {
  const graph = new Map<
    string,
    readonly string[]
  >();

  for (
    let index = 0;
    index < input.steps.length;
    index += 1
  ) {
    const step = input.steps[index].entity;

    graph.set(
      step.id,
      [...step.dependencyIds],
    );
  }

  return graph;
}

/* =========================================================
   Stored dependency reference integrity
========================================================= */

function assertDependencyReferences(
  graph: GrowthPathDependencyGraph,
): void {
  for (const [stepId, dependencyIds] of graph) {
    for (const dependencyId of dependencyIds) {
      if (dependencyId === stepId) {
        dependencyIntegrityError(
          "Development path graph contains a self-dependency.",
        );
      }

      if (!graph.has(dependencyId)) {
        dependencyIntegrityError(
          "Development path graph contains a missing dependency.",
        );
      }
    }
  }
}

/* =========================================================
   Iterative dependency cycle detection

   Edges are directed from a step to its prerequisites.

   Reverse adjacency permits each prerequisite to release
   the steps that depend upon it.
========================================================= */

function containsDependencyCycle(
  graph: GrowthPathDependencyGraph,
): boolean {
  const remainingDependencies = new Map<
    string,
    number
  >();

  const dependents = new Map<
    string,
    string[]
  >();

  const pending: string[] = [];

  for (const [stepId, dependencyIds] of graph) {
    remainingDependencies.set(
      stepId,
      dependencyIds.length,
    );

    if (dependencyIds.length === 0) {
      pending.push(stepId);
    }

    for (const dependencyId of dependencyIds) {
      const existing = dependents.get(
        dependencyId,
      );

      if (existing === undefined) {
        dependents.set(
          dependencyId,
          [stepId],
        );
      } else {
        existing.push(stepId);
      }
    }
  }

  let processed = 0;

  /*
   * Use a cursor instead of Array.shift() to avoid
   * repeatedly moving the remaining queue elements.
   */

  for (
    let cursor = 0;
    cursor < pending.length;
    cursor += 1
  ) {
    const stepId = pending[cursor];

    processed += 1;

    const dependentIds =
      dependents.get(stepId) ?? [];

    for (const dependentId of dependentIds) {
      const remaining =
        remainingDependencies.get(dependentId);

      if (
        remaining === undefined ||
        remaining <= 0
      ) {
        dependencyIntegrityError(
          "Development path graph traversal is inconsistent.",
        );
      }

      const next = remaining - 1;

      remainingDependencies.set(
        dependentId,
        next,
      );

      if (next === 0) {
        pending.push(dependentId);
      }
    }
  }

  return processed !== graph.size;
}

/* =========================================================
   Authoritative stored dependency graph

   Membership is validated before graph construction.

   Every dependency must resolve within the same aggregate.
   Both active and archived steps participate in validation.
========================================================= */

export function getGrowthPathAggregateDependencyGraph(
  input: GrowthPathAggregateMembershipInput,
  expectation: GrowthPathAggregateMembershipExpectation,
): GrowthPathDependencyGraph {
  assertGrowthPathAggregateMembership(
    input,
    expectation,
  );

  const graph = buildDependencyGraph(input);

  assertDependencyReferences(graph);

  if (containsDependencyCycle(graph)) {
    dependencyIntegrityError(
      "Development path graph contains a circular dependency.",
    );
  }

  return graph;
}

/* =========================================================
   Stored dependency graph assertion
========================================================= */

export function assertGrowthPathAggregateDependencies(
  input: GrowthPathAggregateMembershipInput,
  expectation: GrowthPathAggregateMembershipExpectation,
): void {
  getGrowthPathAggregateDependencyGraph(
    input,
    expectation,
  );
}
