import { z } from "zod";

import {
  GROWTH_INITIAL_ENTITY_VERSION,
} from "@/config/growth";

import {
  growthEntityMutationResultSchema,
} from "./operations";

/* =========================================================
   Shared organization creation result
========================================================= */

/**
 * Successful creation always produces a new entity
 * at its initial version.
 *
 * Idempotent retries return the original creation result.
 */
export const growthOrganizationCreationResultSchema =
  growthEntityMutationResultSchema.extend({
    version: z.literal(GROWTH_INITIAL_ENTITY_VERSION),

    changed: z.literal(true),
  });

/* =========================================================
   Shared existing entity mutation result
========================================================= */

/**
 * Meaningful mutations advance the entity version.
 * No-op mutations preserve the existing version.
 *
 * The relationship between the expected version,
 * resulting version, and changed status must be
 * verified by the mutation execution layer.
 */
export const growthOrganizationMutationResultSchema =
  growthEntityMutationResultSchema;

/* =========================================================
   Creation results
========================================================= */

export const growthCreateDomainResultSchema =
  growthOrganizationCreationResultSchema;

export const growthCreateCategoryResultSchema =
  growthOrganizationCreationResultSchema;

export const growthCreateSubcategoryResultSchema =
  growthOrganizationCreationResultSchema;

export const growthCreateTagResultSchema =
  growthOrganizationCreationResultSchema;

/* =========================================================
   Update results
========================================================= */

export const growthUpdateDomainResultSchema =
  growthOrganizationMutationResultSchema;

export const growthUpdateCategoryResultSchema =
  growthOrganizationMutationResultSchema;

export const growthUpdateSubcategoryResultSchema =
  growthOrganizationMutationResultSchema;

export const growthUpdateTagResultSchema =
  growthOrganizationMutationResultSchema;

/* =========================================================
   Movement results
========================================================= */

export const growthMoveCategoryResultSchema =
  growthOrganizationMutationResultSchema;

export const growthMoveSubcategoryResultSchema =
  growthOrganizationMutationResultSchema;

/* =========================================================
   Archival results
========================================================= */

export const growthArchiveDomainResultSchema =
  growthOrganizationMutationResultSchema;

export const growthArchiveCategoryResultSchema =
  growthOrganizationMutationResultSchema;

export const growthArchiveSubcategoryResultSchema =
  growthOrganizationMutationResultSchema;

export const growthArchiveTagResultSchema =
  growthOrganizationMutationResultSchema;

/* =========================================================
   Restoration results
========================================================= */

export const growthRestoreDomainResultSchema =
  growthOrganizationMutationResultSchema;

export const growthRestoreCategoryResultSchema =
  growthOrganizationMutationResultSchema;

export const growthRestoreSubcategoryResultSchema =
  growthOrganizationMutationResultSchema;

export const growthRestoreTagResultSchema =
  growthOrganizationMutationResultSchema;

/* =========================================================
   Reordering results
========================================================= */

export const growthReorderDomainResultSchema =
  growthOrganizationMutationResultSchema;

export const growthReorderCategoryResultSchema =
  growthOrganizationMutationResultSchema;

export const growthReorderSubcategoryResultSchema =
  growthOrganizationMutationResultSchema;

/* =========================================================
   Shared result contracts
========================================================= */

export type GrowthOrganizationCreationResult =
  Readonly<
    z.output<typeof growthOrganizationCreationResultSchema>
  >;

export type GrowthOrganizationMutationResult =
  Readonly<
    z.output<typeof growthOrganizationMutationResultSchema>
  >;

/* =========================================================
   Creation result contracts
========================================================= */

export type GrowthCreateDomainResult =
  GrowthOrganizationCreationResult;

export type GrowthCreateCategoryResult =
  GrowthOrganizationCreationResult;

export type GrowthCreateSubcategoryResult =
  GrowthOrganizationCreationResult;

export type GrowthCreateTagResult =
  GrowthOrganizationCreationResult;

/* =========================================================
   Update result contracts
========================================================= */

export type GrowthUpdateDomainResult =
  GrowthOrganizationMutationResult;

export type GrowthUpdateCategoryResult =
  GrowthOrganizationMutationResult;

export type GrowthUpdateSubcategoryResult =
  GrowthOrganizationMutationResult;

export type GrowthUpdateTagResult =
  GrowthOrganizationMutationResult;

/* =========================================================
   Movement result contracts
========================================================= */

export type GrowthMoveCategoryResult =
  GrowthOrganizationMutationResult;

export type GrowthMoveSubcategoryResult =
  GrowthOrganizationMutationResult;

/* =========================================================
   Archival result contracts
========================================================= */

export type GrowthArchiveDomainResult =
  GrowthOrganizationMutationResult;

export type GrowthArchiveCategoryResult =
  GrowthOrganizationMutationResult;

export type GrowthArchiveSubcategoryResult =
  GrowthOrganizationMutationResult;

export type GrowthArchiveTagResult =
  GrowthOrganizationMutationResult;

/* =========================================================
   Restoration result contracts
========================================================= */

export type GrowthRestoreDomainResult =
  GrowthOrganizationMutationResult;

export type GrowthRestoreCategoryResult =
  GrowthOrganizationMutationResult;

export type GrowthRestoreSubcategoryResult =
  GrowthOrganizationMutationResult;

export type GrowthRestoreTagResult =
  GrowthOrganizationMutationResult;

/* =========================================================
   Reordering result contracts
========================================================= */

export type GrowthReorderDomainResult =
  GrowthOrganizationMutationResult;

export type GrowthReorderCategoryResult =
  GrowthOrganizationMutationResult;

export type GrowthReorderSubcategoryResult =
  GrowthOrganizationMutationResult;
