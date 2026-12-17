"use client";

import ConfirmationDialogHost from "@/components/shared/ConfirmationDialogHost";

import { useState } from "react";

import {
  ClipboardCheck,
  LoaderCircle,
  Save,
  X,
} from "lucide-react";

import {
  GROWTH_ASSESSED_PROFICIENCY_LEVELS,
  GROWTH_PROFICIENCY_LABELS,
} from "@/config/growth";

import type {
  GrowthSkill,
  GrowthSkillAssessment,
} from "@/types/growth/skills";

import {
  useGrowthMutationContext,
} from "../../providers/GrowthMutationProvider";

import {
  useGrowthNavigationProtection,
} from "../../hooks/useGrowthNavigationProtection";

import {
  createAssessmentDraft,
  isAssessmentDraftDirty,
  buildRecordAssessmentRequest,
  buildCorrectAssessmentRequest,
  createAssessmentCorrectionDraft,
  getAssessmentChanges,
  type AssessmentDraft,
} from "../../shared/assessmentEditorRequests";

interface Props {
  skill: GrowthSkill;
  original?: GrowthSkillAssessment;
  canSubmit: boolean;
  onClose: () => void;
}

export default function SkillAssessmentEditor({
  skill,
  original,
  canSubmit,
  onClose,
}: Props) {
  const mutation = useGrowthMutationContext();

  const [initial] = useState(
    () => original
      ? createAssessmentCorrectionDraft(original)
      : createAssessmentDraft(),
  );

  const [draft, setDraft] = useState(
    () => initial,
  );

  const [reason, setReason] = useState("");

  const correcting = original !== undefined;

  const hasChanges = original
    ? Object.keys(
        getAssessmentChanges(original, draft),
      ).length > 0
    : draft.proficiency !== null;

  const [validationError, setValidationError] =
    useState<string | null>(null);

  const [submittedOperationId, setSubmittedOperationId] =
    useState<string | null>(null);

  const completed =
    submittedOperationId !== null &&
    mutation.completedOperationId === submittedOperationId;

  const locked =
    mutation.isSaving ||
    mutation.hasPendingRetry;

  const dirty =
    !completed &&
    (
      isAssessmentDraftDirty(initial, draft) ||
      reason.trim().length > 0
    );

  const {
    canLeave,
    confirmation: discardConfirmation,
  } = useGrowthNavigationProtection({
    dirty,
    saving: mutation.isSaving,
    hasPendingRetry: mutation.hasPendingRetry,
    hasUnresolvedOperation:
      mutation.hasUnresolvedOperation,
  });

  function updateDraft(
    changes: Partial<AssessmentDraft>,
  ) {
    setDraft((current) => ({
      ...current,
      ...changes,
    }));

    setValidationError(null);
    mutation.clearError();
  }

  async function cancel() {
    if (await canLeave()) {
      mutation.clearError();
      onClose();
    }
  }

  if (completed) {
    return (
      <div
        role="status"
        className="space-y-3 rounded-2xl border border-success/30 bg-success/5 p-5"
      >
        <p className="font-semibold text-success">
          {correcting
            ? "Assessment corrected successfully."
            : "Assessment recorded successfully."}
        </p>

        <p className="text-sm text-muted">
          Your proficiency and assessment history
          will reflect the updated skill data.
        </p>

        <button
          type="button"
          className="button-secondary"
          onClick={onClose}
        >
          Done
        </button>
      </div>
    );
  }

  return (
    <>
      <ConfirmationDialogHost
        controller={discardConfirmation}
      />

    <form
      className="space-y-5 rounded-2xl border border-primary/30 bg-surface p-5"
      onSubmit={async (event) => {
        event.preventDefault();

        if (
          locked ||
          !canSubmit ||
          !hasChanges ||
          draft.proficiency === null ||
          mutation.hasUnresolvedOperation()
        ) {
          return;
        }

        const parsed = original
          ? buildCorrectAssessmentRequest(
              original,
              draft,
              reason,
            )
          : buildRecordAssessmentRequest(
              skill.id,
              draft,
            );

        if (!parsed.success) {
          setValidationError(
            parsed.error.issues
              .map((issue) => issue.message)
              .join(" "),
          );

          return;
        }

        setValidationError(null);
        setSubmittedOperationId(
          parsed.data.operationId,
        );

        if (
          parsed.data.operationType ===
          "skill.correctAssessment"
        ) {
          await mutation.execute(parsed.data);
        } else {
          await mutation.execute(parsed.data);
        }
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <ClipboardCheck className="h-5 w-5" />
          </div>

          <div>
            <h3 className="font-semibold">
              {correcting
                ? "Correct assessment"
                : "Record assessment"}
            </h3>

            <p className="mt-1 text-sm text-muted">
              {skill.title}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={locked}
          onClick={cancel}
          aria-label="Close assessment editor"
          className="button-ghost p-2"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <fieldset
        disabled={locked}
        className="min-w-0 space-y-5"
      >
        <div className="rounded-xl bg-surface-secondary p-4 text-sm">
          Current proficiency:{" "}
          <strong>
            {GROWTH_PROFICIENCY_LABELS[
              skill.currentProficiency
            ]}
          </strong>
        </div>

        <fieldset className="min-w-0 space-y-3">
          <legend className="text-sm font-medium">
            Assessed proficiency
          </legend>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {GROWTH_ASSESSED_PROFICIENCY_LEVELS.map(
              (level) => (
                <label
                  key={level}
                  className={`cursor-pointer rounded-xl border p-3 text-center transition-colors ${
                    draft.proficiency === level
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-surface-secondary"
                  }`}
                >
                  <input
                    type="radio"
                    name="assessment-proficiency"
                    value={level}
                    checked={draft.proficiency === level}
                    onChange={() =>
                      updateDraft({
                        proficiency: level,
                      })
                    }
                    className="accent-primary"
                  />

                  <span className="mt-1 block text-xl font-bold">
                    {level}
                  </span>

                  <span className="block text-xs">
                    {GROWTH_PROFICIENCY_LABELS[level]}
                  </span>
                </label>
              ),
            )}
          </div>
        </fieldset>

        <label className="block space-y-2">
          <span className="text-sm font-medium">
            Assessment date and time
          </span>

          <input
            required
            type="datetime-local"
            step={1}
            value={draft.assessedAt}
            onChange={(event) =>
              updateDraft({
                assessedAt: event.target.value,
              })
            }
            className="input-field w-full"
          />

          <span className="block text-xs text-muted">
            Enter the date and time in your local timezone.
          </span>
        </label>

        <label className="block space-y-2">
          <span className="text-sm font-medium">
            Assessment notes
          </span>

          <textarea
            rows={4}
            value={draft.notes}
            onChange={(event) =>
              updateDraft({
                notes: event.target.value,
              })
            }
            placeholder="What can you do now? Where do you still struggle?"
            className="input-field w-full resize-y"
          />
        </label>

        <label className="block space-y-2">
          <span className="text-sm font-medium">
            Supporting evidence
          </span>

          <textarea
            rows={3}
            value={draft.evidence}
            onChange={(event) =>
              updateDraft({
                evidence: event.target.value,
              })
            }
            placeholder="Completed projects, test results, demonstrations or relevant links..."
            className="input-field w-full resize-y"
          />
        </label>

        {correcting && (
          <label className="block space-y-2">
            <span className="text-sm font-medium">
              Reason for correction
            </span>

            <textarea
              rows={3}
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
                setValidationError(null);
                mutation.clearError();
              }}
              placeholder="Explain why this assessment is being corrected..."
              className="input-field w-full resize-y"
            />

            <span className="block text-xs text-muted">
              The original assessment will remain available in revision history.
            </span>
          </label>
        )}
      </fieldset>

      {validationError && (
        <p
          role="alert"
          className="rounded-xl bg-danger/10 p-3 text-sm text-danger"
        >
          {validationError}
        </p>
      )}

      {mutation.hasPendingRetry && (
        <p className="rounded-xl bg-warning/10 p-3 text-sm text-warning">
          Resolve the pending operation using
          the retry control above.
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-3 border-t border-border pt-4">
        <button
          type="button"
          disabled={locked}
          onClick={cancel}
          className="button-secondary"
        >
          Cancel
        </button>

        <button
          type="submit"
          disabled={
            locked ||
            !canSubmit ||
            !hasChanges ||
            draft.proficiency === null ||
            !draft.assessedAt
          }
          className="button-primary inline-flex items-center gap-2"
        >
          {mutation.isSaving ? (
            <LoaderCircle className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}

          {correcting
            ? "Save correction"
            : "Record assessment"}
        </button>
      </div>
    </form>
    </>
  );
}
