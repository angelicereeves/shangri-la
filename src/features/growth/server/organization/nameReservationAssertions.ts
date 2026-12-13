import "server-only";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  growthEntityIdSchema,
} from "@/lib/validation/growth/primitives";

import type {
  GrowthNameReservationLoadingResult,
} from "./nameReservationLoader";

/* =========================================================
   Reservation loading result variants
========================================================= */

export type GrowthMissingNameReservation = Extract<
  GrowthNameReservationLoadingResult,
  { status: "missing" }
>;

export type GrowthExistingNameReservation = Extract<
  GrowthNameReservationLoadingResult,
  { status: "existing" }
>;

/* =========================================================
   Reservation holder validation
========================================================= */

function assertValidReservationEntityId(
  entityId: string,
): void {
  const result =
    growthEntityIdSchema.safeParse(entityId);

  if (
    !result.success ||
    result.data !== entityId
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid reservation holder identifier.",
    );
  }
}

/* =========================================================
   Reservation availability

   Acquisition requires a missing reservation.

   An existing reservation held by the intended entity
   is not treated as an idempotent acquisition. Operation
   receipt replay is handled by the transaction runner.
========================================================= */

export function assertGrowthNameReservationAvailable(
  loaded: GrowthNameReservationLoadingResult,
  entityId: string,
): asserts loaded is GrowthMissingNameReservation {
  assertValidReservationEntityId(entityId);

  if (loaded.status === "missing") {
    return;
  }

  if (loaded.reservation.entityId === entityId) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "The entity already holds the requested name reservation.",
    );
  }

  throw new GrowthDomainError(
    "VALIDATION_FAILED",
    "This name is already in use within the selected organization scope.",
  );
}

/* =========================================================
   Reservation ownership

   Existing organization entities must retain ownership
   of their canonical reservation.

   Archived entities retain their reservations under the
   Growth organization lifecycle policy.
========================================================= */

export function assertGrowthNameReservationOwned(
  loaded: GrowthNameReservationLoadingResult,
  entityId: string,
): asserts loaded is GrowthExistingNameReservation {
  assertValidReservationEntityId(entityId);

  if (loaded.status === "missing") {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "The entity's expected name reservation is missing.",
    );
  }

  if (loaded.reservation.entityId !== entityId) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "The entity does not own its expected name reservation.",
    );
  }
}
