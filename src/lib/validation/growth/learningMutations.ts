import { z } from "zod";

import {
  growthEntityIdSchema,
  growthTitleSchema,
  growthDescriptionSchema,
  growthNotesSchema,
  growthAssociationIdsSchema,
  growthTagIdsSchema,
  growthDateKeySchema,
  growthOrderSchema,
} from "./primitives";

import {
  growthOrganizationReferenceSchema,
} from "./common";

import {
  createGrowthMutationRequestSchema,
  growthVersionedMutationShape,
} from "./operations";

import {
  growthLearningProviderSchema,
  growthLearningUrlSchema,
  growthLearningProgressBasisPointsSchema,
  growthLearningEstimatedDurationSchema,
} from "./learning";

import {
  GROWTH_LEARNING_ITEM_TYPES,
  GROWTH_LEARNING_PROGRESS_MODES,
} from "@/types/growth/learning";

import {
  GROWTH_LEARNING_ITEM_STATUSES,
  GROWTH_LEARNING_UNIT_STATUSES,
} from "@/types/growth/lifecycle";

/* =========================================================
   Learning item creation
========================================================= */

export const growthCreateLearningItemPayloadSchema =
  z.strictObject({
    title: growthTitleSchema,

    description:
      growthDescriptionSchema.optional(),

    type: z.enum(GROWTH_LEARNING_ITEM_TYPES),

    provider:
      growthLearningProviderSchema.optional(),

    url: growthLearningUrlSchema.optional(),

    notes: growthNotesSchema.optional(),

    organization:
      growthOrganizationReferenceSchema.optional(),

    tagIds: growthTagIdsSchema.default([]),

    skillIds:
      growthAssociationIdsSchema.default([]),

    favorite: z.boolean().default(false),

    targetCompletionDate:
      growthDateKeySchema.optional(),

    progressMode:
      z.enum(GROWTH_LEARNING_PROGRESS_MODES)
        .default("manual"),
  });

/* =========================================================
   Learning item updates
========================================================= */

export const growthLearningItemChangesSchema = z
  .strictObject({
    title: growthTitleSchema.optional(),

    description:
      growthDescriptionSchema.nullable().optional(),

    type:
      z.enum(GROWTH_LEARNING_ITEM_TYPES).optional(),

    provider:
      growthLearningProviderSchema.nullable().optional(),

    url:
      growthLearningUrlSchema.nullable().optional(),

    notes:
      growthNotesSchema.nullable().optional(),

    organization:
      growthOrganizationReferenceSchema
        .nullable()
        .optional(),

    tagIds: growthTagIdsSchema.optional(),

    skillIds: growthAssociationIdsSchema.optional(),

    favorite: z.boolean().optional(),

    targetCompletionDate:
      growthDateKeySchema.nullable().optional(),
  })
  .refine(
    (changes) =>
      Object.values(changes).some(
        (value) => value !== undefined,
      ),
    "At least one learning item change is required.",
  );

export const growthUpdateLearningItemPayloadSchema =
  z.strictObject({
    ...growthVersionedMutationShape,

    changes: growthLearningItemChangesSchema,
  });

/* =========================================================
   Learning progress and lifecycle
========================================================= */

const lifecyclePayloadSchema = z.strictObject({
  ...growthVersionedMutationShape,
});

export const growthSetLearningProgressPayloadSchema =
  z.strictObject({
    ...growthVersionedMutationShape,

    progressBasisPoints:
      growthLearningProgressBasisPointsSchema,
  });

export const growthSetLearningProgressModePayloadSchema =
  z.strictObject({
    ...growthVersionedMutationShape,

    progressMode:
      z.enum(GROWTH_LEARNING_PROGRESS_MODES),
  });

export const growthSetLearningStatusPayloadSchema =
  z.strictObject({
    ...growthVersionedMutationShape,

    status: z.enum(GROWTH_LEARNING_ITEM_STATUSES),
  });

/* =========================================================
   Learning unit creation
========================================================= */

export const growthCreateLearningUnitPayloadSchema =
  z.strictObject({
    learningItemId: growthEntityIdSchema,

    title: growthTitleSchema,

    description:
      growthDescriptionSchema.optional(),

    notes: growthNotesSchema.optional(),

    order: growthOrderSchema,

    estimatedDurationMs:
      growthLearningEstimatedDurationSchema.optional(),
  });

/* =========================================================
   Learning unit updates
========================================================= */

export const growthLearningUnitChangesSchema = z
  .strictObject({
    title: growthTitleSchema.optional(),

    description:
      growthDescriptionSchema.nullable().optional(),

    notes:
      growthNotesSchema.nullable().optional(),

    order: growthOrderSchema.optional(),

    status:
      z.enum(GROWTH_LEARNING_UNIT_STATUSES).optional(),

    estimatedDurationMs:
      growthLearningEstimatedDurationSchema
        .nullable()
        .optional(),
  })
  .refine(
    (changes) =>
      Object.values(changes).some(
        (value) => value !== undefined,
      ),
    "At least one learning unit change is required.",
  );

export const growthUpdateLearningUnitPayloadSchema =
  z.strictObject({
    ...growthVersionedMutationShape,

    changes: growthLearningUnitChangesSchema,
  });

/* =========================================================
   Learning operation registry
========================================================= */

export const GROWTH_LEARNING_REQUEST_SCHEMAS =
  Object.freeze({
    "learning.createItem":
      createGrowthMutationRequestSchema(
        "learning.createItem",
        growthCreateLearningItemPayloadSchema,
      ),

    "learning.updateItem":
      createGrowthMutationRequestSchema(
        "learning.updateItem",
        growthUpdateLearningItemPayloadSchema,
      ),

    "learning.archiveItem":
      createGrowthMutationRequestSchema(
        "learning.archiveItem",
        lifecyclePayloadSchema,
      ),

    "learning.restoreItem":
      createGrowthMutationRequestSchema(
        "learning.restoreItem",
        lifecyclePayloadSchema,
      ),

    "learning.setProgress":
      createGrowthMutationRequestSchema(
        "learning.setProgress",
        growthSetLearningProgressPayloadSchema,
      ),

    "learning.setProgressMode":
      createGrowthMutationRequestSchema(
        "learning.setProgressMode",
        growthSetLearningProgressModePayloadSchema,
      ),

    "learning.setStatus":
      createGrowthMutationRequestSchema(
        "learning.setStatus",
        growthSetLearningStatusPayloadSchema,
      ),

    "learning.createUnit":
      createGrowthMutationRequestSchema(
        "learning.createUnit",
        growthCreateLearningUnitPayloadSchema,
      ),

    "learning.updateUnit":
      createGrowthMutationRequestSchema(
        "learning.updateUnit",
        growthUpdateLearningUnitPayloadSchema,
      ),

    "learning.archiveUnit":
      createGrowthMutationRequestSchema(
        "learning.archiveUnit",
        lifecyclePayloadSchema,
      ),

    "learning.restoreUnit":
      createGrowthMutationRequestSchema(
        "learning.restoreUnit",
        lifecyclePayloadSchema,
      ),
  });

export type GrowthLearningOperation =
  keyof typeof GROWTH_LEARNING_REQUEST_SCHEMAS;

export type GrowthLearningRequestFor<
  Operation extends GrowthLearningOperation,
> = z.output<
  (typeof GROWTH_LEARNING_REQUEST_SCHEMAS)[Operation]
>;

export type GrowthLearningRequest = {
  [Operation in GrowthLearningOperation]:
    GrowthLearningRequestFor<Operation>;
}[GrowthLearningOperation];

export function isGrowthLearningOperation(
  value: unknown,
): value is GrowthLearningOperation {
  return (
    typeof value === "string" &&
    Object.hasOwn(
      GROWTH_LEARNING_REQUEST_SCHEMAS,
      value,
    )
  );
}
