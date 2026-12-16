import { z } from "zod";

import {
  growthEntityShape,
  growthArchivableShape,
  growthFavoriteShape,
  growthSearchShape,
  growthOrganizationShape,
} from "./common";

import {
  growthEntityIdSchema,
  growthTitleSchema,
  growthDescriptionSchema,
  growthNotesSchema,
  growthProficiencySchema,
  growthAssessedProficiencySchema,
  growthAssociationIdsSchema,
} from "./primitives";

import {
  growthRevisionMetadataShape,
  growthRevisionChainSchema,
  growthRevisionPointerSchema,
} from "./history";

import {
  growthCanonicalTimestampSchema,
} from "@/lib/firebase/growthTimestamps";

import {
  GROWTH_RECORD_STATUSES,
} from "@/types/growth/lifecycle";

import {
  normalizeGrowthText,
} from "@/features/growth/shared/normalization";

export const growthSkillSchema = z
  .strictObject({
    ...growthEntityShape,
    ...growthArchivableShape,
    ...growthFavoriteShape,
    ...growthSearchShape,
    ...growthOrganizationShape,

    title: growthTitleSchema,
    description: growthDescriptionSchema.optional(),

    currentProficiency: growthProficiencySchema,
    targetProficiency:
      growthAssessedProficiencySchema.optional(),

    currentAssessmentId:
      growthEntityIdSchema.optional(),

    dependencyIds: growthAssociationIdsSchema,
  })
  .refine(
    (skill) =>
      skill.normalizedTitle ===
      normalizeGrowthText(skill.title),
    {
      path: ["normalizedTitle"],
      message: "Normalized skill title is inconsistent.",
    },
  )
  .refine(
    (skill) => skill.updatedAt >= skill.createdAt,
    {
      path: ["updatedAt"],
      message: "Invalid entity timestamps.",
    },
  )
  .refine(
    (skill) =>
      skill.archivedAt === undefined ||
      (
        skill.archivedAt >= skill.createdAt &&
        skill.archivedAt <= skill.updatedAt
      ),
    {
      path: ["archivedAt"],
      message: "Invalid archive timestamp.",
    },
  )
  .refine(
    (skill) =>
      !skill.dependencyIds.includes(skill.id),
    {
      path: ["dependencyIds"],
      message: "A skill cannot depend on itself.",
    },
  )
  .refine(
    (skill) =>
      skill.currentProficiency === 0
        ? skill.currentAssessmentId === undefined
        : skill.currentAssessmentId !== undefined,
    {
      path: ["currentAssessmentId"],
      message: "Current assessment and proficiency disagree.",
    },
  );

export const growthSkillAssessmentSnapshotShape = {
  skillId: growthEntityIdSchema,
  proficiency: growthAssessedProficiencySchema,
  assessedAt: growthCanonicalTimestampSchema,
  notes: growthNotesSchema.optional(),
  evidence: growthNotesSchema.optional(),
  status: z.enum(GROWTH_RECORD_STATUSES),
};

export const growthSkillAssessmentSnapshotSchema =
  z.strictObject(growthSkillAssessmentSnapshotShape);

export const growthSkillAssessmentSchema = z
  .strictObject({
    ...growthEntityShape,
    ...growthSkillAssessmentSnapshotShape,
    ...growthRevisionPointerSchema.shape,
  })
  .refine(
    (assessment) =>
      assessment.updatedAt >= assessment.createdAt,
    {
      path: ["updatedAt"],
      message: "Invalid assessment timestamps.",
    },
  )
  .refine(
    (assessment) =>
      assessment.assessedAt <= assessment.updatedAt,
    {
      path: ["assessedAt"],
      message: "Assessment cannot occur in the future.",
    },
  );

const revisionShape = {
  ...growthRevisionMetadataShape,
  entityType: z.literal("skill-assessment"),
  snapshot: growthSkillAssessmentSnapshotSchema,
};

export const growthSkillAssessmentRevisionSchema = z
  .union([
    z.strictObject({
      ...revisionShape,
      ...growthRevisionChainSchema.options[0].shape,
    }),
    z.strictObject({
      ...revisionShape,
      ...growthRevisionChainSchema.options[1].shape,
    }),
  ])
  .refine(
    (revision) =>
      revision.action === "created" ||
      revision.previousRevisionId !== revision.id,
    {
      path: ["previousRevisionId"],
      message: "A revision cannot reference itself.",
    },
  )
  .refine(
    (revision) =>
      revision.snapshot.assessedAt <= revision.recordedAt,
    {
      path: ["snapshot", "assessedAt"],
      message: "Assessment cannot occur in the future.",
    },
  )
  .refine(
    (revision) =>
      revision.action === "voided"
        ? revision.snapshot.status === "voided"
        : revision.snapshot.status === "recorded",
    {
      path: ["snapshot", "status"],
      message: "Revision action and assessment status disagree.",
    },
  );
