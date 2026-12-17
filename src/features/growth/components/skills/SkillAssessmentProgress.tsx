import { TrendingUp } from "lucide-react";

import {
  GROWTH_PROFICIENCY_LABELS,
} from "@/config/growth";

import type {
  GrowthSkillAssessment,
} from "@/types/growth/skills";

import {
  getAssessmentProgress,
} from "../../shared/assessmentProgress";

export default function SkillAssessmentProgress({
  assessments,
}: {
  assessments: readonly GrowthSkillAssessment[];
}) {
  const progress =
    getAssessmentProgress(assessments);

  if (progress.count === 0) {
    return null;
  }

  const recent =
    progress.recorded.slice(-12);

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <h3 className="flex items-center gap-2 font-semibold">
        <TrendingUp className="h-5 w-5 text-primary" />
        Proficiency development
      </h3>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          {
            label: "Starting level",
            value: progress.baseline,
          },
          {
            label: "Latest level",
            value: progress.latest,
          },
          {
            label: "Highest level",
            value: progress.highest,
          },
          {
            label: "Level change",
            value: progress.change !== null &&
              progress.change > 0
                ? "+" + progress.change
                : progress.change,
          },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-xl bg-surface-secondary p-3"
          >
            <p className="text-xs text-muted">
              {item.label}
            </p>

            <p className="mt-1 text-xl font-bold">
              {item.value ?? "—"}
            </p>
          </div>
        ))}
      </div>

      <div className="overflow-x-auto">
        <div className="flex min-w-max items-end justify-center gap-4 px-2 pt-4">
          {recent.map((assessment) => (
            <div
              key={assessment.id}
              className="flex w-14 flex-col items-center gap-2"
            >
              <span className="text-sm font-semibold">
                {assessment.proficiency}
              </span>

              <div className="flex h-32 w-full items-end rounded-lg bg-surface-secondary">
                <div
                  role="img"
                  aria-label={
                    GROWTH_PROFICIENCY_LABELS[
                      assessment.proficiency
                    ]
                  }
                  className="w-full rounded-lg bg-primary"
                  style={{
                    height:
                      `${assessment.proficiency * 20}%`,
                  }}
                />
              </div>

              <time
                dateTime={assessment.assessedAt}
                className="text-center text-[10px] text-muted"
              >
                {new Date(
                  assessment.assessedAt,
                ).toLocaleDateString(undefined, {
                  month: "short",
                  day: "numeric",
                  year: "2-digit",
                })}
              </time>
            </div>
          ))}
        </div>
      </div>

      <p className="text-xs text-muted">
        Showing {recent.length} of {progress.count} recorded assessments.
        Each bar represents an assessment, not an equal time interval.
        Voided assessments are excluded.
      </p>
    </section>
  );
}
