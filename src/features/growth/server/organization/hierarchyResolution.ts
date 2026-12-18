import "server-only";

import type {
  GrowthDomain,
  GrowthCategory,
  GrowthSubcategory,
} from "@/types/growth/organization";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  loadGrowthDomain,
  loadGrowthCategory,
  loadGrowthSubcategory,
} from "./organizationDocuments";

import type {
  GrowthDocumentLoadingContext,
  GrowthDocumentLoadingInput,
  GrowthLoadedDocument,
} from "./documentLoadingContracts";

/* =========================================================
   Resolved authoritative hierarchy contracts
========================================================= */

export interface GrowthResolvedDomainHierarchy {
  readonly kind: "domain";

  readonly domain: GrowthLoadedDocument<GrowthDomain>;
}

export interface GrowthResolvedCategoryHierarchy {
  readonly kind: "category";

  readonly domain: GrowthLoadedDocument<GrowthDomain>;

  readonly category: GrowthLoadedDocument<GrowthCategory>;
}

export interface GrowthResolvedSubcategoryHierarchy {
  readonly kind: "subcategory";

  readonly domain: GrowthLoadedDocument<GrowthDomain>;

  readonly category: GrowthLoadedDocument<GrowthCategory>;

  readonly subcategory:
    GrowthLoadedDocument<GrowthSubcategory>;
}

export type GrowthResolvedOrganizationHierarchy =
  | GrowthResolvedDomainHierarchy
  | GrowthResolvedCategoryHierarchy
  | GrowthResolvedSubcategoryHierarchy;

/* =========================================================
   Persisted parent loading
========================================================= */

/**
 * A missing directly requested reference is a normal
 * reference-resolution failure.
 *
 * A missing parent referenced by an authoritative stored
 * entity represents broken persisted hierarchy integrity.
 */
async function loadPersistedParent<Result>(
  load: () => Promise<Result>,
): Promise<Result> {
  try {
    return await load();
  } catch (error) {
    if (
      error instanceof GrowthDomainError &&
      error.code === "REFERENCE_NOT_FOUND"
    ) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Stored Growth organization references a missing parent.",
      );
    }

    throw error;
  }
}

/* =========================================================
   Domain hierarchy resolution
========================================================= */

export async function resolveGrowthDomainHierarchy(
  context: GrowthDocumentLoadingContext,
  input: GrowthDocumentLoadingInput,
): Promise<GrowthResolvedDomainHierarchy> {
  const domain = await loadGrowthDomain(
    context,
    input,
  );

  return {
    kind: "domain",
    domain,
  };
}

/* =========================================================
   Category hierarchy resolution
========================================================= */

export async function resolveGrowthCategoryHierarchy(
  context: GrowthDocumentLoadingContext,
  input: GrowthDocumentLoadingInput,
): Promise<GrowthResolvedCategoryHierarchy> {
  const category = await loadGrowthCategory(
    context,
    input,
  );

  const domain = await loadPersistedParent(
    () => loadGrowthDomain(
      context,
      {
        entityId: category.entity.domainId,

        policy: {
          purpose: "reference",
          archive: "any",
        },
      },
    ),
  );

  return {
    kind: "category",
    domain,
    category,
  };
}

/* =========================================================
   Subcategory hierarchy resolution
========================================================= */

export async function resolveGrowthSubcategoryHierarchy(
  context: GrowthDocumentLoadingContext,
  input: GrowthDocumentLoadingInput,
): Promise<GrowthResolvedSubcategoryHierarchy> {
  const subcategory = await loadGrowthSubcategory(
    context,
    input,
  );

  const categoryHierarchy = await loadPersistedParent(
    () => resolveGrowthCategoryHierarchy(
      context,
      {
        entityId: subcategory.entity.categoryId,

        policy: {
          purpose: "reference",
          archive: "any",
        },
      },
    ),
  );

  return {
    kind: "subcategory",

    domain: categoryHierarchy.domain,

    category: categoryHierarchy.category,

    subcategory,
  };
}
