"use client";

import { useRef, useState } from "react";
import { X, LoaderCircle } from "lucide-react";

import type {
  GrowthPersonalEntity,
} from "@/types/growth/personal";

import type {
  OrganizationHierarchy,
} from "../../shared/organizationHierarchy";

import {
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  getGrowthOrganizationOptions,
  getGrowthTagOptions,
} from "../../shared/organizationSelection";

import {
  PERSONAL_LABELS,
  type PersonalKind,
} from "../../shared/personalPresentation";

import {
  createPersonalDraft,
  isPersonalDraftDirty,
  buildCreatePersonalRequest,
  buildUpdatePersonalRequest,
  type PersonalDraft,
} from "../../shared/personalEditorRequests";

import {
  useGrowthMutationContext,
} from "../../providers/GrowthMutationProvider";

import {
  useUnsavedDraftProtection,
} from "@/hooks/useUnsavedDraftProtection";

import {
  useOperationCompletion,
} from "@/hooks/useOperationCompletion";

import GrowthOrganizationSelector from "../shared/GrowthOrganizationSelector";
import GrowthMultiSelector from "../shared/GrowthMultiSelector";

interface Props {
  kind: PersonalKind;
  original?: GrowthPersonalEntity;
  hierarchy: OrganizationHierarchy;
  canSubmit: boolean;
  onClose: () => void;
}

export default function PersonalEditor({
  kind,
  original,
  hierarchy,
  canSubmit,
  onClose,
}: Props) {
  const mutation = useGrowthMutationContext();

  const [initial] = useState(
    () => createPersonalDraft(original),
  );

  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [operationId, setOperationId] =
    useState<string | null>(null);

  const submissionLock = useRef(false);

  const labels = PERSONAL_LABELS[kind];

  const dirty = isPersonalDraftDirty(initial, draft);

  const saving =
    mutation.isSaving ||
    mutation.hasPendingRetry;

  const disabled = saving || !canSubmit;

  const valid =
    draft.title.trim().length > 0 &&
    (!original || dirty);

  const completed = useOperationCompletion({
    operationId,
    completedOperationId: mutation.completedOperationId,
    onComplete: onClose,
  });

  const { canLeave } = useUnsavedDraftProtection({
    dirty: dirty && !completed,
    saving,
    isSubmissionLocked: () =>
      submissionLock.current ||
      mutation.hasUnresolvedOperation(),
    description:
      "Your unsaved personal development changes will be lost.",
  });

  const organizationOptions =
    getGrowthOrganizationOptions(hierarchy);

  const tagOptions = getGrowthTagOptions(hierarchy).map(
    (tag) => ({
      id: tag.id,
      label: tag.name,
      color: tag.color,
      available: tag.available,
    }),
  );

  function update<Field extends keyof PersonalDraft>(
    field: Field,
    value: PersonalDraft[Field],
  ) {
    setDraft((current) => ({
      ...current,
      [field]: value,
    }));

    setError(null);
  }

  async function close() {
    if (
      saving ||
      submissionLock.current ||
      mutation.hasUnresolvedOperation()
    ) return;

    if (await canLeave()) {
      onClose();
    }
  }

  async function submit() {
    if (
      disabled ||
      !valid ||
      submissionLock.current ||
      mutation.hasUnresolvedOperation()
    ) return;

    setError(null);

    const parsed = original
      ? buildUpdatePersonalRequest(kind, original, draft)
      : buildCreatePersonalRequest(kind, draft);

    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ??
          "Please review your changes.",
      );

      return;
    }

    submissionLock.current = true;
    setOperationId(parsed.data.operationId);

    try {
      const request = parsed.data;

      switch (request.operationType) {
        case "personal.createInterest":
          await mutation.execute(request);
          break;

        case "personal.updateInterest":
          await mutation.execute(request);
          break;

        case "personal.createDevelopmentArea":
          await mutation.execute(request);
          break;

        case "personal.updateDevelopmentArea":
          await mutation.execute(request);
          break;
      }
    } finally {
      submissionLock.current = false;
    }
  }

  return (
    <section className="min-w-0 space-y-5 rounded-3xl border border-border bg-surface p-5 sm:p-7">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-xl font-semibold">
            {original ? "Edit" : "New"} {labels.lowercase}
          </h3>

          <p className="mt-1 text-sm text-muted">
            {kind === "interest"
              ? "Explore something that inspires or interests you."
              : "Identify an area of your life you want to develop."}
          </p>
        </div>

        <button
          type="button"
          className="button-ghost p-2"
          aria-label="Close editor"
          disabled={saving}
          onClick={() => void close()}
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {!canSubmit && (
        <p role="status" className="rounded-xl bg-warning/10 p-3 text-sm text-warning">
          Saving is temporarily unavailable. Your draft has been preserved.
          Refresh the workspace or reopen the editor if the record has changed.
        </p>
      )}

      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <fieldset disabled={disabled} className="space-y-5">
          <label className="block space-y-2">
            <span className="text-sm font-medium">
              Title
            </span>

            <input
              className="input-field w-full"
              required
              maxLength={GROWTH_VALIDATION_LIMITS.titleLength}
              value={draft.title}
              placeholder={
                kind === "interest"
                  ? "e.g. Philosophy, photography, guitar"
                  : "e.g. Communication, confidence, emotional awareness"
              }
              onChange={(event) =>
                update("title", event.target.value)
              }
            />
          </label>

          <label className="block space-y-2">
            <span className="text-sm font-medium">
              Description
            </span>

            <textarea
              className="input-field min-h-24 w-full"
              maxLength={GROWTH_VALIDATION_LIMITS.descriptionLength}
              value={draft.description}
              placeholder="What would you like to explore or develop?"
              onChange={(event) =>
                update("description", event.target.value)
              }
            />
          </label>

          <label className="block space-y-2">
            <span className="text-sm font-medium">
              Why this matters to me
            </span>

            <textarea
              className="input-field min-h-28 w-full"
              maxLength={GROWTH_VALIDATION_LIMITS.notesLength}
              value={draft.motivation}
              placeholder="What motivates you? Why is this meaningful?"
              onChange={(event) =>
                update("motivation", event.target.value)
              }
            />
          </label>

          {kind === "development-area" && (
            <label className="block space-y-2">
              <span className="text-sm font-medium">
                Desired outcome
              </span>

              <textarea
                className="input-field min-h-28 w-full"
                maxLength={GROWTH_VALIDATION_LIMITS.descriptionLength}
                value={draft.desiredOutcome}
                placeholder="What would meaningful improvement look like?"
                onChange={(event) =>
                  update("desiredOutcome", event.target.value)
                }
              />
            </label>
          )}

          <GrowthOrganizationSelector
            value={draft.organization}
            options={organizationOptions}
            disabled={disabled}
            onChange={(value) =>
              update("organization", value)
            }
          />

          <GrowthMultiSelector
            label="Tags"
            options={tagOptions}
            selected={draft.tagIds}
            disabled={disabled}
            emptyMessage="No tags available."
            onChange={(value) =>
              update("tagIds", [...value])
            }
          />

          <label className="block space-y-2">
            <span className="text-sm font-medium">
              Personal notes
            </span>

            <textarea
              className="input-field min-h-32 w-full"
              maxLength={GROWTH_VALIDATION_LIMITS.notesLength}
              value={draft.notes}
              placeholder="Ideas, reflections, observations or reminders..."
              onChange={(event) =>
                update("notes", event.target.value)
              }
            />
          </label>

          <label className="flex items-center gap-3 rounded-xl border border-border p-3">
            <input
              type="checkbox"
              className="h-4 w-4 accent-primary"
              checked={draft.favorite}
              onChange={(event) =>
                update("favorite", event.target.checked)
              }
            />

            <span className="text-sm font-medium">
              Mark as favorite
            </span>
          </label>
        </fieldset>

        {error && (
          <p role="alert" className="rounded-xl bg-danger/10 p-3 text-sm text-danger">
            {error}
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-3 border-t border-border pt-4">
          <button
            type="button"
            className="button-secondary"
            disabled={saving}
            onClick={() => void close()}
          >
            Cancel
          </button>

          <button
            type="submit"
            className="button-primary inline-flex items-center gap-2"
            disabled={disabled || !valid}
          >
            {saving && (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            )}

            {saving
              ? "Saving..."
              : original
                ? "Save changes"
                : `Create ${labels.lowercase}`}
          </button>
        </div>
      </form>
    </section>
  );
}
