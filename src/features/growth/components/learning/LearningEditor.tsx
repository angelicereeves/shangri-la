"use client";

import ConfirmationDialogHost from "@/components/shared/ConfirmationDialogHost";

import { useState } from "react";

import {
  BookOpen,
  Layers,
  LoaderCircle,
  Save,
  SlidersHorizontal,
  Star,
  X,
} from "lucide-react";

import {
  GROWTH_LEARNING_ITEM_TYPES,
  type GrowthLearningItem,
  type GrowthLearningItemType,
} from "@/types/growth/learning";

import type { GrowthSkill } from "@/types/growth/skills";

import type {
  OrganizationHierarchy,
} from "../../shared/organizationHierarchy";

import {
  useGrowthMutationContext,
} from "../../providers/GrowthMutationProvider";

import {
  useGrowthNavigationProtection,
} from "../../hooks/useGrowthNavigationProtection";

import {
  createLearningDraft,
  hasLearningEditableChanges,
  isLearningDraftDirty,
  type LearningEditorDraft,
} from "../../shared/learningEditorRequests";

import {
  LEARNING_TYPE_LABELS,
} from "../../shared/learningPresentation";

import LearningAssociationsEditor from "./LearningAssociationsEditor";

interface LearningEditorProps {
  original?: GrowthLearningItem;
  hierarchy: OrganizationHierarchy;
  skills: readonly GrowthSkill[];
  canSubmit: boolean;
  validationError: string | null;
  onClearValidation: () => void;
  onSubmit: (draft: LearningEditorDraft) => Promise<boolean>;
  onClose: () => void;
}

export default function LearningEditor({
  original,
  hierarchy,
  skills,
  canSubmit,
  validationError,
  onClearValidation,
  onSubmit,
  onClose,
}: LearningEditorProps) {
  const mutation = useGrowthMutationContext();

  const [initial] = useState(
    () => createLearningDraft(original),
  );

  const [draft, setDraft] = useState(
    () => createLearningDraft(original),
  );

  const locked =
    mutation.isSaving || mutation.hasPendingRetry;

  const dirty = isLearningDraftDirty(initial, draft);

  const hasChanges = original
    ? hasLearningEditableChanges(original, draft)
    : draft.title.trim().length > 0;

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
    changes: Partial<LearningEditorDraft>,
  ) {
    setDraft((current) => ({
      ...current,
      ...changes,
    }));

    onClearValidation();
    mutation.clearError();
  }

  async function cancel() {
    if (await canLeave()) {
      onClose();
    }
  }

  return (
    <>
      <ConfirmationDialogHost
        controller={discardConfirmation}
      />

    <section className="rounded-3xl border border-primary/30 bg-surface p-5 sm:p-7">
      <div className="mb-6 flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <BookOpen className="h-5 w-5" />
          </div>

          <div>
            <h3 className="text-xl font-semibold">
              {original
                ? "Edit learning item"
                : "Add learning item"}
            </h3>

            <p className="mt-1 text-sm text-muted">
              Give your learning a purpose and a place
              in your development journey.
            </p>
          </div>
        </div>

        <button
          type="button"
          aria-label="Close learning editor"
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
            !draft.title.trim() ||
            mutation.hasUnresolvedOperation()
          ) {
            return;
          }

          await onSubmit(draft);
        }}
      >
        <fieldset
          disabled={locked}
          className="min-w-0 space-y-5"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1 sm:col-span-2">
              <span className="field-label">Title</span>

              <input
                required
                maxLength={200}
                className="input-field w-full"
                placeholder="e.g. Advanced React development"
                value={draft.title}
                onChange={(event) =>
                  updateDraft({ title: event.target.value })
                }
              />
            </label>

            <label className="space-y-1">
              <span className="field-label">Learning type</span>

              <select
                className="input-field w-full"
                value={draft.type}
                onChange={(event) =>
                  updateDraft({
                    type: event.target.value as GrowthLearningItemType,
                  })
                }
              >
                {GROWTH_LEARNING_ITEM_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {LEARNING_TYPE_LABELS[type]}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="field-label">
                Provider or author
              </span>

              <input
                maxLength={200}
                className="input-field w-full"
                placeholder="Optional"
                value={draft.provider}
                onChange={(event) =>
                  updateDraft({
                    provider: event.target.value,
                  })
                }
              />
            </label>

            <label className="space-y-1 sm:col-span-2">
              <span className="field-label">Description</span>

              <textarea
                rows={3}
                maxLength={5000}
                className="input-field w-full resize-y"
                placeholder="What are you hoping to learn?"
                value={draft.description}
                onChange={(event) =>
                  updateDraft({
                    description: event.target.value,
                  })
                }
              />
            </label>

            <label className="space-y-1 sm:col-span-2">
              <span className="field-label">Resource URL</span>

              <input
                type="url"
                maxLength={2048}
                className="input-field w-full"
                placeholder="https://..."
                value={draft.url}
                onChange={(event) =>
                  updateDraft({ url: event.target.value })
                }
              />
            </label>

            <label className="space-y-1">
              <span className="field-label">
                Target completion date
              </span>

              <input
                type="date"
                className="input-field w-full"
                value={draft.targetCompletionDate}
                onChange={(event) =>
                  updateDraft({
                    targetCompletionDate: event.target.value,
                  })
                }
              />
            </label>

            <label className="flex items-center gap-3 self-end rounded-xl border border-border p-3">
              <input
                type="checkbox"
                checked={draft.favorite}
                className="accent-primary"
                onChange={(event) =>
                  updateDraft({
                    favorite: event.target.checked,
                  })
                }
              />

              <Star className="h-4 w-4 text-warning" />

              <span className="text-sm font-medium">
                Add to favorites
              </span>
            </label>
          </div>

          {!original && (
            <div className="space-y-3 border-t border-border pt-5">
              <h4 className="font-semibold">
                How will you track progress?
              </h4>

              <div className="grid gap-3 sm:grid-cols-2">
                {([
                  {
                    mode: "manual",
                    title: "Manual progress",
                    description:
                      "Enter your completion percentage directly.",
                    icon: SlidersHorizontal,
                  },
                  {
                    mode: "units",
                    title: "Unit-based progress",
                    description:
                      "Complete lessons, chapters, or milestones.",
                    icon: Layers,
                  },
                ] as const).map((option) => {
                  const Icon = option.icon;
                  const selected =
                    draft.progressMode === option.mode;

                  return (
                    <label
                      key={option.mode}
                      className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 ${
                        selected
                          ? "border-primary bg-primary/5"
                          : "border-border"
                      }`}
                    >
                      <input
                        type="radio"
                        name="learning-progress-mode"
                        value={option.mode}
                        checked={selected}
                        className="mt-1 accent-primary"
                        onChange={() =>
                          updateDraft({
                            progressMode: option.mode,
                          })
                        }
                      />

                      <div>
                        <Icon className="mb-2 h-5 w-5 text-primary" />

                        <p className="text-sm font-semibold">
                          {option.title}
                        </p>

                        <p className="mt-1 text-xs leading-relaxed text-muted">
                          {option.description}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-4 border-t border-border pt-5">
            <h4 className="font-semibold">
              Organization and connections
            </h4>

            <LearningAssociationsEditor
              draft={draft}
              hierarchy={hierarchy}
              skills={skills}
              disabled={locked}
              onChange={updateDraft}
            />
          </div>

          <label className="block space-y-1 border-t border-border pt-5">
            <span className="field-label">Personal notes</span>

            <textarea
              rows={4}
              maxLength={10000}
              className="input-field w-full resize-y"
              placeholder="Ideas, reminders, learning objectives..."
              value={draft.notes}
              onChange={(event) =>
                updateDraft({ notes: event.target.value })
              }
            />
          </label>
        </fieldset>

        {validationError && (
          <p
            role="alert"
            className="rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger"
          >
            {validationError}
          </p>
        )}

        {!canSubmit && !locked && (
          <p role="status" className="text-sm text-warning">
            Current learning and association data must be
            available before saving.
          </p>
        )}

        {mutation.hasPendingRetry && (
          <p className="text-sm text-warning">
            Resolve the pending operation above before
            making further changes.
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

            {original
              ? "Save changes"
              : "Create learning item"}
          </button>
        </div>
      </form>
    </section>
    </>
  );
}
