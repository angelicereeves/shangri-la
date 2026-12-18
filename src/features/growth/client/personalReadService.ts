import {
  getDocFromServer,
  getDocsFromServer,
} from "firebase/firestore";

import {
  COLLECTIONS,
} from "@/config/database";

import {
  growthCollection,
  growthDocument,
} from "@/lib/firebase/growthReferences";

import {
  growthUserIdSchema,
  growthEntityIdSchema,
} from "@/lib/validation/growth/primitives";

import {
  throwIfRequestCancelled,
} from "@/lib/utils/requestCancellation";

import type {
  RequestCancellationOptions,
} from "@/lib/utils/requestCancellation";

import type {
  GrowthArchiveFilter,
} from "@/types/growth/queries";

import type {
  GrowthInterest,
  GrowthDevelopmentArea,
} from "@/types/growth/personal";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  assertGrowthPersonalArchiveFilter,
  buildGrowthInterestsSnapshot,
  buildGrowthDevelopmentAreasSnapshot,
  buildGrowthPersonalSnapshot,
} from "./personalSnapshot";

import type {
  GrowthPersonalSnapshot,
} from "./personalSnapshot";

/* =========================================================
   Read contracts
========================================================= */

export interface GrowthPersonalReadOptions
  extends RequestCancellationOptions {
  readonly archive?: GrowthArchiveFilter;
}

/* =========================================================
   Identifier validation
========================================================= */

function validateUserId(userId: string): void {
  if (!growthUserIdSchema.safeParse(userId).success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid Growth user identifier.",
    );
  }
}

function validateEntityId(entityId: string): void {
  if (!growthEntityIdSchema.safeParse(entityId).success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid Growth entity identifier.",
    );
  }
}

/* =========================================================
   Personal interest collection
========================================================= */

export async function readGrowthInterests(
  userId: string,
  options: GrowthPersonalReadOptions = {},
): Promise<GrowthInterest[]> {
  const {
    archive = "all",
    signal,
  } = options;

  throwIfRequestCancelled(signal);

  validateUserId(userId);
  assertGrowthPersonalArchiveFilter(archive);

  const snapshot = await getDocsFromServer(
    growthCollection(
      userId,
      COLLECTIONS.GROWTH_INTERESTS,
    ),
  );

  throwIfRequestCancelled(signal);

  const result = buildGrowthInterestsSnapshot(
    userId,
    snapshot.docs.map((document) => ({
      id: document.id,
      data: document.data(),
    })),
    archive,
  );

  throwIfRequestCancelled(signal);

  return result;
}

/* =========================================================
   Individual personal interest
========================================================= */

export async function readGrowthInterest(
  userId: string,
  interestId: string,
  options: RequestCancellationOptions = {},
): Promise<GrowthInterest | null> {
  const { signal } = options;

  throwIfRequestCancelled(signal);

  validateUserId(userId);
  validateEntityId(interestId);

  const snapshot = await getDocFromServer(
    growthDocument(
      userId,
      COLLECTIONS.GROWTH_INTERESTS,
      interestId,
    ),
  );

  throwIfRequestCancelled(signal);

  if (!snapshot.exists()) {
    return null;
  }

  if (snapshot.id !== interestId) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid personal interest document identity.",
    );
  }

  const [interest] = buildGrowthInterestsSnapshot(
    userId,
    [{
      id: snapshot.id,
      data: snapshot.data(),
    }],
  );

  throwIfRequestCancelled(signal);

  return interest;
}

/* =========================================================
   Personal development area collection
========================================================= */

export async function readGrowthDevelopmentAreas(
  userId: string,
  options: GrowthPersonalReadOptions = {},
): Promise<GrowthDevelopmentArea[]> {
  const {
    archive = "all",
    signal,
  } = options;

  throwIfRequestCancelled(signal);

  validateUserId(userId);
  assertGrowthPersonalArchiveFilter(archive);

  const snapshot = await getDocsFromServer(
    growthCollection(
      userId,
      COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
    ),
  );

  throwIfRequestCancelled(signal);

  const result =
    buildGrowthDevelopmentAreasSnapshot(
      userId,
      snapshot.docs.map((document) => ({
        id: document.id,
        data: document.data(),
      })),
      archive,
    );

  throwIfRequestCancelled(signal);

  return result;
}

/* =========================================================
   Individual personal development area
========================================================= */

export async function readGrowthDevelopmentArea(
  userId: string,
  developmentAreaId: string,
  options: RequestCancellationOptions = {},
): Promise<GrowthDevelopmentArea | null> {
  const { signal } = options;

  throwIfRequestCancelled(signal);

  validateUserId(userId);
  validateEntityId(developmentAreaId);

  const snapshot = await getDocFromServer(
    growthDocument(
      userId,
      COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
      developmentAreaId,
    ),
  );

  throwIfRequestCancelled(signal);

  if (!snapshot.exists()) {
    return null;
  }

  if (snapshot.id !== developmentAreaId) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid personal development area document identity.",
    );
  }

  const [developmentArea] =
    buildGrowthDevelopmentAreasSnapshot(
      userId,
      [{
        id: snapshot.id,
        data: snapshot.data(),
      }],
    );

  throwIfRequestCancelled(signal);

  return developmentArea;
}

/* =========================================================
   Complete personal workspace retrieval
========================================================= */

/**
 * Retrieves both owner-scoped personal collections
 * using server-backed Firestore reads.
 *
 * Both collections must be retrieved and validated
 * successfully before a workspace is returned.
 *
 * Collection reads are independent and do not provide
 * transactional snapshot isolation.
 *
 * Authentication and owner access are enforced by
 * Firestore security rules. Callers must cancel
 * outstanding requests when their account changes.
 */
export async function readGrowthPersonal(
  userId: string,
  options: GrowthPersonalReadOptions = {},
): Promise<GrowthPersonalSnapshot> {
  const {
    archive = "all",
    signal,
  } = options;

  throwIfRequestCancelled(signal);

  validateUserId(userId);
  assertGrowthPersonalArchiveFilter(archive);

  const interestsReference = growthCollection(
    userId,
    COLLECTIONS.GROWTH_INTERESTS,
  );

  const developmentAreasReference = growthCollection(
    userId,
    COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
  );

  const [
    interests,
    developmentAreas,
  ] = await Promise.all([
    getDocsFromServer(interestsReference),
    getDocsFromServer(developmentAreasReference),
  ]);

  throwIfRequestCancelled(signal);

  const result = buildGrowthPersonalSnapshot(
    userId,
    {
      interests: interests.docs.map((document) => ({
        id: document.id,
        data: document.data(),
      })),

      developmentAreas:
        developmentAreas.docs.map((document) => ({
          id: document.id,
          data: document.data(),
        })),
    },
    archive,
  );

  throwIfRequestCancelled(signal);

  return result;
}
