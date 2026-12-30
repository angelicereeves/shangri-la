"use client";

import { useState } from "react";

import { useConfirmation } from "@/components/shared/ConfirmationProvider";
import { useUnsavedDraftProtection } from "@/hooks/useUnsavedDraftProtection";
import { useScrollToSection } from "@/hooks/useScrollToSection";
import { generateId } from "@/lib/utils/id";

import type {
  SharedScheduleTemplateContent,
} from "@/lib/validation/relationship/projections/schedule";

import {
  createCollaborativeRequest,
  type CollaborativeMutationTarget,
} from "../../client/collaboration/collaborativeRequest";

import {
  createTemplateActivityFormDraft,
  isTemplateActivityFormDirty,
  validateTemplateActivityAddForm,
  validateTemplateActivityUpdateForm,
  type ScheduleTemplateActivityFormDraft,
} from "../../client/collaboration/scheduleTemplateActivityForm";

import {
  createScheduleTemplateActivityAddDraft,
  createScheduleTemplateActivityUpdateDraft,
} from "../../client/collaboration/scheduleTemplateActivityPayload";

import {
  getScheduleTemplateContentEligibility,
  getScheduleTemplateActivityEligibility,
  type ScheduleCollaborationPermissions,
} from "../../client/collaboration/scheduleEligibility";

import type {
  CollaborativeMutationController,
} from "../../hooks/useCollaborativeMutation";

import {
  useCollaborativeSubmissionGuard,
} from "../../hooks/useCollaborativeSubmissionGuard";

import SharedScheduleTemplateActivityFields from "./SharedScheduleTemplateActivityFields";

type EditorMode =
  | { kind: "add" }
  | { kind: "edit"; activityId: string };

interface Props {
  template: SharedScheduleTemplateContent;
  permissions: ScheduleCollaborationPermissions;
  target: CollaborativeMutationTarget;
  mutation: CollaborativeMutationController;
  mode: EditorMode;
  disabled?: boolean;
  onClose: () => void;
}

export default function SharedScheduleTemplateActivityEditor({
  template,
  permissions,
  target,
  mutation,
  mode,
  disabled = false,
  onClose,
}: Props) {
  const confirm = useConfirmation();

  const editing = mode.kind === "edit";

  const activity =
    mode.kind === "edit"
      ? template.activities.find(
          (item) => item.id === mode.activityId,
        )
      : undefined;

  const [original] = useState(() => ({
    version: template.version,
    targetFingerprint: JSON.stringify(target),
    modeFingerprint: JSON.stringify(mode),
    activity,
  }));

  const [draft, setDraft] = useState(
    () => createTemplateActivityFormDraft(activity),
  );

  const [invalidColor, setInvalidColor] =
    useState(false);

  const templateEligibility =
    getScheduleTemplateContentEligibility(
      permissions,
      template,
    );

  const eligible =
    mode.kind === "add"
      ? templateEligibility.canAddActivity
      : getScheduleTemplateActivityEligibility(
          permissions,
          template,
          mode.activityId,
        ).canEdit;

  const stale =
    original.version !== template.version ||
    original.targetFingerprint !==
      JSON.stringify(target) ||
    original.modeFingerprint !==
      JSON.stringify(mode) ||
    JSON.stringify(original.activity) !==
      JSON.stringify(activity);

  const missingActivity =
    editing && (!activity || !original.activity);

  const dirty = isTemplateActivityFormDirty(
    draft,
    original.activity,
    invalidColor,
  );

  const validation =
    editing && original.activity
      ? validateTemplateActivityUpdateForm(
          original.version,
          original.activity,
          draft,
          invalidColor,
        )
      : validateTemplateActivityAddForm(
          original.version,
          draft,
          invalidColor,
        );

  const errors = validation.success
    ? []
    : validation.errors;

  const payload = validation.success
    ? validation.payload
    : null;

  const blocked =
    disabled ||
    mutation.busy ||
    mutation.uncertain ||
    stale ||
    !eligible ||
    missingActivity;

  const submissionFingerprint = JSON.stringify({
    target,
    mode,
    version: template.version,
    activity,
    payload,
    invalidColor,
  });

  const validateSubmission =
    useCollaborativeSubmissionGuard(
      !disabled &&
        !mutation.uncertain &&
        !stale &&
        eligible &&
        !missingActivity &&
        dirty &&
        payload !== null,
      submissionFingerprint,
    );

  const { canLeave } = useUnsavedDraftProtection({
    dirty,
    saving: mutation.busy,
    description:
      "Your unsaved activity changes will be lost.",
    isSubmissionLocked: mutation.isLocked,
  });

  const { ref: sectionRef } = useScrollToSection(
    target.resource.resourceId,
    {
      enabled: true,
      scrollOnMount: true,
    },
  );

  function updateDraft(
    next: ScheduleTemplateActivityFormDraft,
  ) {
    if (blocked || mutation.isLocked()) return;

    mutation.clearError();
    setDraft(next);
  }

  async function closeEditor() {
    if (mutation.busy || mutation.isLocked()) return;

    if (await canLeave()) {
      onClose();
    }
  }

  async function saveActivity() {
    if (
      blocked ||
      mutation.isLocked() ||
      !dirty ||
      !validation.success ||
      !validation.payload
    ) {
      return;
    }

    const mutationDraft =
      editing && original.activity
        ? (() => {
            const result =
              validateTemplateActivityUpdateForm(
                original.version,
                original.activity,
                draft,
                invalidColor,
              );

            return result.success && result.payload
              ? createScheduleTemplateActivityUpdateDraft(
                  result.payload,
                )
              : null;
          })()
        : (() => {
            const result =
              validateTemplateActivityAddForm(
                original.version,
                draft,
                invalidColor,
              );

            return result.success
              ? createScheduleTemplateActivityAddDraft(
                  result.payload,
                )
              : null;
          })();

    if (!mutationDraft) return;

    const request = createCollaborativeRequest(
      target,
      mutationDraft,
      generateId(),
    );

    const result = await mutation.execute(
      request,
      editing
        ? "Activity changes saved."
        : "Activity added.",
      () =>
        confirm({
          title: editing
            ? "Update shared activity?"
            : "Add activity to shared template?",
          description: editing
            ? "These changes will update the activity in the owner's shared schedule template."
            : "This activity will be added to the owner's shared schedule template.",
          confirmLabel: editing
            ? "Save changes"
            : "Add activity",
          cancelLabel: "Keep editing",
        }),
      () =>
        validateSubmission(submissionFingerprint),
    );

    if (result !== null) {
      onClose();
    }
  }

  return (
    <section
      ref={sectionRef}
      aria-label={
        editing
          ? "Edit shared activity"
          : "Add shared activity"
      }
      className="min-w-0 space-y-5 rounded-2xl border border-primary/25 bg-card p-4 sm:p-5"
    >
      <header className="space-y-2">
        <h4 className="text-base font-semibold text-foreground">
          {editing
            ? "Edit activity"
            : "Add activity"}
        </h4>

        <p className="text-sm leading-relaxed text-muted">
          {editing
            ? "Update the shared activity details, timing and appearance."
            : "Create a new activity in this shared schedule template."}
        </p>

        <p className="text-xs leading-relaxed text-muted">
          Changes affect the shared template, not
          your personal schedule.
        </p>
      </header>

      {stale && (
        <div
          role="alert"
          className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-foreground"
        >
          This template changed while you were
          editing. Close this editor and reopen it
          to work with the latest version.
        </div>
      )}

      {(!eligible || missingActivity) && !stale && (
        <div
          role="alert"
          className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-foreground"
        >
          This activity operation is no longer
          available.
        </div>
      )}

      {disabled && !stale && eligible && (
        <p
          role="status"
          className="text-sm text-muted"
        >
          The shared template is temporarily
          unavailable. Your draft has been preserved.
        </p>
      )}

      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void saveActivity();
        }}
        className="min-w-0 space-y-5"
      >
        <SharedScheduleTemplateActivityFields
          draft={draft}
          disabled={blocked}
          onChange={updateDraft}
          onInvalidColorChange={setInvalidColor}
        />

        {dirty && errors.length > 0 && (
          <div
            role="alert"
            className="space-y-2 rounded-xl border border-red-500/25 bg-red-500/10 p-3"
          >
            <p className="text-sm font-medium text-foreground">
              Review the following fields:
            </p>

            <ul className="list-disc space-y-1 pl-5 text-sm text-foreground">
              {errors.map((error, index) => (
                <li key={`${index}-${error}`}>
                  {error}
                </li>
              ))}
            </ul>
          </div>
        )}

        {mutation.error && (
          <p
            role="alert"
            className="rounded-xl border border-red-500/25 bg-red-500/10 p-3 text-sm text-foreground"
          >
            {mutation.error}
          </p>
        )}

        <footer className="flex flex-col-reverse gap-3 border-t border-border pt-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={mutation.busy}
            onClick={() => void closeEditor()}
            className="rounded-xl border border-border px-4 py-3 text-sm font-medium text-foreground transition-colors hover:bg-background disabled:cursor-not-allowed disabled:opacity-60"
          >
            Cancel
          </button>

          <button
            type="submit"
            disabled={
              blocked ||
              !dirty ||
              payload === null
            }
            className="rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {mutation.busy
              ? "Saving..."
              : editing
                ? "Save changes"
                : "Add activity"}
          </button>
        </footer>
      </form>
    </section>
  );
}
