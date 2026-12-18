"use client";

import { useState } from "react";

import ConfirmationDialogHost from "@/components/shared/ConfirmationDialogHost";

import { useConfirmedAction } from "@/hooks/useConfirmedAction";
import { useOperationCompletion } from "@/hooks/useOperationCompletion";

import type { GrowthPracticeSession } from "@/types/growth/practice";

import { useGrowthMutationContext } from "../../providers/GrowthMutationProvider";
import { useGrowthNavigationProtection } from "../../hooks/useGrowthNavigationProtection";

import { buildPracticeLifecycleRequest } from "../../shared/practiceEditorRequests";

interface Props {
  original: GrowthPracticeSession;
  canSubmit: boolean;
  onClose: () => void;
}

export default function PracticeLifecycleEditor({
  original,
  canSubmit,
  onClose,
}: Props) {
  const mutation = useGrowthMutationContext();

  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [operationId, setOperationId] =
    useState<string | null>(null);

  const restoring = original.status === "voided";

  const locked =
    mutation.isSaving || mutation.hasPendingRetry;

  const completed = useOperationCompletion({
    operationId,
    completedOperationId: mutation.completedOperationId,
    onComplete: onClose,
  });

  const { confirmation, confirmAction } =
    useConfirmedAction(
      canSubmit && !locked && !completed,
      mutation.hasUnresolvedOperation,
      JSON.stringify([
        original.id,
        original.version,
        restoring,
      ]),
    );

  const {
    canLeave,
    confirmation: draftConfirmation,
  } = useGrowthNavigationProtection({
    dirty: !completed && reason.trim().length > 0,
    saving: mutation.isSaving,
    hasPendingRetry: mutation.hasPendingRetry,
    hasUnresolvedOperation:
      mutation.hasUnresolvedOperation,
  });

  if (completed) {
    return null;
  }

  return (
    <>
      <ConfirmationDialogHost controller={confirmation} />
      <ConfirmationDialogHost controller={draftConfirmation} />

      <form
        className="space-y-5 rounded-2xl border border-warning/30 bg-surface p-5"
        onSubmit={async (event) => {
          event.preventDefault();

          if (
            locked ||
            !canSubmit ||
            mutation.hasUnresolvedOperation()
          ) {
            return;
          }

          if (!restoring) {
            const approved = await confirmAction({
              title: "Void practice session?",
              description:
                `Remove "${original.title}" from your practice totals? Its history will be preserved.`,
              confirmLabel: "Void session",
              tone: "warning",
            });

            if (!approved) {
              return;
            }
          }

          const parsed = buildPracticeLifecycleRequest(
            original,
            restoring ? "restore" : "void",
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
          mutation.clearError();
          setOperationId(parsed.data.operationId);

          await mutation.execute(parsed.data);
        }}
      >
        <div>
          <h3 className="font-semibold">
            {restoring
              ? "Restore practice session"
              : "Void practice session"}
          </h3>

          <p className="mt-1 break-words text-sm text-muted">
            {original.title}
          </p>
        </div>

        <p className="text-sm text-muted">
          {restoring
            ? "Include this session in your practice totals again."
            : "Exclude this session from your practice totals while preserving its historical record."}
        </p>

        <label className="block space-y-2">
          <span className="field-label">Reason</span>

          <textarea
            rows={3}
            value={reason}
            disabled={locked}
            className="input-field w-full resize-y"
            placeholder="Optional explanation"
            onChange={(event) => {
              setReason(event.target.value);
              setError(null);
            }}
          />
        </label>

        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}

        {!canSubmit && !locked && (
          <p role="alert" className="text-sm text-warning">
            Reopen the latest session before continuing.
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-3">
          <button
            type="button"
            className="button-secondary"
            disabled={locked}
            onClick={async () => {
              if (await canLeave()) {
                onClose();
              }
            }}
          >
            Cancel
          </button>

          <button
            type="submit"
            className="button-primary"
            disabled={
              locked ||
              !canSubmit ||
              confirmation.isOpen
            }
          >
            {mutation.isSaving
              ? "Saving..."
              : restoring
                ? "Restore session"
                : "Void session"}
          </button>
        </div>
      </form>
    </>
  );
}
