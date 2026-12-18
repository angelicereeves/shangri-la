import "server-only";

import { COLLECTIONS } from "@/config/database";

import type {
  GrowthPracticeSession,
  GrowthPracticeSessionSnapshot,
} from "@/types/growth/practice";

import type {
  GrowthPracticeRequestFor,
} from "@/lib/validation/growth/practiceMutations";

import {
  growthPracticeSessionSchema,
} from "@/lib/validation/growth/practice";

import {
  createGrowthEntityMetadata,
} from "@/features/growth/persistence/entityMetadata";

import {
  createGrowthInitialRevisionMetadata,
  createGrowthSubsequentRevisionMetadata,
  createGrowthRevisionPointer,
} from "@/features/growth/persistence/revisionMetadata";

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
  getGrowthPracticeSessionSnapshot,
  assertGrowthPracticeAssociations,
  assertGrowthPracticeSessionTime,
  loadGrowthPracticeSession,
  loadGrowthPracticeSessionRevision,
  stageGrowthPracticeSessionRevision,
} from "./practicePersistence";

import {
  applyGrowthPracticeSessionChanges,
  voidGrowthPracticeSession,
  restoreGrowthPracticeSession,
} from "./practiceSessionLogic";

/* =========================================================
   Session mutation contracts
========================================================= */

export type GrowthPracticeSessionOperation =
  | "practice.recordSession"
  | "practice.correctSession"
  | "practice.voidSession"
  | "practice.restoreSession";

export type GrowthPracticeSessionRequest = {
  [Operation in GrowthPracticeSessionOperation]:
    GrowthPracticeRequestFor<Operation>;
}[GrowthPracticeSessionOperation];

export interface GrowthPracticeSessionIdentifiers {
  readonly sessionId?: string;
  readonly revisionId: string;
}

/* =========================================================
   Shared session creation

   All association reads must be completed by the caller
   before invoking this function.
========================================================= */

export function stageGrowthPracticeSessionCreation(
  context: GrowthPersistenceContext,
  input: {
    readonly sessionId: string;
    readonly revisionId: string;
    readonly operationId: string;
    readonly snapshot: GrowthPracticeSessionSnapshot;
  },
): GrowthPracticeSession {
  const snapshot =
    getGrowthPracticeSessionSnapshot(input.snapshot);

  if (snapshot.status !== "recorded") {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "New practice sessions must be recorded.",
    );
  }

  assertGrowthPracticeSessionTime(
    snapshot,
    context.timestamp,
  );

  const revision =
    createGrowthInitialRevisionMetadata({
      documentId: input.revisionId,
      userId: context.userId,
      entityType: "practice-session",
      entityId: input.sessionId,
      operationId: input.operationId,
      recordedAt: context.timestamp,
      action: "created",
    });

  const candidate: GrowthPracticeSession = {
    ...snapshot,

    ...createGrowthEntityMetadata({
      documentId: input.sessionId,
      userId: context.userId,
      timestamp: context.timestamp,
    }),

    ...createGrowthRevisionPointer(revision),
  };

  const entity = stageGrowthEntityCreation(
    context,
    COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
    candidate,
    growthPracticeSessionSchema,
  );

  stageGrowthPracticeSessionRevision(
    context,
    entity,
    revision,
  );

  return entity;
}

/* =========================================================
   Manual session recording
========================================================= */

async function recordSession(
  context: GrowthPersistenceContext,
  request: GrowthPracticeRequestFor<
    "practice.recordSession"
  >,
  identifiers: GrowthPracticeSessionIdentifiers,
): Promise<GrowthEntityMutationResult> {
  if (identifiers.sessionId === undefined) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Practice session creation requires an identifier.",
    );
  }

  const snapshot: GrowthPracticeSessionSnapshot = {
    ...request.payload,
    source: "manual",
    status: "recorded",
  };

  assertGrowthPracticeSessionTime(
    snapshot,
    context.timestamp,
  );

  await assertGrowthPracticeAssociations(
    context,
    snapshot,
  );

  const entity = stageGrowthPracticeSessionCreation(
    context,
    {
      sessionId: identifiers.sessionId,
      revisionId: identifiers.revisionId,
      operationId: request.operationId,
      snapshot,
    },
  );

  return {
    entityId: entity.id,
    version: entity.version,
    changed: true,
  };
}

/* =========================================================
   Session correction and lifecycle
========================================================= */

async function changeSession(
  context: GrowthPersistenceContext,
  request: Exclude<
    GrowthPracticeSessionRequest,
    GrowthPracticeRequestFor<"practice.recordSession">
  >,
  identifiers: GrowthPracticeSessionIdentifiers,
): Promise<GrowthEntityMutationResult> {
  const {
    entityId,
    expectedVersion,
  } = request.payload;

  const loaded = await loadGrowthPracticeSession(
    context,
    entityId,
    {
      expectedVersion,
    },
  );

  const stored = loaded.entity;

  const previousRevision =
    await loadGrowthPracticeSessionRevision(
      context,
      stored,
    );

  let candidate: GrowthPracticeSession;

  let action:
    | "corrected"
    | "voided"
    | "restored";

  switch (request.operationType) {
    case "practice.correctSession": {
      const result =
        applyGrowthPracticeSessionChanges(
          stored,
          request.payload.changes,
        );

      if (!result.changed) {
        return {
          entityId: stored.id,
          version: stored.version,
          changed: false,
        };
      }

      candidate = result.candidate;
      action = "corrected";

      assertGrowthPracticeSessionTime(
        candidate,
        context.timestamp,
      );

      await assertGrowthPracticeAssociations(
        context,
        candidate,
        stored,
      );

      break;
    }

    case "practice.voidSession": {
      candidate =
        voidGrowthPracticeSession(stored);

      action = "voided";

      break;
    }

    case "practice.restoreSession": {
      candidate =
        restoreGrowthPracticeSession(stored);

      action = "restored";

      break;
    }
  }

  assertGrowthPracticeSessionTime(
    candidate,
    context.timestamp,
  );

  const revision =
    createGrowthSubsequentRevisionMetadata({
      documentId: identifiers.revisionId,
      userId: context.userId,
      entityType: "practice-session",
      entityId: stored.id,
      operationId: request.operationId,
      recordedAt: context.timestamp,
      reason: request.payload.reason,
      action,

      previous: previousRevision,

      currentPointer: {
        currentRevisionId: stored.currentRevisionId,
        revisionNumber: stored.revisionNumber,
      },
    });

  candidate = {
    ...candidate,
    ...createGrowthRevisionPointer(revision),
  };

  /*
   * All authoritative reads are complete.
   * Session and revision writes are staged atomically.
   */

  const result = stageGrowthEntityUpdate(
    context,
    loaded,
    candidate,
    expectedVersion,
    growthPracticeSessionSchema,
  );

  stageGrowthPracticeSessionRevision(
    context,
    result.entity,
    revision,
  );

  return {
    entityId: result.entity.id,
    version: result.entity.version,
    changed: result.changed,
  };
}

/* =========================================================
   Session mutation dispatch
========================================================= */

export async function executeGrowthPracticeSessionMutation(
  context: GrowthPersistenceContext,
  request: GrowthPracticeSessionRequest,
  identifiers: GrowthPracticeSessionIdentifiers,
): Promise<GrowthEntityMutationResult> {
  switch (request.operationType) {
    case "practice.recordSession":
      return recordSession(
        context,
        request,
        identifiers,
      );

    case "practice.correctSession":
    case "practice.voidSession":
    case "practice.restoreSession":
      return changeSession(
        context,
        request,
        identifiers,
      );
  }
}
