"use client";

import { useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";

import type {
  GrowthCareerHistory,
} from "@/types/growth/career";

import {
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  useConfirmation,
} from "@/components/shared/ConfirmationProvider";

import {
  useGrowthMutationContext,
} from "../../providers/GrowthMutationProvider";

import {
  useUnsavedDraftProtection,
} from "@/hooks/useUnsavedDraftProtection";

import {
  useOperationCompletion,
} from "@/hooks/useOperationCompletion";

import {
  buildCareerHistoryLifecycleRequest,
} from "../../shared/careerHistoryEditorRequests";

interface Props {
  original: GrowthCareerHistory;
  canSubmit: boolean;
  onClose: () => void;
}

export default function CareerHistoryLifecycleEditor({
  original,
  canSubmit,
  onClose,
}: Props) {
  const mutation = useGrowthMutationContext();
  const confirm = useConfirmation();

  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const [operationId, setOperationId] =
    useState<string | null>(null);

  const lock = useRef(false);

  const restoring = original.status === "voided";
  const action = restoring ? "Restore" : "Void";

  const saving =
    mutation.isSaving ||
    mutation.hasPendingRetry ||
    confirming;

  const completed = useOperationCompletion({
    operationId,
    completedOperationId: mutation.completedOperationId,
    onComplete: onClose,
  });

  const { canLeave } = useUnsavedDraftProtection({
    dirty: reason.trim().length > 0 && !completed,
    saving,
    isSubmissionLocked: () =>
      lock.current ||
      mutation.hasUnresolvedOperation(),
    description:
      "Your unsaved explanation will be lost.",
  });

  async function close() {
    if (
      saving ||
      lock.current ||
      mutation.hasUnresolvedOperation()
    ) return;

    if (await canLeave()) onClose();
  }

  async function submit() {
    if (
      !canSubmit ||
      saving ||
      lock.current ||
      mutation.hasUnresolvedOperation()
    ) return;

    lock.current = true;
    setError(null);

    try {
      if (!restoring) {
        setConfirming(true);

        const accepted = await confirm({
          title: "Void professional experience?",
          description:
            `"${original.title}" will be excluded from active career history. Its previous revisions will be preserved.`,
          confirmLabel: "Void experience",
          cancelLabel: "Cancel",
          tone: "danger",
        });

        setConfirming(false);

        if (!accepted) return;
      }

      const parsed = buildCareerHistoryLifecycleRequest(
        original,
        reason,
      );

      if (!parsed.success) {
        setError(
          parsed.error.issues[0]?.message ??
            "Unable to prepare this change.",
        );

        return;
      }

      setOperationId(parsed.data.operationId);

      const request = parsed.data;

      switch (request.operationType) {
        case "career.voidHistory":
          await mutation.execute(request);
          break;

        case "career.restoreHistory":
          await mutation.execute(request);
          break;
      }
    } finally {
      lock.current = false;
      setConfirming(false);
    }
  }

  return (
    <section className="space-y-5 rounded-3xl border border-border bg-surface p-5 sm:p-7">
      <div>
        <h3 className="text-xl font-semibold">
          {action} professional experience
        </h3>

        <p className="mt-1 text-sm text-muted">
          {original.title}
        </p>
      </div>

      <p className="text-sm leading-relaxed text-muted">
        {restoring
          ? "Restore this experience to your active career history."
          : "Remove this experience from active career history without deleting its previous revisions."}
      </p>

      {!canSubmit && (
        <p role="status" className="text-sm text-warning">
          This record is temporarily unavailable or has
          changed. Your explanation has been preserved.
        </p>
      )}

      <label className="block space-y-2">
        <span className="text-sm font-medium">
          Reason (optional)
        </span>

        <textarea
          className="input-field min-h-28 w-full"
          maxLength={GROWTH_VALIDATION_LIMITS.notesLength}
          disabled={saving || !canSubmit}
          value={reason}
          onChange={event => {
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

      <div className="flex flex-wrap justify-end gap-3">
        <button
          type="button"
          className="button-secondary"
          disabled={saving}
          onClick={() => void close()}
        >
          Cancel
        </button>

        <button
          type="button"
          className="button-primary inline-flex items-center gap-2"
          disabled={saving || !canSubmit}
          onClick={() => void submit()}
        >
          {saving && (
            <LoaderCircle className="h-4 w-4 animate-spin" />
          )}

          {action} experience
        </button>
      </div>
    </section>
  );
}
