import "server-only";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  resolveGrowthDomainHierarchy,
  resolveGrowthCategoryHierarchy,
  type GrowthResolvedDomainHierarchy,
  type GrowthResolvedCategoryHierarchy,
  type GrowthResolvedOrganizationHierarchy,
} from "./hierarchyResolution";

import {
  evaluateGrowthHierarchyAvailability,
} from "./hierarchyAvailability";

import type {
  GrowthDocumentLoadingContext,
} from "./documentLoadingContracts";

/* =========================================================
   Effective availability assertions
========================================================= */

export function assertGrowthHierarchyAvailable(
  hierarchy: GrowthResolvedOrganizationHierarchy,
): void {
  const availability =
    evaluateGrowthHierarchyAvailability(
      hierarchy,
    );

  if (!availability.available) {
    throw new GrowthDomainError(
      "REFERENCE_ARCHIVED",
      "The referenced Growth organization hierarchy is unavailable.",
    );
  }
}

export function assertGrowthAncestorsAvailable(
  hierarchy: GrowthResolvedOrganizationHierarchy,
): void {
  const availability =
    evaluateGrowthHierarchyAvailability(
      hierarchy,
    );

  if (!availability.ancestorsAvailable) {
    throw new GrowthDomainError(
      "REFERENCE_ARCHIVED",
      "The Growth organization has an archived ancestor.",
    );
  }
}

/* =========================================================
   Category destination validation
========================================================= */

/**
 * Resolves an available domain for category creation
 * or movement.
 *
 * The requested domain is a direct reference, not
 * an existing persisted parent relationship.
 */
export async function resolveGrowthCategoryParent(
  context: GrowthDocumentLoadingContext,
  domainId: string,
): Promise<GrowthResolvedDomainHierarchy> {
  const hierarchy =
    await resolveGrowthDomainHierarchy(
      context,
      {
        entityId: domainId,

        policy: {
          purpose: "reference",
          archive: "any",
        },
      },
    );

  assertGrowthHierarchyAvailable(hierarchy);

  return hierarchy;
}

/* =========================================================
   Subcategory destination validation
========================================================= */

/**
 * Resolves an available category and its authoritative
 * domain for subcategory creation or movement.
 */
export async function resolveGrowthSubcategoryParent(
  context: GrowthDocumentLoadingContext,
  categoryId: string,
): Promise<GrowthResolvedCategoryHierarchy> {
  const hierarchy =
    await resolveGrowthCategoryHierarchy(
      context,
      {
        entityId: categoryId,

        policy: {
          purpose: "reference",
          archive: "any",
        },
      },
    );

  assertGrowthHierarchyAvailable(hierarchy);

  return hierarchy;
}
