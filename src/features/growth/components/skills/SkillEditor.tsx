"use client";

import ConfirmationDialogHost from "@/components/shared/ConfirmationDialogHost";

import { useState } from "react";

import {
  Brain,
  LoaderCircle,
  Save,
  Star,
  X,
} from "lucide-react";

import type {
  GrowthSkill,
  GrowthAssessedProficiency,
} from "@/types/growth/skills";

import {
  GROWTH_ASSESSED_PROFICIENCY_LEVELS,
  GROWTH_PROFICIENCY_LABELS,
} from "@/config/growth";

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
  hasSkillEditableChanges,
} from "../../shared/skillEditorRequests";

import {
  createSkillDraft,
  isSkillDraftDirty,
  type SkillEditorDraft,
} from "./skillEditorTypes";

import SkillAssociationsEditor
  from "./SkillAssociationsEditor";

interface Props {
  original?: GrowthSkill;
  hierarchy: OrganizationHierarchy;
  skills: readonly GrowthSkill[];
  canSubmit: boolean;
  validationError: string | null;
  onClearValidation: () => void;
  onSubmit: (draft: SkillEditorDraft) => Promise<boolean>;
  onClose: () => void;
}

export default function SkillEditor({
  original,
  hierarchy,
  skills,
  canSubmit,
  validationError,
  onClearValidation,
  onSubmit,
  onClose,
}: Props) {
  const mutation = useGrowthMutationContext();

  const [initial] = useState(
    () => createSkillDraft(original),
  );

  const [draft, setDraft] = useState(
    () => createSkillDraft(original),
  );

  const editing = original !== undefined;

  const dirty = isSkillDraftDirty(
    initial,
    draft,
  );

  const hasChanges = original
    ? hasSkillEditableChanges(original, draft)
    : draft.title.trim().length > 0;

  const locked =
    mutation.isSaving ||
    mutation.hasPendingRetry;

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

  function updateDraft(next: SkillEditorDraft) {
    setDraft(next);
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

    <form
      className="space-y-6 rounded-3xl border border-primary/30 bg-surface p-5 sm:p-6"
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
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Brain className="h-5 w-5" />
          </div>

          <div>
            <h3 className="text-lg font-semibold">
              {editing ? "Edit skill" : "Create a skill"}
            </h3>

            <p className="mt-1 text-sm text-muted">
              Define an ability you want to develop.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={locked}
          onClick={cancel}
          aria-label="Close skill editor"
          className="button-ghost p-2"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <fieldset
        disabled={locked}
        className="min-w-0 space-y-5"
      >
        <label className="block space-y-2">
          <span className="text-sm font-medium">
            Skill title
          </span>

          <input
            required
            value={draft.title}
            placeholder="e.g. Acoustic guitar"
            className="input-field w-full"
            onChange={(event) =>
              updateDraft({
                ...draft,
                title: event.target.value,
              })
            }
          />
        </label>

        <label className="block space-y-2">
          <span className="text-sm font-medium">
            Description
          </span>

          <textarea
            value={draft.description}
            rows={4}
            placeholder="What would you like to learn or improve?"
            className="input-field w-full resize-y"
            onChange={(event) =>
              updateDraft({
                ...draft,
                description: event.target.value,
              })
            }
          />
        </label>

        <div className="grid gap-4 md:grid-cols-2">
          <label className="block space-y-2">
            <span className="text-sm font-medium">
              Target proficiency
            </span>

            <select
              value={draft.targetProficiency ?? ""}
              className="input-field w-full"
              onChange={(event) => {
                const value = event.target.value;

                updateDraft({
                  ...draft,
                  targetProficiency: value
                    ? Number(value) as GrowthAssessedProficiency
                    : null,
                });
              }}
            >
              <option value="">
                No target
              </option>

              {GROWTH_ASSESSED_PROFICIENCY_LEVELS.map(
                (level) => (
                  <option key={level} value={level}>
                    {level} — {GROWTH_PROFICIENCY_LABELS[level]}
                  </option>
                ),
              )}
            </select>
          </label>

          <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-border p-4">
            <input
              type="checkbox"
              checked={draft.favorite}
              className="h-4 w-4 accent-primary"
              onChange={(event) =>
                updateDraft({
                  ...draft,
                  favorite: event.target.checked,
                })
              }
            />

            <Star
              className={`h-5 w-5 ${
                draft.favorite
                  ? "fill-current text-warning"
                  : "text-muted"
              }`}
            />

            <span className="text-sm font-medium">
              Mark as favorite
            </span>
          </label>
        </div>

        <SkillAssociationsEditor
          draft={draft}
          hierarchy={hierarchy}
          skills={skills}
          editingSkillId={original?.id}
          disabled={locked}
          onChange={updateDraft}
        />
      </fieldset>

      {validationError && (
        <p
          role="alert"
          className="rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger"
        >
          {validationError}
        </p>
      )}

      {mutation.hasPendingRetry && (
        <p className="rounded-xl bg-warning/10 p-3 text-sm text-warning">
          Resolve the pending operation using the
          retry control above before continuing.
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-3 border-t border-border pt-5">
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
            !draft.title.trim()
          }
          className="button-primary inline-flex items-center gap-2"
        >
          {mutation.isSaving ? (
            <LoaderCircle className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}

          {editing ? "Save changes" : "Create skill"}
        </button>
      </div>
    </form>
    </>
  );
}
