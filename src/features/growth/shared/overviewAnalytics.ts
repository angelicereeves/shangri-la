import type { GrowthSkill } from "@/types/growth/skills";
import type { GrowthPracticeSession } from "@/types/growth/practice";
import type { GrowthCareerRole } from "@/types/growth/career";

import {
  GROWTH_ASSESSED_PROFICIENCY_LEVELS,
} from "@/config/growth";

import {
  getSkillStatistics,
  getSkillProficiencyLabel,
} from "./skillPresentation";

import {
  calculateGrowthCareerRoleReadiness,
} from "./careerRoleReadiness";

export function calculateOverviewPercentage(
  numerator: number,
  denominator: number,
): number | null {
  return denominator > 0
    ? (numerator / denominator) * 100
    : null;
}

export function getOverviewSkillAnalytics(
  skills: readonly GrowthSkill[],
) {
  const active = skills.filter(
    skill => skill.archivedAt === undefined,
  );

  const statistics = getSkillStatistics(skills);

  const distribution = [
    0,
    ...GROWTH_ASSESSED_PROFICIENCY_LEVELS,
  ].map(level => ({
    level,
    label: getSkillProficiencyLabel(level),
    count: active.filter(
      skill => skill.currentProficiency === level,
    ).length,
  }));

  return {
    ...statistics,

    distribution,

    assessmentCoverage:
      calculateOverviewPercentage(
        statistics.assessed,
        statistics.active,
      ),

    targetAchievement:
      calculateOverviewPercentage(
        statistics.targetsReached,
        statistics.withTargets,
      ),

    prioritySkills: active
      .filter(skill =>
        skill.currentProficiency === 0 ||
        (
          skill.targetProficiency !== undefined &&
          skill.currentProficiency < skill.targetProficiency
        ),
      )
      .sort((a, b) => {
        if (a.favorite !== b.favorite) {
          return a.favorite ? -1 : 1;
        }

        return (
          a.currentProficiency - b.currentProficiency ||
          a.title.localeCompare(b.title)
        );
      })
      .slice(0, 5),
  };
}

export function getOverviewPracticeActivity(
  sessions: readonly GrowthPracticeSession[],
  now = new Date(),
) {
  const recorded = sessions.filter(
    session => session.status === "recorded",
  );

  return Array.from({ length: 7 }, (_, index) => {
    const start = new Date(now);

    start.setDate(
      start.getDate() - (6 - index),
    );

    start.setHours(0, 0, 0, 0);

    const end = new Date(start);

    end.setDate(end.getDate() + 1);

    const matching = recorded.filter(session => {
      const timestamp = Date.parse(session.startedAt);

      return (
        timestamp >= start.getTime() &&
        timestamp < end.getTime() &&
        timestamp <= now.getTime()
      );
    });

    return {
      date: start.toISOString(),

      label: start.toLocaleDateString("en", {
        weekday: "short",
      }),

      fullLabel: start.toLocaleDateString("en", {
        weekday: "long",
        month: "short",
        day: "numeric",
      }),

      sessions: matching.length,

      durationMs: matching.reduce(
        (total, session) => total + session.durationMs,
        0,
      ),
    };
  });
}

export function getOverviewPracticedSkills(
  sessions: readonly GrowthPracticeSession[],
  skills: readonly GrowthSkill[],
) {
  const activeSkills = new Map(
    skills
      .filter(skill => skill.archivedAt === undefined)
      .map(skill => [skill.id, skill]),
  );

  const totals = new Map<
    string,
    {
      skillId: string;
      title: string;
      durationMs: number;
      sessions: number;
    }
  >();

  for (const session of sessions) {
    if (session.status !== "recorded") continue;

    for (const skillId of new Set(session.skillIds)) {
      const skill = activeSkills.get(skillId);

      if (!skill) continue;

      const previous = totals.get(skillId);

      totals.set(skillId, {
        skillId,
        title: skill.title,
        durationMs:
          (previous?.durationMs ?? 0) +
          session.durationMs,
        sessions:
          (previous?.sessions ?? 0) + 1,
      });
    }
  }

  return [...totals.values()]
    .sort((a, b) =>
      b.durationMs - a.durationMs ||
      a.title.localeCompare(b.title),
    )
    .slice(0, 5);
}

export function getOverviewCareerReadiness(
  roles: readonly GrowthCareerRole[],
  skills: readonly GrowthSkill[],
) {
  return roles
    .filter(role => role.archivedAt === undefined)
    .map(role => {
      const readiness =
        calculateGrowthCareerRoleReadiness(
          role,
          skills,
        );

      return {
        roleId: role.id,
        title: role.title,
        favorite: role.favorite,

        totalRequirements:
          readiness.counts.totalRequirements,

        satisfiedRequirements:
          readiness.counts.satisfiedRequirements,

        assessedRequirements:
          readiness.counts.assessedRequirements,

        belowRequirement:
          readiness.counts.belowRequirementRequirements,

        unassessed:
          readiness.counts.unassessedRequirements,

        unavailable:
          readiness.counts.archivedRequirements +
          readiness.counts.missingRequirements,

        satisfaction:
          readiness.metrics
            .requirementSatisfactionPercentage ?? null,

        coverage:
          readiness.metrics
            .assessmentCoveragePercentage ?? null,
      };
    })
    .sort((a, b) => {
      if (a.favorite !== b.favorite) {
        return a.favorite ? -1 : 1;
      }

      return a.title.localeCompare(b.title);
    });
}
