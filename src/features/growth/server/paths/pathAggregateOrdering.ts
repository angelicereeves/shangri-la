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
   Aggregate ordering contracts
========================================================= */

export interface GrowthPathAggregateOrderEntry {
  readonly stepId: string;
  readonly order: number;
}

export type GrowthPathAggregateOrdering =
  readonly GrowthPathAggregateOrderEntry[];

/* =========================================================
   Authoritative aggregate ordering
========================================================= */

export function getGrowthPathAggregateOrdering(
  input: GrowthPathAggregateMembershipInput,
  expectation: GrowthPathAggregateMembershipExpectation,
): GrowthPathAggregateOrdering {
  assertGrowthPathAggregateMembership(
    input,
    expectation,
  );

  const occupiedOrders = new Set<number>();

  const ordering:
    GrowthPathAggregateOrderEntry[] = [];

  for (
    let index = 0;
    index < input.steps.length;
    index += 1
  ) {
    const step = input.steps[index].entity;

    /*
     * Archived steps preserve historical order values,
     * but do not occupy active ordering positions.
     */

    if (step.archivedAt !== undefined) {
      continue;
    }

    if (occupiedOrders.has(step.order)) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Development path aggregate contains duplicate active step order values.",
      );
    }

    occupiedOrders.add(step.order);

    ordering.push({
      stepId: step.id,
      order: step.order,
    });
  }

  /*
   * Sort the independent projection without modifying
   * the authoritative collection or its entities.
   */

  ordering.sort((left, right) => {
    if (left.order < right.order) {
      return -1;
    }

    if (left.order > right.order) {
      return 1;
    }

    return 0;
  });

  return ordering;
}

/* =========================================================
   Stored aggregate ordering assertion
========================================================= */

export function assertGrowthPathAggregateOrdering(
  input: GrowthPathAggregateMembershipInput,
  expectation: GrowthPathAggregateMembershipExpectation,
): void {
  getGrowthPathAggregateOrdering(
    input,
    expectation,
  );
}
