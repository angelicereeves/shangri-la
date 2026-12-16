import { z } from "zod";

import {
  growthSkillSchema,
  growthSkillAssessmentSnapshotSchema,
} from "./skills";

import {
  growthTitleSchema,
  growthDescriptionSchema,
  growthNotesSchema,
  growthEntityIdSchema,
  growthAssessedProficiencySchema,
  growthAssociationIdsSchema,
} from "./primitives";

import {
  createGrowthMutationRequestSchema,
  growthVersionedMutationShape,
} from "./operations";

/* =========================================================
   Skill definition payloads
========================================================= */

const skillEditableShape = {
  title: growthTitleSchema,

  description:
    growthDescriptionSchema.optional(),

  organization:
    growthSkillSchema.shape.organization,

  tagIds:
    growthSkillSchema.shape.tagIds,

  favorite:
    z.boolean(),

  targetProficiency:
    growthAssessedProficiencySchema.optional(),

  dependencyIds:
    growthAssociationIdsSchema,
};

export const growthCreateSkillPayloadSchema =
  z.strictObject({
    ...skillEditableShape,

    favorite:
      z.boolean().default(false),

    tagIds:
      skillEditableShape.tagIds.default([]),

    dependencyIds:
      growthAssociationIdsSchema.default([]),
  });

export const growthSkillChangesSchema =
  z.strictObject({
    title:
      growthTitleSchema.optional(),

    description:
      growthDescriptionSchema.nullable().optional(),

    organization:
      skillEditableShape.organization
        .nullable()
        .optional(),

    tagIds:
      skillEditableShape.tagIds.optional(),

    favorite:
      z.boolean().optional(),

    targetProficiency:
      growthAssessedProficiencySchema
        .nullable()
        .optional(),

    dependencyIds:
      growthAssociationIdsSchema.optional(),
  }).refine(
    (changes) =>
      Object.values(changes).some(
        (value) => value !== undefined,
      ),
    "At least one skill change is required.",
  );

export const growthUpdateSkillPayloadSchema =
  z.strictObject({
    ...growthVersionedMutationShape,

    changes: growthSkillChangesSchema,
  });

export const growthSkillLifecyclePayloadSchema =
  z.strictObject(growthVersionedMutationShape);

/* =========================================================
   Assessment payloads
========================================================= */

const assessmentEditableShape = {
  proficiency:
    growthAssessedProficiencySchema,

  assessedAt:
    growthSkillAssessmentSnapshotSchema.shape.assessedAt,

  notes:
    growthNotesSchema.optional(),

  evidence:
    growthNotesSchema.optional(),
};

export const growthRecordAssessmentPayloadSchema =
  z.strictObject({
    skillId: growthEntityIdSchema,

    ...assessmentEditableShape,
  });

export const growthAssessmentChangesSchema =
  z.strictObject({
    proficiency:
      growthAssessedProficiencySchema.optional(),

    assessedAt:
      assessmentEditableShape.assessedAt.optional(),

    notes:
      growthNotesSchema.nullable().optional(),

    evidence:
      growthNotesSchema.nullable().optional(),
  }).refine(
    (changes) =>
      Object.values(changes).some(
        (value) => value !== undefined,
      ),
    "At least one assessment change is required.",
  );

export const growthCorrectAssessmentPayloadSchema =
  z.strictObject({
    ...growthVersionedMutationShape,

    changes:
      growthAssessmentChangesSchema,

    reason:
      growthNotesSchema.optional(),
  });

export const growthAssessmentLifecyclePayloadSchema =
  z.strictObject({
    ...growthVersionedMutationShape,

    reason:
      growthNotesSchema.optional(),
  });

/* =========================================================
   Explicit operation allowlist
========================================================= */

export const GROWTH_SKILL_REQUEST_SCHEMAS =
  Object.freeze({
    "skill.createSkill":
      createGrowthMutationRequestSchema(
        "skill.createSkill",
        growthCreateSkillPayloadSchema,
      ),

    "skill.updateSkill":
      createGrowthMutationRequestSchema(
        "skill.updateSkill",
        growthUpdateSkillPayloadSchema,
      ),

    "skill.archiveSkill":
      createGrowthMutationRequestSchema(
        "skill.archiveSkill",
        growthSkillLifecyclePayloadSchema,
      ),

    "skill.restoreSkill":
      createGrowthMutationRequestSchema(
        "skill.restoreSkill",
        growthSkillLifecyclePayloadSchema,
      ),

    "skill.recordAssessment":
      createGrowthMutationRequestSchema(
        "skill.recordAssessment",
        growthRecordAssessmentPayloadSchema,
      ),

    "skill.correctAssessment":
      createGrowthMutationRequestSchema(
        "skill.correctAssessment",
        growthCorrectAssessmentPayloadSchema,
      ),

    "skill.voidAssessment":
      createGrowthMutationRequestSchema(
        "skill.voidAssessment",
        growthAssessmentLifecyclePayloadSchema,
      ),

    "skill.restoreAssessment":
      createGrowthMutationRequestSchema(
        "skill.restoreAssessment",
        growthAssessmentLifecyclePayloadSchema,
      ),
  });

export type GrowthSkillOperation =
  keyof typeof GROWTH_SKILL_REQUEST_SCHEMAS;

export type GrowthSkillRequestFor<
  Operation extends GrowthSkillOperation,
> = z.output<
  (typeof GROWTH_SKILL_REQUEST_SCHEMAS)[Operation]
>;

export type GrowthSkillRequest = {
  [Operation in GrowthSkillOperation]:
    GrowthSkillRequestFor<Operation>;
}[GrowthSkillOperation];

export function isGrowthSkillOperation(
  value: unknown,
): value is GrowthSkillOperation {
  return (
    typeof value === "string" &&
    Object.hasOwn(
      GROWTH_SKILL_REQUEST_SCHEMAS,
      value,
    )
  );
}
