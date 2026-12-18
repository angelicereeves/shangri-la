"use client";

import {
  History,
  LoaderCircle,
  X,
} from "lucide-react";

import {
  GROWTH_PROFICIENCY_LABELS,
} from "@/config/growth";

import type {
  GrowthSkillAssessment,
} from "@/types/growth/skills";

import {
  useGrowthAssessmentRevisions,
} from "../../hooks/useGrowthAssessmentRevisions";

interface Props {
  assessment: GrowthSkillAssessment;
  refreshRevision: number;
  onClose: () => void;
}

const ACTION_LABELS = {
  created: "Originally recorded",
  corrected: "Corrected",
  voided: "Voided",
  restored: "Restored",
} as const;

export default function AssessmentRevisionHistory({
  assessment,
  refreshRevision,
  onClose,
}: Props) {
  const query = useGrowthAssessmentRevisions(
    assessment,
    refreshRevision,
  );

  return (
    <section className="space-y-4 rounded-2xl border border-primary/20 bg-surface-secondary/30 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h4 className="flex items-center gap-2 font-semibold">
            <History className="h-5 w-5 text-primary" />
            Revision history
          </h4>

          <p className="mt-1 text-xs text-muted">
            Every recorded version of this assessment.
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close revision history"
          className="button-ghost p-2"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {query.loading && (
        <p
          role="status"
          className="flex items-center gap-2 text-sm text-muted"
        >
          <LoaderCircle className="h-4 w-4 animate-spin" />
          Loading revisions...
        </p>
      )}

      {query.error && (
        <div role="alert" className="space-y-2 text-sm">
          <p className="text-danger">
            {query.error}
          </p>

          <button
            type="button"
            onClick={query.refresh}
            className="font-medium text-primary"
          >
            Try again
          </button>
        </div>
      )}

      {query.isReady && query.data?.map((revision) => (
        <article
          key={revision.id}
          className="space-y-3 rounded-xl border border-border bg-surface p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-medium">
                Revision {revision.revisionNumber}
                {" · "}
                {ACTION_LABELS[revision.action]}
              </p>

              <time
                dateTime={revision.recordedAt}
                className="text-xs text-muted"
              >
                {new Date(
                  revision.recordedAt,
                ).toLocaleString()}
              </time>
            </div>

            {revision.id === assessment.currentRevisionId && (
              <span className="rounded-lg bg-primary/10 px-2 py-1 text-xs text-primary">
                Current revision
              </span>
            )}
          </div>

          <div className="grid gap-3 rounded-xl bg-surface-secondary p-3 text-sm sm:grid-cols-2">
            <div>
              <p className="text-xs text-muted">
                Proficiency
              </p>

              <p className="font-medium">
                {revision.snapshot.proficiency}
                {" · "}
                {GROWTH_PROFICIENCY_LABELS[
                  revision.snapshot.proficiency
                ]}
              </p>
            </div>

            <div>
              <p className="text-xs text-muted">
                Assessment date
              </p>

              <p>
                {new Date(
                  revision.snapshot.assessedAt,
                ).toLocaleString()}
              </p>
            </div>

            <div>
              <p className="text-xs text-muted">
                Status
              </p>

              <p className="capitalize">
                {revision.snapshot.status}
              </p>
            </div>
          </div>

          {revision.reason && (
            <div className="rounded-xl bg-warning/10 p-3">
              <p className="text-xs font-medium text-warning">
                Reason for change
              </p>

              <p className="mt-1 whitespace-pre-wrap break-words text-sm">
                {revision.reason}
              </p>
            </div>
          )}

          {revision.snapshot.notes && (
            <div>
              <p className="text-xs text-muted">
                Notes
              </p>

              <p className="mt-1 whitespace-pre-wrap break-words text-sm">
                {revision.snapshot.notes}
              </p>
            </div>
          )}

          {revision.snapshot.evidence && (
            <div>
              <p className="text-xs text-muted">
                Evidence
              </p>

              <p className="mt-1 whitespace-pre-wrap break-words text-sm">
                {revision.snapshot.evidence}
              </p>
            </div>
          )}
        </article>
      ))}
    </section>
  );
}
