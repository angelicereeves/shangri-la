import type {
  GrowthSkillAssessment,
} from "@/types/growth/skills";

export function getAssessmentProgress(
  assessments: readonly GrowthSkillAssessment[],
) {
  const recorded = assessments
    .filter(
      (assessment) =>
        assessment.status === "recorded",
    )
    .sort((first, second) =>
      first.assessedAt.localeCompare(second.assessedAt) ||
      first.createdAt.localeCompare(second.createdAt) ||
      first.id.localeCompare(second.id),
    );

  const first = recorded[0];

  const latest =
    recorded[recorded.length - 1];

  return {
    recorded,
    count: recorded.length,
    baseline: first?.proficiency ?? null,
    latest: latest?.proficiency ?? null,
    change: first && latest
      ? latest.proficiency - first.proficiency
      : null,
    highest: recorded.length > 0
      ? Math.max(
          ...recorded.map(
            (assessment) => assessment.proficiency,
          ),
        )
      : null,
  };
}
