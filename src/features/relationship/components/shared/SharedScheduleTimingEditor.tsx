"use client";

import { useState } from "react";

import {
  LoaderCircle,
  Save,
  X,
} from "lucide-react";

import {
  useUnsavedDraftProtection,
} from "@/hooks/useUnsavedDraftProtection";

import {
  useScrollToSection,
} from "@/hooks/useScrollToSection";

import {
  useConfirmation,
} from "@/components/shared/ConfirmationProvider";

import {
  generateId,
} from "@/lib/utils/id";

import {
  getScheduleDatePosition,
} from "@/features/schedule/utils/scheduleEditingPolicy";

import type {
  SharedScheduleTiming,
} from "@/lib/validation/relationship/projections/schedule";

import {
  getTimingStateFingerprint,
} from "../../shared/collaboration/scheduleTiming";

import {
  createCollaborativeRequest,
  type CollaborativeMutationTarget,
} from "../../client/collaboration/collaborativeRequest";

import {
  createScheduleTimingDraft,
  getSharedTimingFingerprint,
} from "../../client/collaboration/scheduleTimingPayload";

import {
  createTimingFormDraft,
  validateTimingFormDraft,
} from "../../client/collaboration/scheduleTimingForm";

import type {
  CollaborativeMutationController,
} from "../../hooks/useCollaborativeMutation";

import {
  useCollaborativeSubmissionGuard,
} from "../../hooks/useCollaborativeSubmissionGuard";

import SharedScheduleTimingFields from "./SharedScheduleTimingFields";

interface Props {
  mutation: CollaborativeMutationController;
  target: CollaborativeMutationTarget;
  occurrenceId: string;
  timing: SharedScheduleTiming;
  dateKey: string;
  timezone: string;
  disabled: boolean;
  onClose: () => void;
}

export default function SharedScheduleTimingEditor({
  mutation,
  target,
  occurrenceId,
  timing,
  dateKey,
  timezone,
  disabled,
  onClose,
}: Props) {
  const confirm = useConfirmation();

  const [original] = useState(() => ({
    fingerprint: getSharedTimingFingerprint(timing),
    grantRevision: target.expectedGrantRevision,
    draft: createTimingFormDraft(timing),
  }));

  const [draft, setDraft] = useState(
    () => createTimingFormDraft(timing),
  );

  const { ref } =
    useScrollToSection<HTMLDivElement>(
      occurrenceId,
      { scrollOnMount: true },
    );

  const currentFingerprint =
    getSharedTimingFingerprint(timing);

  const validation =
    validateTimingFormDraft(draft);

  const dirty = validation.success
    ? getTimingStateFingerprint(validation.timing) !==
      original.fingerprint
    : JSON.stringify(draft) !==
      JSON.stringify(original.draft);

  const stale =
    currentFingerprint !== original.fingerprint ||
    target.expectedGrantRevision !==
      original.grantRevision;

  function isCurrentOwnerDate() {
    return getScheduleDatePosition(
      dateKey,
      timezone,
      new Date(),
    ) === "today";
  }

  const currentOwnerDate = isCurrentOwnerDate();

  const blocked =
    disabled ||
    mutation.busy ||
    mutation.uncertain ||
    stale ||
    !currentOwnerDate;

  const submissionFingerprint = JSON.stringify({
    target,
    occurrenceId,
    dateKey,
    timezone,
    currentFingerprint,
    timing: validation.success
      ? validation.timing
      : null,
  });

  const validateSubmission =
    useCollaborativeSubmissionGuard(
      !disabled &&
        !mutation.uncertain &&
        !stale &&
        currentOwnerDate &&
        dirty &&
        validation.success,
      submissionFingerprint,
    );

  const { canLeave } =
    useUnsavedDraftProtection({
      dirty,
      saving: mutation.busy,
      isSubmissionLocked: mutation.isLocked,
      description:
        "Your collaborative activity timing changes have not been saved.",
    });

  async function close() {
    if (await canLeave()) {
      onClose();
    }
  }

  async function save() {
    if (
      blocked ||
      mutation.isLocked() ||
      !dirty ||
      !validation.success ||
      !isCurrentOwnerDate()
    ) {
      return;
    }

    const request = createCollaborativeRequest(
      target,
      createScheduleTimingDraft({
        occurrenceId,
        expectedTimingFingerprint:
          original.fingerprint,
        timing: validation.timing,
      }),
      generateId(),
    );

    const result = await mutation.execute(
      request,
      "Activity timing saved.",
      () =>
        confirm({
          title: "Update shared activity timing?",
          description:
            "This changes the activity timing in the resource owner's daily schedule. The reusable schedule template will not be changed.",
          confirmLabel: "Save timing",
          cancelLabel: "Keep editing",
        }),
      () =>
        validateSubmission(submissionFingerprint) &&
        isCurrentOwnerDate(),
    );

    if (result !== null) {
      onClose();
    }
  }

  return (
    <div
      ref={ref}
      tabIndex={-1}
      className="min-w-0 space-y-4 rounded-xl border border-primary/20 bg-surface-secondary p-4 outline-none"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h5 className="font-semibold text-foreground">
            Edit activity timing
          </h5>

          <p className="mt-1 text-xs leading-relaxed text-muted">
            Changes apply only to this daily activity.
            The resource owner will be notified of
            saved changes.
          </p>
        </div>

        {dirty && (
          <span className="shrink-0 rounded-full bg-primary/10 px-2 py-1 text-xs font-medium text-primary">
            Unsaved
          </span>
        )}
      </div>

      <div className="rounded-lg border border-border bg-background p-3">
        <p className="text-xs font-medium text-foreground">
          Schedule timezone
        </p>

        <p className="mt-1 break-words text-xs text-muted">
          {timezone} · {dateKey}
        </p>
      </div>

      {stale && (
        <p
          role="alert"
          className="rounded-lg border border-danger/20 bg-danger/5 p-3 text-sm text-danger"
        >
          The activity timing or its permissions have
          changed. Close and reopen the editor before
          making changes.
        </p>
      )}

      {!currentOwnerDate && (
        <p
          role="alert"
          className="rounded-lg border border-danger/20 bg-danger/5 p-3 text-sm text-danger"
        >
          Timing can only be edited on the current
          calendar day in the schedule timezone.
        </p>
      )}

      {mutation.uncertain && (
        <p
          role="alert"
          className="rounded-lg border border-danger/20 bg-danger/5 p-3 text-sm text-danger"
        >
          The outcome of your previous submission
          could not be confirmed. Review the refreshed
          activity before attempting another change.
        </p>
      )}

      <SharedScheduleTimingFields
        draft={draft}
        disabled={blocked}
        onChange={(nextDraft) => {
          setDraft(nextDraft);
          mutation.clearError();
        }}
      />

      {mutation.error && (
        <p
          role="alert"
          className="rounded-lg border border-danger/20 bg-danger/5 p-3 text-sm text-danger"
        >
          {mutation.error}
        </p>
      )}

      <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
        <button
          type="button"
          className="button-secondary"
          disabled={mutation.busy}
          onClick={() => void close()}
        >
          <X size={16} aria-hidden="true" />
          Close
        </button>

        <button
          type="button"
          className="button-primary"
          disabled={
            blocked ||
            !dirty ||
            !validation.success
          }
          onClick={() => void save()}
        >
          {mutation.busy ? (
            <LoaderCircle
              size={16}
              className="motion-safe:animate-spin"
              aria-hidden="true"
            />
          ) : (
            <Save size={16} aria-hidden="true" />
          )}

          {mutation.busy ? "Saving..." : "Save timing"}
        </button>
      </div>
    </div>
  );
}
