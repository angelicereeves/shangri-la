"use client";

import ConfirmationDialogHost from "@/components/shared/ConfirmationDialogHost";

import { useState } from "react";

import {
  ArrowRight,
  ArrowRightLeft,
  X,
} from "lucide-react";

import {
  useGrowthMutationContext,
} from "../../providers/GrowthMutationProvider";

import {
  useGrowthNavigationProtection,
} from "../../hooks/useGrowthNavigationProtection";

import type {
  OrganizationMovementTarget,
} from "../../shared/organizationMovement";

import type {
  OrganizationEditAvailability,
} from "../../shared/organizationEditTarget";

import type {
  OrganizationEditorParent,
} from "./organizationEditorTypes";

interface OrganizationMovementEditorProps {
  target: OrganizationMovementTarget;
  currentParentName: string;
  destinations: readonly OrganizationEditorParent[];
  availability: OrganizationEditAvailability;
  canSubmit: boolean;
  validationError: string | null;
  onClearValidation: () => void;
  onSubmit: (destinationId: string) => Promise<boolean>;
  onClose: () => void;
}

export default function OrganizationMovementEditor({
  target,
  currentParentName,
  destinations,
  availability,
  canSubmit,
  validationError,
  onClearValidation,
  onSubmit,
  onClose,
}: OrganizationMovementEditorProps) {
  const mutation = useGrowthMutationContext();

  const [destinationId, setDestinationId] =
    useState("");

  const locked =
    mutation.isSaving ||
    mutation.hasPendingRetry;

  const dirty = destinationId !== "";

  const destination = destinations.find(
    (item) => item.id === destinationId,
  );

  const eligible =
    availability === "current" &&
    destination !== undefined;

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

  const destinationLabel =
    target.kind === "category"
      ? "domain"
      : "category";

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
      !eligible ||
      mutation.hasUnresolvedOperation()
    ) {
      return;
    }

    await onSubmit(destinationId);
  }

  return (
    <>
      <ConfirmationDialogHost
        controller={discardConfirmation}
      />

    <section
      aria-label={`Move ${target.name}`}
      className="space-y-5 rounded-2xl border border-primary/30 bg-surface p-4 sm:p-6"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <div className="rounded-xl bg-primary/10 p-3 text-primary">
            <ArrowRightLeft className="h-5 w-5" />
          </div>

          <div className="min-w-0">
            <h3 className="font-semibold">
              Move {target.kind}
            </h3>

            <p className="mt-1 break-words text-sm text-muted">
              Choose a new {destinationLabel} for{" "}
              <span className="font-medium">
                {target.name}
              </span>.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={locked}
          onClick={cancel}
          aria-label="Close movement editor"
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
          className="space-y-5"
        >
          <div className="grid items-center gap-3 sm:grid-cols-[1fr_auto_1fr]">
            <div className="min-w-0 rounded-xl border border-border bg-surface-secondary p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-muted">
                Current {destinationLabel}
              </p>

              <p className="mt-2 break-words font-medium">
                {currentParentName}
              </p>
            </div>

            <ArrowRight
              aria-hidden="true"
              className="mx-auto h-5 w-5 rotate-90 text-primary sm:rotate-0"
            />

            <div className="min-w-0 rounded-xl border border-primary/20 bg-primary/5 p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-muted">
                New {destinationLabel}
              </p>

              <p className="mt-2 break-words font-medium">
                {destination?.name ?? "Select a destination"}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="growth-movement-destination"
              className="field-label"
            >
              Destination {destinationLabel}
            </label>

            <select
              id="growth-movement-destination"
              value={destinationId}
              disabled={
                availability !== "current" ||
                destinations.length === 0
              }
              onChange={(event) => {
                setDestinationId(event.target.value);
                onClearValidation();
                mutation.clearError();
              }}
              className="input-field w-full"
            >
              <option value="">
                Select a {destinationLabel}
              </option>

              {destinationId && !destination && (
                <option
                  value={destinationId}
                  disabled
                >
                  Previously selected destination is unavailable
                </option>
              )}

              {destinations.map((item) => (
                <option
                  key={item.id}
                  value={item.id}
                >
                  {item.name}
                </option>
              ))}
            </select>
          </div>

          {destinations.length === 0 && (
            <p className="rounded-xl border border-border bg-surface-secondary p-3 text-sm text-muted">
              No eligible alternative destinations are available.
            </p>
          )}

          {target.kind === "category" && (
            <p className="rounded-xl bg-primary/5 p-3 text-sm text-muted">
              The category and its subcategories will
              move together. Existing entity identities
              and associations will be preserved.
            </p>
          )}

          {availability !== "current" && (
            <p
              role="alert"
              className="rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm text-warning"
            >
              {availability === "changed"
                ? "This entity changed after the movement editor was opened. Close and reopen the editor to continue."
                : "This entity is no longer available for movement."}
            </p>
          )}

          {destinationId && !destination && (
            <p
              role="alert"
              className="text-sm text-warning"
            >
              Select another destination before continuing.
            </p>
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
            Growth notification above before continuing.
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
              !eligible
            }
            className="button-primary inline-flex items-center gap-2 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ArrowRightLeft className="h-4 w-4" />

            {mutation.isSaving
              ? "Moving..."
              : `Move ${target.kind}`}
          </button>
        </div>
      </form>
    </section>
    </>
  );
}
