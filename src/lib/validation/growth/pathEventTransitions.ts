import type {
  GrowthPathEvent,
  GrowthPathProgressSnapshot,
  GrowthPathStepSnapshot,
} from "@/types/growth/paths";

import type {
  GrowthPathStatus,
} from "@/types/growth/lifecycle";

import {
  GROWTH_PATH_LIMITS,
} from "@/config/growthPaths";

import {
  calculateGrowthPathProgress,
} from "./pathProgress";

/* =========================================================
   Explicit path lifecycle transitions
========================================================= */

const allowedPathTransitions = {
  planned: [
    "active",
    "abandoned",
  ],

  active: [
    "paused",
    "completed",
    "abandoned",
  ],

  paused: [
    "active",
    "abandoned",
  ],

  completed: [
    "active",
  ],

  abandoned: [
    "active",
  ],
} as const satisfies Record<
  GrowthPathStatus,
  readonly GrowthPathStatus[]
>;

export function isAllowedGrowthPathStatusTransition(
  previous: GrowthPathStatus,
  resulting: GrowthPathStatus,
): boolean {
  const allowed: readonly GrowthPathStatus[] =
    allowedPathTransitions[previous];

  return allowed.includes(resulting);
}

/* =========================================================
   Snapshot comparison primitives
========================================================= */

export function hasEqualGrowthPathProgress(
  previous: GrowthPathProgressSnapshot,
  resulting: GrowthPathProgressSnapshot,
): boolean {
  return (
    previous.totalSteps === resulting.totalSteps &&
    previous.completedSteps === resulting.completedSteps &&
    previous.progressBasisPoints ===
      resulting.progressBasisPoints
  );
}

export function hasEqualGrowthPathLifecycle(
  previous: GrowthPathProgressSnapshot,
  resulting: GrowthPathProgressSnapshot,
): boolean {
  return (
    previous.status === resulting.status &&
    previous.startedAt === resulting.startedAt &&
    previous.completedAt === resulting.completedAt &&
    previous.archivedAt === resulting.archivedAt
  );
}

export function hasEqualGrowthPathSnapshots(
  previous: GrowthPathProgressSnapshot,
  resulting: GrowthPathProgressSnapshot,
): boolean {
  return (
    hasEqualGrowthPathProgress(previous, resulting) &&
    hasEqualGrowthPathLifecycle(previous, resulting)
  );
}

export function hasEqualGrowthPathDependencies(
  previous: readonly string[],
  resulting: readonly string[],
): boolean {
  if (previous.length !== resulting.length) {
    return false;
  }

  const previousIds = new Set(previous);
  const resultingIds = new Set(resulting);

  return (
    previousIds.size === previous.length &&
    resultingIds.size === resulting.length &&
    resulting.every((id) => previousIds.has(id))
  );
}

export function hasEqualGrowthPathStepSnapshots(
  previous: GrowthPathStepSnapshot,
  resulting: GrowthPathStepSnapshot,
): boolean {
  return (
    previous.status === resulting.status &&
    previous.order === resulting.order &&
    previous.completedAt === resulting.completedAt &&
    previous.archivedAt === resulting.archivedAt &&
    hasEqualGrowthPathDependencies(
      previous.dependencyIds,
      resulting.dependencyIds,
    )
  );
}

/* =========================================================
   Path status transition integrity
========================================================= */

type GrowthPathStatusTransitionInput = {
  previous: GrowthPathProgressSnapshot;

  resulting: GrowthPathProgressSnapshot;

  occurredAt: string;
};

export function hasValidGrowthPathStatusTransition({
  previous,
  resulting,
  occurredAt,
}: GrowthPathStatusTransitionInput): boolean {
  if (
    previous.archivedAt !== undefined ||
    resulting.archivedAt !== undefined ||
    !hasEqualGrowthPathProgress(previous, resulting) ||
    !isAllowedGrowthPathStatusTransition(
      previous.status,
      resulting.status,
    )
  ) {
    return false;
  }

  const expectedStartedAt =
    resulting.status === "active"
      ? previous.startedAt ?? occurredAt
      : previous.startedAt;

  if (resulting.startedAt !== expectedStartedAt) {
    return false;
  }

  const expectedCompletedAt =
    resulting.status === "completed"
      ? occurredAt
      : undefined;

  if (resulting.completedAt !== expectedCompletedAt) {
    return false;
  }

  if (resulting.status === "completed") {
    return (
      resulting.totalSteps > 0 &&
      resulting.completedSteps === resulting.totalSteps &&
      resulting.progressBasisPoints ===
        GROWTH_PATH_LIMITS.maximumProgressBasisPoints &&
      resulting.startedAt !== undefined &&
      resulting.startedAt <= occurredAt
    );
  }

  return true;
}

/* =========================================================
   Path archive transition integrity
========================================================= */

export function hasValidGrowthPathArchiveTransition({
  previous,
  resulting,
  occurredAt,
}: GrowthPathStatusTransitionInput): boolean {
  return (
    previous.archivedAt === undefined &&
    resulting.archivedAt === occurredAt &&
    hasEqualGrowthPathProgress(previous, resulting) &&
    previous.status === resulting.status &&
    previous.startedAt === resulting.startedAt &&
    previous.completedAt === resulting.completedAt
  );
}

/* =========================================================
   Path restore transition integrity
========================================================= */

export function hasValidGrowthPathRestoreTransition({
  previous,
  resulting,
  occurredAt,
}: GrowthPathStatusTransitionInput): boolean {
  return (
    previous.archivedAt !== undefined &&
    previous.archivedAt <= occurredAt &&
    resulting.archivedAt === undefined &&
    hasEqualGrowthPathProgress(previous, resulting) &&
    previous.status === resulting.status &&
    previous.startedAt === resulting.startedAt &&
    previous.completedAt === resulting.completedAt
  );
}

/* =========================================================
   Path lifecycle event validation
========================================================= */

export function hasValidGrowthPathLifecycleEvent(
  event: Extract<
    GrowthPathEvent,
    {
      type:
        | "status-changed"
        | "path-archived"
        | "path-restored";
    }
  >,
): boolean {
  switch (event.type) {
    case "status-changed":
      return hasValidGrowthPathStatusTransition(event);

    case "path-archived":
      return hasValidGrowthPathArchiveTransition(event);

    case "path-restored":
      return hasValidGrowthPathRestoreTransition(event);
  }
}

/* =========================================================
   Step lifecycle transitions
========================================================= */

const allowedStepTransitions = {
  "not-started": [
    "in-progress",
    "completed",
  ],

  "in-progress": [
    "not-started",
    "completed",
  ],

  completed: [
    "not-started",
    "in-progress",
  ],
} as const satisfies Record<
  GrowthPathStepSnapshot["status"],
  readonly GrowthPathStepSnapshot["status"][]
>;

export function isAllowedGrowthPathStepStatusTransition(
  previous: GrowthPathStepSnapshot["status"],
  resulting: GrowthPathStepSnapshot["status"],
): boolean {
  const allowed:
    readonly GrowthPathStepSnapshot["status"][] =
      allowedStepTransitions[previous];

  return allowed.includes(resulting);
}

/* =========================================================
   Step contribution to path progress
========================================================= */

export function getGrowthPathStepContribution(
  snapshot: GrowthPathStepSnapshot,
): {
  totalSteps: number;
  completedSteps: number;
} {
  if (snapshot.archivedAt !== undefined) {
    return {
      totalSteps: 0,
      completedSteps: 0,
    };
  }

  return {
    totalSteps: 1,

    completedSteps:
      snapshot.status === "completed" ? 1 : 0,
  };
}

/* =========================================================
   Step event progress reconciliation
========================================================= */

type GrowthPathStepEvent = Extract<
  GrowthPathEvent,
  { stepId: string }
>;

export function hasValidGrowthPathStepProgressDelta(
  event: GrowthPathStepEvent,
): boolean {
  const previousContribution =
    event.previousStep === undefined
      ? {
          totalSteps: 0,
          completedSteps: 0,
        }
      : getGrowthPathStepContribution(
          event.previousStep,
        );

  const resultingContribution =
    getGrowthPathStepContribution(
      event.resultingStep,
    );

  const previousIncompleteSteps =
    event.previous.totalSteps -
    event.previous.completedSteps;

  const previousIncompleteContribution =
    previousContribution.totalSteps -
    previousContribution.completedSteps;

  if (
    previousContribution.totalSteps >
      event.previous.totalSteps ||
    previousContribution.completedSteps >
      event.previous.completedSteps ||
    previousIncompleteContribution >
      previousIncompleteSteps
  ) {
    return false;
  }

  const expectedTotalSteps =
    event.previous.totalSteps -
    previousContribution.totalSteps +
    resultingContribution.totalSteps;

  const expectedCompletedSteps =
    event.previous.completedSteps -
    previousContribution.completedSteps +
    resultingContribution.completedSteps;

  if (
    !Number.isSafeInteger(expectedTotalSteps) ||
    !Number.isSafeInteger(expectedCompletedSteps) ||
    expectedTotalSteps < 0 ||
    expectedTotalSteps >
      GROWTH_PATH_LIMITS.maximumSteps ||
    expectedCompletedSteps < 0 ||
    expectedCompletedSteps > expectedTotalSteps
  ) {
    return false;
  }

  const expectedProgressBasisPoints =
    calculateGrowthPathProgress(
      expectedCompletedSteps,
      expectedTotalSteps,
    );

  return (
    event.resulting.totalSteps ===
      expectedTotalSteps &&
    event.resulting.completedSteps ===
      expectedCompletedSteps &&
    event.resulting.progressBasisPoints ===
      expectedProgressBasisPoints
  );
}

/* =========================================================
   Shared step event integrity
========================================================= */

function hasValidGrowthPathStepEventContext(
  event: GrowthPathStepEvent,
): boolean {
  if (
    event.previous.archivedAt !== undefined ||
    event.resulting.archivedAt !== undefined ||
    !hasEqualGrowthPathLifecycle(
      event.previous,
      event.resulting,
    ) ||
    !hasValidGrowthPathStepProgressDelta(event)
  ) {
    return false;
  }

  if (
    event.previous.status === "completed" ||
    event.previous.status === "abandoned"
  ) {
    return false;
  }

  if (
    event.resulting.status === "planned" &&
    (
      event.resultingStep.status !== "not-started" ||
      (
        event.previousStep !== undefined &&
        event.previousStep.status !== "not-started"
      )
    )
  ) {
    return false;
  }

  return true;
}

/* =========================================================
   Step creation transition
========================================================= */

function hasValidGrowthPathStepCreation(
  event: Extract<
    GrowthPathEvent,
    { type: "step-created" }
  >,
): boolean {
  return (
    event.resultingStep.status === "not-started" &&
    event.resultingStep.completedAt === undefined &&
    event.resultingStep.archivedAt === undefined
  );
}

/* =========================================================
   Step status transition
========================================================= */

type GrowthPathExistingStepEvent = Extract<
  GrowthPathEvent,
  { previousStep: GrowthPathStepSnapshot }
>;

function hasValidGrowthPathStepStatusChange(
  event: GrowthPathExistingStepEvent,
): boolean {
  const previous = event.previousStep;
  const resulting = event.resultingStep;

  if (
    event.previous.status !== "active" ||
    previous.archivedAt !== undefined ||
    resulting.archivedAt !== undefined ||
    !isAllowedGrowthPathStepStatusTransition(
      previous.status,
      resulting.status,
    ) ||
    previous.order !== resulting.order ||
    !hasEqualGrowthPathDependencies(
      previous.dependencyIds,
      resulting.dependencyIds,
    )
  ) {
    return false;
  }

  const expectedCompletedAt =
    resulting.status === "completed"
      ? event.occurredAt
      : undefined;

  return (
    resulting.completedAt === expectedCompletedAt
  );
}

/* =========================================================
   Step archive transition
========================================================= */

function hasValidGrowthPathStepArchive(
  event: GrowthPathExistingStepEvent,
): boolean {
  const previous = event.previousStep;
  const resulting = event.resultingStep;

  return (
    previous.archivedAt === undefined &&
    resulting.archivedAt === event.occurredAt &&
    previous.status === resulting.status &&
    previous.order === resulting.order &&
    previous.completedAt === resulting.completedAt &&
    hasEqualGrowthPathDependencies(
      previous.dependencyIds,
      resulting.dependencyIds,
    )
  );
}

/* =========================================================
   Step restore transition
========================================================= */

function hasValidGrowthPathStepRestore(
  event: GrowthPathExistingStepEvent,
): boolean {
  const previous = event.previousStep;
  const resulting = event.resultingStep;

  return (
    previous.archivedAt !== undefined &&
    previous.archivedAt <= event.occurredAt &&
    resulting.archivedAt === undefined &&
    previous.status === resulting.status &&
    previous.order === resulting.order &&
    previous.completedAt === resulting.completedAt &&
    hasEqualGrowthPathDependencies(
      previous.dependencyIds,
      resulting.dependencyIds,
    )
  );
}

/* =========================================================
   Step ordering transition
========================================================= */

function hasValidGrowthPathStepReorder(
  event: GrowthPathExistingStepEvent,
): boolean {
  const previous = event.previousStep;
  const resulting = event.resultingStep;

  return (
    previous.archivedAt === undefined &&
    resulting.archivedAt === undefined &&
    previous.order !== resulting.order &&
    previous.status === resulting.status &&
    previous.completedAt === resulting.completedAt &&
    hasEqualGrowthPathDependencies(
      previous.dependencyIds,
      resulting.dependencyIds,
    )
  );
}

/* =========================================================
   Step dependency transition
========================================================= */

function hasValidGrowthPathStepDependencyChange(
  event: GrowthPathExistingStepEvent,
): boolean {
  const previous = event.previousStep;
  const resulting = event.resultingStep;

  return (
    previous.archivedAt === undefined &&
    resulting.archivedAt === undefined &&
    previous.status === resulting.status &&
    previous.order === resulting.order &&
    previous.completedAt === resulting.completedAt &&
    !hasEqualGrowthPathDependencies(
      previous.dependencyIds,
      resulting.dependencyIds,
    ) &&
    !resulting.dependencyIds.includes(event.stepId)
  );
}

/* =========================================================
   Step event dispatcher
========================================================= */

export function hasValidGrowthPathStepEvent(
  event: GrowthPathStepEvent,
): boolean {
  if (!hasValidGrowthPathStepEventContext(event)) {
    return false;
  }

  switch (event.type) {
    case "step-created":
      return hasValidGrowthPathStepCreation(event);

    case "step-status-changed":
      return hasValidGrowthPathStepStatusChange(event);

    case "step-archived":
      return hasValidGrowthPathStepArchive(event);

    case "step-restored":
      return hasValidGrowthPathStepRestore(event);

    case "step-reordered":
      return hasValidGrowthPathStepReorder(event);

    case "step-dependencies-changed":
      return hasValidGrowthPathStepDependencyChange(
        event,
      );
  }
}
