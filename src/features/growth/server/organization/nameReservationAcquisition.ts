import "server-only";

import {
  assertGrowthNameReservationProvenance,
  consumeGrowthNameReservations,
} from "./nameReservationLoader";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  growthAdminUniqueKeyDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  assertGrowthNameReservationAvailable,
} from "./nameReservationAssertions";

import {
  prepareGrowthOrganizationNameReservation,
  parseGrowthOrganizationNameReservation,
} from "./nameReservationDocuments";

import type {
  GrowthNameReservationLoadingContext,
  GrowthNameReservationLoadingResult,
} from "./nameReservationLoader";

import type {
  GrowthOrganizationNameReservation,
} from "@/types/growth/organizationNameReservation";

/* =========================================================
   Reservation acquisition contracts
========================================================= */

export interface AcquireGrowthNameReservationInput {
  readonly loaded:
    GrowthNameReservationLoadingResult;

  readonly entityId: string;

  readonly timestamp: string;
}

/* =========================================================
   Transactional reservation acquisition

   The reservation must have been loaded using the
   current transaction before this function is called.

   This function performs no Firestore reads.

   All validation and document preparation must succeed
   before the reservation creation is staged.

   The caller remains responsible for committing the
   corresponding entity mutation atomically.
========================================================= */

export function acquireGrowthOrganizationNameReservation(
  context: GrowthNameReservationLoadingContext,
  input: AcquireGrowthNameReservationInput,
): Readonly<GrowthOrganizationNameReservation> {
  const {
    loaded,
    entityId,
    timestamp,
  } = input;

  assertGrowthNameReservationProvenance(context, loaded);

  assertGrowthNameReservationAvailable(
    loaded,
    entityId,
  );

  const expectedReference =
    growthAdminUniqueKeyDocument(
      context.database,
      context.userId,
      loaded.documentId,
    );

  if (
    loaded.reference.id !== expectedReference.id ||
    loaded.reference.path !== expectedReference.path
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Reservation reference does not match the acquisition owner.",
    );
  }

  const document =
    prepareGrowthOrganizationNameReservation({
      userId: context.userId,
      entityId,
      timestamp,
      identity: loaded.identity,
    });

  const reservation =
    parseGrowthOrganizationNameReservation(
      document,
      {
        documentId: loaded.documentId,
        userId: context.userId,
        identity: loaded.identity,
      },
    );

  consumeGrowthNameReservations(context, loaded);

  context.transaction.create(
    expectedReference,
    document,
  );

  return reservation;
}
