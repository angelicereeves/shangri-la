import "server-only";

import type {
  GrowthDomain,
  GrowthCategory,
  GrowthSubcategory,
  GrowthTag,
  GrowthOrganizationNameScope,
} from "@/types/growth/organization";

import type {
  GrowthOrganizationNameReservationIdentity,
} from "@/types/growth/organizationNameReservation";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  createGrowthOrganizationNameReservationIdentity,
} from "./nameReservationIdentity";

/* =========================================================
   Explicit entity identity inputs
========================================================= */

export type GrowthReservationIdentityEntity =
  | {
      readonly kind: "domain";

      readonly entity: Readonly<GrowthDomain>;
    }
  | {
      readonly kind: "category";

      readonly entity: Readonly<GrowthCategory>;
    }
  | {
      readonly kind: "subcategory";

      readonly entity: Readonly<GrowthSubcategory>;
    }
  | {
      readonly kind: "tag";

      readonly entity: Readonly<GrowthTag>;
    };

/* =========================================================
   Integrity failures
========================================================= */

function identityIntegrityError(
  message: string,
): never {
  throw new GrowthDomainError(
    "INTEGRITY_ERROR",
    message,
  );
}

/* =========================================================
   Entity-derived uniqueness scope
========================================================= */

function resolveEntityScope(
  input: GrowthReservationIdentityEntity,
): GrowthOrganizationNameScope {
  switch (input.kind) {
    case "domain":
      if (input.entity.kind !== "domain") {
        return identityIntegrityError(
          "Reservation entity kind does not match domain.",
        );
      }

      return {
        kind: "domain",
      };

    case "category":
      if (input.entity.kind !== "category") {
        return identityIntegrityError(
          "Reservation entity kind does not match category.",
        );
      }

      if (
        input.entity.domainId === input.entity.id
      ) {
        return identityIntegrityError(
          "Category reservation references its own entity as parent.",
        );
      }

      return {
        kind: "category",
        domainId: input.entity.domainId,
      };

    case "subcategory":
      if (input.entity.kind !== "subcategory") {
        return identityIntegrityError(
          "Reservation entity kind does not match subcategory.",
        );
      }

      if (
        input.entity.categoryId === input.entity.id
      ) {
        return identityIntegrityError(
          "Subcategory reservation references its own entity as parent.",
        );
      }

      return {
        kind: "subcategory",
        categoryId: input.entity.categoryId,
      };

    case "tag":
      if ("kind" in input.entity) {
        return identityIntegrityError(
          "Reservation entity kind does not match tag.",
        );
      }

      return {
        kind: "tag",
      };

    default:
      return identityIntegrityError(
        "Unsupported reservation entity kind.",
      );
  }
}

/* =========================================================
   Canonical entity reservation identity
========================================================= */

/**
 * Derives a reservation identity from an authoritative
 * entity or a validated mutation candidate.
 *
 * The entity's persisted normalized name must agree
 * with the canonical normalization of its actual name.
 *
 * Archive state does not affect reservation identity.
 *
 * This utility performs no database reads or writes.
 */
export function deriveGrowthEntityReservationIdentity(
  input: GrowthReservationIdentityEntity,
): GrowthOrganizationNameReservationIdentity {
  const scope = resolveEntityScope(input);

  let identity: GrowthOrganizationNameReservationIdentity;

  try {
    identity =
      createGrowthOrganizationNameReservationIdentity(
        scope,
        input.entity.name,
      );
  } catch (error) {
    if (
      error instanceof GrowthDomainError &&
      error.code === "VALIDATION_FAILED"
    ) {
      return identityIntegrityError(
        "Growth entity has an invalid reservation identity.",
      );
    }

    throw error;
  }

  if (
    identity.normalizedName !==
    input.entity.normalizedName
  ) {
    return identityIntegrityError(
      "Growth entity normalized name does not match its reservation identity.",
    );
  }

  return identity;
}
