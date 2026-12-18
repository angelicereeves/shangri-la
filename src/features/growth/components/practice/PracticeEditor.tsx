"use client";

import { useState } from "react";
import { LoaderCircle, Save, Timer, X } from "lucide-react";

import ConfirmationDialogHost from "@/components/shared/ConfirmationDialogHost";
import { useOperationCompletion } from "@/hooks/useOperationCompletion";

import type { GrowthPracticeSession } from "@/types/growth/practice";
import type { GrowthSkill } from "@/types/growth/skills";
import type { GrowthLearningItem } from "@/types/growth/learning";

import type { OrganizationHierarchy } from "../../shared/organizationHierarchy";

import { useGrowthMutationContext } from "../../providers/GrowthMutationProvider";
import { useGrowthNavigationProtection } from "../../hooks/useGrowthNavigationProtection";

import {
  createPracticeDraft,
  isPracticeDraftDirty,
  getPracticeSessionChanges,
  buildPracticeRecordRequest,
  buildPracticeStartTimerRequest,
  buildPracticeCorrectionRequest,
} from "../../shared/practiceEditorRequests";

import PracticeEditorFields, {
  type PracticeEditorMode,
} from "./PracticeEditorFields";

interface Props {
  mode: PracticeEditorMode;
  original?: GrowthPracticeSession;
  hierarchy: OrganizationHierarchy;
  skills: readonly GrowthSkill[];
  learningItems: readonly GrowthLearningItem[];
  canSubmit: boolean;
  onClose: () => void;
}

export default function PracticeEditor({
  mode,
  original,
  hierarchy,
  skills,
  learningItems,
  canSubmit,
  onClose,
}: Props) {
  const mutation = useGrowthMutationContext();

  const [initial] = useState(
    () => createPracticeDraft(original),
  );

  const [draft, setDraft] = useState(initial);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [operationId, setOperationId] =
    useState<string | null>(null);

  const completed = useOperationCompletion({
    operationId,
    completedOperationId: mutation.completedOperationId,
    onComplete: onClose,
  });

  const locked =
    mutation.isSaving || mutation.hasPendingRetry;

  const dirty =
    isPracticeDraftDirty(initial, draft) ||
    reason.trim().length > 0;

  const hasChanges = original
    ? Object.keys(
        getPracticeSessionChanges(original, draft),
      ).length > 0
    : draft.title.trim().length > 0;

  const { canLeave, confirmation } =
    useGrowthNavigationProtection({
      dirty: dirty && !completed,
      saving: mutation.isSaving,
      hasPendingRetry: mutation.hasPendingRetry,
      hasUnresolvedOperation:
        mutation.hasUnresolvedOperation,
    });

  const title =
    mode === "timer"
      ? "Start a practice timer"
      : mode === "correct"
        ? "Correct practice session"
        : "Record practice session";

  const submitLabel =
    mode === "timer"
      ? "Start timer"
      : mode === "correct"
        ? "Save correction"
        : "Record session";

  async function cancel() {
    if (await canLeave()) {
      onClose();
    }
  }

  if (completed) {
    return null;
  }

  return (
    <>
      <ConfirmationDialogHost controller={confirmation} />

      <section className="space-y-6 rounded-3xl border border-primary/30 bg-surface p-5 sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Timer className="h-5 w-5" />
            </div>

            <div>
              <h3 className="text-xl font-semibold">
                {title}
              </h3>

              <p className="mt-1 text-sm text-muted">
                Make every practice session part of your
                development journey.
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close practice editor"
            className="button-ghost p-2"
            disabled={locked}
            onClick={cancel}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          className="space-y-6"
          onSubmit={async (event) => {
            event.preventDefault();

            if (
              locked ||
              !canSubmit ||
              !hasChanges ||
              mutation.hasUnresolvedOperation()
            ) {
              return;
            }

            setError(null);
            mutation.clearError();

            if (mode === "correct" && !original) {
              setError("The original session is unavailable.");
              return;
            }

            const parsed =
              mode === "timer"
                ? buildPracticeStartTimerRequest(draft)
                : mode === "correct" && original
                  ? buildPracticeCorrectionRequest(
                      original,
                      draft,
                      reason,
                    )
                  : buildPracticeRecordRequest(draft);

            if (!parsed.success) {
              setError(
                parsed.error.issues
                  .map((issue) => issue.message)
                  .join(" "),
              );
              return;
            }

            const request = parsed.data;

            setOperationId(request.operationId);

            switch (request.operationType) {
              case "practice.startTimer":
                await mutation.execute(request);
                break;

              case "practice.correctSession":
                await mutation.execute(request);
                break;

              case "practice.recordSession":
                await mutation.execute(request);
                break;
            }
          }}
        >
          <PracticeEditorFields
            draft={draft}
            mode={mode}
            hierarchy={hierarchy}
            skills={skills}
            learningItems={learningItems}
            disabled={locked}
            onChange={(next) => {
              setDraft(next);
              setError(null);
              mutation.clearError();
            }}
          />

          {mode === "correct" && (
            <label className="block space-y-2">
              <span className="field-label">
                Reason for correction
              </span>

              <textarea
                rows={3}
                value={reason}
                disabled={locked}
                className="input-field w-full resize-y"
                placeholder="Optional explanation for your revision history"
                onChange={(event) => {
                  setReason(event.target.value);
                  setError(null);
                }}
              />
            </label>
          )}

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger"
            >
              {error}
            </p>
          )}

          {!canSubmit && !locked && (
            <p role="status" className="text-sm text-warning">
              Current practice and association data must be
              available before saving. If this session has
              changed, reopen the latest version.
            </p>
          )}

          {mutation.hasPendingRetry && (
            <p className="text-sm text-warning">
              Resolve the pending operation above before
              continuing.
            </p>
          )}

          <div className="flex flex-wrap justify-end gap-3 border-t border-border pt-5">
            <button
              type="button"
              className="button-secondary"
              disabled={locked}
              onClick={cancel}
            >
              Cancel
            </button>

            <button
              type="submit"
              className="button-primary inline-flex items-center gap-2"
              disabled={
                locked ||
                !canSubmit ||
                !hasChanges ||
                !draft.title.trim()
              }
            >
              {mutation.isSaving ? (
                <LoaderCircle className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}

              {mutation.isSaving ? "Saving..." : submitLabel}
            </button>
          </div>
        </form>
      </section>
    </>
  );
}
