import "server-only";

import {
  GROWTH_PATH_LIMITS,
} from "@/config/growthPaths";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  calculateGrowthPathProgress,
} from "@/lib/validation/growth/pathProgress";

import {
  getGrowthPathStepContribution,
} from "@/lib/validation/growth/pathEventTransitions";

import {
  assertGrowthPathAggregateMembership,
} from "./pathAggregateMembership";

import type {
  GrowthPathProgress,
} from "@/types/growth/paths";

import type {
  GrowthPathAggregateMembershipInput,
  GrowthPathAggregateMembershipExpectation,
} from "./pathAggregateMembership";

/* =========================================================
   Aggregate progress projection contracts
========================================================= */

export type GrowthPathAggregateProgress =
  Readonly<GrowthPathProgress>;

/* =========================================================
   Aggregate progress integrity errors
========================================================= */

function progressIntegrityError(
  message: string,
): never {
  throw new GrowthDomainError(
    "INTEGRITY_ERROR",
    message,
  );
}

/* =========================================================
   Authoritative aggregate progress projection

   Stored parent counters are deliberately excluded
   from the calculation.

   Archived steps contribute neither to the total
   step count nor to the completed step count.

   Membership is validated before any contribution
   is calculated.
========================================================= */

export function getGrowthPathAggregateProgress(
  input: GrowthPathAggregateMembershipInput,
  expectation: GrowthPathAggregateMembershipExpectation,
): GrowthPathAggregateProgress {
  assertGrowthPathAggregateMembership(
    input,
    expectation,
  );

  let totalSteps = 0;
  let completedSteps = 0;

  for (
    let index = 0;
    index < input.steps.length;
    index += 1
  ) {
    const contribution =
      getGrowthPathStepContribution(
        input.steps[index].entity,
      );

    totalSteps += contribution.totalSteps;
    completedSteps += contribution.completedSteps;
  }

  /*
   * Stored aggregate overflow is an integrity
   * failure rather than a candidate capacity error.
   */

  if (
    !Number.isSafeInteger(totalSteps) ||
    !Number.isSafeInteger(completedSteps) ||
    totalSteps < 0 ||
    completedSteps < 0 ||
    completedSteps > totalSteps ||
    totalSteps > GROWTH_PATH_LIMITS.maximumSteps
  ) {
    progressIntegrityError(
      "Development path aggregate contains invalid progress counts.",
    );
  }

  const progressBasisPoints =
    calculateGrowthPathProgress(
      completedSteps,
      totalSteps,
    );

  return {
    totalSteps,
    completedSteps,
    progressBasisPoints,
  };
}

/* =========================================================
   Stored aggregate progress consistency

   A mathematically valid parent projection is not
   necessarily consistent with its stored steps.

   Never silently repair inconsistent parent counters
   during an unrelated mutation.
========================================================= */

export function getGrowthPathConsistentProgress(
  input: GrowthPathAggregateMembershipInput,
  expectation: GrowthPathAggregateMembershipExpectation,
): GrowthPathAggregateProgress {
  const projected =
    getGrowthPathAggregateProgress(
      input,
      expectation,
    );

  const stored = input.path.entity;

  if (
    stored.totalSteps !== projected.totalSteps
  ) {
    progressIntegrityError(
      "Development path stored total step count is inconsistent with its aggregate.",
    );
  }

  if (
    stored.completedSteps !==
    projected.completedSteps
  ) {
    progressIntegrityError(
      "Development path stored completed step count is inconsistent with its aggregate.",
    );
  }

  if (
    stored.progressBasisPoints !==
    projected.progressBasisPoints
  ) {
    progressIntegrityError(
      "Development path stored progress is inconsistent with its aggregate.",
    );
  }

  return projected;
}

/* =========================================================
   Stored aggregate progress assertion
========================================================= */

export function assertGrowthPathAggregateProgress(
  input: GrowthPathAggregateMembershipInput,
  expectation: GrowthPathAggregateMembershipExpectation,
): void {
  getGrowthPathConsistentProgress(
    input,
    expectation,
  );
}
