import type {
  GrowthOperationType,
} from "./operations";

/* =========================================================
   Organization creation operations
========================================================= */

export const GROWTH_ORGANIZATION_CREATE_OPERATIONS =
  Object.freeze([
    "organization.createDomain",
    "organization.createCategory",
    "organization.createSubcategory",
    "organization.createTag",
  ] as const satisfies readonly GrowthOperationType[]);

/* =========================================================
   Organization update operations
========================================================= */

export const GROWTH_ORGANIZATION_UPDATE_OPERATIONS =
  Object.freeze([
    "organization.updateDomain",
    "organization.updateCategory",
    "organization.updateSubcategory",
    "organization.updateTag",
  ] as const satisfies readonly GrowthOperationType[]);

/* =========================================================
   Organization movement operations
========================================================= */

export const GROWTH_ORGANIZATION_MOVE_OPERATIONS =
  Object.freeze([
    "organization.moveCategory",
    "organization.moveSubcategory",
  ] as const satisfies readonly GrowthOperationType[]);

/* =========================================================
   Organization archival operations
========================================================= */

export const GROWTH_ORGANIZATION_ARCHIVE_OPERATIONS =
  Object.freeze([
    "organization.archiveDomain",
    "organization.archiveCategory",
    "organization.archiveSubcategory",
    "organization.archiveTag",
  ] as const satisfies readonly GrowthOperationType[]);

/* =========================================================
   Organization restoration operations
========================================================= */

export const GROWTH_ORGANIZATION_RESTORE_OPERATIONS =
  Object.freeze([
    "organization.restoreDomain",
    "organization.restoreCategory",
    "organization.restoreSubcategory",
    "organization.restoreTag",
  ] as const satisfies readonly GrowthOperationType[]);

/* =========================================================
   Organization reordering operations
========================================================= */

export const GROWTH_ORGANIZATION_REORDER_OPERATIONS =
  Object.freeze([
    "organization.reorderDomain",
    "organization.reorderCategory",
    "organization.reorderSubcategory",
  ] as const satisfies readonly GrowthOperationType[]);

/* =========================================================
   Complete organization operation allowlist
========================================================= */

/**
 * Authoritative list of supported organization mutations.
 *
 * Membership establishes contract support, not permission
 * to execute a mutation.
 */
export const GROWTH_ORGANIZATION_OPERATIONS =
  Object.freeze([
    ...GROWTH_ORGANIZATION_CREATE_OPERATIONS,
    ...GROWTH_ORGANIZATION_UPDATE_OPERATIONS,
    ...GROWTH_ORGANIZATION_MOVE_OPERATIONS,
    ...GROWTH_ORGANIZATION_ARCHIVE_OPERATIONS,
    ...GROWTH_ORGANIZATION_RESTORE_OPERATIONS,
    ...GROWTH_ORGANIZATION_REORDER_OPERATIONS,
  ] as const satisfies readonly GrowthOperationType[]);

/* =========================================================
   Operation family types
========================================================= */

export type GrowthOrganizationCreateOperation =
  (typeof GROWTH_ORGANIZATION_CREATE_OPERATIONS)[number];

export type GrowthOrganizationUpdateOperation =
  (typeof GROWTH_ORGANIZATION_UPDATE_OPERATIONS)[number];

export type GrowthOrganizationMoveOperation =
  (typeof GROWTH_ORGANIZATION_MOVE_OPERATIONS)[number];

export type GrowthOrganizationArchiveOperation =
  (typeof GROWTH_ORGANIZATION_ARCHIVE_OPERATIONS)[number];

export type GrowthOrganizationRestoreOperation =
  (typeof GROWTH_ORGANIZATION_RESTORE_OPERATIONS)[number];

export type GrowthOrganizationReorderOperation =
  (typeof GROWTH_ORGANIZATION_REORDER_OPERATIONS)[number];

/* =========================================================
   Complete organization operation type
========================================================= */

export type GrowthOrganizationOperation =
  (typeof GROWTH_ORGANIZATION_OPERATIONS)[number];

/* =========================================================
   Composite operation families
========================================================= */

export type GrowthOrganizationLifecycleOperation =
  | GrowthOrganizationArchiveOperation
  | GrowthOrganizationRestoreOperation;

export type GrowthOrganizationVersionedOperation =
  Exclude<
    GrowthOrganizationOperation,
    GrowthOrganizationCreateOperation
  >;
