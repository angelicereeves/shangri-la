"use client";

import { useState } from "react";

import {
  Archive,
  RotateCcw,
  LoaderCircle,
} from "lucide-react";

import type {
  GrowthSkill,
} from "@/types/growth/skills";

import {
  useGrowthMutationContext,
} from "../../providers/GrowthMutationProvider";

import {
  buildArchiveSkillRequest,
  buildRestoreSkillRequest,
} from "../../shared/skillLifecycleRequests";

interface Props {
  original: GrowthSkill;
  canSubmit: boolean;
  onClose: () => void;
}

export default function SkillLifecycleEditor({
  original,
  canSubmit,
  onClose,
}: Props) {
  const mutation = useGrowthMutationContext();

  const restoring =
    original.archivedAt !== undefined;

  const [operationId, setOperationId] =
    useState<string | null>(null);

  const [error, setError] =
    useState<string | null>(null);

  const completed =
    operationId !== null &&
    mutation.completedOperationId === operationId;

  const locked =
    mutation.isSaving ||
    mutation.hasPendingRetry;

  const Icon = restoring ? RotateCcw : Archive;

  if (completed) {
    return (
      <div
        role="status"
        className="space-y-3 rounded-2xl border border-success/30 bg-success/5 p-5"
      >
        <p className="font-semibold text-success">
          {original.title} has been{" "}
          {restoring ? "restored" : "archived"}.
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

        const parsed = restoring
          ? buildRestoreSkillRequest(original)
          : buildArchiveSkillRequest(original);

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

        if (
          parsed.data.operationType ===
          "skill.restoreSkill"
        ) {
          await mutation.execute(parsed.data);
        } else {
          await mutation.execute(parsed.data);
        }
      }}
    >
      <div className="flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-warning/10 text-warning">
          <Icon className="h-5 w-5" />
        </div>

        <div>
          <h3 className="font-semibold">
            {restoring ? "Restore skill" : "Archive skill"}
          </h3>

          <p className="mt-1 text-sm text-muted">
            {original.title}
          </p>
        </div>
      </div>

      <p className="text-sm leading-relaxed text-muted">
        {restoring
          ? "Restore this skill to your active catalog and continue developing it."
          : "Remove this skill from your active catalog while preserving its assessments and historical information. You can restore it later."}
      </p>

      {!canSubmit && !locked && (
        <p role="alert" className="text-sm text-warning">
          The skill has changed or current data is unavailable.
          Close this action and reopen it after refreshing.
        </p>
      )}

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      {mutation.hasPendingRetry && (
        <p className="rounded-xl bg-warning/10 p-3 text-sm text-warning">
          Resolve the pending operation before continuing.
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-3 border-t border-border pt-4">
        <button
          type="button"
          disabled={locked}
          onClick={() => {
            if (!mutation.hasUnresolvedOperation()) {
              mutation.clearError();
              onClose();
            }
          }}
          className="button-secondary"
        >
          Cancel
        </button>

        <button
          type="submit"
          disabled={locked || !canSubmit}
          className="button-primary inline-flex items-center gap-2"
        >
          {mutation.isSaving
            ? <LoaderCircle className="h-4 w-4 animate-spin" />
            : <Icon className="h-4 w-4" />}

          {restoring ? "Restore skill" : "Confirm archive"}
        </button>
      </div>
    </form>
  );
}
