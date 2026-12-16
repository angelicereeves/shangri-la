import "server-only";

import {
  GROWTH_PATH_LIMITS,
} from "@/config/growthPaths";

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
   Aggregate capacity contracts
========================================================= */

export interface GrowthPathAggregateCapacity {
  readonly activeSteps: number;
  readonly archivedSteps: number;
  readonly maximumSteps: number;
  readonly remainingCapacity: number;
}

/* =========================================================
   Authoritative aggregate capacity calculation
========================================================= */

export function getGrowthPathAggregateCapacity(
  input: GrowthPathAggregateMembershipInput,
  expectation: GrowthPathAggregateMembershipExpectation,
): GrowthPathAggregateCapacity {
  assertGrowthPathAggregateMembership(
    input,
    expectation,
  );

  let activeSteps = 0;
  let archivedSteps = 0;

  for (
    let index = 0;
    index < input.steps.length;
    index += 1
  ) {
    const step = input.steps[index].entity;

    if (step.archivedAt === undefined) {
      activeSteps += 1;
    } else {
      archivedSteps += 1;
    }
  }

  const maximumSteps =
    GROWTH_PATH_LIMITS.maximumSteps;

  if (activeSteps > maximumSteps) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Development path aggregate exceeds its maximum active step capacity.",
    );
  }

  return {
    activeSteps,
    archivedSteps,
    maximumSteps,
    remainingCapacity:
      maximumSteps - activeSteps,
  };
}

/* =========================================================
   Stored aggregate capacity assertion
========================================================= */

export function assertGrowthPathAggregateCapacity(
  input: GrowthPathAggregateMembershipInput,
  expectation: GrowthPathAggregateMembershipExpectation,
): void {
  getGrowthPathAggregateCapacity(
    input,
    expectation,
  );
}

/* =========================================================
   Requested additional capacity assertion
========================================================= */

export function assertGrowthPathAdditionalCapacity(
  input: GrowthPathAggregateMembershipInput,
  expectation: GrowthPathAggregateMembershipExpectation,
  additionalSteps: number,
): void {
  const capacity =
    getGrowthPathAggregateCapacity(
      input,
      expectation,
    );

  if (
    !Number.isSafeInteger(additionalSteps) ||
    additionalSteps < 0
  ) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Additional development path step capacity must be a nonnegative safe integer.",
    );
  }

  if (
    additionalSteps >
    capacity.remainingCapacity
  ) {
    throw new GrowthDomainError(
      "LIMIT_EXCEEDED",
      "Development path has insufficient active step capacity.",
    );
  }
}
