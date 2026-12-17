import type {
  GrowthSkill,
} from "@/types/growth/skills";

import type {
  GrowthArchiveFilter,
  GrowthFavoriteFilter,
} from "@/types/growth/queries";

import {
  GROWTH_ASSESSED_PROFICIENCY_LEVELS,
} from "@/config/growth";

export interface SkillCatalogFilters {
  search: string;
  archive: GrowthArchiveFilter;
  favorite: GrowthFavoriteFilter;
}

export function getSkillStatistics(
  skills: readonly GrowthSkill[],
) {
  const active = skills.filter(
    (skill) => skill.archivedAt === undefined,
  );

  const assessed = active.filter(
    (skill) => skill.currentProficiency > 0,
  );

  const withTargets = active.filter(
    (skill) => skill.targetProficiency !== undefined,
  );

  const targetsReached = withTargets.filter(
    (skill) =>
      skill.targetProficiency !== undefined &&
      skill.currentProficiency >= skill.targetProficiency,
  );

  return {
    total: skills.length,
    active: active.length,
    archived: skills.length - active.length,
    assessed: assessed.length,
    unassessed: active.length - assessed.length,
    favorites: active.filter(
      (skill) => skill.favorite,
    ).length,
    withTargets: withTargets.length,
    targetsReached: targetsReached.length,
  };
}

export function filterSkillCatalog(
  skills: readonly GrowthSkill[],
  filters: SkillCatalogFilters,
): GrowthSkill[] {
  const search = filters.search.trim().toLowerCase();

  return skills.filter((skill) => {
    const archived = skill.archivedAt !== undefined;

    if (filters.archive === "active" && archived) {
      return false;
    }

    if (filters.archive === "archived" && !archived) {
      return false;
    }

    if (
      filters.favorite === "favorites" &&
      !skill.favorite
    ) {
      return false;
    }

    if (
      filters.favorite === "non-favorites" &&
      skill.favorite
    ) {
      return false;
    }

    if (!search) {
      return true;
    }

    return [
      skill.title,
      skill.normalizedTitle,
      skill.description ?? "",
    ].some((value) =>
      value.toLowerCase().includes(search),
    );
  });
}

export function getSkillTargetProgress(
  skill: Pick<
    GrowthSkill,
    "currentProficiency" | "targetProficiency"
  >,
): number | null {
  if (skill.targetProficiency === undefined) {
    return null;
  }

  return Math.min(
    100,
    Math.max(
      0,
      Math.round(
        skill.currentProficiency /
          skill.targetProficiency * 100,
      ),
    ),
  );
}

export function getSkillProficiencyLabel(
  proficiency: number,
): string {
  return proficiency === 0
    ? "Not assessed"
    : `Level ${proficiency}`;
}

export const MAX_SKILL_PROFICIENCY = Math.max(
  ...GROWTH_ASSESSED_PROFICIENCY_LEVELS,
);
