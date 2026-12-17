"use client";

import ConfirmationDialogHost from "@/components/shared/ConfirmationDialogHost";

import {
  useState,
  type FormEvent,
} from "react";

import {
  Check,
  Pencil,
  Plus,
  X,
  LoaderCircle,
} from "lucide-react";

import {
  useGrowthMutationContext,
} from "../../providers/GrowthMutationProvider";

import {
  useGrowthNavigationProtection,
} from "../../hooks/useGrowthNavigationProtection";

import {
  ORGANIZATION_COLORS,
  ORGANIZATION_EDITOR_LABELS,
  createOrganizationEditDraft,
  isOrganizationDraftDirty,
  type OrganizationEditorDraft,
  type OrganizationEditorParent,
  type OrganizationEditorTarget,
} from "./organizationEditorTypes";

import {
  hasOrganizationEditableChanges,
} from "../../shared/organizationUpdate";

interface OrganizationEditorProps {
  target: OrganizationEditorTarget;
  parents: readonly OrganizationEditorParent[];
  canSubmit: boolean;
  validationError: string | null;
  onClearValidation: () => void;
  onSubmit: (
    draft: OrganizationEditorDraft,
  ) => Promise<boolean>;
  onClose: () => void;
}

export default function OrganizationEditor({
  target,
  parents,
  canSubmit,
  validationError,
  onClearValidation,
  onSubmit,
  onClose,
}: OrganizationEditorProps) {
  const mutation = useGrowthMutationContext();

  const [initial] = useState(() =>
    createOrganizationEditDraft(target),
  );

  const [draft, setDraft] = useState(initial);

  const [localError, setLocalError] =
    useState<string | null>(null);

  const dirty = isOrganizationDraftDirty(
    draft,
    initial,
  );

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

  const label =
    ORGANIZATION_EDITOR_LABELS[target.kind];

  const editing = target.entity !== undefined;

  const ActionIcon = editing ? Pencil : Plus;

  const hasChanges = target.entity
    ? hasOrganizationEditableChanges(
        target.kind,
        target.entity,
        draft,
      )
    : true;

  const requiresParent =
    !editing &&
    (
      target.kind === "category" ||
      target.kind === "subcategory"
    );

  function update<K extends keyof OrganizationEditorDraft>(
    field: K,
    value: OrganizationEditorDraft[K],
  ) {
    setDraft((previous) => ({
      ...previous,
      [field]: value,
    }));

    setLocalError(null);
    onClearValidation();
    mutation.clearError();
  }

  async function cancel() {
    if (await canLeave()) {
      onClose();
    }
  }

  async function submit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (
      locked ||
      !canSubmit ||
      !hasChanges ||
      mutation.hasUnresolvedOperation()
    ) {
      return;
    }

    if (!draft.name.trim()) {
      setLocalError("Enter a name.");
      return;
    }

    if (
      requiresParent &&
      !parents.some(
        (parent) => parent.id === draft.parentId,
      )
    ) {
      setLocalError("Select an active parent.");
      return;
    }

    setLocalError(null);

    const success = await onSubmit(draft);

    if (success) {
      onClose();
    }
  }

  return (
    <>
      <ConfirmationDialogHost
        controller={discardConfirmation}
      />

    <section className="rounded-2xl border border-primary/30 bg-surface p-4 sm:p-6">
      <div className="mb-6 flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-primary/10 p-3 text-primary">
            <ActionIcon className="h-5 w-5" />
          </div>

          <div>
            <h3 className="text-lg font-semibold">
              {editing ? "Edit" : "Create"}{" "}
              {label.toLowerCase()}
            </h3>

            <p className="mt-1 text-sm text-muted">
              {editing
                ? `Update this ${label.toLowerCase()}'s details.`
                : `Add a new ${label.toLowerCase()} to your Growth organization.`}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={locked}
          onClick={cancel}
          aria-label="Close editor"
          className="rounded-lg p-2 text-muted hover:bg-surface-secondary disabled:opacity-50"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <form
        onSubmit={submit}
        className="space-y-5"
      >
        <fieldset
          disabled={locked}
          className="min-w-0 space-y-5 disabled:opacity-60"
        >
          {requiresParent && (
            <label className="block space-y-2">
              <span className="text-sm font-medium">
                {target.kind === "category"
                  ? "Parent domain"
                  : "Parent category"}
              </span>

              <select
                required
                value={draft.parentId}
                onChange={(event) =>
                  update(
                    "parentId",
                    event.target.value,
                  )
                }
                className="input-field w-full"
              >
                <option value="">
                  Select a parent
                </option>

                {parents.map((parent) => (
                  <option
                    key={parent.id}
                    value={parent.id}
                  >
                    {parent.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="block space-y-2">
            <span className="text-sm font-medium">
              Name
            </span>

            <input
              required
              type="text"
              value={draft.name}
              onChange={(event) =>
                update("name", event.target.value)
              }
              placeholder={`${label} name`}
              className="input-field w-full"
            />
          </label>

          <label className="block space-y-2">
            <span className="text-sm font-medium">
              Description
              <span className="ml-2 font-normal text-muted">
                Optional
              </span>
            </span>

            <textarea
              rows={4}
              value={draft.description}
              onChange={(event) =>
                update(
                  "description",
                  event.target.value,
                )
              }
              placeholder="What does this area represent?"
              className="input-field w-full resize-y"
            />
          </label>

          <fieldset className="space-y-3">
            <legend className="text-sm font-medium">
              Color
              <span className="ml-2 font-normal text-muted">
                Optional
              </span>
            </legend>

            <div className="flex flex-wrap gap-3">
              {ORGANIZATION_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  aria-label={`Select color ${color}`}
                  aria-pressed={draft.color === color}
                  onClick={() =>
                    update("color", color)
                  }
                  style={{ backgroundColor: color }}
                  className={`flex h-9 w-9 items-center justify-center rounded-full transition-transform hover:scale-110 ${
                    draft.color === color
                      ? "ring-2 ring-primary ring-offset-2 ring-offset-surface"
                      : ""
                  }`}
                >
                  {draft.color === color && (
                    <Check className="h-5 w-5 text-white drop-shadow-md" />
                  )}
                </button>
              ))}

              <button
                type="button"
                aria-pressed={draft.color === ""}
                onClick={() => update("color", "")}
                className="rounded-xl border border-border px-3 text-xs text-muted hover:bg-surface-secondary"
              >
                No color
              </button>
            </div>

            <label className="flex items-center gap-3 text-sm text-muted">
              <input
                type="color"
                value={draft.color || "#22c55e"}
                onChange={(event) =>
                  update("color", event.target.value)
                }
                className="h-9 w-12 cursor-pointer rounded-lg border border-border bg-transparent"
              />

              Custom color
            </label>
          </fieldset>
        </fieldset>

        {(localError || validationError) && (
          <p
            role="alert"
            className="rounded-xl bg-danger/10 p-3 text-sm text-danger"
          >
            {localError || validationError}
          </p>
        )}

        {mutation.hasPendingRetry && (
          <p className="rounded-xl bg-warning/10 p-3 text-sm text-muted">
            Resolve the original operation using
            the retry button above before continuing.
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-3 border-t border-border pt-5">
          <button
            type="button"
            disabled={locked}
            onClick={cancel}
            className="button-secondary disabled:opacity-50"
          >
            Cancel
          </button>

          <button
            type="submit"
            disabled={
              locked ||
              !canSubmit ||
              !hasChanges ||
              !draft.name.trim() ||
              (requiresParent && !draft.parentId)
            }
            className="button-primary inline-flex items-center gap-2 disabled:opacity-50"
          >
            {mutation.isSaving ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : (
              <ActionIcon className="h-4 w-4" />
            )}

            {editing
              ? "Save changes"
              : `Create ${label.toLowerCase()}`}
          </button>
        </div>
      </form>
    </section>
    </>
  );
}
