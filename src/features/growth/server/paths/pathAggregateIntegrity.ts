import "server-only";

import {
  getGrowthPathAggregateCapacity,
} from "./pathAggregateCapacity";

import {
  getGrowthPathAggregateOrdering,
} from "./pathAggregateOrdering";

import {
  getGrowthPathAggregateDependencyGraph,
} from "./pathAggregateDependencies";

import {
  getGrowthPathConsistentProgress,
} from "./pathAggregateProgress";

import type {
  GrowthPathAggregateMembershipExpectation,
} from "./pathAggregateMembership";

import type {
  GrowthPathAggregateDocuments,
  GrowthPathAggregateProjections,
} from "./pathAggregateContracts";

/* =========================================================
   Combined authoritative aggregate validation

   Each projection independently validates membership.

   Preserve deterministic validation precedence and
   never return partially validated aggregate projections.
========================================================= */

export function getGrowthPathAggregateProjections(
  documents: GrowthPathAggregateDocuments,
  expectation: GrowthPathAggregateMembershipExpectation,
): GrowthPathAggregateProjections {
  const capacity =
    getGrowthPathAggregateCapacity(
      documents,
      expectation,
    );

  const ordering =
    getGrowthPathAggregateOrdering(
      documents,
      expectation,
    );

  const dependencies =
    getGrowthPathAggregateDependencyGraph(
      documents,
      expectation,
    );

  const progress =
    getGrowthPathConsistentProgress(
      documents,
      expectation,
    );

  return {
    capacity,
    ordering,
    dependencies,
    progress,
  };
}

/* =========================================================
   Complete stored aggregate integrity assertion
========================================================= */

export function assertGrowthPathAggregateIntegrity(
  documents: GrowthPathAggregateDocuments,
  expectation: GrowthPathAggregateMembershipExpectation,
): void {
  getGrowthPathAggregateProjections(
    documents,
    expectation,
  );
}
