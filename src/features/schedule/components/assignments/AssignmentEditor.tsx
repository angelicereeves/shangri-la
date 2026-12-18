"use client";

import { useUnsavedDraftProtection } from "@/hooks/useUnsavedDraftProtection";

import {
  useEffect,
  useRef,
  useState,
} from "react";

import {
  ArrowLeft,
  CalendarPlus,
  CalendarClock,
  Save,
  LoaderCircle,
  AlertCircle,
  Info,
  ShieldCheck,
} from "lucide-react";

import {
  useAssignmentDraft,
} from "@/features/schedule/hooks/useAssignmentDraft";

import {
  SCHEDULE_LIMITS,
} from "@/config/schedule";

import type {
  DateKey,
} from "@/types/common";

import type {
  CreateScheduleAssignmentInput,
  ScheduleAssignment,
  ScheduleTemplate,
} from "@/types/schedule";

import type {
  ScheduleAssignmentEditRequest,
} from "@/types/scheduleAssignmentEditing";

import ConfirmationDialog from "../shared/ConfirmationDialog";

import AssignmentTemplatePicker from "./AssignmentTemplatePicker";

import AssignmentRecurrencePicker from "./AssignmentRecurrencePicker";

import AssignmentPreview from "./AssignmentPreview";

import AssignmentEditingNotice from "./AssignmentEditingNotice";

/* =========================================================
   Component props
========================================================= */

interface Props {
  today: DateKey;

  templates: readonly ScheduleTemplate[];

  assignments: readonly ScheduleAssignment[];

  assignment?: ScheduleAssignment;

  saving?: boolean;

  onSave: (
    input: CreateScheduleAssignmentInput
  ) => Promise<void>;

  onSaveEdit?: (
    request: ScheduleAssignmentEditRequest
  ) => Promise<void>;

  onCancel: () => void;
}

/* =========================================================
   Confirmation state
========================================================= */

type EditorDialog =
  | "discard"
  | "save"
  | null;

/* =========================================================
   Assignment editor
========================================================= */

export default function AssignmentEditor({
  today,
  templates,
  assignments,
  assignment,
  saving = false,
  onSave,
  onSaveEdit,
  onCancel,
}: Props) {
  /* =======================================================
     Draft state
  ======================================================= */

  const {
    draft,

    change,

    errors,

    input,

    isDirty,

    editing,

    originalAssignment,

    referenceDateChanged,

    policy,

    editRequest,

    editProposal,

    hasMeaningfulChanges,

    canSave,
  } = useAssignmentDraft(
    today,
    assignment
  );

  /* =======================================================
     Editor state
  ======================================================= */

  const [attempted, setAttempted] =
    useState(false);

  const [submitting, setSubmitting] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const [dialog, setDialog] =
    useState<EditorDialog>(null);

  const submissionLock =
    useRef(false);

  const busy =
    saving || submitting;

  useUnsavedDraftProtection({
    dirty: isDirty,
    saving: busy,
    isSubmissionLocked: () => submissionLock.current,
    protectBrowserExit: false,
    description:
      "Your assignment changes have not been saved.",
  });

  /* =======================================================
     Template availability
  ======================================================= */

  const availableTemplate =
    templates.find(
      (template) =>
        template.id === draft.templateId &&
        !template.archived
    );

  const hasAvailableTemplate =
    availableTemplate !== undefined;

  const editingUnavailable =
    editing &&
    (
      !policy?.canEdit ||
      referenceDateChanged ||
      !onSaveEdit
    );

  const fieldsDisabled =
    busy || editingUnavailable;

  const saveAvailable =
    canSave &&
    hasAvailableTemplate &&
    !editingUnavailable;

  /* =======================================================
     Browser navigation protection
  ======================================================= */

  useEffect(() => {
    if (
      !isDirty &&
      !busy
    ) {
      return;
    }

    function handleBeforeUnload(
      event: BeforeUnloadEvent
    ) {
      event.preventDefault();

      event.returnValue = "";
    }

    window.addEventListener(
      "beforeunload",
      handleBeforeUnload
    );

    return () => {
      window.removeEventListener(
        "beforeunload",
        handleBeforeUnload
      );
    };
  }, [
    isDirty,
    busy,
  ]);

  /* =======================================================
     Handle field changes
  ======================================================= */

  function handleChange<
    K extends keyof typeof draft
  >(
    key: K,
    value: (typeof draft)[K]
  ): void {
    if (fieldsDisabled) {
      return;
    }

    setError(null);

    change(
      key,
      value
    );
  }

  /* =======================================================
     Cancel editing
  ======================================================= */

  function requestCancel(): void {
    if (busy) {
      return;
    }

    if (isDirty) {
      setDialog("discard");

      return;
    }

    onCancel();
  }

  /* =======================================================
     Request save confirmation
  ======================================================= */

  function requestSave(): void {
    if (
      busy ||
      submissionLock.current
    ) {
      return;
    }

    setAttempted(true);

    setError(null);

    if (!saveAvailable) {
      if (!hasAvailableTemplate) {
        setError(
          "Choose an available routine before saving."
        );
      } else if (
        editing &&
        !hasMeaningfulChanges &&
        errors.length === 0
      ) {
        setError(
          "Make a change to the assignment before saving."
        );
      }

      return;
    }

    setDialog("save");
  }

  /* =======================================================
     Save assignment
  ======================================================= */

  async function confirmSave(): Promise<void> {
    if (
      submissionLock.current ||
      busy
    ) {
      return;
    }

    if (!saveAvailable) {
      setError(
        "The assignment is no longer ready to save. " +
          "Review its configuration before continuing."
      );

      return;
    }

    submissionLock.current = true;

    setSubmitting(true);

    setError(null);

    try {
      /* ---------------------------------------------------
         Existing assignment editing
      --------------------------------------------------- */

      if (editing) {
        if (
          !editRequest ||
          !onSaveEdit
        ) {
          throw new Error(
            "The assignment editing request is unavailable."
          );
        }

        await onSaveEdit(
          editRequest
        );
      } else {
        /* -------------------------------------------------
           New assignment creation
        ------------------------------------------------- */

        if (!input) {
          throw new Error(
            "The assignment configuration is invalid."
          );
        }

        await onSave(input);
      }

      setDialog(null);
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Unable to save the assignment."
      );
    } finally {
      submissionLock.current = false;

      setSubmitting(false);
    }
  }

  /* =======================================================
     Save confirmation text
  ======================================================= */

  const confirmationTitle =
    editing
      ? editProposal?.mode === "split"
        ? "Update your future routine?"
        : "Save assignment changes?"
      : "Create recurring assignment?";

  const confirmationDescription =
    editing
      ? editProposal?.mode === "split"
        ? (
            `Your original assignment will remain in place ` +
            `through ${editProposal.previousEndDate}. ` +
            `A replacement assignment will begin on ` +
            `${editProposal.effectiveDate}. ` +
            `Existing daily records will remain unchanged.`
          )
        : (
            "Your upcoming assignment will be updated " +
            "using the proposed configuration. " +
            "Existing daily records will remain unchanged."
          )
      : (
          "This recurring assignment will apply to matching " +
          "unrecorded dates beginning on the selected start date. " +
          "Existing daily records will remain unchanged."
        );

  const saveLabel =
    editing
      ? "Save changes"
      : "Create assignment";

  const heading =
    editing
      ? "Edit recurring assignment"
      : "Create recurring assignment";

  const description =
    editing
      ? "Update your routine while protecting your recorded schedule history."
      : "Choose a routine and decide when it should appear in your schedule.";

  /* =======================================================
     Render
  ======================================================= */

  return (
    <div className="space-y-6">
      {/* =================================================
          Editor header
      ================================================= */}

      <section className="space-y-4">
        <button
          type="button"
          onClick={requestCancel}
          disabled={busy}
          className="button-ghost inline-flex items-center gap-2"
        >
          <ArrowLeft
            size={17}
            aria-hidden="true"
          />

          Back to assignments
        </button>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="rounded-2xl bg-primary/10 p-3 text-primary">
              {editing ? (
                <CalendarClock
                  size={25}
                  aria-hidden="true"
                />
              ) : (
                <CalendarPlus
                  size={25}
                  aria-hidden="true"
                />
              )}
            </div>

            <div className="min-w-0 space-y-1">
              <h2 className="text-2xl font-bold tracking-tight text-foreground">
                {heading}
              </h2>

              <p className="max-w-2xl text-sm leading-relaxed text-muted">
                {description}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={requestSave}
            disabled={
              busy ||
              editingUnavailable ||
              (
                editing &&
                !isDirty
              )
            }
            className="button-primary inline-flex shrink-0 items-center justify-center gap-2"
          >
            {busy ? (
              <LoaderCircle
                size={17}
                className="animate-spin"
                aria-hidden="true"
              />
            ) : (
              <Save
                size={17}
                aria-hidden="true"
              />
            )}

            {busy
              ? "Saving..."
              : saveLabel}
          </button>
        </div>

        {isDirty && (
          <div
            role="status"
            className="flex items-center gap-2 text-xs text-muted"
          >
            <span className="h-2 w-2 rounded-full bg-warning" />

            Unsaved changes
          </div>
        )}
      </section>

      {/* =================================================
          Main editor layout
      ================================================= */}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          {/* =============================================
              Assignment editing strategy
          ============================================= */}

          {originalAssignment && policy && (
            <AssignmentEditingNotice
              assignment={originalAssignment}
              policy={policy}
              effectiveDate={draft.startDate}
              templates={templates}
              replacementTemplateId={
                draft.templateId
              }
              referenceDateChanged={
                referenceDateChanged
              }
            />
          )}

          {/* =============================================
              Routine selection
          ============================================= */}

          <AssignmentTemplatePicker
            templates={templates}
            value={draft.templateId}
            onChange={(templateId) =>
              handleChange(
                "templateId",
                templateId
              )
            }
            disabled={fieldsDisabled}
          />

          {/* =============================================
              Recurrence configuration
          ============================================= */}

          <AssignmentRecurrencePicker
            draft={draft}
            today={today}
            onChange={handleChange}
            disabled={fieldsDisabled}
            editingPolicy={policy}
          />

          {/* =============================================
              Assignment settings
          ============================================= */}

          <fieldset
            disabled={fieldsDisabled}
            className="space-y-5 rounded-2xl border border-border bg-surface p-5"
          >
            <legend className="sr-only">
              Assignment settings
            </legend>

            <div className="space-y-1">
              <h3 className="text-lg font-semibold text-foreground">
                Assignment settings
              </h3>

              <p className="text-sm text-muted">
                Add an optional label and control
                how this rule interacts with other
                recurring assignments.
              </p>
            </div>

            {/* ===========================================
                Assignment label
            =========================================== */}

            <label className="block space-y-2">
              <span className="field-label">
                Assignment label (optional)
              </span>

              <input
                type="text"
                className="input-field"
                value={draft.label}
                maxLength={
                  SCHEDULE_LIMITS.assignmentLabel
                }
                placeholder="e.g. Winter weekday routine"
                onChange={(event) =>
                  handleChange(
                    "label",
                    event.target.value
                  )
                }
              />

              <span className="block text-xs text-muted">
                Give this recurring rule a name
                that helps you identify it later.
              </span>
            </label>

            {/* ===========================================
                Assignment priority
            =========================================== */}

            <details className="rounded-xl border border-border bg-surface-secondary p-4">
              <summary className="cursor-pointer text-sm font-medium text-foreground">
                Advanced settings
              </summary>

              <div className="mt-4 space-y-3">
                <label className="block space-y-2">
                  <span className="field-label">
                    Assignment priority
                  </span>

                  <input
                    type="number"
                    className="input-field"
                    min={0}
                    max={100}
                    step={1}
                    value={draft.priority}
                    onChange={(event) =>
                      handleChange(
                        "priority",
                        event.target.value
                      )
                    }
                  />
                </label>

                <p className="text-xs leading-relaxed text-muted">
                  Higher-priority assignments
                  take precedence when multiple
                  recurring rules apply to the
                  same date. Most assignments can
                  use the default priority of 0.
                </p>
              </div>
            </details>

            {/* ===========================================
                Assignment lifecycle
            =========================================== */}

            {!editing ? (
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-4">
                <input
                  type="checkbox"
                  checked={draft.enabled}
                  onChange={(event) =>
                    handleChange(
                      "enabled",
                      event.target.checked
                    )
                  }
                  className="mt-1 h-4 w-4 accent-primary"
                />

                <span className="space-y-1">
                  <span className="block text-sm font-medium text-foreground">
                    Enable assignment
                  </span>

                  <span className="block text-xs leading-relaxed text-muted">
                    Apply this recurring rule
                    automatically on matching
                    dates.
                  </span>
                </span>
              </label>
            ) : (
              <div className="flex items-start gap-3 rounded-xl border border-border bg-surface-secondary p-4">
                <Info
                  size={18}
                  className="mt-0.5 shrink-0 text-primary"
                  aria-hidden="true"
                />

                <div className="space-y-1">
                  <p className="text-sm font-medium text-foreground">
                    Assignment lifecycle
                  </p>

                  <p className="text-xs leading-relaxed text-muted">
                    Enable, disable and end-date
                    management actions remain
                    separate from routine editing.
                  </p>
                </div>
              </div>
            )}
          </fieldset>

          {/* =============================================
              Meaningful change information
          ============================================= */}

          {editing &&
            !hasMeaningfulChanges &&
            errors.length === 0 &&
            !editingUnavailable && (
              <div className="flex items-start gap-3 rounded-xl border border-border bg-surface-secondary p-4">
                <Info
                  size={18}
                  className="mt-0.5 shrink-0 text-muted"
                  aria-hidden="true"
                />

                <div className="space-y-1">
                  <p className="text-sm font-medium text-foreground">
                    No assignment changes yet
                  </p>

                  <p className="text-xs leading-relaxed text-muted">
                    {policy?.mode === "split"
                      ? "Change the routine, recurrence, label, priority or end date to prepare a replacement assignment. Changing only the effective date is not enough."
                      : "Modify the assignment configuration before saving."}
                  </p>
                </div>
              </div>
            )}

          {/* =============================================
              Validation errors
          ============================================= */}

          {attempted && errors.length > 0 && (
            <div
              role="alert"
              className="space-y-3 rounded-xl border border-danger/30 bg-danger/5 p-4"
            >
              <div className="flex items-center gap-2">
                <AlertCircle
                  size={18}
                  className="text-danger"
                  aria-hidden="true"
                />

                <h4 className="font-semibold text-foreground">
                  Review your assignment
                </h4>
              </div>

              <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
                {Array.from(
                  new Set(errors)
                ).map((message) => (
                  <li key={message}>
                    {message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* =============================================
              General error
          ============================================= */}

          {error && dialog !== "save" && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/5 p-4 text-sm"
            >
              <AlertCircle
                size={18}
                className="mt-0.5 shrink-0 text-danger"
                aria-hidden="true"
              />

              <p className="text-foreground">
                {error}
              </p>
            </div>
          )}

          {/* =============================================
              Historical protection
          ============================================= */}

          <div className="flex items-start gap-3 rounded-xl border border-success/20 bg-success/5 p-4">
            <ShieldCheck
              size={20}
              className="mt-0.5 shrink-0 text-success"
              aria-hidden="true"
            />

            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">
                Existing progress is protected
              </p>

              <p className="text-xs leading-relaxed text-muted">
                Saving this assignment will not
                modify existing daily records,
                completed activities or saved notes.
              </p>
            </div>
          </div>

          {/* =============================================
              Editor footer
          ============================================= */}

          <div className="flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:justify-end">
            <button
              type="button"
              className="button-secondary"
              onClick={requestCancel}
              disabled={busy}
            >
              Cancel
            </button>

            <button
              type="button"
              className="button-primary inline-flex items-center justify-center gap-2"
              onClick={requestSave}
              disabled={
                busy ||
                editingUnavailable ||
                (
                  editing &&
                  !isDirty
                )
              }
            >
              {busy ? (
                <LoaderCircle
                  size={17}
                  className="animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <Save
                  size={17}
                  aria-hidden="true"
                />
              )}

              {busy
                ? "Saving..."
                : saveLabel}
            </button>
          </div>
        </div>

        {/* ===============================================
            Live preview
        =============================================== */}

        <div className="min-w-0 xl:sticky xl:top-6">
          <AssignmentPreview
            draft={draft}
            input={input}
            templates={templates}
            assignments={assignments}
            originalAssignment={
              originalAssignment
            }
            editProposal={editProposal}
          />
        </div>
      </div>

      {/* =================================================
          Discard confirmation
      ================================================= */}

      {dialog === "discard" && (
        <ConfirmationDialog
          title="Discard unsaved changes?"
          description="Your assignment changes have not been saved. Leaving this editor will discard your current draft."
          confirmLabel="Discard changes"
          destructive
          onConfirm={onCancel}
          onCancel={() =>
            setDialog(null)
          }
        />
      )}

      {/* =================================================
          Save confirmation
      ================================================= */}

      {dialog === "save" && (
        <ConfirmationDialog
          title={confirmationTitle}
          description={
            confirmationDescription
          }
          confirmLabel={saveLabel}
          busy={busy}
          error={error ?? undefined}
          onConfirm={confirmSave}
          onCancel={() => {
            if (!busy) {
              setDialog(null);

              setError(null);
            }
          }}
        />
      )}
    </div>
  );
}