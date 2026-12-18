import type { z } from "zod";

import {
  createGrowthMutationRequestSchema,
} from "./operations";

import {
  growthCreateDomainPayloadSchema,
  growthCreateCategoryPayloadSchema,
  growthCreateSubcategoryPayloadSchema,
  growthCreateTagPayloadSchema,

  growthUpdateDomainPayloadSchema,
  growthUpdateCategoryPayloadSchema,
  growthUpdateSubcategoryPayloadSchema,
  growthUpdateTagPayloadSchema,

  growthMoveCategoryPayloadSchema,
  growthMoveSubcategoryPayloadSchema,

  growthArchiveDomainPayloadSchema,
  growthArchiveCategoryPayloadSchema,
  growthArchiveSubcategoryPayloadSchema,
  growthArchiveTagPayloadSchema,

  growthRestoreDomainPayloadSchema,
  growthRestoreCategoryPayloadSchema,
  growthRestoreSubcategoryPayloadSchema,
  growthRestoreTagPayloadSchema,

  growthReorderDomainPayloadSchema,
  growthReorderCategoryPayloadSchema,
  growthReorderSubcategoryPayloadSchema,
} from "./organizationMutations";

/* =========================================================
   Creation requests
========================================================= */

export const growthCreateDomainRequestSchema =
  createGrowthMutationRequestSchema(
    "organization.createDomain",
    growthCreateDomainPayloadSchema,
  );

export const growthCreateCategoryRequestSchema =
  createGrowthMutationRequestSchema(
    "organization.createCategory",
    growthCreateCategoryPayloadSchema,
  );

export const growthCreateSubcategoryRequestSchema =
  createGrowthMutationRequestSchema(
    "organization.createSubcategory",
    growthCreateSubcategoryPayloadSchema,
  );

export const growthCreateTagRequestSchema =
  createGrowthMutationRequestSchema(
    "organization.createTag",
    growthCreateTagPayloadSchema,
  );

/* =========================================================
   Update requests
========================================================= */

export const growthUpdateDomainRequestSchema =
  createGrowthMutationRequestSchema(
    "organization.updateDomain",
    growthUpdateDomainPayloadSchema,
  );

export const growthUpdateCategoryRequestSchema =
  createGrowthMutationRequestSchema(
    "organization.updateCategory",
    growthUpdateCategoryPayloadSchema,
  );

export const growthUpdateSubcategoryRequestSchema =
  createGrowthMutationRequestSchema(
    "organization.updateSubcategory",
    growthUpdateSubcategoryPayloadSchema,
  );

export const growthUpdateTagRequestSchema =
  createGrowthMutationRequestSchema(
    "organization.updateTag",
    growthUpdateTagPayloadSchema,
  );

/* =========================================================
   Movement requests
========================================================= */

export const growthMoveCategoryRequestSchema =
  createGrowthMutationRequestSchema(
    "organization.moveCategory",
    growthMoveCategoryPayloadSchema,
  );

export const growthMoveSubcategoryRequestSchema =
  createGrowthMutationRequestSchema(
    "organization.moveSubcategory",
    growthMoveSubcategoryPayloadSchema,
  );

/* =========================================================
   Archival requests
========================================================= */

export const growthArchiveDomainRequestSchema =
  createGrowthMutationRequestSchema(
    "organization.archiveDomain",
    growthArchiveDomainPayloadSchema,
  );

export const growthArchiveCategoryRequestSchema =
  createGrowthMutationRequestSchema(
    "organization.archiveCategory",
    growthArchiveCategoryPayloadSchema,
  );

export const growthArchiveSubcategoryRequestSchema =
  createGrowthMutationRequestSchema(
    "organization.archiveSubcategory",
    growthArchiveSubcategoryPayloadSchema,
  );

export const growthArchiveTagRequestSchema =
  createGrowthMutationRequestSchema(
    "organization.archiveTag",
    growthArchiveTagPayloadSchema,
  );

/* =========================================================
   Restoration requests
========================================================= */

export const growthRestoreDomainRequestSchema =
  createGrowthMutationRequestSchema(
    "organization.restoreDomain",
    growthRestoreDomainPayloadSchema,
  );

export const growthRestoreCategoryRequestSchema =
  createGrowthMutationRequestSchema(
    "organization.restoreCategory",
    growthRestoreCategoryPayloadSchema,
  );

export const growthRestoreSubcategoryRequestSchema =
  createGrowthMutationRequestSchema(
    "organization.restoreSubcategory",
    growthRestoreSubcategoryPayloadSchema,
  );

export const growthRestoreTagRequestSchema =
  createGrowthMutationRequestSchema(
    "organization.restoreTag",
    growthRestoreTagPayloadSchema,
  );

/* =========================================================
   Reordering requests
========================================================= */

export const growthReorderDomainRequestSchema =
  createGrowthMutationRequestSchema(
    "organization.reorderDomain",
    growthReorderDomainPayloadSchema,
  );

export const growthReorderCategoryRequestSchema =
  createGrowthMutationRequestSchema(
    "organization.reorderCategory",
    growthReorderCategoryPayloadSchema,
  );

export const growthReorderSubcategoryRequestSchema =
  createGrowthMutationRequestSchema(
    "organization.reorderSubcategory",
    growthReorderSubcategoryPayloadSchema,
  );

/* =========================================================
   Creation request contracts
========================================================= */

export type GrowthCreateDomainRequest =
  Readonly<
    z.output<typeof growthCreateDomainRequestSchema>
  >;

export type GrowthCreateCategoryRequest =
  Readonly<
    z.output<typeof growthCreateCategoryRequestSchema>
  >;

export type GrowthCreateSubcategoryRequest =
  Readonly<
    z.output<typeof growthCreateSubcategoryRequestSchema>
  >;

export type GrowthCreateTagRequest =
  Readonly<
    z.output<typeof growthCreateTagRequestSchema>
  >;

/* =========================================================
   Update request contracts
========================================================= */

export type GrowthUpdateDomainRequest =
  Readonly<
    z.output<typeof growthUpdateDomainRequestSchema>
  >;

export type GrowthUpdateCategoryRequest =
  Readonly<
    z.output<typeof growthUpdateCategoryRequestSchema>
  >;

export type GrowthUpdateSubcategoryRequest =
  Readonly<
    z.output<typeof growthUpdateSubcategoryRequestSchema>
  >;

export type GrowthUpdateTagRequest =
  Readonly<
    z.output<typeof growthUpdateTagRequestSchema>
  >;

/* =========================================================
   Movement request contracts
========================================================= */

export type GrowthMoveCategoryRequest =
  Readonly<
    z.output<typeof growthMoveCategoryRequestSchema>
  >;

export type GrowthMoveSubcategoryRequest =
  Readonly<
    z.output<typeof growthMoveSubcategoryRequestSchema>
  >;

/* =========================================================
   Archival request contracts
========================================================= */

export type GrowthArchiveDomainRequest =
  Readonly<
    z.output<typeof growthArchiveDomainRequestSchema>
  >;

export type GrowthArchiveCategoryRequest =
  Readonly<
    z.output<typeof growthArchiveCategoryRequestSchema>
  >;

export type GrowthArchiveSubcategoryRequest =
  Readonly<
    z.output<typeof growthArchiveSubcategoryRequestSchema>
  >;

export type GrowthArchiveTagRequest =
  Readonly<
    z.output<typeof growthArchiveTagRequestSchema>
  >;

/* =========================================================
   Restoration request contracts
========================================================= */

export type GrowthRestoreDomainRequest =
  Readonly<
    z.output<typeof growthRestoreDomainRequestSchema>
  >;

export type GrowthRestoreCategoryRequest =
  Readonly<
    z.output<typeof growthRestoreCategoryRequestSchema>
  >;

export type GrowthRestoreSubcategoryRequest =
  Readonly<
    z.output<typeof growthRestoreSubcategoryRequestSchema>
  >;

export type GrowthRestoreTagRequest =
  Readonly<
    z.output<typeof growthRestoreTagRequestSchema>
  >;

/* =========================================================
   Reordering request contracts
========================================================= */

export type GrowthReorderDomainRequest =
  Readonly<
    z.output<typeof growthReorderDomainRequestSchema>
  >;

export type GrowthReorderCategoryRequest =
  Readonly<
    z.output<typeof growthReorderCategoryRequestSchema>
  >;

export type GrowthReorderSubcategoryRequest =
  Readonly<
    z.output<typeof growthReorderSubcategoryRequestSchema>
  >;

/* =========================================================
   Operation family request unions
========================================================= */

export type GrowthOrganizationCreateRequest =
  | GrowthCreateDomainRequest
  | GrowthCreateCategoryRequest
  | GrowthCreateSubcategoryRequest
  | GrowthCreateTagRequest;

export type GrowthOrganizationUpdateRequest =
  | GrowthUpdateDomainRequest
  | GrowthUpdateCategoryRequest
  | GrowthUpdateSubcategoryRequest
  | GrowthUpdateTagRequest;

export type GrowthOrganizationMoveRequest =
  | GrowthMoveCategoryRequest
  | GrowthMoveSubcategoryRequest;

export type GrowthOrganizationArchiveRequest =
  | GrowthArchiveDomainRequest
  | GrowthArchiveCategoryRequest
  | GrowthArchiveSubcategoryRequest
  | GrowthArchiveTagRequest;

export type GrowthOrganizationRestoreRequest =
  | GrowthRestoreDomainRequest
  | GrowthRestoreCategoryRequest
  | GrowthRestoreSubcategoryRequest
  | GrowthRestoreTagRequest;

export type GrowthOrganizationReorderRequest =
  | GrowthReorderDomainRequest
  | GrowthReorderCategoryRequest
  | GrowthReorderSubcategoryRequest;

/* =========================================================
   Composite request families
========================================================= */

export type GrowthOrganizationLifecycleRequest =
  | GrowthOrganizationArchiveRequest
  | GrowthOrganizationRestoreRequest;

export type GrowthOrganizationVersionedRequest =
  | GrowthOrganizationUpdateRequest
  | GrowthOrganizationMoveRequest
  | GrowthOrganizationLifecycleRequest
  | GrowthOrganizationReorderRequest;

/* =========================================================
   Complete organization request contract
========================================================= */

export type GrowthOrganizationRequest =
  | GrowthOrganizationCreateRequest
  | GrowthOrganizationVersionedRequest;
