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
  assertGrowthNameReservationOwned,
} from "./nameReservationAssertions";

import {
  deriveGrowthOrganizationNameReservationId,
} from "./nameReservationIdentity";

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
   Reservation transfer contracts
========================================================= */

export interface TransferGrowthNameReservationInput {
  readonly source:
    GrowthNameReservationLoadingResult;

  readonly destination:
    GrowthNameReservationLoadingResult;

  readonly entityId: string;

  readonly timestamp: string;
}

export type GrowthNameReservationTransferResult =
  | {
      readonly changed: false;

      readonly reservation:
        Readonly<GrowthOrganizationNameReservation>;
    }
  | {
      readonly changed: true;

      readonly previousReservation:
        Readonly<GrowthOrganizationNameReservation>;

      readonly reservation:
        Readonly<GrowthOrganizationNameReservation>;
    };

/* =========================================================
   Authoritative reservation reference validation
========================================================= */

function resolveTransferReference(
  context: GrowthNameReservationLoadingContext,
  loaded: GrowthNameReservationLoadingResult,
) {
  const expectedId =
    deriveGrowthOrganizationNameReservationId(
      loaded.identity,
    );

  if (loaded.documentId !== expectedId) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Transfer reservation identifier does not match its identity.",
    );
  }

  const reference = growthAdminUniqueKeyDocument(
    context.database,
    context.userId,
    expectedId,
  );

  if (
    loaded.reference.id !== reference.id ||
    loaded.reference.path !== reference.path
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Transfer reservation reference does not match its owner.",
    );
  }

  return reference;
}

/* =========================================================
   Atomic reservation transfer

   Both reservations must have been loaded using the
   current transaction.

   This function performs no Firestore reads.

   All validation and document preparation must succeed
   before either reservation write is staged.

   The caller must propagate failures so that the
   surrounding transaction is aborted.
========================================================= */

export function transferGrowthOrganizationNameReservation(
  context: GrowthNameReservationLoadingContext,
  input: TransferGrowthNameReservationInput,
): GrowthNameReservationTransferResult {
  const {
    source,
    destination,
    entityId,
    timestamp,
  } = input;

  /* -------------------------------------------------------
     Validate source ownership and integrity
  ------------------------------------------------------- */

  assertGrowthNameReservationProvenance(context, source);

  assertGrowthNameReservationProvenance(context, destination);

  assertGrowthNameReservationOwned(
    source,
    entityId,
  );

  const sourceReference =
    resolveTransferReference(
      context,
      source,
    );

  const previousReservation =
    parseGrowthOrganizationNameReservation(
      source.reservation,
      {
        documentId: source.documentId,
        userId: context.userId,
        identity: source.identity,
      },
    );

  if (previousReservation.entityId !== entityId) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "The entity does not own its source reservation.",
    );
  }

  /* -------------------------------------------------------
     Validate destination scope and reference
  ------------------------------------------------------- */

  if (
    source.identity.scope.kind !==
    destination.identity.scope.kind
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Reservation transfers cannot change organization entity kinds.",
    );
  }

  const destinationReference =
    resolveTransferReference(
      context,
      destination,
    );

  /* -------------------------------------------------------
     Unchanged canonical reservation identity
  ------------------------------------------------------- */

  if (
    source.documentId === destination.documentId
  ) {
    assertGrowthNameReservationOwned(
      destination,
      entityId,
    );

    const destinationReservation =
      parseGrowthOrganizationNameReservation(
        destination.reservation,
        {
          documentId: destination.documentId,
          userId: context.userId,
          identity: destination.identity,
        },
      );

    parseGrowthOrganizationNameReservation(
      previousReservation,
      {
        documentId: destination.documentId,
        userId: context.userId,
        identity: destination.identity,
      },
    );

    if (
      destinationReservation.entityId !==
        previousReservation.entityId ||
      destinationReservation.createdAt !==
        previousReservation.createdAt
    ) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Unchanged reservation snapshots are inconsistent.",
      );
    }

    return {
      changed: false,
      reservation: previousReservation,
    };
  }

  /* -------------------------------------------------------
     Validate destination availability
  ------------------------------------------------------- */

  assertGrowthNameReservationAvailable(
    destination,
    entityId,
  );

  /* -------------------------------------------------------
     Prepare and validate the replacement reservation
  ------------------------------------------------------- */

  const document =
    prepareGrowthOrganizationNameReservation({
      userId: context.userId,
      entityId,
      timestamp,
      identity: destination.identity,
    });

  const reservation =
    parseGrowthOrganizationNameReservation(
      document,
      {
        documentId: destination.documentId,
        userId: context.userId,
        identity: destination.identity,
      },
    );

  if (
    reservation.createdAt <
    previousReservation.createdAt
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Replacement reservation timestamp precedes the source reservation.",
    );
  }

  /* -------------------------------------------------------
     Stage both writes after successful validation
  ------------------------------------------------------- */

  consumeGrowthNameReservations(context, source, destination);

  context.transaction.create(
    destinationReference,
    document,
  );

  context.transaction.delete(
    sourceReference,
  );

  return {
    changed: true,
    previousReservation,
    reservation,
  };
}
