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
  assertGrowthNameReservationOwned,
} from "./nameReservationAssertions";

import {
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
   Reservation release contracts
========================================================= */

export interface ReleaseGrowthNameReservationInput {
  readonly loaded:
    GrowthNameReservationLoadingResult;

  readonly entityId: string;
}

/* =========================================================
   Transactional reservation release

   Release is permitted when an entity relinquishes
   its previous canonical name or uniqueness scope.

   Archiving an entity must not release its reservation.

   The reservation must have been loaded using the
   current transaction before this function is called.

   This function performs no Firestore reads.

   The caller remains responsible for committing the
   corresponding entity mutation atomically.
========================================================= */

export function releaseGrowthOrganizationNameReservation(
  context: GrowthNameReservationLoadingContext,
  input: ReleaseGrowthNameReservationInput,
): Readonly<GrowthOrganizationNameReservation> {
  const {
    loaded,
    entityId,
  } = input;

  assertGrowthNameReservationProvenance(context, loaded);

  assertGrowthNameReservationOwned(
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
      "Reservation reference does not match the release owner.",
    );
  }

  const reservation =
    parseGrowthOrganizationNameReservation(
      loaded.reservation,
      {
        documentId: loaded.documentId,
        userId: context.userId,
        identity: loaded.identity,
      },
    );

  if (reservation.entityId !== entityId) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "The entity does not own the reservation being released.",
    );
  }

  consumeGrowthNameReservations(context, loaded);

  context.transaction.delete(
    expectedReference,
  );

  return reservation;
}
