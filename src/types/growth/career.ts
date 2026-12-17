import type {
  DateKey,
} from "@/types/common";

import type {
  GrowthEntity,
  GrowthEntityId,
  GrowthArchivableFields,
  GrowthFavoriteFields,
  GrowthSearchFields,
  GrowthOrganizationFields,
} from "./common";

import type {
  GrowthCareerDirectionStatus,
  GrowthRecordStatus,
} from "./lifecycle";

import type {
  GrowthAssessedProficiency,
} from "./skills";

import type {
  GrowthRevisionEnvelope,
  GrowthRevisionPointer,
} from "./history";

/* =========================================================
   Career experience classifications
========================================================= */

export const GROWTH_CAREER_EXPERIENCE_TYPES = [
  "employment",
  "self-employment",
  "freelance",
  "contract",
  "internship",
  "apprenticeship",
  "volunteering",
  "other",
] as const;

export type GrowthCareerExperienceType =
  (typeof GROWTH_CAREER_EXPERIENCE_TYPES)[number];

/* =========================================================
   Career date precision
========================================================= */

export const GROWTH_CAREER_DATE_PRECISIONS = [
  "year",
  "month",
  "day",
] as const;

export type GrowthCareerDatePrecision =
  (typeof GROWTH_CAREER_DATE_PRECISIONS)[number];

export type GrowthCareerDate =
  | {
      precision: "year";
      value: string;
    }
  | {
      precision: "month";
      value: string;
    }
  | {
      precision: "day";
      value: DateKey;
    };

/* =========================================================
   Shared career planning fields
========================================================= */

export interface GrowthCareerPlanningEntity
  extends GrowthEntity,
    GrowthArchivableFields,
    GrowthFavoriteFields,
    GrowthSearchFields,
    GrowthOrganizationFields {
  title: string;

  description?: string;

  notes?: string;
}

/* =========================================================
   Career directions
========================================================= */

export interface GrowthCareerDirection
  extends GrowthCareerPlanningEntity {
  motivation?: string;

  desiredOutcome?: string;

  status: GrowthCareerDirectionStatus;

  skillIds: GrowthEntityId[];

  pathIds: GrowthEntityId[];

  targetDate?: DateKey;
}

/* =========================================================
   Career role skill requirements
========================================================= */

/**
 * Required proficiency is independent of the user's
 * current proficiency.
 *
 * Skill gaps are derived from authoritative skill data
 * rather than persisted on the career role.
 */
export interface GrowthCareerSkillRequirement {
  skillId: GrowthEntityId;

  requiredProficiency: GrowthAssessedProficiency;

  notes?: string;
}

/* =========================================================
   Career roles
========================================================= */

export interface GrowthCareerRole
  extends GrowthCareerPlanningEntity {
  responsibilities?: string;

  qualifications?: string;

  directionIds: GrowthEntityId[];

  skillRequirements: GrowthCareerSkillRequirement[];
}

/* =========================================================
   Career history lifecycle
========================================================= */

export type GrowthCareerHistoryStatus =
  GrowthRecordStatus;

/* =========================================================
   Career history revision snapshots
========================================================= */

/**
 * Represents the complete domain-specific state of a
 * professional experience at a particular revision.
 *
 * Identity, ownership, entity versions and revision
 * pointers are managed outside this snapshot.
 */
export interface GrowthCareerHistorySnapshot
  extends GrowthOrganizationFields {
  title: string;

  organizationName?: string;

  experienceType: GrowthCareerExperienceType;

  location?: string;

  startDate?: GrowthCareerDate;

  endDate?: GrowthCareerDate;

  isCurrent: boolean;

  description?: string;

  responsibilities?: string;

  accomplishments?: string;

  notes?: string;

  directionIds: GrowthEntityId[];

  roleIds: GrowthEntityId[];

  skillIds: GrowthEntityId[];

  status: GrowthCareerHistoryStatus;
}

/* =========================================================
   Current career history records
========================================================= */

/**
 * Career history is revision-backed.
 *
 * Corrections, voiding and restoration must preserve
 * previous revisions and advance the current pointer
 * atomically with the record.
 */
export type GrowthCareerHistory =
  GrowthEntity &
  GrowthCareerHistorySnapshot &
  GrowthRevisionPointer;

/* =========================================================
   Immutable career history revisions
========================================================= */

export type GrowthCareerHistoryRevision =
  GrowthRevisionEnvelope<
    "career-history",
    GrowthCareerHistorySnapshot
  >;
