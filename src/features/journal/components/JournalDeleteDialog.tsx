"use client";

import {
  useEffect,
  useRef,
} from "react";

import {
  AlertTriangle,
  LoaderCircle,
  Trash2,
} from "lucide-react";

import {
  getJournalEntryTitle,
} from "@/features/journal/utils/entries";

import type {
  JournalEntry,
} from "@/types/journal";

interface JournalDeleteDialogProps {
  entry: JournalEntry | null;
  pending?: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: (entry: JournalEntry) => void;
}

export default function JournalDeleteDialog({
  entry,
  pending = false,
  error = null,
  onCancel,
  onConfirm,
}: JournalDeleteDialogProps) {
  const dialogRef =
    useRef<HTMLDialogElement>(null);

  const isOpen = entry !== null;

  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) {
      return;
    }

    if (isOpen && !dialog.open) {
      dialog.showModal();
    }

    if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="journal-delete-title"
      aria-describedby="journal-delete-description"
      onCancel={(event) => {
        event.preventDefault();

        if (!pending) {
          onCancel();
        }
      }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-3xl border border-border bg-surface p-6 text-foreground shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-sm sm:p-8"
    >
      {entry && (
        <>
          <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-danger/10 text-danger">
            <AlertTriangle className="h-7 w-7" />
          </div>

          <h2
            id="journal-delete-title"
            className="text-xl font-semibold tracking-tight"
          >
            Delete journal entry?
          </h2>

          <p
            id="journal-delete-description"
            className="mt-3 text-sm leading-relaxed text-muted"
          >
            You are about to permanently delete{" "}
            <strong className="break-words font-semibold text-foreground">
              {getJournalEntryTitle(entry)}
            </strong>
            . All writing, tags and reflections in
            this entry will be removed.
          </p>

          <p className="mt-3 text-sm font-medium text-danger">
            This action cannot be undone.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-danger/20 bg-danger/10 p-3 text-sm text-danger"
            >
              {error}
            </div>
          )}

          <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button
              type="button"
              autoFocus
              disabled={pending}
              onClick={onCancel}
              className="button-secondary disabled:opacity-50"
            >
              Cancel
            </button>

            <button
              type="button"
              disabled={pending}
              onClick={() => onConfirm(entry)}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-danger px-5 py-3 text-sm font-semibold text-on-danger transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {pending ? (
                <LoaderCircle className="h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4" />
              )}

              {pending
                ? "Deleting..."
                : "Delete entry"}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}