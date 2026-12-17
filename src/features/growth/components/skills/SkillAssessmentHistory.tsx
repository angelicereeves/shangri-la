import {
  ClipboardCheck,
  History,
  Pencil,
  RotateCcw,
  Ban,
} from "lucide-react";

import {
  GROWTH_PROFICIENCY_LABELS,
} from "@/config/growth";

import type {
  GrowthSkillAssessment,
} from "@/types/growth/skills";

interface Props {
  assessments: readonly GrowthSkillAssessment[];
  currentAssessmentId?: string;
  actionsDisabled: boolean;
  readOnly: boolean;
  onCorrect: (assessment: GrowthSkillAssessment) => void;
  onLifecycle: (assessment: GrowthSkillAssessment) => void;
  onHistory: (assessment: GrowthSkillAssessment) => void;
}

export default function SkillAssessmentHistory({
  assessments,
  currentAssessmentId,
  actionsDisabled,
  readOnly,
  onCorrect,
  onLifecycle,
  onHistory,
}: Props) {
  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 font-semibold">
          <History className="h-5 w-5 text-primary" />
          Assessment history
        </h3>

        <span className="text-xs text-muted">
          {assessments.length} records
        </span>
      </div>

      {assessments.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-8 text-center">
          <ClipboardCheck className="mx-auto mb-3 h-8 w-8 text-muted" />

          <p className="font-medium">
            No assessments yet
          </p>

          <p className="mt-1 text-sm text-muted">
            Record your first assessment to establish
            a starting point.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {assessments.map((assessment) => {
            const voided =
              assessment.status === "voided";

            const current =
              assessment.id === currentAssessmentId &&
              !voided;

            return (
              <article
                key={assessment.id}
                className={`space-y-3 rounded-xl border p-4 ${
                  current
                    ? "border-primary/40 bg-primary/5"
                    : "border-border bg-surface"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-secondary text-lg font-bold">
                      {assessment.proficiency}
                    </div>

                    <div>
                      <p className="font-medium">
                        {GROWTH_PROFICIENCY_LABELS[
                          assessment.proficiency
                        ]}
                      </p>

                      <time
                        dateTime={assessment.assessedAt}
                        className="text-xs text-muted"
                      >
                        {new Date(
                          assessment.assessedAt,
                        ).toLocaleString()}
                      </time>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {current && (
                      <span className="rounded-lg bg-primary/10 px-2 py-1 text-xs font-medium text-primary">
                        Current
                      </span>
                    )}

                    {voided && (
                      <span className="rounded-lg bg-warning/10 px-2 py-1 text-xs text-warning">
                        Voided
                      </span>
                    )}

                    <span className="rounded-lg bg-surface-secondary px-2 py-1 text-xs text-muted">
                      Revision {assessment.revisionNumber}
                    </span>
                  </div>
                </div>

                {assessment.notes && (
                  <div>
                    <p className="text-xs font-medium text-muted">
                      Notes
                    </p>

                    <p className="mt-1 whitespace-pre-wrap break-words text-sm">
                      {assessment.notes}
                    </p>
                  </div>
                )}

                {assessment.evidence && (
                  <div>
                    <p className="text-xs font-medium text-muted">
                      Evidence
                    </p>

                    <p className="mt-1 whitespace-pre-wrap break-words text-sm">
                      {assessment.evidence}
                    </p>
                  </div>
                )}
                <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                  {!readOnly && !voided && (
                    <button
                      type="button"
                      disabled={actionsDisabled}
                      onClick={() => onCorrect(assessment)}
                      className="button-secondary inline-flex items-center gap-2 text-xs"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Correct
                    </button>
                  )}

                  {!readOnly && (
                    <button
                      type="button"
                      disabled={actionsDisabled}
                      onClick={() => onLifecycle(assessment)}
                      className="button-secondary inline-flex items-center gap-2 text-xs"
                    >
                      {voided
                        ? <RotateCcw className="h-3.5 w-3.5" />
                        : <Ban className="h-3.5 w-3.5" />}

                      {voided ? "Restore" : "Void"}
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={actionsDisabled}
                    onClick={() => onHistory(assessment)}
                    className="button-secondary inline-flex items-center gap-2 text-xs"
                  >
                    <History className="h-3.5 w-3.5" />
                    Revisions
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
