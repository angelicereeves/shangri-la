"use client";

import {
  useEffect,
  useRef,
  useState,
} from "react";

import {
  Trash2,
  AlertTriangle,
  CalendarDays,
  ShieldCheck,
  Loader2,
  AlertCircle,
} from "lucide-react";

import type {
  HabitHistoryItem,
} from "../hooks/useHabitHistory";

import HabitVisual from "./HabitVisual";

/* =========================================================
   Types
========================================================= */

interface HabitHistoryDeleteDialogProps {
  item: HabitHistoryItem;
  locale?: string;
  onConfirm: () => Promise<void>;
  onCancel: () => void;
}

/* =========================================================
   Formatting
========================================================= */

function formatDate(
  dateKey: string,
  locale: string
): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(
    new Date(`${dateKey}T12:00:00.000Z`)
  );
}

function formatRecordedValue(
  item: HabitHistoryItem,
  locale: string
): string {
  const { record, revision } = item;

  const value = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 6,
  }).format(record.value);

  switch (revision.tracking.type) {
    case "boolean":
      return record.value === 1
        ? "Completed"
        : "Not completed";

    case "quantity":
    case "limit":
      return `${value} ${revision.tracking.unit}`;

    case "duration":
      return `${value} minutes`;
  }
}

/* =========================================================
   Historical deletion dialog
========================================================= */

export default function HabitHistoryDeleteDialog({
  item,
  locale = "en-US",
  onConfirm,
  onCancel,
}: HabitHistoryDeleteDialogProps) {
  const { revision, record } = item;

  const dialogRef =
    useRef<HTMLDialogElement>(null);

  const cancelButtonRef =
    useRef<HTMLButtonElement>(null);

  const operationInProgress =
    useRef(false);

  const [deleting, setDeleting] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  /* =======================================================
     Native dialog lifecycle
  ======================================================= */

  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) {
      return;
    }

    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    if (!dialog.open) {
      dialog.showModal();
    }

    cancelButtonRef.current?.focus();

    return () => {
      if (dialog.open) {
        dialog.close();
      }

      if (previousFocus?.isConnected) {
        previousFocus.focus();
      }
    };
  }, []);

  /* =======================================================
     Cancel
  ======================================================= */

  function handleCancel() {
    if (operationInProgress.current) {
      return;
    }

    onCancel();
  }

  /* =======================================================
     Confirm deletion
  ======================================================= */

  async function handleConfirm() {
    if (operationInProgress.current) {
      return;
    }

    operationInProgress.current = true;

    setDeleting(true);
    setError(null);

    try {
      await onConfirm();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to delete this check-in."
      );
    } finally {
      operationInProgress.current = false;
      setDeleting(false);
    }
  }

  /* =======================================================
     Render
  ======================================================= */

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="history-delete-title"
      aria-describedby="history-delete-description"
      aria-busy={deleting}
      onCancel={(event) => {
        event.preventDefault();

        handleCancel();
      }}
      className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-3xl border border-primary/15 bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm"
    >
      <div className="space-y-5 p-5 sm:p-6">
        {/* Dialog header */}

        <div className="flex items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-danger/10 text-danger">
            <Trash2 className="h-6 w-6" />
          </div>

          <div className="min-w-0">
            <h2
              id="history-delete-title"
              className="text-xl font-semibold tracking-tight"
            >
              Delete check-in?
            </h2>

            <p
              id="history-delete-description"
              className="mt-1 text-sm leading-relaxed text-muted"
            >
              This will permanently remove the
              selected historical check-in.
              This action cannot be undone.
            </p>
          </div>
        </div>

        {/* Selected check-in */}

        <div className="space-y-4 rounded-2xl border border-primary/10 bg-primary/2.5 p-4">
          <div className="flex items-start gap-3">
            <HabitVisual
              color={revision.color}
              icon={revision.icon}
              size="md"
            />

            <div className="min-w-0 flex-1">
              <h3 className="wrap-break-word font-semibold">
                {revision.name}
              </h3>

              <div className="mt-1.5 flex items-start gap-1.5 text-xs text-muted">
                <CalendarDays className="mt-0.5 h-3.5 w-3.5 shrink-0" />

                <span>
                  {formatDate(
                    record.dateKey,
                    locale
                  )}
                </span>
              </div>
            </div>
          </div>

          {/* Recorded value */}

          <div className="rounded-xl border border-primary/10 bg-current/2.5 p-3">
            <p className="text-xs text-muted">
              Recorded value
            </p>

            <p className="mt-1 wrap-break-word font-semibold">
              {formatRecordedValue(
                item,
                locale
              )}
            </p>
          </div>

          {/* Existing notes */}

          {record.notes.trim() && (
            <div className="rounded-xl border border-primary/10 bg-current/2.5 p-3">
              <p className="text-xs font-medium text-muted">
                Notes to be removed
              </p>

              <p className="mt-2 max-h-32 overflow-y-auto whitespace-pre-wrap wrap-break-word text-sm leading-relaxed">
                {record.notes}
              </p>
            </div>
          )}
        </div>

        {/* Deletion consequences */}

        <div className="flex items-start gap-3 rounded-2xl border border-amber-500/20 bg-amber-500/5 p-4">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />

          <div>
            <h3 className="text-sm font-semibold">
              What will change?
            </h3>

            <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-muted">
              <li>
                This check-in and its notes
                will be permanently removed.
              </li>

              <li>
                The selected date will return
                to an unrecorded state.
              </li>

              <li>
                Completion rates, streaks and
                weekly totals may change.
              </li>
            </ul>
          </div>
        </div>

        {/* Preservation notice */}

        <div className="flex items-start gap-3 rounded-xl border border-primary/10 bg-primary/5 p-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" />

          <p className="text-xs leading-relaxed text-muted">
            Your habit, its configuration,
            historical revisions and all
            other check-ins will remain
            unchanged.
          </p>
        </div>

        {/* Error feedback */}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-xl border border-danger/20 bg-danger/5 p-3"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />

            <div>
              <h3 className="text-sm font-semibold text-danger">
                Unable to delete check-in
              </h3>

              <p className="mt-1 wrap-break-word text-xs leading-relaxed text-muted">
                {error}
              </p>
            </div>
          </div>
        )}

        {/* Dialog actions */}

        <div className="flex flex-col-reverse gap-3 border-t border-primary/10 pt-5 sm:flex-row sm:justify-end">
          <button
            ref={cancelButtonRef}
            type="button"
            disabled={deleting}
            onClick={handleCancel}
            className="rounded-xl border border-primary/15 px-5 py-3 text-sm font-medium text-muted transition-colors hover:bg-primary/5 hover:text-primary disabled:opacity-50"
          >
            Cancel
          </button>

          <button
            type="button"
            disabled={deleting}
            onClick={handleConfirm}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-danger px-5 py-3 text-sm font-semibold text-on-danger transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {deleting ? (
              <Loader2 className="h-4 w-4 motion-safe:animate-spin" />
            ) : (
              <Trash2 className="h-4 w-4" />
            )}

            {deleting
              ? "Deleting check-in..."
              : "Delete check-in"}
          </button>
        </div>
      </div>
    </dialog>
  );
}