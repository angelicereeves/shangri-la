import "server-only";

import { createHash } from "node:crypto";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  normalizeGrowthText,
} from "@/features/growth/shared/normalization";

import {
  growthOrganizationNameReservationIdentitySchema,
} from "@/lib/validation/growth/organizationNameReservation";

import type {
  GrowthOrganizationNameScope,
} from "@/types/growth/organization";

import type {
  GrowthOrganizationNameReservationIdentity,
} from "@/types/growth/organizationNameReservation";

/* =========================================================
   Reservation identity format

   This namespace and serialization format form part of
   the persisted reservation identity contract.

   Changing them requires an explicit data migration.
========================================================= */

const RESERVATION_IDENTITY_NAMESPACE =
  "growth.organization.name.v1";

/* =========================================================
   Canonical reservation identity
========================================================= */

export function createGrowthOrganizationNameReservationIdentity(
  scope: Readonly<GrowthOrganizationNameScope>,
  name: string,
): GrowthOrganizationNameReservationIdentity {
  if (typeof name !== "string") {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid organization reservation name.",
    );
  }

  const result =
    growthOrganizationNameReservationIdentitySchema
      .safeParse({
        scope,
        normalizedName: normalizeGrowthText(name),
      });

  if (!result.success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid organization name reservation identity.",
    );
  }

  return result.data;
}

/* =========================================================
   Deterministic identity serialization
========================================================= */

function serializeReservationIdentity(
  identity: GrowthOrganizationNameReservationIdentity,
): string {
  const { scope, normalizedName } = identity;

  switch (scope.kind) {
    case "domain":
    case "tag":
      return JSON.stringify([
        RESERVATION_IDENTITY_NAMESPACE,
        scope.kind,
        normalizedName,
      ]);

    case "category":
      return JSON.stringify([
        RESERVATION_IDENTITY_NAMESPACE,
        scope.kind,
        scope.domainId,
        normalizedName,
      ]);

    case "subcategory":
      return JSON.stringify([
        RESERVATION_IDENTITY_NAMESPACE,
        scope.kind,
        scope.categoryId,
        normalizedName,
      ]);
  }
}

/* =========================================================
   Deterministic reservation identifier
========================================================= */

export function deriveGrowthOrganizationNameReservationId(
  identity: GrowthOrganizationNameReservationIdentity,
): string {
  const result =
    growthOrganizationNameReservationIdentitySchema
      .safeParse(identity);

  if (!result.success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid organization name reservation identity.",
    );
  }

  return createHash("sha256")
    .update(
      serializeReservationIdentity(result.data),
      "utf8",
    )
    .digest("hex");
}
