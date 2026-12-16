import "server-only";

import type {
  DocumentReference,
} from "firebase-admin/firestore";

import type {
  GrowthCollectionName,
} from "@/config/growthPersistence";

import {
  COLLECTIONS,
} from "@/config/database";

import {
  growthDocumentPathString,
} from "@/lib/firebase/growthPaths";

import {
  growthEntityIdSchema,
  growthUserIdSchema,
} from "@/lib/validation/growth/primitives";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

/* =========================================================
   Reference identity contracts
========================================================= */

interface GrowthPathReferenceExpectation {
  readonly userId: string;
  readonly entityId: string;
}

/* =========================================================
   Reference identity assertion
========================================================= */

function assertReferenceIdentity(
  reference: DocumentReference,
  collection: GrowthCollectionName,
  expectation: GrowthPathReferenceExpectation,
): void {
  const userId =
    growthUserIdSchema.safeParse(
      expectation.userId,
    );

  const entityId =
    growthEntityIdSchema.safeParse(
      expectation.entityId,
    );

  if (
    !userId.success ||
    !entityId.success
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid development path reference expectation.",
    );
  }

  const expectedPath =
    growthDocumentPathString(
      userId.data,
      collection,
      entityId.data,
    );

  if (
    reference === null ||
    typeof reference !== "object"
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Development path document reference is missing or invalid.",
    );
  }

  if (
    reference.id !== entityId.data ||
    reference.path !== expectedPath
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Development path document reference identity mismatch.",
    );
  }
}

/* =========================================================
   Development path reference identity
========================================================= */

export function assertGrowthPathReferenceIdentity(
  reference: DocumentReference,
  expectation: GrowthPathReferenceExpectation,
): void {
  assertReferenceIdentity(
    reference,
    COLLECTIONS.GROWTH_PATHS,
    expectation,
  );
}

/* =========================================================
   Development path step reference identity
========================================================= */

export function assertGrowthPathStepReferenceIdentity(
  reference: DocumentReference,
  expectation: GrowthPathReferenceExpectation,
): void {
  assertReferenceIdentity(
    reference,
    COLLECTIONS.GROWTH_PATH_STEPS,
    expectation,
  );
}
