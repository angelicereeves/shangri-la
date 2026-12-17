import { z } from "zod";

import type {
  GrowthPersonalOperationType,
} from "@/types/growth/personalOperations";

import {
  growthTitleSchema,
  growthDescriptionSchema,
  growthNotesSchema,
  growthTagIdsSchema,
} from "./primitives";

import {
  growthOrganizationReferenceSchema,
} from "./common";

import {
  growthVersionedMutationShape,
  createGrowthMutationRequestSchema,
} from "./operations";

/* =========================================================
   Shared personal creation fields
========================================================= */

const personalCreationShape = {
  title:
    growthTitleSchema,

  description:
    growthDescriptionSchema.optional(),

  motivation:
    growthNotesSchema.optional(),

  notes:
    growthNotesSchema.optional(),

  organization:
    growthOrganizationReferenceSchema.optional(),

  tagIds:
    growthTagIdsSchema.default([]),

  favorite:
    z.boolean().default(false),
};

/* =========================================================
   Personal entity creation payloads
========================================================= */

export const growthCreateInterestPayloadSchema =
  z.strictObject(personalCreationShape);

export const growthCreateDevelopmentAreaPayloadSchema =
  z.strictObject({
    ...personalCreationShape,

    desiredOutcome:
      growthDescriptionSchema.optional(),
  });

/* =========================================================
   Shared editable personal fields
========================================================= */

const personalChangesShape = {
  title:
    growthTitleSchema.optional(),

  description:
    growthDescriptionSchema.nullable().optional(),

  motivation:
    growthNotesSchema.nullable().optional(),

  notes:
    growthNotesSchema.nullable().optional(),

  organization:
    growthOrganizationReferenceSchema
      .nullable()
      .optional(),

  tagIds:
    growthTagIdsSchema.optional(),

  favorite:
    z.boolean().optional(),
};

/* =========================================================
   Interest changes
========================================================= */

export const growthInterestChangesSchema =
  z.strictObject(personalChangesShape)
    .refine(
      (changes) =>
        Object.values(changes).some(
          (value) => value !== undefined,
        ),
      "At least one interest change is required.",
    );

/* =========================================================
   Development area changes
========================================================= */

export const growthDevelopmentAreaChangesSchema =
  z.strictObject({
    ...personalChangesShape,

    desiredOutcome:
      growthDescriptionSchema
        .nullable()
        .optional(),
  }).refine(
    (changes) =>
      Object.values(changes).some(
        (value) => value !== undefined,
      ),
    "At least one development area change is required.",
  );

/* =========================================================
   Versioned update payloads
========================================================= */

export const growthUpdateInterestPayloadSchema =
  z.strictObject({
    ...growthVersionedMutationShape,

    changes:
      growthInterestChangesSchema,
  });

export const growthUpdateDevelopmentAreaPayloadSchema =
  z.strictObject({
    ...growthVersionedMutationShape,

    changes:
      growthDevelopmentAreaChangesSchema,
  });

/* =========================================================
   Archive and restore payloads
========================================================= */

export const growthInterestLifecyclePayloadSchema =
  z.strictObject(growthVersionedMutationShape);

export const growthDevelopmentAreaLifecyclePayloadSchema =
  z.strictObject(growthVersionedMutationShape);

/* =========================================================
   Parsed interest payload contracts
========================================================= */

export type GrowthCreateInterestPayload =
  z.output<typeof growthCreateInterestPayloadSchema>;

export type GrowthInterestChanges =
  z.output<typeof growthInterestChangesSchema>;

export type GrowthUpdateInterestPayload =
  z.output<typeof growthUpdateInterestPayloadSchema>;

export type GrowthInterestLifecyclePayload =
  z.output<typeof growthInterestLifecyclePayloadSchema>;

/* =========================================================
   Parsed development area payload contracts
========================================================= */

export type GrowthCreateDevelopmentAreaPayload =
  z.output<
    typeof growthCreateDevelopmentAreaPayloadSchema
  >;

export type GrowthDevelopmentAreaChanges =
  z.output<typeof growthDevelopmentAreaChangesSchema>;

export type GrowthUpdateDevelopmentAreaPayload =
  z.output<
    typeof growthUpdateDevelopmentAreaPayloadSchema
  >;

export type GrowthDevelopmentAreaLifecyclePayload =
  z.output<
    typeof growthDevelopmentAreaLifecyclePayloadSchema
  >;

/* =========================================================
   Explicit personal operation registry
========================================================= */

export const GROWTH_PERSONAL_REQUEST_SCHEMAS =
  Object.freeze({
    "personal.createInterest":
      createGrowthMutationRequestSchema(
        "personal.createInterest",
        growthCreateInterestPayloadSchema,
      ),

    "personal.updateInterest":
      createGrowthMutationRequestSchema(
        "personal.updateInterest",
        growthUpdateInterestPayloadSchema,
      ),

    "personal.archiveInterest":
      createGrowthMutationRequestSchema(
        "personal.archiveInterest",
        growthInterestLifecyclePayloadSchema,
      ),

    "personal.restoreInterest":
      createGrowthMutationRequestSchema(
        "personal.restoreInterest",
        growthInterestLifecyclePayloadSchema,
      ),

    "personal.createDevelopmentArea":
      createGrowthMutationRequestSchema(
        "personal.createDevelopmentArea",
        growthCreateDevelopmentAreaPayloadSchema,
      ),

    "personal.updateDevelopmentArea":
      createGrowthMutationRequestSchema(
        "personal.updateDevelopmentArea",
        growthUpdateDevelopmentAreaPayloadSchema,
      ),

    "personal.archiveDevelopmentArea":
      createGrowthMutationRequestSchema(
        "personal.archiveDevelopmentArea",
        growthDevelopmentAreaLifecyclePayloadSchema,
      ),

    "personal.restoreDevelopmentArea":
      createGrowthMutationRequestSchema(
        "personal.restoreDevelopmentArea",
        growthDevelopmentAreaLifecyclePayloadSchema,
      ),
  } satisfies {
    [Operation in GrowthPersonalOperationType]:
      z.ZodType<{
        operationType: Operation;
      }>;
  });

/* =========================================================
   Operation-specific request contracts
========================================================= */

export type GrowthPersonalOperation =
  keyof typeof GROWTH_PERSONAL_REQUEST_SCHEMAS;

export type GrowthPersonalRequestFor<
  Operation extends GrowthPersonalOperation,
> = z.output<
  (typeof GROWTH_PERSONAL_REQUEST_SCHEMAS)[Operation]
>;

export type GrowthPersonalRequest = {
  [Operation in GrowthPersonalOperation]:
    GrowthPersonalRequestFor<Operation>;
}[GrowthPersonalOperation];

/* =========================================================
   Personal operation recognition
========================================================= */

export function isGrowthPersonalOperation(
  value: unknown,
): value is GrowthPersonalOperation {
  return (
    typeof value === "string" &&
    Object.hasOwn(
      GROWTH_PERSONAL_REQUEST_SCHEMAS,
      value,
    )
  );
}
