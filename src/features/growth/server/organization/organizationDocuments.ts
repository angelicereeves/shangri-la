import "server-only";

import { COLLECTIONS } from "@/config/database";

import {
  growthDomainSchema,
  growthCategorySchema,
  growthSubcategorySchema,
  growthTagSchema,
} from "@/lib/validation/growth/organizationDocuments";

import {
  loadGrowthDocument,
} from "./documentLoader";

import type {
  GrowthDocumentLoadingContext,
  GrowthDocumentLoadingInput,
} from "./documentLoadingContracts";

/* =========================================================
   Domain loading
========================================================= */

export function loadGrowthDomain(
  context: GrowthDocumentLoadingContext,
  input: GrowthDocumentLoadingInput,
) {
  return loadGrowthDocument(
    context,
    input,
    COLLECTIONS.GROWTH_DOMAINS,
    growthDomainSchema,
  );
}

/* =========================================================
   Category loading
========================================================= */

export function loadGrowthCategory(
  context: GrowthDocumentLoadingContext,
  input: GrowthDocumentLoadingInput,
) {
  return loadGrowthDocument(
    context,
    input,
    COLLECTIONS.GROWTH_CATEGORIES,
    growthCategorySchema,
  );
}

/* =========================================================
   Subcategory loading
========================================================= */

export function loadGrowthSubcategory(
  context: GrowthDocumentLoadingContext,
  input: GrowthDocumentLoadingInput,
) {
  return loadGrowthDocument(
    context,
    input,
    COLLECTIONS.GROWTH_CATEGORIES,
    growthSubcategorySchema,
  );
}

/* =========================================================
   Tag loading
========================================================= */

export function loadGrowthTag(
  context: GrowthDocumentLoadingContext,
  input: GrowthDocumentLoadingInput,
) {
  return loadGrowthDocument(
    context,
    input,
    COLLECTIONS.GROWTH_TAGS,
    growthTagSchema,
  );
}
