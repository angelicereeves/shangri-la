import "server-only";

import {
  growthEntityIdSchema,
  growthOrderSchema,
} from "@/lib/validation/growth/primitives";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  getGrowthPathAggregateOrdering,
} from "./pathAggregateOrdering";

import type {
  GrowthPathAggregateOrdering,
} from "./pathAggregateOrdering";

import type {
  GrowthPathAggregateMembershipInput,
  GrowthPathAggregateMembershipExpectation,
} from "./pathAggregateMembership";

import type {
  GrowthPathStep,
} from "@/types/growth/paths";

/* =========================================================
   Ordering resolution contracts
========================================================= */

export interface GrowthPathStepReorderResolution {
  readonly previousOrder: number;
  readonly resultingOrder: number;
  readonly changed: boolean;
}

/* =========================================================
   Target resolution
========================================================= */

function resolveTargetStep(
  input: GrowthPathAggregateMembershipInput,
  stepId: string,
): GrowthPathStep {
  if (!growthEntityIdSchema.safeParse(stepId).success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid development path step identifier.",
    );
  }

  for (
    let index = 0;
    index < input.steps.length;
    index += 1
  ) {
    const step = input.steps[index].entity;

    if (step.id === stepId) {
      return step;
    }
  }

  throw new GrowthDomainError(
    "NOT_FOUND",
    "Development path step was not found.",
  );
}

/* =========================================================
   Ordering position availability
========================================================= */

function assertOrderAvailable(
  ordering: GrowthPathAggregateOrdering,
  order: number,
  excludedStepId: string,
): void {
  for (const entry of ordering) {
    if (
      entry.stepId !== excludedStepId &&
      entry.order === order
    ) {
      throw new GrowthDomainError(
        "INVALID_TRANSITION",
        "Development path step order is already occupied.",
      );
    }
  }
}

/* =========================================================
   Server-assigned step creation order
========================================================= */

export function resolveGrowthPathStepCreationOrder(
  input: GrowthPathAggregateMembershipInput,
  expectation: GrowthPathAggregateMembershipExpectation,
): number {
  const ordering =
    getGrowthPathAggregateOrdering(
      input,
      expectation,
    );

  if (ordering.length === 0) {
    return 0;
  }

  const highestOrder =
    ordering[ordering.length - 1].order;

  if (highestOrder === Number.MAX_SAFE_INTEGER) {
    throw new GrowthDomainError(
      "LIMIT_EXCEEDED",
      "Development path append order is exhausted.",
    );
  }

  return highestOrder + 1;
}

/* =========================================================
   Existing step reorder resolution
========================================================= */

export function resolveGrowthPathStepReorder(
  input: GrowthPathAggregateMembershipInput,
  expectation: GrowthPathAggregateMembershipExpectation,
  stepId: string,
  requestedOrder: number,
): GrowthPathStepReorderResolution {
  const ordering =
    getGrowthPathAggregateOrdering(
      input,
      expectation,
    );

  if (
    !growthOrderSchema.safeParse(requestedOrder).success
  ) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid development path step order.",
    );
  }

  const step = resolveTargetStep(
    input,
    stepId,
  );

  if (step.archivedAt !== undefined) {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "Archived development path steps cannot be reordered.",
    );
  }

  assertOrderAvailable(
    ordering,
    requestedOrder,
    step.id,
  );

  const changed =
    step.order !== requestedOrder;

  return {
    previousOrder: step.order,

    resultingOrder:
      changed ? requestedOrder : step.order,

    changed,
  };
}

/* =========================================================
   Historical step restoration order
========================================================= */

export function resolveGrowthPathStepRestorationOrder(
  input: GrowthPathAggregateMembershipInput,
  expectation: GrowthPathAggregateMembershipExpectation,
  stepId: string,
): number {
  const ordering =
    getGrowthPathAggregateOrdering(
      input,
      expectation,
    );

  const step = resolveTargetStep(
    input,
    stepId,
  );

  if (step.archivedAt === undefined) {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "Development path step is not archived.",
    );
  }

  assertOrderAvailable(
    ordering,
    step.order,
    step.id,
  );

  return step.order;
}
