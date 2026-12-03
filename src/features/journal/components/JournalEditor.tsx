"use client";

import {
  ArrowLeft,
  AlertCircle,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  Cloud,
  CloudOff,
  LoaderCircle,
  LockKeyhole,
  PenLine,
  RotateCcw,
  Save,
  Sparkles,
  Star,
  X,
} from "lucide-react";

import JournalMoodPicker from "./JournalMoodPicker";
import JournalTagInput from "./JournalTagInput";

import {
  JOURNAL_CATEGORY_OPTIONS,
  JOURNAL_LIMITS,
} from "@/config/journal";

import type {
  JournalEditorSession,
} from "@/features/journal/hooks/useJournalEditor";

import type {
  JournalEditorDraft,
  JournalSaveStatus,
} from "@/types/journal";

interface JournalEditorProps {
  session: JournalEditorSession;
  wordCount: number;
  isDirty: boolean;
  canPublish: boolean;
  busy?: boolean;

  onChange: <
    K extends keyof JournalEditorDraft
  >(
    field: K,
    value: JournalEditorDraft[K]
  ) => void;

  onAddTag: (value: string) => void;
  onRemoveTag: (value: string) => void;
  onRemovePrompt: () => void;
  onSave: () => void;
  onPublish: () => void;
  onUnpublish: () => void;
  onRetry: () => void;
  onClose: () => void;
  onResolveConflict: () => void;
}

/* =========================================================
   Save status indicator
========================================================= */

function SaveStatusIndicator({
  status,
}: {
  status: JournalSaveStatus;
}) {
  switch (status) {
    case "saving":
      return (
        <span
          role="status"
          className="inline-flex items-center gap-2 text-xs text-muted sm:text-sm"
        >
          <LoaderCircle className="h-4 w-4 animate-spin" />
          Saving...
        </span>
      );

    case "saved":
      return (
        <span
          role="status"
          className="inline-flex items-center gap-2 text-xs text-success sm:text-sm"
        >
          <CheckCircle2 className="h-4 w-4" />
          All changes saved
        </span>
      );

    case "unsaved":
      return (
        <span
          role="status"
          className="inline-flex items-center gap-2 text-xs text-muted sm:text-sm"
        >
          <Cloud className="h-4 w-4" />
          Unsaved changes
        </span>
      );

    case "error":
      return (
        <span
          role="status"
          className="inline-flex items-center gap-2 text-xs text-danger sm:text-sm"
        >
          <CloudOff className="h-4 w-4" />
          Save failed
        </span>
      );

    case "conflict":
      return (
        <span
          role="status"
          className="inline-flex items-center gap-2 text-xs text-warning sm:text-sm"
        >
          <AlertCircle className="h-4 w-4" />
          Save conflict
        </span>
      );

    default:
      return (
        <span className="inline-flex items-center gap-2 text-xs text-muted sm:text-sm">
          <Cloud className="h-4 w-4" />
          Autosave enabled
        </span>
      );
  }
}

/* =========================================================
   Journal editor
========================================================= */

export default function JournalEditor({
  session,
  wordCount,
  isDirty,
  canPublish,
  busy = false,
  onChange,
  onAddTag,
  onRemoveTag,
  onRemovePrompt,
  onSave,
  onPublish,
  onUnpublish,
  onRetry,
  onClose,
  onResolveConflict,
}: JournalEditorProps) {
  const { draft, saveStatus, error } = session;

  const isSaving = saveStatus === "saving";
  const hasConflict = saveStatus === "conflict";
  const hasError = saveStatus === "error";
  const isCompleted = draft.status === "published";

  const characterCount = draft.content.length;

  const nearCharacterLimit =
    characterCount >=
    JOURNAL_LIMITS.CONTENT_LENGTH * 0.9;

  return (
    <div className="@container min-w-0 space-y-6 px-4 sm:px-6 lg:px-8">
      {/* Editor navigation */}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          disabled={busy}
          onClick={onClose}
          className="button-ghost inline-flex items-center gap-2 disabled:opacity-50"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to journal
        </button>

        <SaveStatusIndicator status={saveStatus} />
      </div>

      {/* Editor heading */}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-2 flex items-center gap-2">
            <PenLine className="h-4 w-4 text-primary" />

            <span className="eyebrow">
              Your personal space
            </span>
          </div>

          <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            {session.version === null
              ? "New journal entry"
              : "Your reflection"}
          </h1>

          <p className="mt-2 text-sm text-muted">
            Take your time. This space belongs to you.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {isCompleted ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-success/10 px-3 py-1.5 text-xs font-medium text-success">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Completed
            </span>
          ) : (
            <span className="rounded-full bg-warning/10 px-3 py-1.5 text-xs font-medium text-warning">
              Draft
            </span>
          )}

          <button
            type="button"
            disabled={busy}
            aria-label={
              draft.favorite
                ? "Remove from favorites"
                : "Add to favorites"
            }
            aria-pressed={draft.favorite}
            onClick={() =>
              onChange("favorite", !draft.favorite)
            }
            className={`rounded-xl border p-3 transition-colors disabled:opacity-50 ${
              draft.favorite
                ? "border-warning/20 bg-warning/10 text-warning"
                : "border-border bg-surface text-muted hover:text-warning"
            }`}
          >
            <Star
              className="h-5 w-5"
              fill={
                draft.favorite
                  ? "currentColor"
                  : "none"
              }
            />
          </button>
        </div>
      </div>

      {/* Save errors and conflicts */}

      {(hasError || hasConflict) && (
        <div
          role="alert"
          className={`rounded-2xl border p-4 sm:p-5 ${
            hasConflict
              ? "border-warning/20 bg-warning/10"
              : "border-danger/20 bg-danger/10"
          }`}
        >
          <div className="flex items-start gap-3">
            <AlertCircle
              className={`mt-0.5 h-5 w-5 shrink-0 ${
                hasConflict
                  ? "text-warning"
                  : "text-danger"
              }`}
            />

            <div className="min-w-0 flex-1">
              <p className="font-semibold text-foreground">
                {hasConflict
                  ? "This entry has changed elsewhere"
                  : "Your changes could not be saved"}
              </p>

              <p className="mt-1 break-words text-sm leading-relaxed text-muted">
                {error ??
                  "Your current writing remains in the editor."}
              </p>

              <button
                type="button"
                disabled={busy}
                onClick={
                  hasConflict
                    ? onResolveConflict
                    : onRetry
                }
                className="button-secondary mt-4 inline-flex items-center gap-2 disabled:opacity-50"
              >
                <RotateCcw className="h-4 w-4" />

                {hasConflict
                  ? "Resolve conflict"
                  : "Try again"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main editor layout */}

      <div className="grid min-w-0 items-start gap-6 @min-[900px]:grid-cols-[minmax(0,1fr)_350px]">
        {/* Writing area */}

        <section className="surface-card min-w-0 overflow-hidden">
          {/* Entry date */}

          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-4 sm:px-6">
            <label className="flex min-w-0 items-center gap-2 text-sm text-muted">
              <CalendarDays className="h-4 w-4 shrink-0 text-primary" />

              <span className="sr-only">
                Entry date
              </span>

              <input
                type="date"
                value={draft.dateKey}
                disabled={busy}
                required
                onChange={(event) => {
                  if (event.target.value) {
                    onChange(
                      "dateKey",
                      event.target.value
                    );
                  }
                }}
                className="min-w-0 rounded-lg bg-transparent px-2 py-1 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary/30"
              />
            </label>

            <span className="inline-flex items-center gap-1.5 text-xs text-muted">
              <LockKeyhole className="h-3.5 w-3.5" />
              Private entry
            </span>
          </div>

          {/* Title */}

          <div className="px-4 pt-6 sm:px-6 sm:pt-7">
            <label
              htmlFor="journal-entry-title"
              className="sr-only"
            >
              Entry title
            </label>

            <input
              id="journal-entry-title"
              type="text"
              value={draft.title}
              disabled={busy}
              maxLength={JOURNAL_LIMITS.TITLE_LENGTH}
              onChange={(event) =>
                onChange("title", event.target.value)
              }
              placeholder="Give this moment a title..."
              className="w-full bg-transparent text-xl font-semibold tracking-tight text-foreground outline-none placeholder:text-muted/50 sm:text-2xl"
            />
          </div>

          {/* Attached writing prompt */}

          {draft.promptText && (
            <div className="mx-4 mt-5 rounded-2xl border border-primary/10 bg-primary/5 p-4 sm:mx-6 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                  <Sparkles className="h-4 w-4" />
                  Your writing prompt
                </div>

                <button
                  type="button"
                  disabled={busy}
                  aria-label="Remove writing prompt"
                  onClick={onRemovePrompt}
                  className="rounded-lg p-1 text-muted transition-colors hover:bg-surface-secondary hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="mt-3 text-sm font-medium leading-relaxed text-foreground sm:text-base">
                {draft.promptText}
              </p>
            </div>
          )}

          {/* Journal content */}

          <div className="px-4 py-5 sm:px-6 sm:py-6">
            <label
              htmlFor="journal-entry-content"
              className="sr-only"
            >
              Journal entry content
            </label>

            <textarea
              id="journal-entry-content"
              value={draft.content}
              disabled={busy}
              maxLength={JOURNAL_LIMITS.CONTENT_LENGTH}
              onChange={(event) =>
                onChange("content", event.target.value)
              }
              placeholder="What's on your mind today?"
              spellCheck
              className="min-h-[300px] w-full resize-y bg-transparent text-base leading-8 text-foreground outline-none placeholder:text-muted/60 sm:min-h-[400px]"
            />
          </div>

          {/* Writing statistics */}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-surface-secondary/30 px-4 py-4 text-xs text-muted sm:px-6">
            <span className="inline-flex items-center gap-2">
              <BookOpen className="h-4 w-4" />

              {wordCount.toLocaleString()}{" "}
              {wordCount === 1 ? "word" : "words"}
            </span>

            <span
              className={
                nearCharacterLimit
                  ? "font-medium text-warning"
                  : ""
              }
            >
              {characterCount.toLocaleString()}
              {" / "}
              {JOURNAL_LIMITS.CONTENT_LENGTH.toLocaleString()}
              {" characters"}
            </span>
          </div>
        </section>

        {/* Entry details sidebar */}

        <aside className="min-w-0 space-y-4">
          <section className="surface-card min-w-0 space-y-5 p-4 sm:p-5">
            <div>
              <h2 className="font-semibold text-foreground">
                About this entry
              </h2>

              <p className="mt-1 text-xs leading-relaxed text-muted">
                Add a little context to your
                reflection, if you wish.
              </p>
            </div>

            {/* Category */}

            <div className="min-w-0 space-y-2">
              <label
                htmlFor="journal-entry-category"
                className="field-label"
              >
                Category
              </label>

              <select
                id="journal-entry-category"
                value={draft.category ?? ""}
                disabled={busy}
                onChange={(event) =>
                  onChange(
                    "category",
                    event.target.value
                      ? (event.target.value as JournalEditorDraft["category"])
                      : null
                  )
                }
                className="input-field w-full min-w-0"
              >
                <option value="">
                  No category
                </option>

                {JOURNAL_CATEGORY_OPTIONS.map(
                  (category) => (
                    <option
                      key={category.value}
                      value={category.value}
                    >
                      {category.label}
                    </option>
                  )
                )}
              </select>
            </div>

            <div className="h-px bg-border" />

            {/* Mood */}

            <JournalMoodPicker
              value={draft.mood}
              disabled={busy}
              onChange={(mood) =>
                onChange("mood", mood)
              }
            />

            <div className="h-px bg-border" />

            {/* Tags */}

            <JournalTagInput
              key={session.sessionId}
              tags={draft.tags}
              disabled={busy}
              onAdd={onAddTag}
              onRemove={onRemoveTag}
            />
          </section>

          {/* Privacy notice */}

          <div className="flex items-start gap-3 rounded-2xl border border-border bg-surface-secondary/30 p-4">
            <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-primary" />

            <p className="text-xs leading-relaxed text-muted">
              Your reflections are personal.
              Completing an entry does not make
              it public or share it with another
              account.
            </p>
          </div>
        </aside>
      </div>

      {/* Editor actions */}

      <div className="surface-card flex flex-col gap-4 p-4 @min-[650px]:flex-row @min-[650px]:items-center @min-[650px]:justify-between sm:p-5">
        <div>
          <p className="text-sm font-medium text-foreground">
            {isCompleted
              ? "Reflection completed"
              : "Your writing is automatically saved"}
          </p>

          <p className="mt-1 text-xs text-muted">
            You can return to this entry whenever
            you like.
          </p>
        </div>

        <div className="flex flex-col gap-3 @min-[500px]:flex-row">
          <button
            type="button"
            disabled={
              busy ||
              isSaving ||
              hasConflict ||
              (!isDirty && !hasError)
            }
            onClick={onSave}
            className="button-secondary inline-flex items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSaving ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}

            Save changes
          </button>

          {isCompleted ? (
            <button
              type="button"
              disabled={
                busy ||
                isSaving ||
                hasConflict
              }
              onClick={onUnpublish}
              className="button-secondary inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <RotateCcw className="h-4 w-4" />
              Return to draft
            </button>
          ) : (
            <button
              type="button"
              disabled={
                busy ||
                isSaving ||
                hasConflict ||
                !canPublish
              }
              onClick={onPublish}
              className="button-primary inline-flex items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Check className="h-4 w-4" />
              Complete entry
            </button>
          )}
        </div>
      </div>
    </div>
  );
}