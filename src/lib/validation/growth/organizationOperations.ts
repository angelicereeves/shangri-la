import { z } from "zod";

import {
  GROWTH_ORGANIZATION_OPERATIONS,
  GROWTH_ORGANIZATION_CREATE_OPERATIONS,
  GROWTH_ORGANIZATION_UPDATE_OPERATIONS,
  GROWTH_ORGANIZATION_MOVE_OPERATIONS,
  GROWTH_ORGANIZATION_ARCHIVE_OPERATIONS,
  GROWTH_ORGANIZATION_RESTORE_OPERATIONS,
  GROWTH_ORGANIZATION_REORDER_OPERATIONS,
} from "@/types/growth/organizationOperations";

import type {
  GrowthOrganizationOperation,
  GrowthOrganizationCreateOperation,
  GrowthOrganizationVersionedOperation,
  GrowthOrganizationLifecycleOperation,
} from "@/types/growth/organizationOperations";

/* =========================================================
   Complete organization operation validation
========================================================= */

export const growthOrganizationOperationSchema =
  z.enum(GROWTH_ORGANIZATION_OPERATIONS);

/* =========================================================
   Operation family validation
========================================================= */

export const growthOrganizationCreateOperationSchema =
  z.enum(GROWTH_ORGANIZATION_CREATE_OPERATIONS);

export const growthOrganizationUpdateOperationSchema =
  z.enum(GROWTH_ORGANIZATION_UPDATE_OPERATIONS);

export const growthOrganizationMoveOperationSchema =
  z.enum(GROWTH_ORGANIZATION_MOVE_OPERATIONS);

export const growthOrganizationArchiveOperationSchema =
  z.enum(GROWTH_ORGANIZATION_ARCHIVE_OPERATIONS);

export const growthOrganizationRestoreOperationSchema =
  z.enum(GROWTH_ORGANIZATION_RESTORE_OPERATIONS);

export const growthOrganizationReorderOperationSchema =
  z.enum(GROWTH_ORGANIZATION_REORDER_OPERATIONS);

/* =========================================================
   Composite operation family validation
========================================================= */

export const growthOrganizationLifecycleOperationSchema =
  z.enum([
    ...GROWTH_ORGANIZATION_ARCHIVE_OPERATIONS,
    ...GROWTH_ORGANIZATION_RESTORE_OPERATIONS,
  ]);

export const growthOrganizationVersionedOperationSchema =
  z.enum([
    ...GROWTH_ORGANIZATION_UPDATE_OPERATIONS,
    ...GROWTH_ORGANIZATION_MOVE_OPERATIONS,
    ...GROWTH_ORGANIZATION_ARCHIVE_OPERATIONS,
    ...GROWTH_ORGANIZATION_RESTORE_OPERATIONS,
    ...GROWTH_ORGANIZATION_REORDER_OPERATIONS,
  ]);

/* =========================================================
   Runtime operation guards
========================================================= */

export function isGrowthOrganizationOperation(
  value: unknown,
): value is GrowthOrganizationOperation {
  return growthOrganizationOperationSchema
    .safeParse(value).success;
}

export function isGrowthOrganizationCreateOperation(
  value: unknown,
): value is GrowthOrganizationCreateOperation {
  return growthOrganizationCreateOperationSchema
    .safeParse(value).success;
}

export function isGrowthOrganizationVersionedOperation(
  value: unknown,
): value is GrowthOrganizationVersionedOperation {
  return growthOrganizationVersionedOperationSchema
    .safeParse(value).success;
}

export function isGrowthOrganizationLifecycleOperation(
  value: unknown,
): value is GrowthOrganizationLifecycleOperation {
  return growthOrganizationLifecycleOperationSchema
    .safeParse(value).success;
}
