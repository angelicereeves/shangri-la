import type {
  GrowthEntityId,
} from "./common";

import type {
  GrowthProficiency,
  GrowthAssessedProficiency,
} from "./skills";

/* =========================================================
   Career skill requirement evaluation states
========================================================= */

export const GROWTH_CAREER_SKILL_GAP_STATUSES = [
  "met",
  "exceeded",
  "below-requirement",
  "unassessed",
  "archived",
  "missing",
] as const;

export type GrowthCareerSkillGapStatus =
  (typeof GROWTH_CAREER_SKILL_GAP_STATUSES)[number];

/* =========================================================
   Shared skill requirement evaluation fields
========================================================= */

interface GrowthCareerSkillGapBase {
  readonly skillId: GrowthEntityId;

  readonly requiredProficiency:
    GrowthAssessedProficiency;
}

/* =========================================================
   Actively assessed skill requirements
========================================================= */

export interface GrowthCareerMetSkillGap
  extends GrowthCareerSkillGapBase {
  readonly status: "met";

  readonly skillTitle: string;

  readonly currentProficiency:
    GrowthAssessedProficiency;

  readonly gap: 0;
}

export interface GrowthCareerExceededSkillGap
  extends GrowthCareerSkillGapBase {
  readonly status: "exceeded";

  readonly skillTitle: string;

  readonly currentProficiency:
    GrowthAssessedProficiency;

  readonly gap: 0;
}

export interface GrowthCareerBelowRequirementSkillGap
  extends GrowthCareerSkillGapBase {
  readonly status: "below-requirement";

  readonly skillTitle: string;

  readonly currentProficiency:
    GrowthAssessedProficiency;

  readonly gap: number;
}

/* =========================================================
   Unassessed skill requirements
========================================================= */

export interface GrowthCareerUnassessedSkillGap
  extends GrowthCareerSkillGapBase {
  readonly status: "unassessed";

  readonly skillTitle: string;

  readonly currentProficiency: 0;

  readonly gap?: never;
}

/* =========================================================
   Archived skill requirements
========================================================= */

export interface GrowthCareerArchivedSkillGap
  extends GrowthCareerSkillGapBase {
  readonly status: "archived";

  readonly skillTitle: string;

  readonly currentProficiency:
    GrowthProficiency;

  readonly gap?: never;
}

/* =========================================================
   Missing skill requirements
========================================================= */

export interface GrowthCareerMissingSkillGap
  extends GrowthCareerSkillGapBase {
  readonly status: "missing";

  readonly skillTitle?: never;

  readonly currentProficiency?: never;

  readonly gap?: never;
}

/* =========================================================
   Derived skill requirement evaluation
========================================================= */

export type GrowthCareerAssessedSkillGap =
  | GrowthCareerMetSkillGap
  | GrowthCareerExceededSkillGap
  | GrowthCareerBelowRequirementSkillGap;

export type GrowthCareerSkillGap =
  | GrowthCareerAssessedSkillGap
  | GrowthCareerUnassessedSkillGap
  | GrowthCareerArchivedSkillGap
  | GrowthCareerMissingSkillGap;

/* =========================================================
   Role readiness requirement counts
========================================================= */

export interface GrowthCareerRoleReadinessCounts {
  readonly totalRequirements: number;

  readonly assessedRequirements: number;

  readonly satisfiedRequirements: number;

  readonly metRequirements: number;

  readonly exceededRequirements: number;

  readonly belowRequirementRequirements: number;

  readonly unassessedRequirements: number;

  readonly archivedRequirements: number;

  readonly missingRequirements: number;
}

/* =========================================================
   Role readiness metrics
========================================================= */

/**
 * All metrics are derived from the supplied authoritative
 * skill projections.
 *
 * Undefined percentages indicate that the corresponding
 * denominator is zero.
 *
 * Known proficiency gaps exclude unassessed, archived
 * and missing requirements.
 *
 * Percentages are not rounded at the domain boundary.
 */
export interface GrowthCareerRoleReadinessMetrics {
  readonly totalKnownProficiencyGap: number;

  readonly assessmentCoveragePercentage:
    number | undefined;

  readonly requirementSatisfactionPercentage:
    number | undefined;

  readonly assessedSatisfactionPercentage:
    number | undefined;
}

/* =========================================================
   Complete role readiness evaluation
========================================================= */

/**
 * Derived, non-persisted evaluation of a career role.
 *
 * Requirement evaluations preserve the order of the
 * role's skill requirements.
 *
 * This result does not represent a hiring probability
 * or guarantee of professional qualification.
 */
export interface GrowthCareerRoleReadiness {
  readonly roleId: GrowthEntityId;

  readonly requirements:
    readonly GrowthCareerSkillGap[];

  readonly counts:
    GrowthCareerRoleReadinessCounts;

  readonly metrics:
    GrowthCareerRoleReadinessMetrics;
}
