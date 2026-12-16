import { z } from "zod";

import type {
  GrowthPathOperationType,
} from "@/types/growth/pathOperations";

import {
  growthTitleSchema,
  growthOrderSchema,
  growthDescriptionSchema,
  growthNotesSchema,
  growthTagIdsSchema,
  growthDateKeySchema,
} from "./primitives";

import {
  growthOrganizationReferenceSchema,
} from "./common";

import {
  growthVersionedMutationShape,
  createGrowthMutationRequestSchema,
} from "./operations";

import {
  growthPathSkillIdsSchema,
  growthPathStepStatusSchema,
  growthPathDependencyIdsSchema,
  growthPathLearningIdsSchema,
  growthPathPracticeIdsSchema,
} from "./paths";

/* =========================================================
   Development path creation
========================================================= */

export const growthCreatePathPayloadSchema =
  z.strictObject({
    title: growthTitleSchema,

    description:
      growthDescriptionSchema.optional(),

    notes:
      growthNotesSchema.optional(),

    organization:
      growthOrganizationReferenceSchema.optional(),

    tagIds:
      growthTagIdsSchema.default([]),

    skillIds:
      growthPathSkillIdsSchema.default([]),

    favorite:
      z.boolean().default(false),

    targetCompletionDate:
      growthDateKeySchema.optional(),
  });

/* =========================================================
   Editable development path fields
========================================================= */

export const growthPathChangesSchema = z
  .strictObject({
    title:
      growthTitleSchema.optional(),

    description:
      growthDescriptionSchema
        .nullable()
        .optional(),

    notes:
      growthNotesSchema
        .nullable()
        .optional(),

    organization:
      growthOrganizationReferenceSchema
        .nullable()
        .optional(),

    tagIds:
      growthTagIdsSchema.optional(),

    skillIds:
      growthPathSkillIdsSchema.optional(),

    favorite:
      z.boolean().optional(),

    targetCompletionDate:
      growthDateKeySchema
        .nullable()
        .optional(),
  })
  .refine(
    (changes) =>
      Object.values(changes).some(
        (value) => value !== undefined,
      ),
    "At least one development path change is required.",
  );

/* =========================================================
   Versioned development path updates
========================================================= */

export const growthUpdatePathPayloadSchema =
  z.strictObject({
    ...growthVersionedMutationShape,

    changes:
      growthPathChangesSchema,
  });

/* =========================================================
   Parsed payload contracts
========================================================= */

export type GrowthCreatePathPayload =
  z.output<typeof growthCreatePathPayloadSchema>;

export type GrowthPathChanges =
  z.output<typeof growthPathChangesSchema>;

export type GrowthUpdatePathPayload =
  z.output<typeof growthUpdatePathPayloadSchema>;

/* =========================================================
   Development path lifecycle mutations
========================================================= */

export const growthSetPathStatusPayloadSchema =
  z.strictObject({
    ...growthVersionedMutationShape,

    status: z.enum([
      "active",
      "paused",
      "completed",
      "abandoned",
    ]),
  });

export const growthArchivePathPayloadSchema =
  z.strictObject({
    ...growthVersionedMutationShape,
  });

export const growthRestorePathPayloadSchema =
  z.strictObject({
    ...growthVersionedMutationShape,
  });

/* =========================================================
   Parsed lifecycle payload contracts
========================================================= */

export type GrowthSetPathStatusPayload =
  z.output<typeof growthSetPathStatusPayloadSchema>;

export type GrowthArchivePathPayload =
  z.output<typeof growthArchivePathPayloadSchema>;

export type GrowthRestorePathPayload =
  z.output<typeof growthRestorePathPayloadSchema>;

/* =========================================================
   Step mutation concurrency contracts
========================================================= */

export const growthPathParentMutationShape = {
  pathId: growthVersionedMutationShape.entityId,

  expectedPathVersion:
    growthVersionedMutationShape.expectedVersion,
};

export const growthVersionedPathStepMutationShape = {
  ...growthVersionedMutationShape,
  ...growthPathParentMutationShape,
};

/* =========================================================
   Development path step creation
========================================================= */

export const growthCreatePathStepPayloadSchema =
  z.strictObject({
    ...growthPathParentMutationShape,

    title:
      growthTitleSchema,

    description:
      growthDescriptionSchema.optional(),

    notes:
      growthNotesSchema.optional(),

    dependencyIds:
      growthPathDependencyIdsSchema.default([]),

    skillIds:
      growthPathSkillIdsSchema.default([]),

    learningItemIds:
      growthPathLearningIdsSchema.default([]),

    practiceSessionIds:
      growthPathPracticeIdsSchema.default([]),

    targetCompletionDate:
      growthDateKeySchema.optional(),
  });

export type GrowthCreatePathStepPayload =
  z.output<typeof growthCreatePathStepPayloadSchema>;

/* =========================================================
   Editable development path step fields
========================================================= */

export const growthPathStepChangesSchema = z
  .strictObject({
    title:
      growthTitleSchema.optional(),

    description:
      growthDescriptionSchema
        .nullable()
        .optional(),

    notes:
      growthNotesSchema
        .nullable()
        .optional(),

    skillIds:
      growthPathSkillIdsSchema.optional(),

    learningItemIds:
      growthPathLearningIdsSchema.optional(),

    practiceSessionIds:
      growthPathPracticeIdsSchema.optional(),

    targetCompletionDate:
      growthDateKeySchema
        .nullable()
        .optional(),
  })
  .refine(
    (changes) =>
      Object.values(changes).some(
        (value) => value !== undefined,
      ),
    "At least one development path step change is required.",
  );

/* =========================================================
   Versioned development path step updates
========================================================= */

export const growthUpdatePathStepPayloadSchema =
  z.strictObject({
    ...growthVersionedPathStepMutationShape,

    changes:
      growthPathStepChangesSchema,
  });

/* =========================================================
   Parsed step update contracts
========================================================= */

export type GrowthPathStepChanges =
  z.output<typeof growthPathStepChangesSchema>;

export type GrowthUpdatePathStepPayload =
  z.output<typeof growthUpdatePathStepPayloadSchema>;

/* =========================================================
   Development path step lifecycle mutations
========================================================= */

export const growthSetPathStepStatusPayloadSchema =
  z.strictObject({
    ...growthVersionedPathStepMutationShape,

    status:
      growthPathStepStatusSchema,
  });

export const growthArchivePathStepPayloadSchema =
  z.strictObject({
    ...growthVersionedPathStepMutationShape,
  });

export const growthRestorePathStepPayloadSchema =
  z.strictObject({
    ...growthVersionedPathStepMutationShape,
  });

/* =========================================================
   Parsed step lifecycle payload contracts
========================================================= */

export type GrowthSetPathStepStatusPayload =
  z.output<typeof growthSetPathStepStatusPayloadSchema>;

export type GrowthArchivePathStepPayload =
  z.output<typeof growthArchivePathStepPayloadSchema>;

export type GrowthRestorePathStepPayload =
  z.output<typeof growthRestorePathStepPayloadSchema>;

/* =========================================================
   Development path step ordering
========================================================= */

export const growthReorderPathStepPayloadSchema =
  z.strictObject({
    ...growthVersionedPathStepMutationShape,

    order:
      growthOrderSchema,
  });

export type GrowthReorderPathStepPayload =
  z.output<typeof growthReorderPathStepPayloadSchema>;

/* =========================================================
   Development path step dependencies
========================================================= */

export const growthSetPathStepDependenciesPayloadSchema =
  z
    .strictObject({
      ...growthVersionedPathStepMutationShape,

      dependencyIds:
        growthPathDependencyIdsSchema,
    })
    .refine(
      (payload) =>
        !payload.dependencyIds.includes(
          payload.entityId,
        ),
      {
        path: ["dependencyIds"],
        message:
          "A development path step cannot depend on itself.",
      },
    );

export type GrowthSetPathStepDependenciesPayload =
  z.output<
    typeof growthSetPathStepDependenciesPayloadSchema
  >;

/* =========================================================
   Development path operation registry
========================================================= */

export const GROWTH_PATH_REQUEST_SCHEMAS =
  Object.freeze({
    "path.createPath":
      createGrowthMutationRequestSchema(
        "path.createPath",
        growthCreatePathPayloadSchema,
      ),

    "path.updatePath":
      createGrowthMutationRequestSchema(
        "path.updatePath",
        growthUpdatePathPayloadSchema,
      ),

    "path.setStatus":
      createGrowthMutationRequestSchema(
        "path.setStatus",
        growthSetPathStatusPayloadSchema,
      ),

    "path.archivePath":
      createGrowthMutationRequestSchema(
        "path.archivePath",
        growthArchivePathPayloadSchema,
      ),

    "path.restorePath":
      createGrowthMutationRequestSchema(
        "path.restorePath",
        growthRestorePathPayloadSchema,
      ),

    "path.createStep":
      createGrowthMutationRequestSchema(
        "path.createStep",
        growthCreatePathStepPayloadSchema,
      ),

    "path.updateStep":
      createGrowthMutationRequestSchema(
        "path.updateStep",
        growthUpdatePathStepPayloadSchema,
      ),

    "path.setStepStatus":
      createGrowthMutationRequestSchema(
        "path.setStepStatus",
        growthSetPathStepStatusPayloadSchema,
      ),

    "path.archiveStep":
      createGrowthMutationRequestSchema(
        "path.archiveStep",
        growthArchivePathStepPayloadSchema,
      ),

    "path.restoreStep":
      createGrowthMutationRequestSchema(
        "path.restoreStep",
        growthRestorePathStepPayloadSchema,
      ),

    "path.reorderStep":
      createGrowthMutationRequestSchema(
        "path.reorderStep",
        growthReorderPathStepPayloadSchema,
      ),

    "path.setStepDependencies":
      createGrowthMutationRequestSchema(
        "path.setStepDependencies",
        growthSetPathStepDependenciesPayloadSchema,
      ),
  } satisfies {
    [Operation in GrowthPathOperationType]:
      z.ZodType<{
        operationType: Operation;
      }>;
  });

/* =========================================================
   Development path operation types
========================================================= */

export type GrowthPathOperation =
  keyof typeof GROWTH_PATH_REQUEST_SCHEMAS;

/* =========================================================
   Operation-specific mutation requests
========================================================= */

export type GrowthPathRequestFor<
  Operation extends GrowthPathOperation,
> = z.output<
  (typeof GROWTH_PATH_REQUEST_SCHEMAS)[Operation]
>;

/* =========================================================
   Development path mutation request union
========================================================= */

export type GrowthPathRequest = {
  [Operation in GrowthPathOperation]:
    GrowthPathRequestFor<Operation>;
}[GrowthPathOperation];

/* =========================================================
   Development path operation recognition
========================================================= */

export function isGrowthPathOperation(
  value: unknown,
): value is GrowthPathOperation {
  return (
    typeof value === "string" &&
    Object.hasOwn(
      GROWTH_PATH_REQUEST_SCHEMAS,
      value,
    )
  );
}
