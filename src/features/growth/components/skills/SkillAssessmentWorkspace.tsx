"use client";

import ScrollSection from "@/components/shared/ScrollSection";

import { useState } from "react";

import {
  ClipboardCheck,
  LoaderCircle,
  Plus,
  RefreshCw,
  X,
} from "lucide-react";

import type {
  GrowthSkill,
  GrowthSkillAssessment,
} from "@/types/growth/skills";

import {
  useGrowthMutationContext,
} from "../../providers/GrowthMutationProvider";

import {
  useGrowthSkillAssessments,
} from "../../hooks/useGrowthSkillAssessments";

import SkillAssessmentEditor
  from "./SkillAssessmentEditor";

import SkillAssessmentHistory
  from "./SkillAssessmentHistory";

import AssessmentRevisionHistory
  from "./AssessmentRevisionHistory";

import AssessmentLifecycleEditor
  from "./AssessmentLifecycleEditor";

import SkillAssessmentProgress
  from "./SkillAssessmentProgress";

type HistoricalSelection =
  | {
      mode: "correct" | "lifecycle";
      original: GrowthSkillAssessment;
    }
  | {
      mode: "history";
      assessmentId: string;
    };

interface Props {
  skill: GrowthSkill;
  skillReady: boolean;
  onClose: () => void;
}

export default function SkillAssessmentWorkspace({
  skill,
  skillReady,
  onClose,
}: Props) {
  const mutation = useGrowthMutationContext();

  const query = useGrowthSkillAssessments(
    skill.id,
    mutation.refreshRevision,
  );

  const [recording, setRecording] = useState(false);

  const [selection, setSelection] =
    useState<HistoricalSelection | null>(null);

  const selectedAssessmentId = selection
    ? selection.mode === "history"
      ? selection.assessmentId
      : selection.original.id
    : null;

  const selectedAssessment = query.data?.find(
    (assessment) =>
      assessment.id === selectedAssessmentId,
  );

  const originalAssessment =
    selection && selection.mode !== "history"
      ? selection.original
      : undefined;

  const selectionCurrent =
    originalAssessment !== undefined &&
    selectedAssessment?.version ===
      originalAssessment.version;

  const editorOpen =
    recording || selection !== null;

  const locked =
    mutation.isSaving ||
    mutation.hasPendingRetry;

  const canRecord =
    skillReady &&
    query.isReady &&
    skill.archivedAt === undefined &&
    !locked;

  const historicalActionsDisabled =
    !query.isReady ||
    !skillReady ||
    editorOpen ||
    locked;

  const canModifyHistory =
    canRecord &&
    selectionCurrent;

  function openHistoricalAction(
    next: HistoricalSelection,
  ) {
    if (
      historicalActionsDisabled ||
      mutation.hasUnresolvedOperation()
    ) {
      return;
    }

    mutation.clearError();
    setSelection(next);
  }

  return (
    <section className="space-y-5 rounded-3xl border border-primary/20 bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <ClipboardCheck className="h-5 w-5" />
          </div>

          <div>
            <h2 className="text-lg font-semibold">
              {skill.title}
            </h2>

            <p className="mt-1 text-sm text-muted">
              Proficiency assessments and development history
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={query.loading || locked}
            onClick={query.refresh}
            className="button-secondary inline-flex items-center gap-2"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>

          <button
            type="button"
            disabled={editorOpen || locked}
            onClick={() => {
              if (!mutation.hasUnresolvedOperation()) {
                onClose();
              }
            }}
            aria-label="Close assessment workspace"
            className="button-ghost p-2"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {skill.archivedAt !== undefined && (
        <p className="rounded-xl bg-surface-secondary p-3 text-sm text-muted">
          This skill is archived. Its assessment history
          remains available for review.
        </p>
      )}

      {!editorOpen && skill.archivedAt === undefined && (
        <button
          type="button"
          disabled={!canRecord}
          onClick={() => {
            if (!mutation.hasUnresolvedOperation()) {
              mutation.clearError();
              setRecording(true);
            }
          }}
          className="button-primary inline-flex items-center gap-2"
        >
          <Plus className="h-4 w-4" />
          Record assessment
        </button>
      )}

      {recording && (
        <ScrollSection trigger={true}>
          <SkillAssessmentEditor
            skill={skill}
            canSubmit={canRecord}
            onClose={() => setRecording(false)}
          />
        </ScrollSection>
      )}

      {selection?.mode === "correct" && (
        <ScrollSection trigger={true}>
          <SkillAssessmentEditor
            key={selection.original.id}
            skill={skill}
            original={selection.original}
            canSubmit={
              canModifyHistory &&
              selectedAssessment?.status === "recorded"
            }
            onClose={() => setSelection(null)}
          />
        </ScrollSection>
      )}

      {selection?.mode === "lifecycle" && (
        <ScrollSection trigger={true}>
          <AssessmentLifecycleEditor
            key={selection.original.id}
            assessment={selection.original}
            canSubmit={canModifyHistory}
            onClose={() => setSelection(null)}
          />
        </ScrollSection>
      )}

      {selection?.mode === "history" && selectedAssessment && (
        <ScrollSection trigger={true}>
          <AssessmentRevisionHistory
            key={selectedAssessment.id}
            assessment={selectedAssessment}
            refreshRevision={mutation.refreshRevision}
            onClose={() => setSelection(null)}
          />
        </ScrollSection>
      )}

      {selection?.mode === "history" &&
        query.isReady &&
        !selectedAssessment && (
          <div role="alert" className="space-y-2 rounded-xl bg-warning/10 p-4">
            <p>This assessment is no longer available.</p>

            <button
              type="button"
              onClick={() => setSelection(null)}
              className="button-secondary"
            >
              Close history
            </button>
          </div>
        )}

      {query.error && (
        <div
          role="alert"
          className="rounded-xl bg-danger/10 p-4 text-sm"
        >
          <p className="text-danger">
            {query.error}
          </p>

          {query.data && (
            <p className="mt-1 text-muted">
              Previously loaded assessments are shown below.
            </p>
          )}

          <button
            type="button"
            onClick={query.refresh}
            className="mt-2 font-medium text-primary"
          >
            Try again
          </button>
        </div>
      )}

      {query.loading && (
        <p
          role="status"
          className="flex items-center gap-2 text-sm text-muted"
        >
          <LoaderCircle className="h-4 w-4 animate-spin" />

          {query.data
            ? "Refreshing assessments..."
            : "Loading assessments..."}
        </p>
      )}

      {query.data && (
        <>
          <SkillAssessmentProgress
            assessments={query.data}
          />

          <SkillAssessmentHistory
            assessments={query.data}
            currentAssessmentId={skill.currentAssessmentId}
            actionsDisabled={historicalActionsDisabled}
            readOnly={skill.archivedAt !== undefined}
            onCorrect={(assessment) =>
              openHistoricalAction({
                mode: "correct",
                original: assessment,
              })
            }
            onLifecycle={(assessment) =>
              openHistoricalAction({
                mode: "lifecycle",
                original: assessment,
              })
            }
            onHistory={(assessment) =>
              openHistoricalAction({
                mode: "history",
                assessmentId: assessment.id,
              })
            }
          />
        </>
      )}
    </section>
  );
}
