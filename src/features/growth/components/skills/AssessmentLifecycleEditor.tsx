"use client";

import ConfirmationDialogHost from "@/components/shared/ConfirmationDialogHost";

import { useState } from "react";

import type {
  GrowthSkillAssessment,
} from "@/types/growth/skills";

import {
  useGrowthMutationContext,
} from "../../providers/GrowthMutationProvider";

import {
  useGrowthNavigationProtection,
} from "../../hooks/useGrowthNavigationProtection";

import {
  buildVoidAssessmentRequest,
  buildRestoreAssessmentRequest,
} from "../../shared/assessmentEditorRequests";

interface Props {
  assessment: GrowthSkillAssessment;
  canSubmit: boolean;
  onClose: () => void;
}

export default function AssessmentLifecycleEditor({
  assessment,
  canSubmit,
  onClose,
}: Props) {
  const mutation = useGrowthMutationContext();

  const restoring =
    assessment.status === "voided";

  const [reason, setReason] = useState("");

  const [error, setError] =
    useState<string | null>(null);

  const [operationId, setOperationId] =
    useState<string | null>(null);

  const completed =
    operationId !== null &&
    mutation.completedOperationId === operationId;

  const locked =
    mutation.isSaving ||
    mutation.hasPendingRetry;

  const {
    canLeave,
    confirmation: discardConfirmation,
  } = useGrowthNavigationProtection({
    dirty: !completed && reason.trim().length > 0,
    saving: mutation.isSaving,
    hasPendingRetry: mutation.hasPendingRetry,
    hasUnresolvedOperation:
      mutation.hasUnresolvedOperation,
  });

  if (completed) {
    return (
      <div role="status" className="space-y-3 rounded-xl bg-success/10 p-4">
        <p className="font-medium text-success">
          {restoring
            ? "Assessment restored."
            : "Assessment voided."}
        </p>

        <button
          type="button"
          onClick={onClose}
          className="button-secondary"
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
      className="space-y-4 rounded-2xl border border-warning/30 bg-surface p-5"
      onSubmit={async (event) => {
        event.preventDefault();

        if (
          locked ||
          !canSubmit ||
          mutation.hasUnresolvedOperation()
        ) {
          return;
        }

        const parsed = restoring
          ? buildRestoreAssessmentRequest(
              assessment,
              reason,
            )
          : buildVoidAssessmentRequest(
              assessment,
              reason,
            );

        if (!parsed.success) {
          setError(
            parsed.error.issues
              .map((issue) => issue.message)
              .join(" "),
          );
          return;
        }

        setError(null);
        setOperationId(parsed.data.operationId);

        await mutation.execute(parsed.data);
      }}
    >
      <div>
        <h4 className="font-semibold">
          {restoring
            ? "Restore assessment"
            : "Void assessment"}
        </h4>

        <p className="mt-2 text-sm leading-relaxed text-muted">
          {restoring
            ? "This assessment will become eligible to contribute to your current proficiency again."
            : "This assessment will no longer contribute to your current proficiency. Its original contents and revision history will be preserved."}
        </p>
      </div>

      <label className="block space-y-2">
        <span className="text-sm font-medium">
          Reason (optional)
        </span>

        <textarea
          rows={3}
          disabled={locked}
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
            setError(null);
            mutation.clearError();
          }}
          className="input-field w-full resize-y"
        />
      </label>

      {!canSubmit && !locked && (
        <p className="text-sm text-warning">
          Current assessment data is unavailable or has changed.
          Reopen this action after refreshing.
        </p>
      )}

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-3">
        <button
          type="button"
          disabled={locked}
          className="button-secondary"
          onClick={async () => {
            if (await canLeave()) {
              mutation.clearError();
              onClose();
            }
          }}
        >
          Cancel
        </button>

        <button
          type="submit"
          disabled={locked || !canSubmit}
          className={
            restoring
              ? "button-primary"
              : "rounded-xl bg-danger px-4 py-2 font-medium text-white disabled:opacity-50"
          }
        >
          {restoring
            ? "Restore assessment"
            : "Confirm void"}
        </button>
      </div>
    </form>
    </>
  );
}
