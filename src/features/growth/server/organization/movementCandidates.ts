import "server-only";

import type {
  GrowthCategory,
  GrowthSubcategory,
} from "@/types/growth/organization";

import type {
  GrowthEntityId,
} from "@/types/growth/common";

import {
  growthEntityIdSchema,
} from "@/lib/validation/growth/primitives";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

/* =========================================================
   Movement candidate contracts
========================================================= */

export interface GrowthMovementCandidateResult<
  Entity extends GrowthCategory | GrowthSubcategory,
> {
  readonly candidate: Entity;

  readonly changed: boolean;

  readonly previousParentId: GrowthEntityId;

  readonly destinationParentId: GrowthEntityId;
}

/* =========================================================
   Destination validation
========================================================= */

function validateDestinationParentId(
  destinationParentId: unknown,
  entityId: GrowthEntityId,
): GrowthEntityId {
  const parsed =
    growthEntityIdSchema.safeParse(destinationParentId);

  if (!parsed.success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid organization movement destination identifier.",
    );
  }

  if (parsed.data === entityId) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "An organization entity cannot be its own parent.",
    );
  }

  return parsed.data;
}

/* =========================================================
   Category movement
========================================================= */

export function createGrowthCategoryMovementCandidate(
  stored: Readonly<GrowthCategory>,
  destinationDomainId: GrowthEntityId,
): GrowthMovementCandidateResult<GrowthCategory> {
  const destinationParentId =
    validateDestinationParentId(
      destinationDomainId,
      stored.id,
    );

  const previousParentId = stored.domainId;

  const candidate: GrowthCategory = {
    ...stored,
    domainId: destinationParentId,
  };

  return {
    candidate,

    changed:
      previousParentId !== destinationParentId,

    previousParentId,

    destinationParentId,
  };
}

/* =========================================================
   Subcategory movement
========================================================= */

export function createGrowthSubcategoryMovementCandidate(
  stored: Readonly<GrowthSubcategory>,
  destinationCategoryId: GrowthEntityId,
): GrowthMovementCandidateResult<GrowthSubcategory> {
  const destinationParentId =
    validateDestinationParentId(
      destinationCategoryId,
      stored.id,
    );

  const previousParentId = stored.categoryId;

  const candidate: GrowthSubcategory = {
    ...stored,
    categoryId: destinationParentId,
  };

  return {
    candidate,

    changed:
      previousParentId !== destinationParentId,

    previousParentId,

    destinationParentId,
  };
}
