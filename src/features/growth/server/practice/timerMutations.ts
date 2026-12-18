import "server-only";

import { COLLECTIONS } from "@/config/database";

import type {
  GrowthPracticeTimer,
  GrowthPracticeSessionSnapshot,
} from "@/types/growth/practice";

import type {
  GrowthPracticeRequestFor,
} from "@/lib/validation/growth/practiceMutations";

import {
  growthPracticeTimerSchema,
} from "@/lib/validation/growth/practice";

import {
  createGrowthEntityMetadata,
} from "@/features/growth/persistence/entityMetadata";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  stageGrowthEntityCreation,
  stageGrowthEntityUpdate,
} from "../entityPersistence";

import type {
  GrowthPersistenceContext,
} from "../entityPersistence";

import type {
  GrowthEntityMutationResult,
} from "../executeEntityMutation";

import {
  getGrowthPracticeActivity,
  assertGrowthPracticeAssociations,
} from "./practicePersistence";

import {
  stageGrowthPracticeSessionCreation,
} from "./sessionMutations";

import {
  assertGrowthTimerAvailable,
  requireGrowthCurrentTimer,
} from "./timerPersistence";

import {
  pauseGrowthPracticeTimer,
  resumeGrowthPracticeTimer,
  calculateGrowthTimerFinishDuration,
} from "./timerLogic";

/* =========================================================
   Timer mutation contracts
========================================================= */

export type GrowthPracticeTimerOperation =
  | "practice.startTimer"
  | "practice.pauseTimer"
  | "practice.resumeTimer"
  | "practice.finishTimer"
  | "practice.discardTimer";

export type GrowthPracticeTimerRequest = {
  [Operation in GrowthPracticeTimerOperation]:
    GrowthPracticeRequestFor<Operation>;
}[GrowthPracticeTimerOperation];

export interface GrowthPracticeTimerIdentifiers {
  readonly timerId?: string;
  readonly sessionId?: string;
  readonly revisionId?: string;
}

/* =========================================================
   Start timer
========================================================= */

async function startTimer(
  context: GrowthPersistenceContext,
  request: GrowthPracticeRequestFor<
    "practice.startTimer"
  >,
  identifiers: GrowthPracticeTimerIdentifiers,
): Promise<GrowthEntityMutationResult> {
  if (identifiers.timerId === undefined) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Timer creation requires an instance identifier.",
    );
  }

  await assertGrowthTimerAvailable(context);

  await assertGrowthPracticeAssociations(
    context,
    request.payload,
  );

  const candidate: GrowthPracticeTimer = {
    ...getGrowthPracticeActivity(request.payload),

    ...createGrowthEntityMetadata({
      documentId: "current",
      userId: context.userId,
      timestamp: context.timestamp,
    }),

    id: "current",

    timerId: identifiers.timerId,

    startedAt: context.timestamp,

    status: "running",

    accumulatedDurationMs: 0,

    runningSince: context.timestamp,
  };

  const entity = stageGrowthEntityCreation(
    context,
    COLLECTIONS.GROWTH_PRACTICE_TIMERS,
    candidate,
    growthPracticeTimerSchema,
  );

  return {
    entityId: entity.timerId,
    version: entity.version,
    changed: true,
  };
}

/* =========================================================
   Pause and resume
========================================================= */

async function changeTimer(
  context: GrowthPersistenceContext,
  request:
    | GrowthPracticeRequestFor<"practice.pauseTimer">
    | GrowthPracticeRequestFor<"practice.resumeTimer">,
): Promise<GrowthEntityMutationResult> {
  const loaded =
    await requireGrowthCurrentTimer(
      context,
      request.payload,
    );

  const candidate =
    request.operationType === "practice.pauseTimer"
      ? pauseGrowthPracticeTimer(
          loaded.entity,
          context.timestamp,
        )
      : resumeGrowthPracticeTimer(
          loaded.entity,
          context.timestamp,
        );

  const result = stageGrowthEntityUpdate(
    context,
    loaded,
    candidate,
    request.payload.expectedVersion,
    growthPracticeTimerSchema,
  );

  return {
    entityId: result.entity.timerId,
    version: result.entity.version,
    changed: result.changed,
  };
}

/* =========================================================
   Finish timer and record session atomically
========================================================= */

async function finishTimer(
  context: GrowthPersistenceContext,
  request: GrowthPracticeRequestFor<
    "practice.finishTimer"
  >,
  identifiers: GrowthPracticeTimerIdentifiers,
): Promise<GrowthEntityMutationResult> {
  if (
    identifiers.sessionId === undefined ||
    identifiers.revisionId === undefined
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Timer completion requires session and revision identifiers.",
    );
  }

  const loaded =
    await requireGrowthCurrentTimer(
      context,
      request.payload,
    );

  const timer = loaded.entity;

  const durationMs =
    calculateGrowthTimerFinishDuration(
      timer,
      context.timestamp,
    );

  const snapshot: GrowthPracticeSessionSnapshot = {
    ...getGrowthPracticeActivity(timer),

    source: "timer",

    timerId: timer.timerId,

    startedAt: timer.startedAt,
    endedAt: context.timestamp,

    durationMs,

    status: "recorded",
  };

  if (request.payload.notes === null) {
    delete snapshot.notes;
  } else if (request.payload.notes !== undefined) {
    snapshot.notes = request.payload.notes;
  }

  if (request.payload.reflection === null) {
    delete snapshot.reflection;
  } else if (
    request.payload.reflection !== undefined
  ) {
    snapshot.reflection =
      request.payload.reflection;
  }

  /*
   * Associations were validated when the timer started.
   * Preserve those historical associations even if they
   * have subsequently been archived.
   */

  const session =
    stageGrowthPracticeSessionCreation(
      context,
      {
        sessionId: identifiers.sessionId,
        revisionId: identifiers.revisionId,
        operationId: request.operationId,
        snapshot,
      },
    );

  context.transaction.delete(
    loaded.reference,
  );

  return {
    entityId: session.id,
    version: session.version,
    changed: true,
  };
}

/* =========================================================
   Discard timer without recording a session
========================================================= */

async function discardTimer(
  context: GrowthPersistenceContext,
  request: GrowthPracticeRequestFor<
    "practice.discardTimer"
  >,
): Promise<GrowthEntityMutationResult> {
  const loaded =
    await requireGrowthCurrentTimer(
      context,
      request.payload,
    );

  context.transaction.delete(
    loaded.reference,
  );

  return {
    entityId: loaded.entity.timerId,
    version: loaded.entity.version,
    changed: true,
  };
}

/* =========================================================
   Timer mutation dispatch
========================================================= */

export async function executeGrowthPracticeTimerMutation(
  context: GrowthPersistenceContext,
  request: GrowthPracticeTimerRequest,
  identifiers: GrowthPracticeTimerIdentifiers,
): Promise<GrowthEntityMutationResult> {
  switch (request.operationType) {
    case "practice.startTimer":
      return startTimer(
        context,
        request,
        identifiers,
      );

    case "practice.pauseTimer":
    case "practice.resumeTimer":
      return changeTimer(
        context,
        request,
      );

    case "practice.finishTimer":
      return finishTimer(
        context,
        request,
        identifiers,
      );

    case "practice.discardTimer":
      return discardTimer(
        context,
        request,
      );
  }
}
