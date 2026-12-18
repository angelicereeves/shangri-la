"use client";

import ConfirmationDialogHost from "@/components/shared/ConfirmationDialogHost";

import { useState } from "react";

import {
  Archive,
  ArchiveRestore,
  ArrowDownUp,
  X,
} from "lucide-react";

import {
  useGrowthMutationContext,
} from "../../providers/GrowthMutationProvider";

import {
  useGrowthNavigationProtection,
} from "../../hooks/useGrowthNavigationProtection";

import type {
  OrganizationActionTarget,
} from "../../shared/organizationActions";

export type OrganizationAction =
  | "archive"
  | "restore"
  | "reorder";

export interface OrganizationActionSelection {
  action: OrganizationAction;
  target: OrganizationActionTarget;
}

interface OrganizationActionEditorProps {
  selection: OrganizationActionSelection;
  canSubmit: boolean;
  validationError: string | null;
  onClearValidation: () => void;
  onSubmit: (order?: number) => Promise<boolean>;
  onClose: () => void;
}

export default function OrganizationActionEditor({
  selection,
  canSubmit,
  validationError,
  onClearValidation,
  onSubmit,
  onClose,
}: OrganizationActionEditorProps) {
  const { action, target } = selection;

  const mutation = useGrowthMutationContext();

  const [order, setOrder] = useState(
    String(target.order ?? 0),
  );

  const locked =
    mutation.isSaving ||
    mutation.hasPendingRetry;

  const numericOrder = Number(order);

  const validOrder =
    order.trim() !== "" &&
    Number.isSafeInteger(numericOrder) &&
    numericOrder >= 0 &&
    numericOrder !== target.order;

  const dirty =
    action === "reorder" &&
    order !== String(target.order ?? 0);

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

  const Icon =
    action === "archive"
      ? Archive
      : action === "restore"
        ? ArchiveRestore
        : ArrowDownUp;

  const title =
    action === "archive"
      ? "Archive"
      : action === "restore"
        ? "Restore"
        : "Reorder";

  async function cancel() {
    if (await canLeave()) {
      onClose();
    }
  }

  async function submit(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (
      locked ||
      !canSubmit ||
      mutation.hasUnresolvedOperation() ||
      (action === "reorder" && !validOrder)
    ) {
      return;
    }

    await onSubmit(
      action === "reorder"
        ? numericOrder
        : undefined,
    );
  }

  return (
    <>
      <ConfirmationDialogHost
        controller={discardConfirmation}
      />

    <section
      aria-label={`${title} ${target.name}`}
      className="space-y-5 rounded-2xl border border-primary/30 bg-surface p-4 sm:p-6"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <div className="rounded-xl bg-primary/10 p-3 text-primary">
            <Icon className="h-5 w-5" />
          </div>

          <div className="min-w-0">
            <h3 className="font-semibold">
              {title} {target.kind}
            </h3>

            <p className="mt-1 break-words text-sm text-muted">
              {target.name}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={locked}
          onClick={cancel}
          aria-label="Close action editor"
          className="rounded-lg p-2 text-muted hover:bg-surface-secondary disabled:opacity-40"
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
          className="space-y-4"
        >
          {action === "archive" && (
            <div className="space-y-2 rounded-xl border border-warning/30 bg-warning/10 p-4">
              <p className="font-medium">
                Archive {target.name}?
              </p>

              <p className="text-sm text-muted">
                This entity will no longer appear in
                active organization views. Archiving
                does not permanently delete it.
              </p>

              {(target.kind === "domain" ||
                target.kind === "category") && (
                <p className="text-sm text-muted">
                  Descendants will also become
                  effectively archived.
                </p>
              )}
            </div>
          )}

          {action === "restore" && (
            <div className="space-y-2 rounded-xl border border-primary/20 bg-primary/5 p-4">
              <p className="font-medium">
                Restore {target.name}?
              </p>

              <p className="text-sm text-muted">
                This entity will become available
                in active organization views again.
              </p>

              {(target.kind === "domain" ||
                target.kind === "category") && (
                <p className="text-sm text-muted">
                  Descendants that were independently
                  archived will remain archived.
                </p>
              )}
            </div>
          )}

          {action === "reorder" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-border bg-surface-secondary p-4">
                <p className="text-sm text-muted">
                  Current order
                </p>

                <p className="mt-1 text-xl font-semibold">
                  {target.order}
                </p>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="growth-organization-order"
                  className="field-label"
                >
                  New order
                </label>

                <input
                  id="growth-organization-order"
                  type="number"
                  min={0}
                  max={Number.MAX_SAFE_INTEGER}
                  step={1}
                  value={order}
                  onChange={(event) => {
                    setOrder(event.target.value);
                    onClearValidation();
                    mutation.clearError();
                  }}
                  className="input-field w-full"
                />

                <p className="text-xs text-muted">
                  Lower order values appear first.
                  Entities with equal values are
                  sorted by name.
                </p>
              </div>
            </div>
          )}

          {validationError && (
            <p
              role="alert"
              className="rounded-xl border border-danger/30 bg-danger/10 p-3 text-sm text-danger"
            >
              {validationError}
            </p>
          )}
        </fieldset>

        {mutation.hasPendingRetry && (
          <p className="text-sm text-warning">
            Resolve the pending operation using the
            Growth notification above.
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-3 border-t border-border pt-4">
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
              (action === "reorder" && !validOrder)
            }
            className="button-primary inline-flex items-center gap-2 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Icon className="h-4 w-4" />

            {mutation.isSaving
              ? "Saving..."
              : `${title} ${target.kind}`}
          </button>
        </div>
      </form>
    </section>
    </>
  );
}
