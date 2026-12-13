import "server-only";

import {
  isDeepStrictEqual,
} from "node:util";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  deriveGrowthEntityReservationIdentity,
  type GrowthReservationIdentityEntity,
} from "./entityReservationIdentity";

import {
  deriveGrowthOrganizationNameReservationId,
} from "./nameReservationIdentity";

import {
  loadGrowthOrganizationNameReservation,
  assertGrowthNameReservationProvenance,
  type GrowthNameReservationLoadingContext,
} from "./nameReservationLoader";

import {
  assertGrowthNameReservationAvailable,
  assertGrowthNameReservationOwned,
  type GrowthMissingNameReservation,
  type GrowthExistingNameReservation,
} from "./nameReservationAssertions";

import {
  resolveGrowthNameReservationHolder,
} from "./nameReservationHolder";

/* =========================================================
   Reservation preparation contracts
========================================================= */

export interface GrowthPreparedReservationAcquisition {
  readonly entityId: string;

  readonly destination:
    GrowthMissingNameReservation;
}

export interface GrowthPreparedReservationOwnership {
  readonly entityId: string;

  readonly source:
    GrowthExistingNameReservation;
}

export type GrowthPreparedReservationTransition =
  | {
      readonly changed: false;

      readonly entityId: string;

      readonly source:
        GrowthExistingNameReservation;

      readonly destination:
        GrowthExistingNameReservation;
    }
  | {
      readonly changed: true;

      readonly entityId: string;

      readonly source:
        GrowthExistingNameReservation;

      readonly destination:
        GrowthMissingNameReservation;
    };

/* =========================================================
   Entity ownership requirements
========================================================= */

function assertEntityOwner(
  context: GrowthNameReservationLoadingContext,
  input: GrowthReservationIdentityEntity,
): void {
  if (
    input.entity.userId !== context.userId
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Reservation preparation entity ownership does not match.",
    );
  }
}

/* =========================================================
   Creation reservation preparation
========================================================= */

/**
 * Prepares a reservation acquisition without staging writes.
 *
 * An occupied destination must have a legitimate
 * persisted holder before it can be classified as
 * a normal naming conflict.
 */
export async function prepareGrowthReservationAcquisition(
  context: GrowthNameReservationLoadingContext,
  candidate: GrowthReservationIdentityEntity,
): Promise<GrowthPreparedReservationAcquisition> {
  assertEntityOwner(context, candidate);

  const entityId = candidate.entity.id;

  const identity =
    deriveGrowthEntityReservationIdentity(
      candidate,
    );

  const destination =
    await loadGrowthOrganizationNameReservation(
      context,
      identity,
    );

  if (destination.status === "existing") {
    await resolveGrowthNameReservationHolder(
      context,
      destination,
    );
  }

  assertGrowthNameReservationProvenance(
    context,
    destination,
  );

  assertGrowthNameReservationAvailable(
    destination,
    entityId,
  );

  return {
    entityId,
    destination,
  };
}

/* =========================================================
   Existing reservation ownership preparation
========================================================= */

/**
 * The supplied entity must already have been loaded
 * authoritatively within the current transaction.
 *
 * Its canonical identity establishes the expected
 * reservation without repeating the holder read.
 */
export async function prepareGrowthReservationOwnership(
  context: GrowthNameReservationLoadingContext,
  stored: GrowthReservationIdentityEntity,
): Promise<GrowthPreparedReservationOwnership> {
  assertEntityOwner(context, stored);

  const entityId = stored.entity.id;

  const identity =
    deriveGrowthEntityReservationIdentity(
      stored,
    );

  const source =
    await loadGrowthOrganizationNameReservation(
      context,
      identity,
    );

  assertGrowthNameReservationProvenance(
    context,
    source,
  );

  assertGrowthNameReservationOwned(
    source,
    entityId,
  );

  return {
    entityId,
    source,
  };
}

/* =========================================================
   Reservation transition preparation
========================================================= */

/**
 * Prepares a canonical name or scope transition.
 *
 * Unchanged identities reuse the existing reservation
 * and require no additional destination read.
 *
 * All reads must finish before the caller stages writes.
 */
export async function prepareGrowthReservationTransition(
  context: GrowthNameReservationLoadingContext,
  stored: GrowthReservationIdentityEntity,
  candidate: GrowthReservationIdentityEntity,
): Promise<GrowthPreparedReservationTransition> {
  assertEntityOwner(context, stored);

  assertEntityOwner(context, candidate);

  if (
    stored.kind !== candidate.kind ||
    stored.entity.id !== candidate.entity.id
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Reservation transition cannot change entity identity.",
    );
  }

  const destinationIdentity =
    deriveGrowthEntityReservationIdentity(
      candidate,
    );

  const destinationId =
    deriveGrowthOrganizationNameReservationId(
      destinationIdentity,
    );

  const {
    entityId,
    source,
  } = await prepareGrowthReservationOwnership(
    context,
    stored,
  );

  if (source.documentId === destinationId) {
    if (
      !isDeepStrictEqual(
        source.identity,
        destinationIdentity,
      )
    ) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Matching reservation identifiers have inconsistent identities.",
      );
    }

    return {
      changed: false,

      entityId,

      source,

      destination: source,
    };
  }

  const destination =
    await loadGrowthOrganizationNameReservation(
      context,
      destinationIdentity,
    );

  if (destination.status === "existing") {
    await resolveGrowthNameReservationHolder(
      context,
      destination,
    );
  }

  assertGrowthNameReservationProvenance(
    context,
    source,
  );

  assertGrowthNameReservationProvenance(
    context,
    destination,
  );

  assertGrowthNameReservationAvailable(
    destination,
    entityId,
  );

  return {
    changed: true,

    entityId,

    source,

    destination,
  };
}
