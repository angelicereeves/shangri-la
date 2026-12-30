"use client";

import { useState, type ReactNode } from "react";

import { useConfirmation } from "@/components/shared/ConfirmationProvider";
import { useUnsavedDraftProtection } from "@/hooks/useUnsavedDraftProtection";
import { useScrollToSection } from "@/hooks/useScrollToSection";
import { generateId } from "@/lib/utils/id";

import {
  createCollaborativeRequest,
  type CollaborativeMutationTarget,
  type CollaborativeMutationDraft,
} from "../../client/collaboration/collaborativeRequest";

import type {
  CollaborativeMutationController,
} from "../../hooks/useCollaborativeMutation";

import {
  useCollaborativeSubmissionGuard,
} from "../../hooks/useCollaborativeSubmissionGuard";

interface Props {
  resourceLabel?: string;
  title: string;
  description: string;
  target: CollaborativeMutationTarget;
  mutation: CollaborativeMutationController;
  eligible: boolean;
  disabled: boolean;
  dirty: boolean;
  valid: boolean;
  resourceFingerprint: string;
  draftFingerprint: string;
  createDraft: () => CollaborativeMutationDraft;
  successTitle: string;
  onClose: () => void;
  children: ReactNode;
}

export default function SharedCollaborativeEditorShell({
  resourceLabel = "goal",
  title,
  description,
  target,
  mutation,
  eligible,
  disabled,
  dirty,
  valid,
  resourceFingerprint,
  draftFingerprint,
  createDraft,
  successTitle,
  onClose,
  children,
}: Props) {
  const confirm = useConfirmation();

  const [localError, setLocalError] = useState<string | null>(
    null,
  );

  const currentFingerprint = JSON.stringify({
    target,
    resourceFingerprint,
  });

  const [originalFingerprint] = useState(
    currentFingerprint,
  );

  const stale =
    currentFingerprint !== originalFingerprint;

  const blocked =
    disabled ||
    mutation.busy ||
    mutation.uncertain ||
    stale ||
    !eligible;

  const submissionFingerprint = JSON.stringify({
    currentFingerprint,
    draftFingerprint,
  });

  const validateSubmission =
    useCollaborativeSubmissionGuard(
      !disabled &&
        !mutation.uncertain &&
        !stale &&
        eligible &&
        dirty &&
        valid,
      submissionFingerprint,
    );

  const { canLeave } = useUnsavedDraftProtection({
    dirty,
    saving: mutation.busy,
    isSubmissionLocked: mutation.isLocked,
    description: `You have unsaved ${resourceLabel} changes.`,
  });

  const { ref: sectionRef } = useScrollToSection(
    target.resource.resourceId,
    {
      enabled: true,
      scrollOnMount: true,
    },
  );

  async function close() {
    if (mutation.busy || mutation.isLocked()) return;

    if (await canLeave()) {
      onClose();
    }
  }

  async function save() {
    if (
      blocked ||
      mutation.isLocked() ||
      !dirty ||
      !valid
    ) {
      return;
    }

    setLocalError(null);

    try {
      const request = createCollaborativeRequest(
        target,
        createDraft(),
        generateId(),
      );

      const result = await mutation.execute(
        request,
        successTitle,
        () =>
          confirm({
            title: `Save ${resourceLabel} changes?`,
            description,
            confirmLabel: "Save changes",
            cancelLabel: "Keep editing",
          }),
        () =>
          validateSubmission(submissionFingerprint),
      );

      if (result !== null) {
        onClose();
      }
    } catch (error) {
      setLocalError(
        error instanceof Error
          ? error.message
          : `Unable to save ${resourceLabel} changes.`,
      );
    }
  }

  return (
    <section
      ref={sectionRef}
      className="space-y-4 rounded-xl border border-border bg-surface-secondary p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{title}</h3>

        {dirty && (
          <span className="badge">Unsaved changes</span>
        )}
      </div>

      {stale && (
        <p role="alert" className="text-sm text-warning">
          This {resourceLabel} changed while you were editing.
          Your draft has been preserved. Close and reopen
          the editor before submitting new changes.
        </p>
      )}

      {!eligible && (
        <p role="alert" className="text-sm text-warning">
          This action is no longer permitted.
          Your unsaved changes have been preserved.
        </p>
      )}

      {disabled && !mutation.busy && (
        <p role="status" className="text-sm text-muted">
          Editing is temporarily unavailable.
        </p>
      )}

      {mutation.uncertain && (
        <p role="alert" className="text-sm text-warning">
          Review the previous action outcome before
          submitting another change.
        </p>
      )}

      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <fieldset
          disabled={blocked}
          className="min-w-0 space-y-4"
        >
          {children}
        </fieldset>

        {(localError || mutation.error) && (
          <p role="alert" className="text-sm text-danger">
            {localError || mutation.error}
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            className="button-secondary"
            disabled={mutation.busy || mutation.isLocked()}
            aria-label="Cancel editor"
            onClick={() => void close()}
          >
            Cancel
          </button>

          <button
            type="submit"
            className="button-primary"
            disabled={
              blocked ||
              mutation.isLocked() ||
              !dirty ||
              !valid
            }
          >
            {mutation.busy ? "Saving..." : "Save changes"}
          </button>
        </div>
      </form>
    </section>
  );
}
