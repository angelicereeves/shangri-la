import type { z } from "zod";

import type {
  GrowthOrganizationOperation,
  GrowthOrganizationCreateOperation,
} from "@/types/growth/organizationOperations";

import type {
  GrowthOrganizationRequest,
} from "./organizationRequests";

import type {
  GrowthOrganizationCreationResult,
  GrowthOrganizationMutationResult,
} from "./organizationResults";

import * as payloads from "./organizationMutations";
import * as requests from "./organizationRequests";
import * as results from "./organizationResults";

/* =========================================================
   Operation-specific contract relationships
========================================================= */

export type GrowthOrganizationRequestFor<
  Operation extends GrowthOrganizationOperation,
> = Extract<
  GrowthOrganizationRequest,
  { operationType: Operation }
>;

export type GrowthOrganizationPayloadFor<
  Operation extends GrowthOrganizationOperation,
> = GrowthOrganizationRequestFor<Operation>["payload"];

export type GrowthOrganizationResultFor<
  Operation extends GrowthOrganizationOperation,
> = Operation extends GrowthOrganizationCreateOperation
  ? GrowthOrganizationCreationResult
  : GrowthOrganizationMutationResult;

/* =========================================================
   Operation definition contract
========================================================= */

export interface GrowthOrganizationOperationDefinition<
  Operation extends GrowthOrganizationOperation,
> {
  readonly operationType: Operation;

  readonly payloadSchema: z.ZodType<
    GrowthOrganizationPayloadFor<Operation>
  >;

  readonly requestSchema: z.ZodType<
    GrowthOrganizationRequestFor<Operation>
  >;

  readonly resultSchema: z.ZodType<
    GrowthOrganizationResultFor<Operation>
  >;
}

/* =========================================================
   Complete operation registry contract
========================================================= */

export type GrowthOrganizationOperationRegistry = {
  readonly [Operation in GrowthOrganizationOperation]:
    GrowthOrganizationOperationDefinition<Operation>;
};

/* =========================================================
   Operation definition factory
========================================================= */

function defineOrganizationOperation<
  const Operation extends GrowthOrganizationOperation,
  PayloadSchema extends z.ZodType<
    GrowthOrganizationPayloadFor<NoInfer<Operation>>
  >,
  RequestSchema extends z.ZodType<
    GrowthOrganizationRequestFor<NoInfer<Operation>>
  >,
  ResultSchema extends z.ZodType<
    GrowthOrganizationResultFor<NoInfer<Operation>>
  >,
>(
  operationType: Operation,
  payloadSchema: PayloadSchema,
  requestSchema: RequestSchema,
  resultSchema: ResultSchema,
) {
  return Object.freeze({
    operationType,
    payloadSchema,
    requestSchema,
    resultSchema,
  });
}

/* =========================================================
   Authoritative organization operation registry
========================================================= */

/**
 * Maps supported organization operations to their
 * explicit validation contracts.
 *
 * Registry membership establishes contract support,
 * not authorization or permission to execute.
 *
 * Database handlers are intentionally excluded.
 */
export const GROWTH_ORGANIZATION_OPERATION_REGISTRY =
  Object.freeze({
    /* -----------------------------------------------------
       Creation
    ----------------------------------------------------- */

    "organization.createDomain":
      defineOrganizationOperation(
        "organization.createDomain",
        payloads.growthCreateDomainPayloadSchema,
        requests.growthCreateDomainRequestSchema,
        results.growthCreateDomainResultSchema,
      ),

    "organization.createCategory":
      defineOrganizationOperation(
        "organization.createCategory",
        payloads.growthCreateCategoryPayloadSchema,
        requests.growthCreateCategoryRequestSchema,
        results.growthCreateCategoryResultSchema,
      ),

    "organization.createSubcategory":
      defineOrganizationOperation(
        "organization.createSubcategory",
        payloads.growthCreateSubcategoryPayloadSchema,
        requests.growthCreateSubcategoryRequestSchema,
        results.growthCreateSubcategoryResultSchema,
      ),

    "organization.createTag":
      defineOrganizationOperation(
        "organization.createTag",
        payloads.growthCreateTagPayloadSchema,
        requests.growthCreateTagRequestSchema,
        results.growthCreateTagResultSchema,
      ),

    /* -----------------------------------------------------
       Updates
    ----------------------------------------------------- */

    "organization.updateDomain":
      defineOrganizationOperation(
        "organization.updateDomain",
        payloads.growthUpdateDomainPayloadSchema,
        requests.growthUpdateDomainRequestSchema,
        results.growthUpdateDomainResultSchema,
      ),

    "organization.updateCategory":
      defineOrganizationOperation(
        "organization.updateCategory",
        payloads.growthUpdateCategoryPayloadSchema,
        requests.growthUpdateCategoryRequestSchema,
        results.growthUpdateCategoryResultSchema,
      ),

    "organization.updateSubcategory":
      defineOrganizationOperation(
        "organization.updateSubcategory",
        payloads.growthUpdateSubcategoryPayloadSchema,
        requests.growthUpdateSubcategoryRequestSchema,
        results.growthUpdateSubcategoryResultSchema,
      ),

    "organization.updateTag":
      defineOrganizationOperation(
        "organization.updateTag",
        payloads.growthUpdateTagPayloadSchema,
        requests.growthUpdateTagRequestSchema,
        results.growthUpdateTagResultSchema,
      ),

    /* -----------------------------------------------------
       Movement
    ----------------------------------------------------- */

    "organization.moveCategory":
      defineOrganizationOperation(
        "organization.moveCategory",
        payloads.growthMoveCategoryPayloadSchema,
        requests.growthMoveCategoryRequestSchema,
        results.growthMoveCategoryResultSchema,
      ),

    "organization.moveSubcategory":
      defineOrganizationOperation(
        "organization.moveSubcategory",
        payloads.growthMoveSubcategoryPayloadSchema,
        requests.growthMoveSubcategoryRequestSchema,
        results.growthMoveSubcategoryResultSchema,
      ),

    /* -----------------------------------------------------
       Archival
    ----------------------------------------------------- */

    "organization.archiveDomain":
      defineOrganizationOperation(
        "organization.archiveDomain",
        payloads.growthArchiveDomainPayloadSchema,
        requests.growthArchiveDomainRequestSchema,
        results.growthArchiveDomainResultSchema,
      ),

    "organization.archiveCategory":
      defineOrganizationOperation(
        "organization.archiveCategory",
        payloads.growthArchiveCategoryPayloadSchema,
        requests.growthArchiveCategoryRequestSchema,
        results.growthArchiveCategoryResultSchema,
      ),

    "organization.archiveSubcategory":
      defineOrganizationOperation(
        "organization.archiveSubcategory",
        payloads.growthArchiveSubcategoryPayloadSchema,
        requests.growthArchiveSubcategoryRequestSchema,
        results.growthArchiveSubcategoryResultSchema,
      ),

    "organization.archiveTag":
      defineOrganizationOperation(
        "organization.archiveTag",
        payloads.growthArchiveTagPayloadSchema,
        requests.growthArchiveTagRequestSchema,
        results.growthArchiveTagResultSchema,
      ),

    /* -----------------------------------------------------
       Restoration
    ----------------------------------------------------- */

    "organization.restoreDomain":
      defineOrganizationOperation(
        "organization.restoreDomain",
        payloads.growthRestoreDomainPayloadSchema,
        requests.growthRestoreDomainRequestSchema,
        results.growthRestoreDomainResultSchema,
      ),

    "organization.restoreCategory":
      defineOrganizationOperation(
        "organization.restoreCategory",
        payloads.growthRestoreCategoryPayloadSchema,
        requests.growthRestoreCategoryRequestSchema,
        results.growthRestoreCategoryResultSchema,
      ),

    "organization.restoreSubcategory":
      defineOrganizationOperation(
        "organization.restoreSubcategory",
        payloads.growthRestoreSubcategoryPayloadSchema,
        requests.growthRestoreSubcategoryRequestSchema,
        results.growthRestoreSubcategoryResultSchema,
      ),

    "organization.restoreTag":
      defineOrganizationOperation(
        "organization.restoreTag",
        payloads.growthRestoreTagPayloadSchema,
        requests.growthRestoreTagRequestSchema,
        results.growthRestoreTagResultSchema,
      ),

    /* -----------------------------------------------------
       Reordering
    ----------------------------------------------------- */

    "organization.reorderDomain":
      defineOrganizationOperation(
        "organization.reorderDomain",
        payloads.growthReorderDomainPayloadSchema,
        requests.growthReorderDomainRequestSchema,
        results.growthReorderDomainResultSchema,
      ),

    "organization.reorderCategory":
      defineOrganizationOperation(
        "organization.reorderCategory",
        payloads.growthReorderCategoryPayloadSchema,
        requests.growthReorderCategoryRequestSchema,
        results.growthReorderCategoryResultSchema,
      ),

    "organization.reorderSubcategory":
      defineOrganizationOperation(
        "organization.reorderSubcategory",
        payloads.growthReorderSubcategoryPayloadSchema,
        requests.growthReorderSubcategoryRequestSchema,
        results.growthReorderSubcategoryResultSchema,
      ),
  } satisfies GrowthOrganizationOperationRegistry);

/* =========================================================
   Concrete registry entry contracts
========================================================= */

export type GrowthOrganizationRegistry =
  typeof GROWTH_ORGANIZATION_OPERATION_REGISTRY;

export type GrowthOrganizationRegistryEntry<
  Operation extends GrowthOrganizationOperation =
    GrowthOrganizationOperation,
> = GrowthOrganizationRegistry[Operation];

/* =========================================================
   Registry-derived schema contracts
========================================================= */

export type GrowthOrganizationPayloadSchemaFor<
  Operation extends GrowthOrganizationOperation,
> = GrowthOrganizationRegistryEntry<Operation>["payloadSchema"];

export type GrowthOrganizationRequestSchemaFor<
  Operation extends GrowthOrganizationOperation,
> = GrowthOrganizationRegistryEntry<Operation>["requestSchema"];

export type GrowthOrganizationResultSchemaFor<
  Operation extends GrowthOrganizationOperation,
> = GrowthOrganizationRegistryEntry<Operation>["resultSchema"];
