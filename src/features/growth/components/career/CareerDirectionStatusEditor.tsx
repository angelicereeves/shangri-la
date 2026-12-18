"use client";

import { useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";

import type {
  GrowthCareerDirection,
} from "@/types/growth/career";

import {
  GROWTH_CAREER_DIRECTION_STATUSES,
} from "@/types/growth/lifecycle";

import {
  useGrowthMutationContext,
} from "../../providers/GrowthMutationProvider";

import {
  buildCareerDirectionStatusRequest,
} from "../../shared/careerEditorRequests";

import {
  useOperationCompletion,
} from "@/hooks/useOperationCompletion";

import {
  useUnsavedDraftProtection,
} from "@/hooks/useUnsavedDraftProtection";

import {
  useConfirmation,
} from "@/components/shared/ConfirmationProvider";

interface Props {
  original: GrowthCareerDirection;
  canSubmit: boolean;
  onClose: () => void;
}

export default function CareerDirectionStatusEditor({
  original,
  canSubmit,
  onClose,
}: Props) {
  const mutation = useGrowthMutationContext();
  const confirm = useConfirmation();

  const [status, setStatus] =
    useState(original.status);

  const [operationId, setOperationId] =
    useState<string | null>(null);

  const [error, setError] =
    useState<string | null>(null);

  const [confirming, setConfirming] =
    useState(false);

  const lock = useRef(false);

  const dirty = status !== original.status;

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
    dirty: dirty && !completed,
    saving,
    isSubmissionLocked: () =>
      lock.current ||
      mutation.hasUnresolvedOperation(),
    description:
      "Your unsaved career status change will be lost.",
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
      !dirty ||
      saving ||
      lock.current ||
      mutation.hasUnresolvedOperation()
    ) return;

    lock.current = true;
    setError(null);

    try {
      setConfirming(true);

      const accepted = await confirm({
        title: "Change career direction status?",
        description:
          `Change "${original.title}" from ${original.status} to ${status}?`,
        confirmLabel: "Change status",
        cancelLabel: "Cancel",
      });

      setConfirming(false);

      if (!accepted) return;

      const parsed = buildCareerDirectionStatusRequest(
        original,
        status,
      );

      if (!parsed.success) {
        setError(
          parsed.error.issues[0]?.message ??
            "Invalid status change.",
        );

        return;
      }

      setOperationId(parsed.data.operationId);
      await mutation.execute(parsed.data);
    } finally {
      lock.current = false;
      setConfirming(false);
    }
  }

  return (
    <section className="space-y-5 rounded-3xl border border-border bg-surface p-5 sm:p-7">
      <div>
        <h3 className="text-xl font-semibold">
          Change direction status
        </h3>

        <p className="mt-1 text-sm text-muted">
          {original.title}
        </p>
      </div>

      <p className="text-sm text-muted">
        Current status:{" "}
        <span className="capitalize">
          {original.status.replaceAll("-", " ")}
        </span>
      </p>

      {!canSubmit && (
        <p role="status" className="text-sm text-warning">
          This record is temporarily unavailable or has
          changed. Your selection has been preserved.
        </p>
      )}

      <label className="block space-y-2">
        <span className="text-sm font-medium">
          New status
        </span>

        <select
          className="input-field w-full"
          value={status}
          disabled={saving || !canSubmit}
          onChange={event => {
            setStatus(
              event.target.value as GrowthCareerDirection["status"],
            );

            setError(null);
          }}
        >
          {GROWTH_CAREER_DIRECTION_STATUSES.map(value => (
            <option key={value} value={value}>
              {value.replaceAll("-", " ")}
            </option>
          ))}
        </select>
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
          disabled={saving || !canSubmit || !dirty}
          onClick={() => void submit()}
        >
          {saving && (
            <LoaderCircle className="h-4 w-4 animate-spin" />
          )}

          Change status
        </button>
      </div>
    </section>
  );
}
