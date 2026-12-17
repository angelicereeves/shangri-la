import {
  GROWTH_PROFICIENCY_LEVELS,
  GROWTH_ASSESSED_PROFICIENCY_LEVELS,
} from "@/config/growth";

import type {
  GrowthEntityId,
} from "@/types/growth/common";

import type {
  GrowthSkill,
  GrowthProficiency,
  GrowthAssessedProficiency,
} from "@/types/growth/skills";

import type {
  GrowthCareerRole,
  GrowthCareerSkillRequirement,
} from "@/types/growth/career";

import type {
  GrowthCareerSkillGap,
} from "@/types/growth/careerInsights";

import {
  isGrowthArchived,
} from "./archiveState";

import {
  GrowthDomainError,
} from "./mutationError";

/* =========================================================
   Proficiency integrity
========================================================= */

const validProficiencyLevels =
  new Set<number>(GROWTH_PROFICIENCY_LEVELS);

const validAssessedProficiencyLevels =
  new Set<number>(
    GROWTH_ASSESSED_PROFICIENCY_LEVELS,
  );

function assertGrowthCareerCurrentProficiency(
  proficiency: unknown,
): asserts proficiency is GrowthProficiency {
  if (
    typeof proficiency !== "number" ||
    !validProficiencyLevels.has(proficiency)
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid current skill proficiency.",
    );
  }
}

function assertGrowthCareerRequiredProficiency(
  proficiency: unknown,
): asserts proficiency is GrowthAssessedProficiency {
  if (
    typeof proficiency !== "number" ||
    !validAssessedProficiencyLevels.has(proficiency)
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid required skill proficiency.",
    );
  }
}

/* =========================================================
   Authoritative skill lookup
========================================================= */

/**
 * Constructs a lookup from validated skill projections.
 *
 * Foreign-owned records and duplicate identifiers are
 * rejected rather than silently ignored.
 *
 * Archived skills must remain available in the lookup
 * so that they can be distinguished from missing skills.
 */
export function createGrowthCareerSkillIndex(
  userId: string,
  skills: readonly GrowthSkill[],
): ReadonlyMap<GrowthEntityId, GrowthSkill> {
  const index =
    new Map<GrowthEntityId, GrowthSkill>();

  for (const skill of skills) {
    if (skill.userId !== userId) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Career skill lookup contains another user's record.",
      );
    }

    if (index.has(skill.id)) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Career skill lookup contains duplicate identifiers.",
      );
    }

    assertGrowthCareerCurrentProficiency(
      skill.currentProficiency,
    );

    index.set(skill.id, skill);
  }

  return index;
}

/* =========================================================
   Individual skill requirement evaluation
========================================================= */

/**
 * Evaluates a requirement against its authoritative
 * skill projection.
 *
 * Unassessed, archived and missing skills do not
 * produce numeric proficiency gaps.
 */
export function evaluateGrowthCareerSkillRequirement(
  userId: string,
  requirement: GrowthCareerSkillRequirement,
  skill?: GrowthSkill,
): GrowthCareerSkillGap {
  const {
    skillId,
    requiredProficiency,
  } = requirement;

  assertGrowthCareerRequiredProficiency(
    requiredProficiency,
  );

  const base = {
    skillId,
    requiredProficiency,
  };

  if (skill === undefined) {
    return {
      ...base,
      status: "missing",
    };
  }

  if (skill.userId !== userId) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Career skill requirement resolved to another user's record.",
    );
  }

  if (skill.id !== skillId) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Career skill requirement resolved to an incorrect skill.",
    );
  }

  const currentProficiency =
    skill.currentProficiency;

  assertGrowthCareerCurrentProficiency(
    currentProficiency,
  );

  const resolved = {
    ...base,
    skillTitle: skill.title,
  };

  if (isGrowthArchived(skill)) {
    return {
      ...resolved,
      status: "archived",
      currentProficiency,
    };
  }

  if (currentProficiency === 0) {
    return {
      ...resolved,
      status: "unassessed",
      currentProficiency: 0,
    };
  }

  if (
    currentProficiency < requiredProficiency
  ) {
    return {
      ...resolved,
      status: "below-requirement",
      currentProficiency,
      gap:
        requiredProficiency -
        currentProficiency,
    };
  }

  if (
    currentProficiency === requiredProficiency
  ) {
    return {
      ...resolved,
      status: "met",
      currentProficiency,
      gap: 0,
    };
  }

  return {
    ...resolved,
    status: "exceeded",
    currentProficiency,
    gap: 0,
  };
}

/* =========================================================
   Role skill requirement evaluation
========================================================= */

/**
 * Evaluates every requirement in its original order.
 *
 * The supplied skill projections must include all
 * relevant active and archived skills.
 *
 * This utility performs no database reads and does
 * not modify the role or its associated skills.
 */
export function evaluateGrowthCareerSkillRequirements(
  role: GrowthCareerRole,
  skills: readonly GrowthSkill[],
): readonly GrowthCareerSkillGap[] {
  const index = createGrowthCareerSkillIndex(
    role.userId,
    skills,
  );

  const seen = new Set<GrowthEntityId>();

  const results: GrowthCareerSkillGap[] = [];

  for (const requirement of role.skillRequirements) {
    if (seen.has(requirement.skillId)) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Career role contains duplicate skill requirements.",
      );
    }

    seen.add(requirement.skillId);

    results.push(
      evaluateGrowthCareerSkillRequirement(
        role.userId,
        requirement,
        index.get(requirement.skillId),
      ),
    );
  }

  return results;
}
