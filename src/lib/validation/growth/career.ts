import { z } from "zod";

import {
  growthEntityShape,
  growthArchivableShape,
  growthFavoriteShape,
  growthSearchShape,
  growthOrganizationShape,
} from "./common";

import {
  growthTitleSchema,
  growthDescriptionSchema,
  growthNotesSchema,
  growthAssociationIdsSchema,
  growthDateKeySchema,
  growthEntityIdSchema,
  growthAssessedProficiencySchema,
} from "./primitives";

import {
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  GROWTH_CAREER_DIRECTION_STATUSES,
  GROWTH_RECORD_STATUSES,
} from "@/types/growth/lifecycle";

import {
  GROWTH_CAREER_EXPERIENCE_TYPES,
} from "@/types/growth/career";

import type {
  GrowthCareerDate,
} from "@/types/growth/career";

import {
  growthCareerDateSchema,
  isGrowthCareerDateRangeValid,
} from "./careerDates";

import {
  growthRevisionMetadataShape,
  growthRevisionChainSchema,
  growthRevisionPointerSchema,
} from "./history";

import {
  normalizeGrowthText,
} from "@/features/growth/shared/normalization";

/* =========================================================
   Career direction lifecycle
========================================================= */

export const growthCareerDirectionStatusSchema =
  z.enum(GROWTH_CAREER_DIRECTION_STATUSES);

/* =========================================================
   Career association primitives
========================================================= */

export const growthCareerSkillIdsSchema =
  growthAssociationIdsSchema;

export const growthCareerPathIdsSchema =
  growthAssociationIdsSchema;

/* =========================================================
   Shared career planning document fields
========================================================= */

export const growthCareerPlanningEntityShape = {
  ...growthEntityShape,
  ...growthArchivableShape,
  ...growthFavoriteShape,
  ...growthSearchShape,
  ...growthOrganizationShape,

  title: growthTitleSchema,

  description: growthDescriptionSchema.optional(),

  notes: growthNotesSchema.optional(),
};

/* =========================================================
   Shared career planning integrity
========================================================= */

export const growthCareerPlanningEntitySchema = z
  .strictObject(growthCareerPlanningEntityShape)
  .refine(
    (entity) =>
      entity.normalizedTitle ===
      normalizeGrowthText(entity.title),
    {
      path: ["normalizedTitle"],
      message: "Normalized career title is inconsistent.",
    },
  )
  .refine(
    (entity) =>
      entity.updatedAt >= entity.createdAt,
    {
      path: ["updatedAt"],
      message: "Invalid career entity timestamps.",
    },
  )
  .refine(
    (entity) =>
      entity.archivedAt === undefined ||
      (
        entity.archivedAt >= entity.createdAt &&
        entity.archivedAt <= entity.updatedAt
      ),
    {
      path: ["archivedAt"],
      message: "Invalid career archive timestamp.",
    },
  );

/* =========================================================
   Career direction documents
========================================================= */

export const growthCareerDirectionSchema =
  growthCareerPlanningEntitySchema.safeExtend({
    motivation: growthNotesSchema.optional(),

    desiredOutcome:
      growthDescriptionSchema.optional(),

    status: growthCareerDirectionStatusSchema,

    skillIds: growthCareerSkillIdsSchema,

    pathIds: growthCareerPathIdsSchema,

    targetDate: growthDateKeySchema.optional(),
  });

/* =========================================================
   Career role associations
========================================================= */

export const growthCareerDirectionIdsSchema =
  growthAssociationIdsSchema;

/* =========================================================
   Career skill requirements
========================================================= */

export const growthCareerSkillRequirementSchema =
  z.strictObject({
    skillId: growthEntityIdSchema,

    requiredProficiency:
      growthAssessedProficiencySchema,

    notes: growthNotesSchema.optional(),
  });

export const growthCareerSkillRequirementsSchema = z
  .array(growthCareerSkillRequirementSchema)
  .max(GROWTH_VALIDATION_LIMITS.associationCount)
  .superRefine((requirements, context) => {
    const seen = new Set<string>();

    requirements.forEach((requirement, index) => {
      if (seen.has(requirement.skillId)) {
        context.addIssue({
          code: "custom",
          path: [index, "skillId"],
          message: "Duplicate career skill requirement.",
        });
      }

      seen.add(requirement.skillId);
    });
  });

/* =========================================================
   Career role documents
========================================================= */

export const growthCareerRoleSchema =
  growthCareerPlanningEntitySchema.safeExtend({
    responsibilities: growthNotesSchema.optional(),

    qualifications: growthNotesSchema.optional(),

    directionIds: growthCareerDirectionIdsSchema,

    skillRequirements:
      growthCareerSkillRequirementsSchema,
  });

/* =========================================================
   Career history primitives
========================================================= */

export const growthCareerExperienceTypeSchema =
  z.enum(GROWTH_CAREER_EXPERIENCE_TYPES);

export const growthCareerHistoryStatusSchema =
  z.enum(GROWTH_RECORD_STATUSES);

export const growthCareerRoleIdsSchema =
  growthAssociationIdsSchema;

/* =========================================================
   Career history snapshot fields
========================================================= */

export const growthCareerHistorySnapshotShape = {
  ...growthOrganizationShape,

  title: growthTitleSchema,

  organizationName: growthTitleSchema.optional(),

  experienceType: growthCareerExperienceTypeSchema,

  location: growthTitleSchema.optional(),

  startDate: growthCareerDateSchema.optional(),

  endDate: growthCareerDateSchema.optional(),

  isCurrent: z.boolean(),

  description: growthDescriptionSchema.optional(),

  responsibilities: growthNotesSchema.optional(),

  accomplishments: growthNotesSchema.optional(),

  notes: growthNotesSchema.optional(),

  directionIds: growthCareerDirectionIdsSchema,

  roleIds: growthCareerRoleIdsSchema,

  skillIds: growthCareerSkillIdsSchema,

  status: growthCareerHistoryStatusSchema,
};

/* =========================================================
   Shared career history integrity
========================================================= */

export function hasValidCareerHistoryDateRange(
  history: {
    startDate?: GrowthCareerDate;
    endDate?: GrowthCareerDate;
  },
): boolean {
  const start = growthCareerDateSchema
    .optional()
    .safeParse(history.startDate);

  const end = growthCareerDateSchema
    .optional()
    .safeParse(history.endDate);

  // Invalid dates already have field-level validation
  // issues. Do not throw or add misleading range errors.
  if (!start.success || !end.success) {
    return true;
  }

  return isGrowthCareerDateRangeValid(
    start.data,
    end.data,
  );
}

export function hasValidCareerHistoryCurrentState(
  history: {
    isCurrent: boolean;
    endDate?: GrowthCareerDate;
  },
): boolean {
  return (
    !history.isCurrent ||
    history.endDate === undefined
  );
}

/* =========================================================
   Career history snapshots
========================================================= */

export const growthCareerHistorySnapshotSchema = z
  .strictObject(growthCareerHistorySnapshotShape)
  .refine(hasValidCareerHistoryDateRange, {
    path: ["endDate"],
    message: "Career experience cannot end before it starts.",
  })
  .refine(hasValidCareerHistoryCurrentState, {
    path: ["endDate"],
    message: "Current career experience cannot have an end date.",
  });

/* =========================================================
   Current career history documents
========================================================= */

export const growthCareerHistorySchema =
  growthCareerHistorySnapshotSchema
    .safeExtend({
      ...growthEntityShape,
      ...growthRevisionPointerSchema.shape,
    })
    .refine(
      (history) =>
        history.updatedAt >= history.createdAt,
      {
        path: ["updatedAt"],
        message: "Invalid career history timestamps.",
      },
    );

/* =========================================================
   Immutable career history revisions
========================================================= */

const careerHistoryRevisionShape = {
  ...growthRevisionMetadataShape,

  entityType: z.literal("career-history"),

  snapshot: growthCareerHistorySnapshotSchema,
};

export const growthCareerHistoryRevisionSchema = z
  .union([
    z.strictObject({
      ...careerHistoryRevisionShape,
      ...growthRevisionChainSchema.options[0].shape,
    }),

    z.strictObject({
      ...careerHistoryRevisionShape,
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
      revision.action === "voided"
        ? revision.snapshot.status === "voided"
        : revision.snapshot.status === "recorded",
    {
      path: ["snapshot", "status"],
      message: "Revision action and career history status disagree.",
    },
  );

/* =========================================================
   Parsed document types
========================================================= */

export type ParsedGrowthCareerDirection =
  z.infer<typeof growthCareerDirectionSchema>;

export type ParsedGrowthCareerSkillRequirement =
  z.infer<typeof growthCareerSkillRequirementSchema>;

export type ParsedGrowthCareerRole =
  z.infer<typeof growthCareerRoleSchema>;

export type ParsedGrowthCareerHistorySnapshot =
  z.infer<typeof growthCareerHistorySnapshotSchema>;

export type ParsedGrowthCareerHistory =
  z.infer<typeof growthCareerHistorySchema>;

export type ParsedGrowthCareerHistoryRevision =
  z.infer<typeof growthCareerHistoryRevisionSchema>;
