import type {
  GrowthEntity,
  GrowthEntityId,
  GrowthArchivableFields,
  GrowthFavoriteFields,
  GrowthSearchFields,
  GrowthOrganizationFields,
} from "./common";

import type {
  GrowthRevisionEnvelope,
  GrowthRevisionPointer,
} from "./history";

import type {
  GrowthSkillAssessmentStatus,
} from "./lifecycle";

import type { ISODateTime } from "@/types/common";

import type {
  GROWTH_PROFICIENCY_LEVELS,
  GROWTH_ASSESSED_PROFICIENCY_LEVELS,
} from "@/config/growth";

export type GrowthProficiency =
  (typeof GROWTH_PROFICIENCY_LEVELS)[number];

export type GrowthAssessedProficiency =
  (typeof GROWTH_ASSESSED_PROFICIENCY_LEVELS)[number];

export interface GrowthSkill
  extends GrowthEntity,
    GrowthArchivableFields,
    GrowthFavoriteFields,
    GrowthSearchFields,
    GrowthOrganizationFields {
  title: string;
  description?: string;
  currentProficiency: GrowthProficiency;
  targetProficiency?: GrowthAssessedProficiency;
  currentAssessmentId?: GrowthEntityId;
  dependencyIds: GrowthEntityId[];
}

export interface GrowthSkillAssessmentSnapshot {
  readonly skillId: GrowthEntityId;
  proficiency: GrowthAssessedProficiency;
  assessedAt: ISODateTime;
  notes?: string;
  evidence?: string;
  status: GrowthSkillAssessmentStatus;
}

export interface GrowthSkillAssessment
  extends GrowthEntity,
    GrowthSkillAssessmentSnapshot,
    GrowthRevisionPointer {}

export type GrowthSkillAssessmentRevision =
  GrowthRevisionEnvelope<
    "skill-assessment",
    GrowthSkillAssessmentSnapshot
  >;
