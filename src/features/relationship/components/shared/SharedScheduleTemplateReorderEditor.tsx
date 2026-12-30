"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";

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
  createScheduleTemplateActivityReorderDraft,
} from "../../client/collaboration/scheduleTemplateActivityPayload";

import {
  createTemplateActivityOrder,
  moveTemplateActivity,
  validateTemplateActivityOrder,
  type ActivityMoveDirection,
} from "../../client/collaboration/scheduleTemplateReorderForm";

import {
  getScheduleTemplateContentEligibility,
  type ScheduleCollaborationPermissions,
} from "../../client/collaboration/scheduleEligibility";

import type {
  CollaborativeMutationController,
} from "../../hooks/useCollaborativeMutation";

import {
  useCollaborativeSubmissionGuard,
} from "../../hooks/useCollaborativeSubmissionGuard";

interface Props {
  template: SharedScheduleTemplateContent;
  permissions: ScheduleCollaborationPermissions;
  target: CollaborativeMutationTarget;
  mutation: CollaborativeMutationController;
  disabled?: boolean;
  onClose: () => void;
}

const MOVE_BUTTON_CLASS =
  "inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-foreground transition-colors hover:bg-surface-secondary focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-30";

export default function SharedScheduleTemplateReorderEditor({
  template,
  permissions,
  target,
  mutation,
  disabled = false,
  onClose,
}: Props) {
  const confirm = useConfirmation();

  const [original] = useState(() => ({
    version: template.version,
    targetFingerprint: JSON.stringify(target),
    activitiesFingerprint: JSON.stringify(template.activities),
    activities: template.activities,
    order: createTemplateActivityOrder(template.activities),
  }));

  const [draft, setDraft] = useState<string[]>(
    () => [...original.order],
  );

  const [announcement, setAnnouncement] = useState("");

  const eligible =
    getScheduleTemplateContentEligibility(
      permissions,
      template,
    ).canReorderActivities;

  const stale =
    original.version !== template.version ||
    original.targetFingerprint !== JSON.stringify(target) ||
    original.activitiesFingerprint !==
      JSON.stringify(template.activities);

  const validation = validateTemplateActivityOrder(
    original.version,
    original.order,
    draft,
  );

  const dirty = validation.dirty;

  const payload = validation.success
    ? validation.payload
    : null;

  const blocked =
    disabled ||
    mutation.busy ||
    mutation.uncertain ||
    stale ||
    !eligible;

  const submissionFingerprint = JSON.stringify({
    target,
    version: template.version,
    activities: template.activities,
    payload,
  });

  const validateSubmission =
    useCollaborativeSubmissionGuard(
      !disabled &&
        !mutation.uncertain &&
        !stale &&
        eligible &&
        dirty &&
        payload !== null,
      submissionFingerprint,
    );

  const { canLeave } = useUnsavedDraftProtection({
    dirty,
    saving: mutation.busy,
    isSubmissionLocked: mutation.isLocked,
    description:
      "Your unsaved activity order will be lost.",
  });

  const { ref: sectionRef } = useScrollToSection(
    target.resource.resourceId,
    {
      enabled: true,
      scrollOnMount: true,
    },
  );

  const activitiesById = new Map(
    original.activities.map((activity) => [
      activity.id,
      activity,
    ]),
  );

  function move(
    activityId: string,
    direction: ActivityMoveDirection,
  ) {
    if (blocked || mutation.isLocked()) return;

    const next = moveTemplateActivity(
      draft,
      activityId,
      direction,
    );

    const position = next.indexOf(activityId);

    if (
      position === -1 ||
      position === draft.indexOf(activityId)
    ) {
      return;
    }

    mutation.clearError();

    setDraft(next);

    setAnnouncement(
      `${activitiesById.get(activityId)?.title ?? "Activity"} moved to position ${position + 1} of ${next.length}.`,
    );
  }

  function resetOrder() {
    if (blocked || mutation.isLocked()) return;

    mutation.clearError();
    setDraft([...original.order]);
    setAnnouncement("Original activity order restored.");
  }

  async function closeEditor() {
    if (mutation.busy || mutation.isLocked()) return;

    if (await canLeave()) {
      onClose();
    }
  }

  async function saveOrder() {
    if (
      blocked ||
      mutation.isLocked() ||
      !dirty ||
      payload === null
    ) {
      return;
    }

    const request = createCollaborativeRequest(
      target,
      createScheduleTemplateActivityReorderDraft(payload),
      generateId(),
    );

    const result = await mutation.execute(
      request,
      "Activity order saved.",
      () =>
        confirm({
          title: "Update shared activity order?",
          description:
            "This will change the order of activities in the owner's shared schedule template. Activity details will remain unchanged.",
          confirmLabel: "Save order",
          cancelLabel: "Keep editing",
        }),
      () => validateSubmission(submissionFingerprint),
    );

    if (result !== null) {
      onClose();
    }
  }

  return (
    <section
      ref={sectionRef}
      aria-label="Reorder shared activities"
      className="min-w-0 space-y-5 rounded-2xl border border-primary/25 bg-card p-4 sm:p-5"
    >
      <header className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-base font-semibold text-foreground">
            Reorder activities
          </h4>

          {dirty && (
            <span
              role="status"
              className="badge text-warning"
            >
              Unsaved changes
            </span>
          )}
        </div>

        <p className="text-sm leading-relaxed text-muted">
          Use the arrows to arrange activities in your
          preferred order. Changes are saved together.
        </p>

        <p className="text-xs leading-relaxed text-muted">
          Only the activity order will change. Activity
          details and protected information will remain
          unchanged.
        </p>
      </header>

      {stale && (
        <p
          role="alert"
          className="rounded-xl border border-warning/25 bg-warning/10 p-3 text-sm text-foreground"
        >
          This template or its sharing details changed
          while you were editing. Close and reopen this
          editor to work with the latest version.
        </p>
      )}

      {!eligible && !stale && (
        <p
          role="alert"
          className="rounded-xl border border-warning/25 bg-warning/10 p-3 text-sm text-foreground"
        >
          Activity reordering is no longer available.
        </p>
      )}

      {disabled && !stale && eligible && (
        <p role="status" className="text-sm text-muted">
          The shared template is temporarily unavailable.
          Your draft has been preserved.
        </p>
      )}

      {mutation.uncertain && (
        <p
          role="alert"
          className="rounded-xl border border-warning/25 bg-warning/10 p-3 text-sm text-foreground"
        >
          The outcome of your previous submission could
          not be confirmed. Review the refreshed template
          before attempting another change.
        </p>
      )}

      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void saveOrder();
        }}
        className="min-w-0 space-y-4"
      >
        <ol
          aria-label="Draft activity order"
          className="space-y-2"
        >
          {draft.map((activityId, index) => {
            const activity = activitiesById.get(activityId);

            if (!activity) return null;

            return (
              <li
                key={activityId}
                className="flex min-w-0 flex-wrap items-center gap-3 rounded-xl border border-border bg-background p-3"
              >
                <span
                  aria-label={`Position ${index + 1}`}
                  className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-sm font-semibold text-primary"
                >
                  {index + 1}
                </span>

                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-medium text-foreground">
                    {activity.title}
                  </p>

                  <p className="mt-1 text-xs text-muted">
                    {index + 1} of {draft.length}
                  </p>
                </div>

                <div
                  role="group"
                  aria-label={`Reorder ${activity.title}`}
                  className="ml-auto flex shrink-0 items-center gap-2"
                >
                  <button
                    type="button"
                    aria-label={`Move ${activity.title} up`}
                    title="Move up"
                    disabled={blocked || index === 0}
                    onClick={() => move(activityId, "up")}
                    className={MOVE_BUTTON_CLASS}
                  >
                    <ArrowUp size={18} aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    aria-label={`Move ${activity.title} down`}
                    title="Move down"
                    disabled={
                      blocked || index === draft.length - 1
                    }
                    onClick={() => move(activityId, "down")}
                    className={MOVE_BUTTON_CLASS}
                  >
                    <ArrowDown size={18} aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ol>

        <p
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="sr-only"
        >
          {announcement}
        </p>

        {!validation.success && (
          <div
            role="alert"
            className="space-y-1 rounded-xl border border-danger/25 bg-danger/5 p-3 text-sm text-danger"
          >
            {validation.errors.map((error) => (
              <p key={error}>{error}</p>
            ))}
          </div>
        )}

        {mutation.error && (
          <p
            role="alert"
            className="rounded-xl border border-danger/25 bg-danger/5 p-3 text-sm text-danger"
          >
            {mutation.error}
          </p>
        )}

        <footer className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <button
            type="button"
            disabled={blocked || !dirty}
            onClick={resetOrder}
            className="button-secondary"
          >
            Reset order
          </button>

          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <button
              type="button"
              disabled={mutation.busy}
              onClick={() => void closeEditor()}
              className="button-secondary"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={blocked || !dirty || payload === null}
              className="button-primary"
            >
              {mutation.busy ? "Saving..." : "Save order"}
            </button>
          </div>
        </footer>
      </form>
    </section>
  );
}
