import "server-only";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  assertGrowthNameReservationProvenance,
  type GrowthNameReservationLoadingContext,
} from "./nameReservationLoader";

import type {
  GrowthExistingNameReservation,
} from "./nameReservationAssertions";

import {
  resolveGrowthDomainHierarchy,
  resolveGrowthCategoryHierarchy,
  resolveGrowthSubcategoryHierarchy,
} from "./hierarchyResolution";

import {
  loadGrowthTag,
} from "./organizationDocuments";

import {
  deriveGrowthEntityReservationIdentity,
  type GrowthReservationIdentityEntity,
} from "./entityReservationIdentity";

import {
  parseGrowthOrganizationNameReservation,
} from "./nameReservationDocuments";

import type {
  GrowthDocumentLoadingInput,
} from "./documentLoadingContracts";

/* =========================================================
   Authoritative holder loading
========================================================= */

async function loadReservationHolder(
  context: GrowthNameReservationLoadingContext,
  loaded: GrowthExistingNameReservation,
): Promise<GrowthReservationIdentityEntity> {
  const input: GrowthDocumentLoadingInput = {
    entityId: loaded.reservation.entityId,

    policy: {
      purpose: "reference",
      archive: "any",
    },
  };

  switch (loaded.reservation.scope.kind) {
    case "domain": {
      const hierarchy =
        await resolveGrowthDomainHierarchy(
          context,
          input,
        );

      return {
        kind: "domain",
        entity: hierarchy.domain.entity,
      };
    }

    case "category": {
      const hierarchy =
        await resolveGrowthCategoryHierarchy(
          context,
          input,
        );

      return {
        kind: "category",
        entity: hierarchy.category.entity,
      };
    }

    case "subcategory": {
      const hierarchy =
        await resolveGrowthSubcategoryHierarchy(
          context,
          input,
        );

      return {
        kind: "subcategory",
        entity: hierarchy.subcategory.entity,
      };
    }

    case "tag": {
      const tag = await loadGrowthTag(
        context,
        input,
      );

      return {
        kind: "tag",
        entity: tag.entity,
      };
    }

    default:
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Unsupported reservation holder kind.",
      );
  }
}

/* =========================================================
   Reservation holder resolution and validation
========================================================= */

/**
 * Validates an existing reservation against its
 * authoritative persisted holder.
 *
 * Archived entities retain their reservations.
 * Archived ancestors do not invalidate ownership.
 *
 * This function performs reads only and must be called
 * before any transaction writes are staged.
 */
export async function resolveGrowthNameReservationHolder(
  context: GrowthNameReservationLoadingContext,
  loaded: GrowthExistingNameReservation,
): Promise<GrowthReservationIdentityEntity> {
  assertGrowthNameReservationProvenance(
    context,
    loaded,
  );

  if (loaded.status !== "existing") {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Cannot resolve the holder of a missing reservation.",
    );
  }

  let holder: GrowthReservationIdentityEntity;

  try {
    holder = await loadReservationHolder(
      context,
      loaded,
    );
  } catch (error) {
    if (
      error instanceof GrowthDomainError &&
      error.code === "REFERENCE_NOT_FOUND"
    ) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Stored name reservation references a missing holder.",
      );
    }

    throw error;
  }

  assertGrowthNameReservationProvenance(
    context,
    loaded,
  );

  if (
    holder.entity.id !== loaded.reservation.entityId
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Reservation holder identifier does not match.",
    );
  }

  if (
    holder.entity.userId !== context.userId ||
    holder.entity.userId !== loaded.reservation.userId
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Reservation holder ownership does not match.",
    );
  }

  const identity =
    deriveGrowthEntityReservationIdentity(
      holder,
    );

  parseGrowthOrganizationNameReservation(
    loaded.reservation,
    {
      documentId: loaded.documentId,
      userId: context.userId,
      identity,
    },
  );

  return holder;
}
