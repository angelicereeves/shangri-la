import "server-only";

import {
  GROWTH_PATH_LIMITS,
} from "@/config/growthPaths";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  growthEntityIdSchema,
} from "@/lib/validation/growth/primitives";

import {
  growthPathStepSchema,
} from "@/lib/validation/growth/paths";

import {
  calculateGrowthPathProgress,
} from "@/lib/validation/growth/pathProgress";

import {
  getGrowthPathStepContribution,
} from "@/lib/validation/growth/pathEventTransitions";

import {
  assertGrowthPathCandidateStructure,
} from "./pathMutationStructure";

import {
  getGrowthPathConsistentProgress,
} from "./pathAggregateProgress";

import type {
  GrowthPathAggregateProgress,
} from "./pathAggregateProgress";

import type {
  GrowthPathAggregateMembershipInput,
  GrowthPathAggregateMembershipExpectation,
} from "./pathAggregateMembership";

import type {
  GrowthPathStep,
} from "@/types/growth/paths";

/* =========================================================
   Candidate progress resolution contracts
========================================================= */

export interface GrowthPathProgressResolution {
  readonly previous: GrowthPathAggregateProgress;

  readonly resulting: GrowthPathAggregateProgress;

  readonly changed: boolean;
}

/* =========================================================
   Candidate validation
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

function parseCandidateStep(
  candidate: GrowthPathStep,
): GrowthPathStep {
  assertGrowthPathCandidateStructure(
    candidate,
  );

  const parsed =
    growthPathStepSchema.safeParse(candidate);

  if (!parsed.success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid development path step progress candidate.",
    );
  }

  return parsed.data;
}

function assertCandidateMembership(
  candidate: GrowthPathStep,
  expectation: GrowthPathAggregateMembershipExpectation,
  stepId: string,
): void {
  if (
    candidate.id !== stepId ||
    candidate.userId !== expectation.userId ||
    candidate.pathId !== expectation.pathId
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Development path progress candidate belongs to an unexpected aggregate.",
    );
  }
}

/* =========================================================
   Progress contribution reconciliation
========================================================= */

function resolveProgressContribution(
  previous: GrowthPathAggregateProgress,
  previousStep: GrowthPathStep | undefined,
  resultingStep: GrowthPathStep,
): GrowthPathProgressResolution {
  const previousContribution =
    previousStep === undefined
      ? {
          totalSteps: 0,
          completedSteps: 0,
        }
      : getGrowthPathStepContribution(
          previousStep,
        );

  const resultingContribution =
    getGrowthPathStepContribution(
      resultingStep,
    );

  const totalSteps =
    previous.totalSteps -
    previousContribution.totalSteps +
    resultingContribution.totalSteps;

  const completedSteps =
    previous.completedSteps -
    previousContribution.completedSteps +
    resultingContribution.completedSteps;

  if (
    !Number.isSafeInteger(totalSteps) ||
    !Number.isSafeInteger(completedSteps) ||
    totalSteps < 0 ||
    completedSteps < 0 ||
    completedSteps > totalSteps
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Development path candidate progress counts are inconsistent.",
    );
  }

  if (
    totalSteps > GROWTH_PATH_LIMITS.maximumSteps
  ) {
    throw new GrowthDomainError(
      "LIMIT_EXCEEDED",
      "Development path has insufficient active step capacity.",
    );
  }

  const resulting: GrowthPathAggregateProgress = {
    totalSteps,

    completedSteps,

    progressBasisPoints:
      calculateGrowthPathProgress(
        completedSteps,
        totalSteps,
      ),
  };

  const changed =
    previous.totalSteps !==
      resulting.totalSteps ||
    previous.completedSteps !==
      resulting.completedSteps ||
    previous.progressBasisPoints !==
      resulting.progressBasisPoints;

  return {
    previous: {
      ...previous,
    },

    resulting,

    changed,
  };
}

/* =========================================================
   New step progress resolution
========================================================= */

export function resolveGrowthPathStepCreationProgress(
  input: GrowthPathAggregateMembershipInput,
  expectation: GrowthPathAggregateMembershipExpectation,
  stepId: string,
  candidate: GrowthPathStep,
): GrowthPathProgressResolution {
  const previous =
    getGrowthPathConsistentProgress(
      input,
      expectation,
    );

  assertValidStepIdentifier(stepId);

  for (
    let index = 0;
    index < input.steps.length;
    index += 1
  ) {
    if (
      input.steps[index].entity.id === stepId
    ) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "The allocated development path step identifier is already in use.",
      );
    }
  }

  const resultingStep =
    parseCandidateStep(candidate);

  assertCandidateMembership(
    resultingStep,
    expectation,
    stepId,
  );

  if (
    resultingStep.status !== "not-started" ||
    resultingStep.archivedAt !== undefined ||
    resultingStep.completedAt !== undefined
  ) {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "A new development path step must begin active and not started.",
    );
  }

  return resolveProgressContribution(
    previous,
    undefined,
    resultingStep,
  );
}

/* =========================================================
   Existing step progress resolution
========================================================= */

export function resolveGrowthPathStepMutationProgress(
  input: GrowthPathAggregateMembershipInput,
  expectation: GrowthPathAggregateMembershipExpectation,
  stepId: string,
  candidate: GrowthPathStep,
): GrowthPathProgressResolution {
  const previous =
    getGrowthPathConsistentProgress(
      input,
      expectation,
    );

  assertValidStepIdentifier(stepId);

  let previousStep:
    GrowthPathStep | undefined;

  for (
    let index = 0;
    index < input.steps.length;
    index += 1
  ) {
    const step = input.steps[index].entity;

    if (step.id === stepId) {
      previousStep = step;
      break;
    }
  }

  if (previousStep === undefined) {
    throw new GrowthDomainError(
      "NOT_FOUND",
      "Development path step was not found.",
    );
  }

  const resultingStep =
    parseCandidateStep(candidate);

  assertCandidateMembership(
    resultingStep,
    expectation,
    stepId,
  );

  return resolveProgressContribution(
    previous,
    previousStep,
    resultingStep,
  );
}
