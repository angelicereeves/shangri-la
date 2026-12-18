import type {
  GrowthCareerRole,
} from "@/types/growth/career";

import type {
  GrowthSkill,
} from "@/types/growth/skills";

import type {
  GrowthCareerRoleReadiness,
  GrowthCareerRoleReadinessCounts,
  GrowthCareerRoleReadinessMetrics,
} from "@/types/growth/careerInsights";

import {
  evaluateGrowthCareerSkillRequirements,
} from "./careerSkillGaps";

import {
  GrowthDomainError,
} from "./mutationError";

/* =========================================================
   Percentage calculations
========================================================= */

/**
 * A zero denominator represents insufficient information
 * rather than zero-percent or complete satisfaction.
 *
 * Results remain unrounded for downstream analytics.
 */
function calculatePercentage(
  numerator: number,
  denominator: number,
): number | undefined {
  if (denominator === 0) {
    return undefined;
  }

  return (numerator / denominator) * 100;
}

/* =========================================================
   Career role readiness
========================================================= */

/**
 * Derives role readiness from authoritative skill
 * projections.
 *
 * Archived, missing and unassessed skills contribute
 * to total requirements but not assessed requirements
 * or known proficiency gaps.
 *
 * This calculation performs no persistence operations
 * and does not modify its inputs.
 */
export function calculateGrowthCareerRoleReadiness(
  role: GrowthCareerRole,
  skills: readonly GrowthSkill[],
): GrowthCareerRoleReadiness {
  const requirements =
    evaluateGrowthCareerSkillRequirements(
      role,
      skills,
    );

  let metRequirements = 0;
  let exceededRequirements = 0;
  let belowRequirementRequirements = 0;
  let unassessedRequirements = 0;
  let archivedRequirements = 0;
  let missingRequirements = 0;

  let totalKnownProficiencyGap = 0;

  for (const requirement of requirements) {
    switch (requirement.status) {
      case "met":
        metRequirements += 1;
        break;

      case "exceeded":
        exceededRequirements += 1;
        break;

      case "below-requirement":
        belowRequirementRequirements += 1;

        totalKnownProficiencyGap +=
          requirement.gap;

        break;

      case "unassessed":
        unassessedRequirements += 1;
        break;

      case "archived":
        archivedRequirements += 1;
        break;

      case "missing":
        missingRequirements += 1;
        break;

      default: {
        const exhaustive: never = requirement;

        void exhaustive;

        throw new GrowthDomainError(
          "INTEGRITY_ERROR",
          "Unsupported career skill requirement evaluation.",
        );
      }
    }
  }

  const totalRequirements =
    requirements.length;

  const satisfiedRequirements =
    metRequirements +
    exceededRequirements;

  const assessedRequirements =
    satisfiedRequirements +
    belowRequirementRequirements;

  const counts: GrowthCareerRoleReadinessCounts = {
    totalRequirements,

    assessedRequirements,

    satisfiedRequirements,

    metRequirements,

    exceededRequirements,

    belowRequirementRequirements,

    unassessedRequirements,

    archivedRequirements,

    missingRequirements,
  };

  const metrics: GrowthCareerRoleReadinessMetrics = {
    totalKnownProficiencyGap,

    assessmentCoveragePercentage:
      calculatePercentage(
        assessedRequirements,
        totalRequirements,
      ),

    requirementSatisfactionPercentage:
      calculatePercentage(
        satisfiedRequirements,
        totalRequirements,
      ),

    assessedSatisfactionPercentage:
      calculatePercentage(
        satisfiedRequirements,
        assessedRequirements,
      ),
  };

  return {
    roleId: role.id,

    requirements,

    counts,

    metrics,
  };
}
