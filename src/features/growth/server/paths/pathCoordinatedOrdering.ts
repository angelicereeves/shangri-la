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
  GrowthPathAggregateMembershipInput,
  GrowthPathAggregateMembershipExpectation,
} from "./pathAggregateMembership";

import type {
  GrowthPathStep,
} from "@/types/growth/paths";

/* =========================================================
   Coordinated ordering contracts
========================================================= */

export interface GrowthPathOrderChange {
  readonly stepId: string;
  readonly previousOrder: number;
  readonly resultingOrder: number;
}

export interface GrowthPathCoordinatedReorderPlan {
  readonly stepId: string;
  readonly previousOrder: number;
  readonly resultingOrder: number;
  readonly changed: boolean;
  readonly changes: readonly GrowthPathOrderChange[];
}

export interface GrowthPathCoordinatedRestorationPlan {
  readonly stepId: string;
  readonly restorationOrder: number;
  readonly changes: readonly GrowthPathOrderChange[];
}

/* =========================================================
   Target resolution
========================================================= */

function resolveTarget(
  input: GrowthPathAggregateMembershipInput,
  stepId: string,
): GrowthPathStep {
  if (!growthEntityIdSchema.safeParse(stepId).success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid development path step identifier.",
    );
  }

  for (const loaded of input.steps) {
    if (loaded.entity.id === stepId) {
      return loaded.entity;
    }
  }

  throw new GrowthDomainError(
    "NOT_FOUND",
    "Development path step was not found.",
  );
}

/* =========================================================
   Coordinated step reordering
========================================================= */

export function planGrowthPathCoordinatedReorder(
  input: GrowthPathAggregateMembershipInput,
  expectation: GrowthPathAggregateMembershipExpectation,
  stepId: string,
  requestedOrder: number,
): GrowthPathCoordinatedReorderPlan {
  const ordering = getGrowthPathAggregateOrdering(
    input,
    expectation,
  );

  if (!growthOrderSchema.safeParse(requestedOrder).success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid development path step order.",
    );
  }

  const target = resolveTarget(input, stepId);

  if (target.archivedAt !== undefined) {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "Archived development path steps cannot be reordered.",
    );
  }

  const previousOrder = target.order;

  if (previousOrder === requestedOrder) {
    return {
      stepId,
      previousOrder,
      resultingOrder: previousOrder,
      changed: false,
      changes: [],
    };
  }

  const resultingOrder =
    requestedOrder === 0 ? 0 : requestedOrder;

  const changes: GrowthPathOrderChange[] = [];

  const occupied = ordering.some(
    (entry) => entry.order === resultingOrder,
  );

  if (occupied) {
    if (previousOrder < resultingOrder) {
      let availableOrder = previousOrder;

      for (const entry of ordering) {
        if (
          entry.order > previousOrder &&
          entry.order <= resultingOrder
        ) {
          changes.push({
            stepId: entry.stepId,
            previousOrder: entry.order,
            resultingOrder: availableOrder,
          });

          availableOrder = entry.order;
        }
      }
    } else {
      let availableOrder = previousOrder;

      for (
        let index = ordering.length - 1;
        index >= 0;
        index -= 1
      ) {
        const entry = ordering[index];

        if (
          entry.order < previousOrder &&
          entry.order >= resultingOrder
        ) {
          changes.push({
            stepId: entry.stepId,
            previousOrder: entry.order,
            resultingOrder: availableOrder,
          });

          availableOrder = entry.order;
        }
      }
    }
  }

  changes.push({
    stepId,
    previousOrder,
    resultingOrder,
  });

  return {
    stepId,
    previousOrder,
    resultingOrder,
    changed: true,
    changes,
  };
}

/* =========================================================
   Coordinated historical step restoration
========================================================= */

export function planGrowthPathCoordinatedRestoration(
  input: GrowthPathAggregateMembershipInput,
  expectation: GrowthPathAggregateMembershipExpectation,
  stepId: string,
): GrowthPathCoordinatedRestorationPlan {
  const ordering = getGrowthPathAggregateOrdering(
    input,
    expectation,
  );

  const target = resolveTarget(input, stepId);

  if (target.archivedAt === undefined) {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "Development path step is not archived.",
    );
  }

  const restorationOrder = target.order;

  const changes: GrowthPathOrderChange[] = [];

  let occupiedOrder = restorationOrder;

  for (const entry of ordering) {
    if (entry.order < occupiedOrder) {
      continue;
    }

    if (entry.order > occupiedOrder) {
      break;
    }

    if (occupiedOrder === Number.MAX_SAFE_INTEGER) {
      throw new GrowthDomainError(
        "LIMIT_EXCEEDED",
        "Development path restoration order is exhausted.",
      );
    }

    changes.push({
      stepId: entry.stepId,
      previousOrder: entry.order,
      resultingOrder: entry.order + 1,
    });

    occupiedOrder += 1;
  }

  /*
   * Move the highest occupied sibling first.
   * The restoration target retains its historical order.
   */

  changes.reverse();

  return {
    stepId,
    restorationOrder,
    changes,
  };
}
