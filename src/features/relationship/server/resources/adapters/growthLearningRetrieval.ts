import "server-only";

import type {
  Transaction,
} from "firebase-admin/firestore";

import type {
  GrowthLearningItem,
  GrowthLearningUnit,
} from "@/types/growth/learning";

import {
  COLLECTIONS,
} from "@/config/database";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  growthAdminCollection,
} from "@/lib/firebase/growthAdminReferences";

import {
  growthLearningUnitSchema,
} from "@/lib/validation/growth/learning";

import {
  assertGrowthLearningUnitProjection,
} from "@/features/growth/server/learning/learningProgress";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  growthEntityIdSchema,
  growthUserIdSchema,
} from "@/lib/validation/growth/primitives";

import {
  resourceIntegrityFailure,
} from "./adapterUtilities";

import {
  readGrowthResourceSnapshot,
} from "./growthAdapterUtilities";

// This is a defensive shared-read ceiling, not a
// personal Growth collection size restriction.
export const GROWTH_LEARNING_CHILD_SCAN_LIMIT = 500;

export async function readGrowthSharedLearningUnits(
  transaction: Transaction,
  item: GrowthLearningItem,
): Promise<GrowthLearningUnit[]> {
  if (
    item.archivedAt !== undefined ||
    !growthUserIdSchema.safeParse(item.userId).success ||
    !growthEntityIdSchema.safeParse(item.id).success
  ) {
    return resourceIntegrityFailure();
  }

  const collection = growthAdminCollection(
    getFirebaseAdminFirestore(),
    item.userId,
    COLLECTIONS.GROWTH_LEARNING_UNITS,
  );

  const query = collection
    .where("learningItemId", "==", item.id)
    .limit(GROWTH_LEARNING_CHILD_SCAN_LIMIT + 1);

  const snapshot = await transaction.get(query);

  if (
    snapshot.size > GROWTH_LEARNING_CHILD_SCAN_LIMIT ||
    snapshot.docs.length > GROWTH_LEARNING_CHILD_SCAN_LIMIT
  ) {
    return resourceIntegrityFailure();
  }

  const units = snapshot.docs.map((document) => {
    const unit = readGrowthResourceSnapshot(
      document,
      item.userId,
      growthLearningUnitSchema,
    );

    if (
      unit === null ||
      unit.learningItemId !== item.id
    ) {
      return resourceIntegrityFailure();
    }

    return unit;
  });

  try {
    assertGrowthLearningUnitProjection(
      item,
      units,
    );
  } catch (error) {
    if (error instanceof GrowthDomainError) {
      return resourceIntegrityFailure();
    }

    throw error;
  }

  return units;
}
