"use client";

import ConfirmationDialogHost from "@/components/shared/ConfirmationDialogHost";

import { useState } from "react";

import { useOperationCompletion } from "@/hooks/useOperationCompletion";

import {
  Layers,
  LoaderCircle,
  Save,
  X,
} from "lucide-react";

import type {
  GrowthLearningUnit,
} from "@/types/growth/learning";

import {
  GROWTH_LEARNING_UNIT_STATUSES,
  type GrowthLearningUnitStatus,
} from "@/types/growth/lifecycle";

import {
  useGrowthMutationContext,
} from "../../providers/GrowthMutationProvider";

import {
  useGrowthNavigationProtection,
} from "../../hooks/useGrowthNavigationProtection";

import {
  buildLearningUnitCreationRequest,
  buildLearningUnitUpdateRequest,
  createLearningUnitDraft,
  getLearningUnitChanges,
  isLearningUnitDraftDirty,
  LEARNING_UNIT_STATUS_LABELS,
  parseLearningUnitDuration,
  parseLearningUnitOrder,
  type LearningUnitDraft,
} from "../../shared/learningUnitRequests";

interface Props {
  learningItemId: string;
  original?: GrowthLearningUnit;
  nextOrder: number;
  canSubmit: boolean;
  onClose: () => void;
}

export default function LearningUnitEditor({
  learningItemId,
  original,
  nextOrder,
  canSubmit,
  onClose,
}: Props) {
  const mutation = useGrowthMutationContext();

  const [initial] = useState(
    () => createLearningUnitDraft(original, nextOrder),
  );

  const [draft, setDraft] = useState(
    () => createLearningUnitDraft(original, nextOrder),
  );

  const [error, setError] =
    useState<string | null>(null);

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
    !completed &&
    isLearningUnitDraftDirty(initial, draft);

  const hasChanges = original
    ? Object.keys(
        getLearningUnitChanges(original, draft),
      ).length > 0
    : draft.title.trim().length > 0;

  const valid =
    draft.title.trim().length > 0 &&
    parseLearningUnitOrder(draft.order) !== null &&
    (
      draft.estimatedMinutes.trim() === "" ||
      parseLearningUnitDuration(
        draft.estimatedMinutes,
      ) !== null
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
    changes: Partial<LearningUnitDraft>,
  ) {
    setDraft((current) => ({
      ...current,
      ...changes,
    }));

    setError(null);
    mutation.clearError();
  }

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
          !valid ||
          !hasChanges ||
          mutation.hasUnresolvedOperation()
        ) {
          return;
        }

        setError(null);

        if (original) {
          const parsed = buildLearningUnitUpdateRequest(
            original,
            draft,
          );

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

        const parsed = buildLearningUnitCreationRequest(
          learningItemId,
          draft,
        );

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
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Layers className="h-5 w-5" />
          </div>

          <h4 className="font-semibold">
            {original ? "Edit unit" : "Add learning unit"}
          </h4>
        </div>

        <button
          type="button"
          aria-label="Close unit editor"
          disabled={locked}
          className="button-ghost p-2"
          onClick={cancel}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <fieldset
        disabled={locked}
        className="min-w-0 space-y-4"
      >
        <label className="block space-y-1">
          <span className="field-label">Unit title</span>

          <input
            required
            maxLength={200}
            className="input-field w-full"
            placeholder="e.g. Chapter 1 — Introduction"
            value={draft.title}
            onChange={(event) =>
              updateDraft({ title: event.target.value })
            }
          />
        </label>

        <label className="block space-y-1">
          <span className="field-label">Description</span>

          <textarea
            rows={3}
            maxLength={5000}
            className="input-field w-full resize-y"
            value={draft.description}
            onChange={(event) =>
              updateDraft({
                description: event.target.value,
              })
            }
          />
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="field-label">Display order</span>

            <input
              type="number"
              min={0}
              step={1}
              required
              className="input-field w-full"
              value={draft.order}
              onChange={(event) =>
                updateDraft({ order: event.target.value })
              }
            />

            <p className="text-xs text-muted">
              Lower numbers appear first.
            </p>
          </label>

          <label className="space-y-1">
            <span className="field-label">
              Estimated duration (minutes)
            </span>

            <input
              type="text"
              inputMode="decimal"
              className="input-field w-full"
              placeholder="Optional"
              value={draft.estimatedMinutes}
              onChange={(event) =>
                updateDraft({
                  estimatedMinutes: event.target.value,
                })
              }
            />
          </label>
        </div>

        {original && (
          <label className="block space-y-1">
            <span className="field-label">Status</span>

            <select
              className="input-field w-full"
              value={draft.status}
              onChange={(event) =>
                updateDraft({
                  status:
                    event.target.value as GrowthLearningUnitStatus,
                })
              }
            >
              {GROWTH_LEARNING_UNIT_STATUSES.map(
                (status) => (
                  <option key={status} value={status}>
                    {LEARNING_UNIT_STATUS_LABELS[status]}
                  </option>
                ),
              )}
            </select>
          </label>
        )}

        <label className="block space-y-1">
          <span className="field-label">Notes</span>

          <textarea
            rows={3}
            maxLength={10000}
            className="input-field w-full resize-y"
            value={draft.notes}
            onChange={(event) =>
              updateDraft({ notes: event.target.value })
            }
          />
        </label>
      </fieldset>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      {!valid && (
        <p className="text-xs text-muted">
          Enter a title, a nonnegative whole-number order,
          and a positive duration if one is provided.
        </p>
      )}

      {!canSubmit && !locked && (
        <p role="alert" className="text-sm text-warning">
          Current learning information has changed or
          is unavailable. Reopen this editor before saving.
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-3 border-t border-border pt-4">
        <button
          type="button"
          disabled={locked}
          className="button-secondary"
          onClick={cancel}
        >
          Cancel
        </button>

        <button
          type="submit"
          disabled={
            locked ||
            !canSubmit ||
            !valid ||
            !hasChanges
          }
          className="button-primary inline-flex items-center gap-2"
        >
          {mutation.isSaving
            ? <LoaderCircle className="h-4 w-4 animate-spin" />
            : <Save className="h-4 w-4" />}

          {original ? "Save changes" : "Create unit"}
        </button>
      </div>
    </form>
    </>
  );
}
