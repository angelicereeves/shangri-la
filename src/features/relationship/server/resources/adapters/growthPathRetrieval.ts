import "server-only";

import type { Transaction } from "firebase-admin/firestore";
import type { z } from "zod";

import type {
  GrowthPathStep,
} from "@/types/growth/paths";

import { COLLECTIONS } from "@/config/database";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  growthAdminCollection,
  growthAdminDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  growthPathSchema,
  growthPathStepSchema,
} from "@/lib/validation/growth/paths";

import {
  growthPathEventSchema,
} from "@/lib/validation/growth/pathEvents";

import {
  growthEntityIdSchema,
  growthUserIdSchema,
} from "@/lib/validation/growth/primitives";

import {
  parseCanonicalGrowthDocument,
} from "@/features/growth/persistence/documentPreparation";

import {
  assertGrowthPathAggregateIntegrity,
} from "@/features/growth/server/paths/pathAggregateIntegrity";

import {
  assertGrowthPathHistoryContinuity,
  assertGrowthPathHistoryReconciliation,
} from "@/features/growth/shared/pathHistoryReconciliation";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  resourceIntegrityFailure,
} from "./adapterUtilities";

import {
  readGrowthResourceSnapshot,
} from "./growthAdapterUtilities";

// Defensive shared-read ceilings, not personal Growth
// collection size restrictions.
export const GROWTH_PATH_STEP_SCAN_LIMIT = 500;
export const GROWTH_PATH_HISTORY_SCAN_LIMIT = 5000;

export async function readGrowthSharedPathSteps(
  transaction: Transaction,
  path: z.output<typeof growthPathSchema>,
): Promise<GrowthPathStep[]> {
  if (
    path.archivedAt !== undefined ||
    !growthUserIdSchema.safeParse(path.userId).success ||
    !growthEntityIdSchema.safeParse(path.id).success
  ) {
    return resourceIntegrityFailure();
  }

  const database = getFirebaseAdminFirestore();

  const stepCollection = growthAdminCollection(
    database,
    path.userId,
    COLLECTIONS.GROWTH_PATH_STEPS,
  );

  const stepQuery = stepCollection
    .where("pathId", "==", path.id)
    .limit(GROWTH_PATH_STEP_SCAN_LIMIT + 1);

  const stepSnapshot = await transaction.get(stepQuery);

  if (
    stepSnapshot.size > GROWTH_PATH_STEP_SCAN_LIMIT ||
    stepSnapshot.docs.length > GROWTH_PATH_STEP_SCAN_LIMIT ||
    stepSnapshot.size !== stepSnapshot.docs.length
  ) {
    return resourceIntegrityFailure();
  }

  const loadedSteps = stepSnapshot.docs.map((document) => {
    const entity = readGrowthResourceSnapshot(
      document,
      path.userId,
      growthPathStepSchema,
    );

    if (
      entity === null ||
      entity.pathId !== path.id
    ) {
      return resourceIntegrityFailure();
    }

    return {
      entity,
      reference: document.ref,
    };
  });

  const steps = loadedSteps.map(({ entity }) => entity);

  try {
    assertGrowthPathAggregateIntegrity(
      {
        path: {
          entity: path,
          reference: growthAdminDocument(
            database,
            path.userId,
            COLLECTIONS.GROWTH_PATHS,
            path.id,
          ),
        },
        steps: loadedSteps,
      },
      {
        userId: path.userId,
        pathId: path.id,
      },
    );
  } catch (error) {
    if (error instanceof GrowthDomainError) {
      return resourceIntegrityFailure();
    }

    throw error;
  }

  const historyCollection = growthAdminCollection(
    database,
    path.userId,
    COLLECTIONS.GROWTH_PATH_EVENTS,
  );

  const historyQuery = historyCollection
    .where("entityId", "==", path.id)
    .limit(GROWTH_PATH_HISTORY_SCAN_LIMIT + 1);

  const historySnapshot = await transaction.get(historyQuery);

  if (
    historySnapshot.size > GROWTH_PATH_HISTORY_SCAN_LIMIT ||
    historySnapshot.docs.length > GROWTH_PATH_HISTORY_SCAN_LIMIT ||
    historySnapshot.size !== historySnapshot.docs.length
  ) {
    return resourceIntegrityFailure();
  }

  try {
    const events = historySnapshot.docs.map((document) => {
      const event = parseCanonicalGrowthDocument(
        document.data(),
        growthPathEventSchema,
      );

      if (
        event.id !== document.id ||
        event.userId !== path.userId ||
        event.entityId !== path.id
      ) {
        return resourceIntegrityFailure();
      }

      return event;
    });

    events.sort(
      (left, right) => left.sequence - right.sequence,
    );

    assertGrowthPathHistoryContinuity(path, events);

    assertGrowthPathHistoryReconciliation(
      path,
      steps,
      events,
    );
  } catch (error) {
    if (error instanceof GrowthDomainError) {
      return resourceIntegrityFailure();
    }

    throw error;
  }

  return steps;
}
