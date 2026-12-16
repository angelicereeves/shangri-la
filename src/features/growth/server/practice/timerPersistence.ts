import "server-only";

import {
  growthAdminCurrentTimerDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  growthPracticeTimerSchema,
} from "@/lib/validation/growth/practice";

import type {
  GrowthPracticeTimer,
} from "@/types/growth/practice";

import {
  parseCanonicalGrowthDocument,
} from "@/features/growth/persistence/documentPreparation";

import {
  assertGrowthStoredEntityIntegrity,
} from "@/features/growth/persistence/entityIntegrity";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import type {
  GrowthPersistenceContext,
  GrowthLoadedEntity,
} from "../entityPersistence";

import {
  assertGrowthTimerTimestamp,
} from "./timerLogic";

/* =========================================================
   Current timer retrieval
========================================================= */

export async function loadGrowthCurrentTimer(
  context: GrowthPersistenceContext,
): Promise<
  GrowthLoadedEntity<GrowthPracticeTimer> | undefined
> {
  const reference =
    growthAdminCurrentTimerDocument(
      context.database,
      context.userId,
    );

  const snapshot =
    await context.transaction.get(reference);

  if (!snapshot.exists) {
    return undefined;
  }

  const entity = parseCanonicalGrowthDocument(
    snapshot.data(),
    growthPracticeTimerSchema,
  );

  assertGrowthStoredEntityIntegrity(
    entity,
    {
      documentId: reference.id,
      userId: context.userId,
    },
  );

  return {
    reference,
    entity,
  };
}

/* =========================================================
   Timer identity and version enforcement
========================================================= */

export async function requireGrowthCurrentTimer(
  context: GrowthPersistenceContext,
  expectation: {
    readonly timerId: string;
    readonly expectedVersion: number;
  },
): Promise<GrowthLoadedEntity<GrowthPracticeTimer>> {
  const loaded =
    await loadGrowthCurrentTimer(context);

  if (loaded === undefined) {
    throw new GrowthDomainError(
      "NOT_FOUND",
      "No active practice timer exists.",
    );
  }

  if (
    loaded.entity.timerId !== expectation.timerId ||
    loaded.entity.version !== expectation.expectedVersion
  ) {
    throw new GrowthDomainError(
      "VERSION_CONFLICT",
      "The active practice timer has changed.",
    );
  }

  assertGrowthTimerTimestamp(
    loaded.entity,
    context.timestamp,
  );

  return loaded;
}

/* =========================================================
   Singleton availability
========================================================= */

export async function assertGrowthTimerAvailable(
  context: GrowthPersistenceContext,
): Promise<void> {
  const current =
    await loadGrowthCurrentTimer(context);

  if (current !== undefined) {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "An active practice timer already exists.",
    );
  }
}
