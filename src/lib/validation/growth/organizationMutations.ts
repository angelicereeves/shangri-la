import { z } from "zod";

import {
  growthEntityIdSchema,
  growthNameSchema,
  growthTagNameSchema,
  growthDescriptionSchema,
  growthOrderSchema,
} from "./primitives";

import {
  growthVersionedMutationShape,
} from "./operations";

import {
  growthOrganizationEditableShape,
  growthTagEditableShape,
  growthOrganizationColorSchema,
  growthOrganizationIconSchema,
} from "./organization";

/* =========================================================
   Domain creation
========================================================= */

export const growthCreateDomainPayloadSchema =
  z.strictObject({
    ...growthOrganizationEditableShape,
  });

/* =========================================================
   Category creation
========================================================= */

export const growthCreateCategoryPayloadSchema =
  z.strictObject({
    ...growthOrganizationEditableShape,

    domainId: growthEntityIdSchema,
  });

/* =========================================================
   Subcategory creation
========================================================= */

export const growthCreateSubcategoryPayloadSchema =
  z.strictObject({
    ...growthOrganizationEditableShape,

    categoryId: growthEntityIdSchema,
  });

/* =========================================================
   Tag creation
========================================================= */

export const growthCreateTagPayloadSchema =
  z.strictObject({
    ...growthTagEditableShape,
  });

/* =========================================================
   Creation payload contracts
========================================================= */

export type GrowthCreateDomainPayload =
  z.output<typeof growthCreateDomainPayloadSchema>;

export type GrowthCreateCategoryPayload =
  z.output<typeof growthCreateCategoryPayloadSchema>;

export type GrowthCreateSubcategoryPayload =
  z.output<typeof growthCreateSubcategoryPayloadSchema>;

export type GrowthCreateTagPayload =
  z.output<typeof growthCreateTagPayloadSchema>;

/* =========================================================
   Partial update validation
========================================================= */

/**
 * Explicit undefined is equivalent to an omitted field.
 * Null is an intentional removal of an optional field.
 */
function hasGrowthOrganizationChanges(
  changes: Record<string, unknown>,
): boolean {
  return Object.values(changes).some(
    (value) => value !== undefined,
  );
}

/* =========================================================
   Editable organization changes
========================================================= */

export const growthOrganizationChangesSchema = z
  .strictObject({
    name: growthNameSchema.optional(),

    description: growthDescriptionSchema
      .nullable()
      .optional(),

    color: growthOrganizationColorSchema
      .nullable()
      .optional(),

    icon: growthOrganizationIconSchema
      .nullable()
      .optional(),
  })
  .refine(
    hasGrowthOrganizationChanges,
    "At least one editable field must be provided.",
  );

/* =========================================================
   Editable tag changes
========================================================= */

export const growthTagChangesSchema = z
  .strictObject({
    name: growthTagNameSchema.optional(),

    description: growthDescriptionSchema
      .nullable()
      .optional(),

    color: growthOrganizationColorSchema
      .nullable()
      .optional(),
  })
  .refine(
    hasGrowthOrganizationChanges,
    "At least one editable field must be provided.",
  );

/* =========================================================
   Domain updates
========================================================= */

export const growthUpdateDomainPayloadSchema =
  z.strictObject({
    ...growthVersionedMutationShape,

    changes: growthOrganizationChangesSchema,
  });

/* =========================================================
   Category updates
========================================================= */

export const growthUpdateCategoryPayloadSchema =
  z.strictObject({
    ...growthVersionedMutationShape,

    changes: growthOrganizationChangesSchema,
  });

/* =========================================================
   Subcategory updates
========================================================= */

export const growthUpdateSubcategoryPayloadSchema =
  z.strictObject({
    ...growthVersionedMutationShape,

    changes: growthOrganizationChangesSchema,
  });

/* =========================================================
   Tag updates
========================================================= */

export const growthUpdateTagPayloadSchema =
  z.strictObject({
    ...growthVersionedMutationShape,

    changes: growthTagChangesSchema,
  });

/* =========================================================
   Partial update contracts
========================================================= */

export type GrowthOrganizationChanges =
  z.output<typeof growthOrganizationChangesSchema>;

export type GrowthTagChanges =
  z.output<typeof growthTagChangesSchema>;

export type GrowthUpdateDomainPayload =
  z.output<typeof growthUpdateDomainPayloadSchema>;

export type GrowthUpdateCategoryPayload =
  z.output<typeof growthUpdateCategoryPayloadSchema>;

export type GrowthUpdateSubcategoryPayload =
  z.output<typeof growthUpdateSubcategoryPayloadSchema>;

export type GrowthUpdateTagPayload =
  z.output<typeof growthUpdateTagPayloadSchema>;

/* =========================================================
   Category movement
========================================================= */

/**
 * Changes a category's direct parent domain.
 *
 * Destination existence, ownership, availability, and
 * uniqueness must be verified by the mutation service.
 */
export const growthMoveCategoryPayloadSchema = z
  .strictObject({
    ...growthVersionedMutationShape,

    domainId: growthEntityIdSchema,
  })
  .refine(
    (payload) =>
      payload.entityId !== payload.domainId,
    {
      path: ["domainId"],

      message:
        "A category cannot reference itself as its parent.",
    },
  );

/* =========================================================
   Subcategory movement
========================================================= */

/**
 * Changes a subcategory's direct parent category.
 *
 * Existing associations continue to reference the same
 * subcategory identifier after movement.
 */
export const growthMoveSubcategoryPayloadSchema = z
  .strictObject({
    ...growthVersionedMutationShape,

    categoryId: growthEntityIdSchema,
  })
  .refine(
    (payload) =>
      payload.entityId !== payload.categoryId,
    {
      path: ["categoryId"],

      message:
        "A subcategory cannot reference itself as its parent.",
    },
  );

/* =========================================================
   Movement payload contracts
========================================================= */

export type GrowthMoveCategoryPayload =
  z.output<typeof growthMoveCategoryPayloadSchema>;

export type GrowthMoveSubcategoryPayload =
  z.output<typeof growthMoveSubcategoryPayloadSchema>;

/* =========================================================
   Shared organization lifecycle payload
========================================================= */

/**
 * Archive and restore operations accept only entity
 * identity and optimistic concurrency metadata.
 *
 * Lifecycle timestamps are generated by the server.
 * Descendant availability is derived from the hierarchy.
 */
export const growthOrganizationLifecyclePayloadSchema =
  z.strictObject({
    ...growthVersionedMutationShape,
  });

/* =========================================================
   Domain lifecycle operations
========================================================= */

export const growthArchiveDomainPayloadSchema =
  growthOrganizationLifecyclePayloadSchema;

export const growthRestoreDomainPayloadSchema =
  growthOrganizationLifecyclePayloadSchema;

/* =========================================================
   Category lifecycle operations
========================================================= */

export const growthArchiveCategoryPayloadSchema =
  growthOrganizationLifecyclePayloadSchema;

export const growthRestoreCategoryPayloadSchema =
  growthOrganizationLifecyclePayloadSchema;

/* =========================================================
   Subcategory lifecycle operations
========================================================= */

export const growthArchiveSubcategoryPayloadSchema =
  growthOrganizationLifecyclePayloadSchema;

export const growthRestoreSubcategoryPayloadSchema =
  growthOrganizationLifecyclePayloadSchema;

/* =========================================================
   Tag lifecycle operations
========================================================= */

export const growthArchiveTagPayloadSchema =
  growthOrganizationLifecyclePayloadSchema;

export const growthRestoreTagPayloadSchema =
  growthOrganizationLifecyclePayloadSchema;

/* =========================================================
   Shared lifecycle payload contract
========================================================= */

export type GrowthOrganizationLifecyclePayload =
  z.output<typeof growthOrganizationLifecyclePayloadSchema>;

/* =========================================================
   Domain lifecycle contracts
========================================================= */

export type GrowthArchiveDomainPayload =
  z.output<typeof growthArchiveDomainPayloadSchema>;

export type GrowthRestoreDomainPayload =
  z.output<typeof growthRestoreDomainPayloadSchema>;

/* =========================================================
   Category lifecycle contracts
========================================================= */

export type GrowthArchiveCategoryPayload =
  z.output<typeof growthArchiveCategoryPayloadSchema>;

export type GrowthRestoreCategoryPayload =
  z.output<typeof growthRestoreCategoryPayloadSchema>;

/* =========================================================
   Subcategory lifecycle contracts
========================================================= */

export type GrowthArchiveSubcategoryPayload =
  z.output<typeof growthArchiveSubcategoryPayloadSchema>;

export type GrowthRestoreSubcategoryPayload =
  z.output<typeof growthRestoreSubcategoryPayloadSchema>;

/* =========================================================
   Tag lifecycle contracts
========================================================= */

export type GrowthArchiveTagPayload =
  z.output<typeof growthArchiveTagPayloadSchema>;

export type GrowthRestoreTagPayload =
  z.output<typeof growthRestoreTagPayloadSchema>;

/* =========================================================
   Shared organization reordering payload
========================================================= */

/**
 * Changes an entity's presentation order without
 * modifying its hierarchy or other editable fields.
 *
 * Order values are nonnegative safe integers.
 * Sibling order values are not required to be unique.
 */
export const growthOrganizationReorderPayloadSchema =
  z.strictObject({
    ...growthVersionedMutationShape,

    order: growthOrderSchema,
  });

/* =========================================================
   Domain reordering
========================================================= */

export const growthReorderDomainPayloadSchema =
  growthOrganizationReorderPayloadSchema;

/* =========================================================
   Category reordering
========================================================= */

export const growthReorderCategoryPayloadSchema =
  growthOrganizationReorderPayloadSchema;

/* =========================================================
   Subcategory reordering
========================================================= */

export const growthReorderSubcategoryPayloadSchema =
  growthOrganizationReorderPayloadSchema;

/* =========================================================
   Reordering payload contracts
========================================================= */

export type GrowthOrganizationReorderPayload =
  z.output<typeof growthOrganizationReorderPayloadSchema>;

export type GrowthReorderDomainPayload =
  z.output<typeof growthReorderDomainPayloadSchema>;

export type GrowthReorderCategoryPayload =
  z.output<typeof growthReorderCategoryPayloadSchema>;

export type GrowthReorderSubcategoryPayload =
  z.output<typeof growthReorderSubcategoryPayloadSchema>;
