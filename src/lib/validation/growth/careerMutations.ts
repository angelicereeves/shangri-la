import { z } from "zod";

import type {
  GrowthCareerOperationType,
} from "@/types/growth/careerOperations";

import {
  growthTitleSchema,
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
  growthCareerDirectionStatusSchema,
  growthCareerSkillIdsSchema,
  growthCareerPathIdsSchema,
  growthCareerDirectionIdsSchema,
  growthCareerSkillRequirementsSchema,
  growthCareerExperienceTypeSchema,
  growthCareerRoleIdsSchema,
  hasValidCareerHistoryDateRange,
  hasValidCareerHistoryCurrentState,
} from "./career";

import {
  growthCareerDateSchema,
} from "./careerDates";

/* =========================================================
   Shared career planning creation fields
========================================================= */

const careerPlanningCreationShape = {
  title:
    growthTitleSchema,

  description:
    growthDescriptionSchema.optional(),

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
   Shared editable career planning fields
========================================================= */

const careerPlanningChangesShape = {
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

  favorite:
    z.boolean().optional(),
};

/* =========================================================
   Career direction creation
========================================================= */

export const growthCreateCareerDirectionPayloadSchema =
  z.strictObject({
    ...careerPlanningCreationShape,

    motivation:
      growthNotesSchema.optional(),

    desiredOutcome:
      growthDescriptionSchema.optional(),

    skillIds:
      growthCareerSkillIdsSchema.default([]),

    pathIds:
      growthCareerPathIdsSchema.default([]),

    targetDate:
      growthDateKeySchema.optional(),
  });

/* =========================================================
   Editable career direction fields
========================================================= */

export const growthCareerDirectionChangesSchema =
  z.strictObject({
    ...careerPlanningChangesShape,

    motivation:
      growthNotesSchema
        .nullable()
        .optional(),

    desiredOutcome:
      growthDescriptionSchema
        .nullable()
        .optional(),

    skillIds:
      growthCareerSkillIdsSchema.optional(),

    pathIds:
      growthCareerPathIdsSchema.optional(),

    targetDate:
      growthDateKeySchema
        .nullable()
        .optional(),
  }).refine(
    (changes) =>
      Object.values(changes).some(
        (value) => value !== undefined,
      ),
    "At least one career direction change is required.",
  );

/* =========================================================
   Versioned career direction updates
========================================================= */

export const growthUpdateCareerDirectionPayloadSchema =
  z.strictObject({
    ...growthVersionedMutationShape,

    changes:
      growthCareerDirectionChangesSchema,
  });

/* =========================================================
   Career direction status mutations
========================================================= */

export const growthChangeCareerDirectionStatusPayloadSchema =
  z.strictObject({
    ...growthVersionedMutationShape,

    status:
      growthCareerDirectionStatusSchema,
  });

/* =========================================================
   Career direction archive and restoration
========================================================= */

export const growthCareerDirectionLifecyclePayloadSchema =
  z.strictObject(growthVersionedMutationShape);

/* =========================================================
   Parsed career direction payload contracts
========================================================= */

export type GrowthCreateCareerDirectionPayload =
  z.output<
    typeof growthCreateCareerDirectionPayloadSchema
  >;

export type GrowthCareerDirectionChanges =
  z.output<
    typeof growthCareerDirectionChangesSchema
  >;

export type GrowthUpdateCareerDirectionPayload =
  z.output<
    typeof growthUpdateCareerDirectionPayloadSchema
  >;

export type GrowthChangeCareerDirectionStatusPayload =
  z.output<
    typeof growthChangeCareerDirectionStatusPayloadSchema
  >;

export type GrowthCareerDirectionLifecyclePayload =
  z.output<
    typeof growthCareerDirectionLifecyclePayloadSchema
  >;


/* =========================================================
   Career role creation
========================================================= */

export const growthCreateCareerRolePayloadSchema =
  z.strictObject({
    ...careerPlanningCreationShape,

    responsibilities:
      growthNotesSchema.optional(),

    qualifications:
      growthNotesSchema.optional(),

    directionIds:
      growthCareerDirectionIdsSchema.default([]),

    skillRequirements:
      growthCareerSkillRequirementsSchema.default([]),
  });

/* =========================================================
   Editable career role fields
========================================================= */

export const growthCareerRoleChangesSchema =
  z.strictObject({
    ...careerPlanningChangesShape,

    responsibilities:
      growthNotesSchema
        .nullable()
        .optional(),

    qualifications:
      growthNotesSchema
        .nullable()
        .optional(),

    directionIds:
      growthCareerDirectionIdsSchema.optional(),

    skillRequirements:
      growthCareerSkillRequirementsSchema.optional(),
  }).refine(
    (changes) =>
      Object.values(changes).some(
        (value) => value !== undefined,
      ),
    "At least one career role change is required.",
  );

/* =========================================================
   Versioned career role updates
========================================================= */

export const growthUpdateCareerRolePayloadSchema =
  z.strictObject({
    ...growthVersionedMutationShape,

    changes:
      growthCareerRoleChangesSchema,
  });

/* =========================================================
   Career role archive and restoration
========================================================= */

export const growthCareerRoleLifecyclePayloadSchema =
  z.strictObject(growthVersionedMutationShape);

/* =========================================================
   Parsed career role payload contracts
========================================================= */

export type GrowthCreateCareerRolePayload =
  z.output<
    typeof growthCreateCareerRolePayloadSchema
  >;

export type GrowthCareerRoleChanges =
  z.output<
    typeof growthCareerRoleChangesSchema
  >;

export type GrowthUpdateCareerRolePayload =
  z.output<
    typeof growthUpdateCareerRolePayloadSchema
  >;

export type GrowthCareerRoleLifecyclePayload =
  z.output<
    typeof growthCareerRoleLifecyclePayloadSchema
  >;


/* =========================================================
   Career history creation
========================================================= */

export const growthCreateCareerHistoryPayloadSchema =
  z.strictObject({
    title:
      growthTitleSchema,

    organizationName:
      growthTitleSchema.optional(),

    experienceType:
      growthCareerExperienceTypeSchema,

    location:
      growthTitleSchema.optional(),

    startDate:
      growthCareerDateSchema.optional(),

    endDate:
      growthCareerDateSchema.optional(),

    isCurrent:
      z.boolean().default(false),

    description:
      growthDescriptionSchema.optional(),

    responsibilities:
      growthNotesSchema.optional(),

    accomplishments:
      growthNotesSchema.optional(),

    notes:
      growthNotesSchema.optional(),

    organization:
      growthOrganizationReferenceSchema.optional(),

    directionIds:
      growthCareerDirectionIdsSchema.default([]),

    roleIds:
      growthCareerRoleIdsSchema.default([]),

    skillIds:
      growthCareerSkillIdsSchema.default([]),

    tagIds:
      growthTagIdsSchema.default([]),

    reason:
      growthNotesSchema.optional(),
  })
  .refine(hasValidCareerHistoryDateRange, {
    path: ["endDate"],
    message: "Career experience cannot end before it starts.",
  })
  .refine(hasValidCareerHistoryCurrentState, {
    path: ["endDate"],
    message: "Current career experience cannot have an end date.",
  });

/* =========================================================
   Editable career history fields
========================================================= */

export const growthCareerHistoryChangesSchema =
  z.strictObject({
    title:
      growthTitleSchema.optional(),

    organizationName:
      growthTitleSchema
        .nullable()
        .optional(),

    experienceType:
      growthCareerExperienceTypeSchema.optional(),

    location:
      growthTitleSchema
        .nullable()
        .optional(),

    startDate:
      growthCareerDateSchema
        .nullable()
        .optional(),

    endDate:
      growthCareerDateSchema
        .nullable()
        .optional(),

    isCurrent:
      z.boolean().optional(),

    description:
      growthDescriptionSchema
        .nullable()
        .optional(),

    responsibilities:
      growthNotesSchema
        .nullable()
        .optional(),

    accomplishments:
      growthNotesSchema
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

    directionIds:
      growthCareerDirectionIdsSchema.optional(),

    roleIds:
      growthCareerRoleIdsSchema.optional(),

    skillIds:
      growthCareerSkillIdsSchema.optional(),

    tagIds:
      growthTagIdsSchema.optional(),
  }).refine(
    (changes) =>
      Object.values(changes).some(
        (value) => value !== undefined,
      ),
    "At least one career history change is required.",
  );

/* =========================================================
   Versioned career history corrections
========================================================= */

export const growthCorrectCareerHistoryPayloadSchema =
  z.strictObject({
    ...growthVersionedMutationShape,

    changes:
      growthCareerHistoryChangesSchema,

    reason:
      growthNotesSchema.optional(),
  });

/* =========================================================
   Career history void and restoration
========================================================= */

export const growthCareerHistoryLifecyclePayloadSchema =
  z.strictObject({
    ...growthVersionedMutationShape,

    reason:
      growthNotesSchema.optional(),
  });

/* =========================================================
   Parsed career history payload contracts
========================================================= */

export type GrowthCreateCareerHistoryPayload =
  z.output<
    typeof growthCreateCareerHistoryPayloadSchema
  >;

export type GrowthCareerHistoryChanges =
  z.output<
    typeof growthCareerHistoryChangesSchema
  >;

export type GrowthCorrectCareerHistoryPayload =
  z.output<
    typeof growthCorrectCareerHistoryPayloadSchema
  >;

export type GrowthCareerHistoryLifecyclePayload =
  z.output<
    typeof growthCareerHistoryLifecyclePayloadSchema
  >;


/* =========================================================
   Explicit career operation registry
========================================================= */

export const GROWTH_CAREER_REQUEST_SCHEMAS =
  Object.freeze({
    /* -----------------------------------------------------
       Career directions
    ----------------------------------------------------- */

    "career.createDirection":
      createGrowthMutationRequestSchema(
        "career.createDirection",
        growthCreateCareerDirectionPayloadSchema,
      ),

    "career.updateDirection":
      createGrowthMutationRequestSchema(
        "career.updateDirection",
        growthUpdateCareerDirectionPayloadSchema,
      ),

    "career.changeDirectionStatus":
      createGrowthMutationRequestSchema(
        "career.changeDirectionStatus",
        growthChangeCareerDirectionStatusPayloadSchema,
      ),

    "career.archiveDirection":
      createGrowthMutationRequestSchema(
        "career.archiveDirection",
        growthCareerDirectionLifecyclePayloadSchema,
      ),

    "career.restoreDirection":
      createGrowthMutationRequestSchema(
        "career.restoreDirection",
        growthCareerDirectionLifecyclePayloadSchema,
      ),

    /* -----------------------------------------------------
       Career roles
    ----------------------------------------------------- */

    "career.createRole":
      createGrowthMutationRequestSchema(
        "career.createRole",
        growthCreateCareerRolePayloadSchema,
      ),

    "career.updateRole":
      createGrowthMutationRequestSchema(
        "career.updateRole",
        growthUpdateCareerRolePayloadSchema,
      ),

    "career.archiveRole":
      createGrowthMutationRequestSchema(
        "career.archiveRole",
        growthCareerRoleLifecyclePayloadSchema,
      ),

    "career.restoreRole":
      createGrowthMutationRequestSchema(
        "career.restoreRole",
        growthCareerRoleLifecyclePayloadSchema,
      ),

    /* -----------------------------------------------------
       Career history
    ----------------------------------------------------- */

    "career.createHistory":
      createGrowthMutationRequestSchema(
        "career.createHistory",
        growthCreateCareerHistoryPayloadSchema,
      ),

    "career.correctHistory":
      createGrowthMutationRequestSchema(
        "career.correctHistory",
        growthCorrectCareerHistoryPayloadSchema,
      ),

    "career.voidHistory":
      createGrowthMutationRequestSchema(
        "career.voidHistory",
        growthCareerHistoryLifecyclePayloadSchema,
      ),

    "career.restoreHistory":
      createGrowthMutationRequestSchema(
        "career.restoreHistory",
        growthCareerHistoryLifecyclePayloadSchema,
      ),
  } satisfies {
    [Operation in GrowthCareerOperationType]:
      z.ZodType<{
        operationType: Operation;
      }>;
  });

/* =========================================================
   Career operation types
========================================================= */

export type GrowthCareerOperation =
  keyof typeof GROWTH_CAREER_REQUEST_SCHEMAS;

/* =========================================================
   Operation-specific mutation requests
========================================================= */

export type GrowthCareerRequestFor<
  Operation extends GrowthCareerOperation,
> = z.output<
  (typeof GROWTH_CAREER_REQUEST_SCHEMAS)[Operation]
>;

/* =========================================================
   Career mutation request union
========================================================= */

export type GrowthCareerRequest = {
  [Operation in GrowthCareerOperation]:
    GrowthCareerRequestFor<Operation>;
}[GrowthCareerOperation];

/* =========================================================
   Career operation recognition
========================================================= */

export function isGrowthCareerOperation(
  value: unknown,
): value is GrowthCareerOperation {
  return (
    typeof value === "string" &&
    Object.hasOwn(
      GROWTH_CAREER_REQUEST_SCHEMAS,
      value,
    )
  );
}
