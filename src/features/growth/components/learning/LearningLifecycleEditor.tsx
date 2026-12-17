"use client";

import { useState } from "react";

import ConfirmationDialogHost from "@/components/shared/ConfirmationDialogHost";
import { useConfirmedAction } from "@/hooks/useConfirmedAction";

import { useOperationCompletion } from "@/hooks/useOperationCompletion";

import {
  Archive,
  LoaderCircle,
  RotateCcw,
} from "lucide-react";

import type {
  GrowthLearningItem,
} from "@/types/growth/learning";

import {
  useGrowthMutationContext,
} from "../../providers/GrowthMutationProvider";

import {
  useGrowthNavigationProtection,
} from "../../hooks/useGrowthNavigationProtection";

import {
  buildLearningArchiveRequest,
  buildLearningRestoreRequest,
} from "../../shared/learningLifecycleRequests";

interface Props {
  original: GrowthLearningItem;
  canSubmit: boolean;
  onClose: () => void;
}

export default function LearningLifecycleEditor({
  original,
  canSubmit,
  onClose,
}: Props) {
  const mutation = useGrowthMutationContext();

  const [operationId, setOperationId] =
    useState<string | null>(null);

  const [error, setError] =
    useState<string | null>(null);

  const restoring =
    original.archivedAt !== undefined;

  const completed = useOperationCompletion({
    operationId,
    completedOperationId: mutation.completedOperationId,
    onComplete: onClose,
  });

  const locked =
    mutation.isSaving || mutation.hasPendingRetry;

  const {
    confirmation,
    confirmAction,
  } = useConfirmedAction(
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
    confirmation: discardConfirmation,
  } = useGrowthNavigationProtection({
    dirty: false,
    saving: mutation.isSaving,
    hasPendingRetry: mutation.hasPendingRetry,
    hasUnresolvedOperation:
      mutation.hasUnresolvedOperation,
  });

  const Icon = restoring ? RotateCcw : Archive;

  if (completed) {
    return null;
  }

  return (
    <>
      <ConfirmationDialogHost
        controller={discardConfirmation}
      />

    <>
      <ConfirmationDialogHost controller={confirmation} />

    <form
      className="space-y-5 rounded-2xl border border-warning/30 bg-surface p-5"
      onSubmit={async (event) => {
        event.preventDefault();

        if (
          locked ||
          confirmation.hasPendingConfirmation() ||
          !canSubmit ||
          mutation.hasUnresolvedOperation()
        ) {
          return;
        }

        const approved = await confirmAction({
          title: restoring
            ? "Restore learning item?"
            : "Archive learning item?",
          description: restoring
            ? `Restore "${original.title}" to your active learning library?`
            : `Archive "${original.title}"? Your learning units, notes and progress history will be preserved.`,
          confirmLabel: restoring
            ? "Restore item"
            : "Archive item",
          tone: restoring ? "standard" : "warning",
        });

        if (!approved) {
          return;
        }

        setError(null);
        mutation.clearError();

        if (restoring) {
          const parsed =
            buildLearningRestoreRequest(original);

          if (!parsed.success) {
            setError(
              parsed.error.issues
                .map((issue) => issue.message)
                .join(" "),
            );
            return;
          }

          setOperationId(parsed.data.operationId);
          await mutation.execute(parsed.data);
          return;
        }

        const parsed =
          buildLearningArchiveRequest(original);

        if (!parsed.success) {
          setError(
            parsed.error.issues
              .map((issue) => issue.message)
              .join(" "),
          );
          return;
        }

        setOperationId(parsed.data.operationId);
        await mutation.execute(parsed.data);
      }}
    >
      <div className="flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-warning/10 text-warning">
          <Icon className="h-5 w-5" />
        </div>

        <div className="min-w-0">
          <h4 className="font-semibold">
            {restoring
              ? "Restore learning item"
              : "Archive learning item"}
          </h4>

          <p className="mt-1 break-words text-sm text-muted">
            {original.title}
          </p>
        </div>
      </div>

      <p className="text-sm leading-relaxed text-muted">
        {restoring
          ? "Restore this item to your active learning library so you can continue working on it."
          : "Remove this item from your active learning library. Its learning units, notes and progress history will remain available."}
      </p>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      {!canSubmit && !locked && (
        <p role="alert" className="text-sm text-warning">
          This learning item has changed or its current
          information is unavailable. Reopen this action
          before continuing.
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-3 border-t border-border pt-4">
        <button
          type="button"
          disabled={locked}
          className="button-secondary"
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
          disabled={
            locked ||
            confirmation.isOpen ||
            !canSubmit
          }
          className="button-primary inline-flex items-center gap-2"
        >
          {mutation.isSaving
            ? <LoaderCircle className="h-4 w-4 animate-spin" />
            : <Icon className="h-4 w-4" />}

          {restoring ? "Restore item" : "Archive item"}
        </button>
      </div>
    </form>
    </>
    </>
  );
}
