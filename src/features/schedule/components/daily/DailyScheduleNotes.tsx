"use client";

import { useId, useState } from "react";

import {
  AlertCircle,
  CheckCircle2,
  LoaderCircle,
  LockKeyhole,
  NotebookPen,
  RotateCcw,
  Save,
  X,
} from "lucide-react";

import type {
  UseDailyScheduleResult,
} from "@/features/schedule/hooks/useDailySchedule";

import {
  useDailyRecordActions,
} from "@/features/schedule/hooks/useDailyRecordActions";

/* =========================================================
   Component types
========================================================= */

interface DailyScheduleNotesProps {
  daily: UseDailyScheduleResult;
}

/* =========================================================
   Shared styles
========================================================= */

const SECONDARY_BUTTON_CLASS_NAME =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:border-primary/30 hover:bg-primary/5 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50";

const PRIMARY_BUTTON_CLASS_NAME =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-on-primary transition-colors hover:bg-primary-dark hover:text-[var(--button-primary-foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50";

/* =========================================================
   Daily notes wrapper

   Changing dates resets the local form without resetting
   the form whenever the provider receives an update.
========================================================= */

export default function DailyScheduleNotes({
  daily,
}: DailyScheduleNotesProps) {
  if (!daily.enabled || !daily.schedule) {
    return null;
  }

  return (
    <DailyScheduleNotesForm
      key={daily.dateKey}
      daily={daily}
    />
  );
}

/* =========================================================
   Daily notes form
========================================================= */

function DailyScheduleNotesForm({
  daily,
}: DailyScheduleNotesProps) {
  const {
    updateNotes,
    isDateSaving,
  } = useDailyRecordActions();

  const committedNotes =
    daily.record?.notes ?? "";

  const [draft, setDraft] =
    useState(committedNotes);

  const [baselineNotes, setBaselineNotes] =
    useState(committedNotes);

  const [saving, setSaving] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const [successMessage, setSuccessMessage] =
    useState<string | null>(null);

  const notesId = useId();

  const headingId = useId();

  const descriptionId = useId();

  /* -------------------------------------------------------
     Record state
  ------------------------------------------------------- */

  const hasUnsavedChanges =
    draft !== baselineNotes;

  const hasExternalChanges =
    committedNotes !== baselineNotes;

  const hasConflict =
    hasUnsavedChanges &&
    hasExternalChanges &&
    draft !== committedNotes;

  const visibleDraft =
    !hasUnsavedChanges && hasExternalChanges
      ? committedNotes
      : draft;

  const hasChangesToSave =
    visibleDraft.trim() !==
    committedNotes.trim();

  const readOnly =
    daily.isFinalized ||
    daily.isFuture;

  const busy =
    saving ||
    daily.saving ||
    daily.refreshing ||
    isDateSaving(daily.dateKey);

  const canSave =
    !readOnly &&
    !busy &&
    !hasConflict &&
    hasChangesToSave &&
    Boolean(daily.schedule);

  /* -------------------------------------------------------
     Note statistics
  ------------------------------------------------------- */

  const trimmedDraft =
    visibleDraft.trim();

  const wordCount =
    trimmedDraft.length > 0
      ? trimmedDraft.split(/\s+/).length
      : 0;

  /* -------------------------------------------------------
     Update local notes
  ------------------------------------------------------- */

  function handleDraftChange(
    value: string
  ): void {
    if (
      !hasUnsavedChanges &&
      hasExternalChanges
    ) {
      setBaselineNotes(committedNotes);
    }

    setDraft(value);

    setError(null);

    setSuccessMessage(null);
  }

  /* -------------------------------------------------------
     Discard local changes

     Always restores the latest committed notes rather
     than the potentially outdated original draft.
  ------------------------------------------------------- */

  function handleDiscard(): void {
    if (busy) {
      return;
    }

    setDraft(committedNotes);

    setBaselineNotes(committedNotes);

    setError(null);

    setSuccessMessage(null);
  }

  /* -------------------------------------------------------
     Resolve external changes
  ------------------------------------------------------- */

  function handleKeepDraft(): void {
    if (busy || readOnly) {
      return;
    }

    setBaselineNotes(committedNotes);

    setError(null);

    setSuccessMessage(null);
  }

  /* -------------------------------------------------------
     Persist daily notes

     The existing daily record service initializes
     a record when one does not already exist.
  ------------------------------------------------------- */

  async function handleSave(): Promise<void> {
    if (!canSave || !daily.schedule) {
      return;
    }

    setSaving(true);

    setError(null);

    setSuccessMessage(null);

    try {
      const updatedRecord =
        await updateNotes(
          daily.dateKey,

          visibleDraft.trim(),

          daily.record
            ? undefined
            : daily.schedule
        );

      const savedNotes =
        updatedRecord.notes ?? "";

      setDraft(savedNotes);

      setBaselineNotes(savedNotes);

      setSuccessMessage(
        "Your daily notes have been saved."
      );
    } catch {
      setError(
        "Unable to save your daily notes. Your draft is still available to retry."
      );
    } finally {
      setSaving(false);
    }
  }

  /* -------------------------------------------------------
     Read-only description
  ------------------------------------------------------- */

  function getReadOnlyDescription(): string {
    if (daily.isFinalized) {
      return "These notes are preserved as part of your finalized daily record.";
    }

    return "Daily notes become editable when this scheduled day arrives.";
  }

  /* -------------------------------------------------------
     Main interface
  ------------------------------------------------------- */

  return (
    <section
      aria-labelledby={headingId}
      aria-busy={saving}
      className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm"
    >
      {/* Card heading */}

      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <NotebookPen
              size={21}
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>

          <div>
            <h2
              id={headingId}
              className="font-semibold text-foreground"
            >
              Daily Notes
            </h2>

            <p className="mt-1 text-xs leading-relaxed text-muted">
              Capture thoughts, observations,
              and important details about your day.
            </p>
          </div>
        </div>

        {readOnly ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-secondary px-2.5 py-1 text-xs font-medium text-muted">
            <LockKeyhole
              size={12}
              aria-hidden="true"
            />

            Read only
          </span>
        ) : hasChangesToSave ? (
          <span className="rounded-full bg-warning/10 px-2.5 py-1 text-xs font-medium text-warning">
            Unsaved changes
          </span>
        ) : committedNotes.trim() ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-success/10 px-2.5 py-1 text-xs font-medium text-success">
            <CheckCircle2
              size={12}
              aria-hidden="true"
            />

            Saved
          </span>
        ) : null}
      </div>

      {/* Notes content */}

      <div className="space-y-4 p-4 sm:p-5">
        {readOnly ? (
          <>
            <p className="text-xs leading-relaxed text-muted">
              {getReadOnlyDescription()}
            </p>

            {committedNotes.trim() ? (
              <div className="min-h-28 rounded-xl border border-border bg-background p-4">
                <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
                  {committedNotes}
                </p>
              </div>
            ) : (
              <div className="flex min-h-28 flex-col items-center justify-center rounded-xl border border-dashed border-border bg-background px-4 py-6 text-center">
                <NotebookPen
                  size={24}
                  strokeWidth={1.5}
                  className="text-muted"
                  aria-hidden="true"
                />

                <p className="mt-2 text-sm text-muted">
                  No notes were recorded for this day.
                </p>
              </div>
            )}
          </>
        ) : (
          <>
            {/* Editable notes */}

            <div className="space-y-2">
              <label
                htmlFor={notesId}
                className="sr-only"
              >
                Notes for the selected day
              </label>

              <textarea
                id={notesId}
                rows={6}
                value={visibleDraft}
                disabled={busy}
                aria-describedby={descriptionId}
                onChange={(event) =>
                  handleDraftChange(
                    event.target.value
                  )
                }
                placeholder={
                  "What stood out today?\n\nWhat helped you stay on track?\n\nWhat would you like to remember?"
                }
                className="min-h-40 w-full resize-y rounded-xl border border-border bg-background px-4 py-3 text-sm leading-relaxed text-foreground outline-none transition-colors placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:cursor-not-allowed disabled:opacity-60"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p
                  id={descriptionId}
                  className="text-xs leading-relaxed text-muted"
                >
                  Notes are saved to this specific day.
                </p>

                <span className="text-xs tabular-nums text-muted">
                  {wordCount}{" "}
                  {wordCount === 1
                    ? "word"
                    : "words"}
                </span>
              </div>
            </div>

            {/* Unrecorded day information */}

            {!daily.record && (
              <div className="flex items-start gap-2 rounded-xl bg-primary/5 p-3">
                <AlertCircle
                  size={16}
                  className="mt-0.5 shrink-0 text-primary"
                  aria-hidden="true"
                />

                <p className="text-xs leading-relaxed text-muted">
                  Saving notes will create a daily
                  record for this date if one does
                  not already exist.
                </p>
              </div>
            )}

            {/* External update conflict */}

            {hasConflict && (
              <div
                role="alert"
                className="space-y-3 rounded-xl border border-warning/20 bg-warning/5 p-4"
              >
                <div className="flex items-start gap-3">
                  <AlertCircle
                    size={18}
                    className="mt-0.5 shrink-0 text-warning"
                    aria-hidden="true"
                  />

                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      Saved notes have changed
                    </p>

                    <p className="mt-1 text-xs leading-relaxed text-muted">
                      Another update changed the
                      saved notes while you were
                      editing. Choose which version
                      you want to continue with.
                    </p>
                  </div>
                </div>

                <div className="rounded-lg border border-border bg-surface p-3">
                  <p className="text-xs font-semibold text-muted">
                    Latest saved version
                  </p>

                  <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
                    {committedNotes.trim() ||
                      "No saved notes."}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleDiscard}
                    className={
                      SECONDARY_BUTTON_CLASS_NAME
                    }
                  >
                    Use saved version
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleKeepDraft}
                    className={
                      SECONDARY_BUTTON_CLASS_NAME
                    }
                  >
                    Keep my draft
                  </button>
                </div>
              </div>
            )}

            {/* Save controls */}

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
              {hasChangesToSave && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDiscard}
                  className={
                    SECONDARY_BUTTON_CLASS_NAME
                  }
                >
                  <RotateCcw
                    size={16}
                    aria-hidden="true"
                  />

                  Discard changes
                </button>
              )}

              <button
                type="button"
                disabled={!canSave}
                onClick={() => {
                  void handleSave();
                }}
                className={
                  PRIMARY_BUTTON_CLASS_NAME
                }
              >
                {saving ? (
                  <LoaderCircle
                    size={17}
                    className="motion-safe:animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Save
                    size={17}
                    aria-hidden="true"
                  />
                )}

                {saving
                  ? "Saving notes..."
                  : "Save notes"}
              </button>
            </div>
          </>
        )}

        {/* Error feedback */}

        {error && !readOnly && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-xl border border-danger/20 bg-danger/5 p-3 text-sm text-danger"
          >
            <div className="flex items-start gap-2">
              <AlertCircle
                size={17}
                className="mt-0.5 shrink-0"
                aria-hidden="true"
              />

              <p>{error}</p>
            </div>

            <button
              type="button"
              aria-label="Dismiss notes error"
              onClick={() => setError(null)}
              className="shrink-0 rounded-md p-1 focus-visible:outline-2 focus-visible:outline-danger"
            >
              <X
                size={15}
                aria-hidden="true"
              />
            </button>
          </div>
        )}

        {/* Success feedback */}

        {successMessage &&
          !hasChangesToSave &&
          !hasExternalChanges && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-success/20 bg-success/5 p-3 text-sm text-success"
            >
              <CheckCircle2
                size={17}
                className="shrink-0"
                aria-hidden="true"
              />

              {successMessage}
            </div>
          )}
      </div>

      {/* Accessible mutation announcement */}

      <div
        role="status"
        aria-live="polite"
        className="sr-only"
      >
        {saving
          ? "Saving your daily notes."
          : ""}
      </div>
    </section>
  );
}