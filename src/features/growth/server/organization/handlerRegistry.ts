import "server-only";

import type {
  GrowthOrganizationMutationHandlerRegistry,
} from "./transactionContracts";

import { handleGrowthCreateDomain } from "./handlers/createDomain";
import { handleGrowthCreateCategory } from "./handlers/createCategory";
import { handleGrowthCreateSubcategory } from "./handlers/createSubcategory";
import { handleGrowthCreateTag } from "./handlers/createTag";

import { handleGrowthUpdateDomain } from "./handlers/updateDomain";
import { handleGrowthUpdateCategory } from "./handlers/updateCategory";
import { handleGrowthUpdateSubcategory } from "./handlers/updateSubcategory";
import { handleGrowthUpdateTag } from "./handlers/updateTag";

import { handleGrowthMoveCategory } from "./handlers/moveCategory";
import { handleGrowthMoveSubcategory } from "./handlers/moveSubcategory";

import { handleGrowthArchiveDomain } from "./handlers/archiveDomain";
import { handleGrowthArchiveCategory } from "./handlers/archiveCategory";
import { handleGrowthArchiveSubcategory } from "./handlers/archiveSubcategory";
import { handleGrowthArchiveTag } from "./handlers/archiveTag";

import { handleGrowthRestoreDomain } from "./handlers/restoreDomain";
import { handleGrowthRestoreCategory } from "./handlers/restoreCategory";
import { handleGrowthRestoreSubcategory } from "./handlers/restoreSubcategory";
import { handleGrowthRestoreTag } from "./handlers/restoreTag";

import { handleGrowthReorderDomain } from "./handlers/reorderDomain";
import { handleGrowthReorderCategory } from "./handlers/reorderCategory";
import { handleGrowthReorderSubcategory } from "./handlers/reorderSubcategory";

/**
 * Complete server-only registry of trusted organization
 * mutation handlers.
 *
 * Registry membership does not establish authorization.
 */
export const GROWTH_ORGANIZATION_HANDLER_REGISTRY:
  GrowthOrganizationMutationHandlerRegistry =
  Object.freeze({
    "organization.createDomain":
      handleGrowthCreateDomain,

    "organization.createCategory":
      handleGrowthCreateCategory,

    "organization.createSubcategory":
      handleGrowthCreateSubcategory,

    "organization.createTag":
      handleGrowthCreateTag,

    "organization.updateDomain":
      handleGrowthUpdateDomain,

    "organization.updateCategory":
      handleGrowthUpdateCategory,

    "organization.updateSubcategory":
      handleGrowthUpdateSubcategory,

    "organization.updateTag":
      handleGrowthUpdateTag,

    "organization.moveCategory":
      handleGrowthMoveCategory,

    "organization.moveSubcategory":
      handleGrowthMoveSubcategory,

    "organization.archiveDomain":
      handleGrowthArchiveDomain,

    "organization.archiveCategory":
      handleGrowthArchiveCategory,

    "organization.archiveSubcategory":
      handleGrowthArchiveSubcategory,

    "organization.archiveTag":
      handleGrowthArchiveTag,

    "organization.restoreDomain":
      handleGrowthRestoreDomain,

    "organization.restoreCategory":
      handleGrowthRestoreCategory,

    "organization.restoreSubcategory":
      handleGrowthRestoreSubcategory,

    "organization.restoreTag":
      handleGrowthRestoreTag,

    "organization.reorderDomain":
      handleGrowthReorderDomain,

    "organization.reorderCategory":
      handleGrowthReorderCategory,

    "organization.reorderSubcategory":
      handleGrowthReorderSubcategory,
  } satisfies GrowthOrganizationMutationHandlerRegistry);
