import "server-only";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  prepareValidatedGrowthDocument,
  parseCanonicalGrowthDocument,
} from "@/features/growth/persistence/documentPreparation";

import {
  growthOrganizationNameReservationSchema,
} from "@/lib/validation/growth/organizationNameReservation";

import {
  deriveGrowthOrganizationNameReservationId,
} from "./nameReservationIdentity";

import type {
  GrowthOrganizationNameReservation,
  GrowthOrganizationNameReservationIdentity,
} from "@/types/growth/organizationNameReservation";

/* =========================================================
   Reservation document preparation inputs
========================================================= */

export interface PrepareGrowthOrganizationNameReservationInput {
  readonly userId: string;

  readonly entityId: string;

  readonly timestamp: string;

  readonly identity:
    GrowthOrganizationNameReservationIdentity;
}

/* =========================================================
   Authoritative reservation document creation
========================================================= */

export function prepareGrowthOrganizationNameReservation(
  input: PrepareGrowthOrganizationNameReservationInput,
) {
  const id =
    deriveGrowthOrganizationNameReservationId(
      input.identity,
    );

  const candidate: GrowthOrganizationNameReservation = {
    id,

    userId: input.userId,

    entityId: input.entityId,

    scope: input.identity.scope,

    normalizedName: input.identity.normalizedName,

    createdAt: input.timestamp,
  };

  return prepareValidatedGrowthDocument(
    candidate,
    growthOrganizationNameReservationSchema,
  );
}

/* =========================================================
   Stored reservation expectations
========================================================= */

export interface GrowthOrganizationNameReservationExpectation {
  readonly documentId: string;

  readonly userId: string;

  readonly identity:
    GrowthOrganizationNameReservationIdentity;
}

/* =========================================================
   Reservation identity comparison
========================================================= */

function reservationIdentitiesMatch(
  left: GrowthOrganizationNameReservationIdentity,
  right: GrowthOrganizationNameReservationIdentity,
): boolean {
  if (
    left.normalizedName !== right.normalizedName ||
    left.scope.kind !== right.scope.kind
  ) {
    return false;
  }

  switch (left.scope.kind) {
    case "domain":
    case "tag":
      return true;

    case "category":
      return (
        right.scope.kind === "category" &&
        left.scope.domainId === right.scope.domainId
      );

    case "subcategory":
      return (
        right.scope.kind === "subcategory" &&
        left.scope.categoryId === right.scope.categoryId
      );
  }
}

/* =========================================================
   Authoritative stored reservation validation
========================================================= */

export function parseGrowthOrganizationNameReservation(
  stored: unknown,
  expectation: GrowthOrganizationNameReservationExpectation,
): Readonly<GrowthOrganizationNameReservation> {
  const expectedId =
    deriveGrowthOrganizationNameReservationId(
      expectation.identity,
    );

  if (expectation.documentId !== expectedId) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Reservation reference does not match its identity.",
    );
  }

  const document = parseCanonicalGrowthDocument(
    stored,
    growthOrganizationNameReservationSchema,
  );

  if (document.id !== expectation.documentId) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Stored reservation identifier does not match its document.",
    );
  }

  if (document.userId !== expectation.userId) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Stored reservation ownership does not match its document.",
    );
  }

  const storedIdentity = {
    scope: document.scope,
    normalizedName: document.normalizedName,
  };

  const storedId =
    deriveGrowthOrganizationNameReservationId(
      storedIdentity,
    );

  if (storedId !== document.id) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Stored reservation identifier does not match its identity.",
    );
  }

  if (
    !reservationIdentitiesMatch(
      storedIdentity,
      expectation.identity,
    )
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Stored reservation identity does not match the requested identity.",
    );
  }

  return document;
}
