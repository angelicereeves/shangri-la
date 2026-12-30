"use client";

import { useState } from "react";

import { useConfirmation } from "@/components/shared/ConfirmationProvider";
import { useUnsavedDraftProtection } from "@/hooks/useUnsavedDraftProtection";
import { useScrollToSection } from "@/hooks/useScrollToSection";
import { generateId } from "@/lib/utils/id";

import type {
  SharedScheduleAssignmentContent,
} from "@/lib/validation/relationship/projections/schedule";

import {
  collaborativeAssignmentUpdateSchema,
  collaborativeRecurrenceUpdateSchema,
} from "../../shared/collaboration/scheduleAssignment";

import {
  createCollaborativeRequest,
  type CollaborativeMutationTarget,
} from "../../client/collaboration/collaborativeRequest";

import {
  createScheduleAssignmentDraft,
  createScheduleRecurrenceDraft,
} from "../../client/collaboration/scheduleAssignmentForm";

import {
  getScheduleAssignmentEligibility,
  type ScheduleCollaborationPermissions,
} from "../../client/collaboration/scheduleEligibility";

import type {
  CollaborativeMutationController,
} from "../../hooks/useCollaborativeMutation";

import {
  useCollaborativeSubmissionGuard,
} from "../../hooks/useCollaborativeSubmissionGuard";

export type AssignmentEditorMode = "details" | "recurrence";

interface Props {
  mode: AssignmentEditorMode;
  assignment: SharedScheduleAssignmentContent;
  updatedAt: string | null;
  permissions: ScheduleCollaborationPermissions;
  target: CollaborativeMutationTarget;
  mutation: CollaborativeMutationController;
  disabled?: boolean;
  onClose: () => void;
}

const INPUT_CLASS =
  "w-full rounded-xl border border-border bg-background px-3 py-2.5 text-foreground focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50";

const WEEKDAYS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;

type RecurrenceType =
  SharedScheduleAssignmentContent["recurrence"]["type"];

export default function SharedScheduleAssignmentEditor({
  mode,
  assignment,
  updatedAt,
  permissions,
  target,
  mutation,
  disabled = false,
  onClose,
}: Props) {
  const confirm = useConfirmation();

  const [original] = useState(() => ({
    assignment,
    updatedAt,
    targetFingerprint: JSON.stringify(target),
  }));

  const [label, setLabel] = useState(
    original.assignment.label ?? "",
  );

  const [priority, setPriority] = useState(
    String(original.assignment.priority),
  );

  const [recurrenceType, setRecurrenceType] =
    useState<RecurrenceType>(
      original.assignment.recurrence.type,
    );

  const [startDate, setStartDate] = useState(
    original.assignment.recurrence.startDate,
  );

  const [endDate, setEndDate] = useState(
    original.assignment.recurrence.endDate ?? "",
  );

  const [days, setDays] = useState<string[]>(
    () => [...original.assignment.recurrence.daysOfWeek],
  );

  const eligibility = getScheduleAssignmentEligibility(
    permissions,
    assignment,
  );

  const eligible =
    mode === "details"
      ? eligibility.canEditAssignment
      : eligibility.canEditRecurrence;

  const stale =
    original.updatedAt !== updatedAt ||
    original.assignment.stateFingerprint !==
      assignment.stateFingerprint ||
    original.targetFingerprint !== JSON.stringify(target);

  const labelChanged =
    label.trim() !== (original.assignment.label ?? "");

  const priorityChanged =
    priority !== String(original.assignment.priority);

  const recurrenceChanged =
    recurrenceType !== original.assignment.recurrence.type ||
    startDate !== original.assignment.recurrence.startDate ||
    endDate !== (original.assignment.recurrence.endDate ?? "") ||
    JSON.stringify([...days].sort()) !==
      JSON.stringify(
        [...original.assignment.recurrence.daysOfWeek].sort(),
      );

  const dirty =
    mode === "details"
      ? labelChanged || priorityChanged
      : recurrenceChanged;

  const concurrency = {
    expectedUpdatedAt: original.updatedAt,
    expectedStateFingerprint:
      original.assignment.stateFingerprint,
  };

  const assignmentValidation =
    collaborativeAssignmentUpdateSchema.safeParse({
      ...concurrency,
      changes: {
        ...(labelChanged ? { label: label.trim() } : {}),
        ...(priorityChanged
          ? {
              priority:
                priority.trim() === ""
                  ? Number.NaN
                  : Number(priority),
            }
          : {}),
      },
    });

  const recurrenceValidation =
    collaborativeRecurrenceUpdateSchema.safeParse({
      ...concurrency,
      recurrence: {
        type: recurrenceType,
        startDate,
        ...(endDate ? { endDate } : {}),
        ...(recurrenceType === "weekly"
          ? { daysOfWeek: days }
          : {}),
      },
    });

  const referenceDate =
    assignment.collaboration?.referenceDate ?? null;

  const recurrenceDateValid =
    referenceDate !== null &&
    startDate > referenceDate;

  const valid =
    mode === "details"
      ? assignmentValidation.success &&
        (!priorityChanged || eligibility.canEditPriority)
      : recurrenceValidation.success &&
        recurrenceDateValid;

  const blocked =
    disabled ||
    mutation.busy ||
    mutation.uncertain ||
    stale ||
    !eligible ||
    updatedAt === null;

  const submissionFingerprint = JSON.stringify({
    target,
    updatedAt,
    stateFingerprint: assignment.stateFingerprint,
    collaboration: assignment.collaboration,
    mode,
    label,
    priority,
    recurrenceType,
    startDate,
    endDate,
    days,
  });

  const validateSubmission =
    useCollaborativeSubmissionGuard(
      !disabled &&
        !mutation.uncertain &&
        !stale &&
        eligible &&
        updatedAt !== null &&
        dirty &&
        valid,
      submissionFingerprint,
    );

  const { canLeave } = useUnsavedDraftProtection({
    dirty,
    saving: mutation.busy,
    isSubmissionLocked: mutation.isLocked,
    description:
      "Your unsaved assignment changes will be lost.",
  });

  const { ref: sectionRef } = useScrollToSection(
    target.resource.resourceId,
    {
      enabled: true,
      scrollOnMount: true,
    },
  );

  function toggleDay(day: string) {
    if (blocked || mutation.isLocked()) return;

    mutation.clearError();

    setDays((current) =>
      current.includes(day)
        ? current.filter((value) => value !== day)
        : [...current, day],
    );
  }

  async function closeEditor() {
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

    const draft =
      mode === "details"
        ? assignmentValidation.success
          ? createScheduleAssignmentDraft(
              assignmentValidation.data,
            )
          : null
        : recurrenceValidation.success
          ? createScheduleRecurrenceDraft(
              recurrenceValidation.data,
            )
          : null;

    if (!draft) return;

    const request = createCollaborativeRequest(
      target,
      draft,
      generateId(),
    );

    const result = await mutation.execute(
      request,
      mode === "details"
        ? "Assignment details saved."
        : "Assignment recurrence saved.",
      () =>
        confirm({
          title:
            mode === "details"
              ? "Update shared assignment?"
              : "Update shared recurrence?",
          description:
            mode === "details"
              ? "This will update the owner's shared assignment details."
              : "This will change when the owner's future schedule assignment applies.",
          confirmLabel: "Save changes",
          cancelLabel: "Keep editing",
        }),
      () => validateSubmission(submissionFingerprint),
    );

    if (result !== null) {
      onClose();
    }
  }

  const validation =
    mode === "details"
      ? assignmentValidation
      : recurrenceValidation;

  return (
    <section
      ref={sectionRef}
      aria-label={
        mode === "details"
          ? "Edit shared assignment"
          : "Edit shared recurrence"
      }
      className="min-w-0 space-y-5 rounded-2xl border border-primary/25 bg-card p-4 sm:p-5"
    >
      <header className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-semibold text-foreground">
            {mode === "details"
              ? "Edit assignment details"
              : "Edit recurrence"}
          </h4>

          {dirty && (
            <span role="status" className="badge text-warning">
              Unsaved changes
            </span>
          )}
        </div>

        <p className="text-sm text-muted">
          {mode === "details"
            ? "Update the assignment label and eligible priority settings."
            : "Change the dates and recurrence of a future assignment."}
        </p>
      </header>

      {stale && (
        <p role="alert" className="rounded-xl border border-warning/25 bg-warning/10 p-3 text-sm">
          This assignment changed while you were editing.
          Close and reopen the editor to use the latest version.
        </p>
      )}

      {!eligible && !stale && (
        <p role="alert" className="text-sm text-warning">
          This editing action is no longer available.
        </p>
      )}

      {disabled && !stale && (
        <p role="status" className="text-sm text-muted">
          The assignment is temporarily unavailable.
          Your draft has been preserved.
        </p>
      )}

      {mutation.uncertain && (
        <p role="alert" className="text-sm text-warning">
          Review the refreshed assignment before attempting
          another change.
        </p>
      )}

      <form
        noValidate
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <fieldset disabled={blocked} className="min-w-0 space-y-4">
          {mode === "details" ? (
            <>
              <label className="block space-y-2">
                <span className="text-sm font-medium">
                  Assignment label
                </span>

                <input
                  className={INPUT_CLASS}
                  value={label}
                  onChange={(event) => {
                    mutation.clearError();
                    setLabel(event.target.value);
                  }}
                />
              </label>

              <label className="block space-y-2">
                <span className="text-sm font-medium">
                  Priority
                </span>

                <input
                  type="number"
                  step="1"
                  className={INPUT_CLASS}
                  value={priority}
                  disabled={!eligibility.canEditPriority}
                  onChange={(event) => {
                    mutation.clearError();
                    setPriority(event.target.value);
                  }}
                />
              </label>

              {!eligibility.canEditPriority && (
                <p className="text-xs text-muted">
                  Priority changes for current assignments
                  must be managed by the owner.
                </p>
              )}
            </>
          ) : (
            <>
              <label className="block space-y-2">
                <span className="text-sm font-medium">
                  Recurrence
                </span>

                <select
                  className={INPUT_CLASS}
                  value={recurrenceType}
                  onChange={(event) => {
                    mutation.clearError();

                    const value =
                      event.target.value as RecurrenceType;

                    setRecurrenceType(value);

                    if (value !== "weekly") {
                      setDays([]);
                    }
                  }}
                >
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="date-range">Date range</option>
                </select>
              </label>

              {recurrenceType === "weekly" && (
                <div className="space-y-2">
                  <p className="text-sm font-medium">
                    Scheduled days
                  </p>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {WEEKDAYS.map((day) => (
                      <button
                        key={day}
                        type="button"
                        aria-pressed={days.includes(day)}
                        onClick={() => toggleDay(day)}
                        className={
                          "rounded-xl border px-3 py-2.5 text-sm capitalize " +
                          (days.includes(day)
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border bg-background")
                        }
                      >
                        {day}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-2">
                  <span className="text-sm font-medium">
                    Start date
                  </span>

                  <input
                    type="date"
                    className={INPUT_CLASS}
                    value={startDate}
                    onChange={(event) => {
                      mutation.clearError();
                      setStartDate(event.target.value);
                    }}
                  />
                </label>

                <label className="block space-y-2">
                  <span className="text-sm font-medium">
                    End date
                  </span>

                  <input
                    type="date"
                    className={INPUT_CLASS}
                    min={startDate}
                    value={endDate}
                    onChange={(event) => {
                      mutation.clearError();
                      setEndDate(event.target.value);
                    }}
                  />
                </label>
              </div>

              {referenceDate && (
                <p className="text-xs text-muted">
                  Owner&apos;s current date: {referenceDate}.
                  The assignment must begin after this date.
                </p>
              )}

              {!recurrenceDateValid && (
                <p role="alert" className="text-sm text-danger">
                  Select a start date after the owner&apos;s
                  current date.
                </p>
              )}
            </>
          )}
        </fieldset>

        {dirty && !validation.success && (
          <div role="alert" className="space-y-1 text-sm text-danger">
            {validation.error.issues.map((issue, index) => (
              <p key={`${issue.path.join(".")}-${index}`}>
                {issue.message}
              </p>
            ))}
          </div>
        )}

        {mutation.error && (
          <p role="alert" className="text-sm text-danger">
            {mutation.error}
          </p>
        )}

        <footer className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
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
            disabled={blocked || !dirty || !valid}
            className="button-primary"
          >
            {mutation.busy ? "Saving..." : "Save changes"}
          </button>
        </footer>
      </form>
    </section>
  );
}
